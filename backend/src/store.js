import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ensureSchema, getPool, tableName } from './db.js';

/*
 * A busy moment or a sleeping database can make a new connection time out. The query has not been
 * sent at that point, so it is safe to try again.
 */
const NOT_SENT = /connection terminated due to connection timeout|timeout exceeded when trying to connect/i;
const withConnection = async (run, tries = 3) => {
  try { return await run(); }
  catch (error) {
    if (tries <= 1 || !NOT_SENT.test(error.message)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return withConnection(run, tries - 1);
  }
};

const query = async (text, params) => {
  await ensureSchema();
  return withConnection(() => getPool().query(text, params));
};

/** Holds the list of changes made while a request is being handled, for the audit log. */
export const activity = new AsyncLocalStorage();
const UNTRACKED = new Set(['auditLogs', 'quizzes', 'idempotency', 'moneyEvents', 'revokedSessions', 'notifications', 'votes', 'communityMessages', 'communityKeys', 'communityFiles', 'communityRoom', 'pushSubscriptions', 'pushKeys']);
const track = (collection, operation, record, fields) => {
  const changes = activity.getStore();
  if (!changes || !record || UNTRACKED.has(collection) || changes.length >= 50) return;
  const label = record.title || record.name || record.fullName || record.contributorName || record.studentName || record.customerName || record.email || record.receipt || record.key || '';
  changes.push({ collection, operation, id: record._id, label: String(label).slice(0, 200), ...(fields ? { fields } : {}) });
};

const duplicate = (error) => {
  if (error.code !== '23505') return error;
  return Object.assign(new Error('A record with these details already exists.'), { status: 409, code: error.code });
};

/*
 * Whole lists are shared for a few seconds. When hundreds of people open the same page together, the
 * database is asked once. Any change made here clears that list immediately. (This assumes one server.)
 */
const CACHE_MS = process.env.STORE_CACHE_MS === undefined ? 3000 : Number(process.env.STORE_CACHE_MS);
const lists = new Map();
const readAll = (collection) => {
  const held = lists.get(collection);
  if (held && Date.now() - held.at < CACHE_MS) return held.rows;
  const entry = { at: Date.now() };
  entry.rows = query(`SELECT data FROM ${tableName(collection)} ORDER BY created_at`).then((result) => result.rows.map((row) => row.data));
  if (CACHE_MS > 0) {
    lists.set(collection, entry);
    entry.rows.catch(() => { if (lists.get(collection) === entry) lists.delete(collection); });
  }
  return entry.rows;
};
const ACCOUNTS = new Set(['students', 'admins']);
const accounts = new Map();
const forget = (collection) => {
  lists.delete(collection);
  if (ACCOUNTS.has(collection)) accounts.clear();
};
const readOne = (collection, id) => {
  const run = () => query(`SELECT data FROM ${tableName(collection)} WHERE id = $1`, [id]).then((result) => result.rows[0]?.data);
  if (!ACCOUNTS.has(collection) || CACHE_MS <= 0) return run();
  const name = `${collection}:${id}`;
  const held = accounts.get(name);
  if (held && Date.now() - held.at < CACHE_MS) return held.row;
  if (accounts.size > 5000) accounts.clear();
  const entry = { at: Date.now(), row: run() };
  accounts.set(name, entry);
  // Misses and failures are not remembered.
  entry.row.then((row) => { if (!row) accounts.delete(name); }, () => accounts.delete(name));
  return entry.row;
};
/** Runs a change and forgets the shared copies of that data. Sign-outs and role changes apply at once. */
const write = async (collection, text, params) => {
  forget(collection);
  try { return await query(text, params); }
  finally { forget(collection); }
};

export const store = {
  async all(collection) {
    // Each caller gets its own copies, so sorting or editing them cannot affect anyone else.
    return (await readAll(collection)).map((item) => ({ ...item }));
  },
  /**
   * One page of one person's records, newest first, in a single query. `omit` leaves large fields out.
   * With `since`, it also counts what the person made after that time, deleted records included.
   */
  async ownedPage(collection, ownerId, { page = 1, pageSize = 10, omit = [], since = null } = {}) {
    const table = tableName(collection);
    const mine = `FROM ${table} WHERE data->>'ownerId' = $1`;
    const visible = `${mine} AND coalesce(data->>'deleted', '') <> 'true'`;
    const { rows } = await query(
      `SELECT (SELECT count(*)::int ${visible}) AS total,
              (SELECT count(*)::int ${mine} AND created_at >= $5) AS recent,
              (SELECT coalesce(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb) FROM (
                 SELECT (data - $2::text[]) || jsonb_build_object('percent', data->'result'->'percent') AS item, created_at
                 ${visible} ORDER BY created_at DESC LIMIT $3 OFFSET $4) AS listed) AS data`,
      [String(ownerId), omit, pageSize, (page - 1) * pageSize, since || new Date()],
    );
    return rows[0];
  },
  /** Quiz totals for one owner, or for everyone. Only numbers are read, never anyone's questions. */
  async quizStats(ownerId, since) {
    const kept = "coalesce(data->>'deleted', '') <> 'true'";
    const marked = `${kept} AND data->>'status' = 'marked'`;
    const score = "(data->'result'->>'percent')::numeric";
    const { rows } = await query(
      `SELECT count(*) FILTER (WHERE ${kept})::int AS total,
              count(*) FILTER (WHERE ${marked})::int AS marked,
              round(avg(${score}) FILTER (WHERE ${marked}))::int AS average,
              max(${score}) FILTER (WHERE ${marked})::int AS best,
              count(*) FILTER (WHERE created_at >= $1)::int AS recent
         FROM ${tableName('quizzes')}${ownerId ? " WHERE data->>'ownerId' = $2" : ''}`,
      ownerId ? [since, String(ownerId)] : [since],
    );
    return rows[0];
  },
  /** How many records have at least one report. */
  async countReported(collection) {
    const { rows } = await query(`SELECT count(*)::int AS total FROM ${tableName(collection)} WHERE jsonb_array_length(coalesce(data->'reports', '[]'::jsonb)) > 0 AND coalesce(data->>'deleted', '') <> 'true'`);
    return rows[0].total;
  },
  /** How many records were made since a time, by one owner or (with no owner) by everyone. */
  async countSince(collection, ownerId, since) {
    const { rows } = await query(
      `SELECT count(*)::int AS total FROM ${tableName(collection)} WHERE created_at >= $1${ownerId ? " AND data->>'ownerId' = $2" : ''}`,
      ownerId ? [since, String(ownerId)] : [since],
    );
    return rows[0].total;
  },
  async removeOlderThan(collection, before) {
    await write(collection, `DELETE FROM ${tableName(collection)} WHERE created_at < $1`, [before]);
  },
  /** Records whose JSON field equals a value, without loading the whole table. */
  async where(collection, field, value) {
    const { rows } = await query(`SELECT data FROM ${tableName(collection)} WHERE data->>$1::text = $2 ORDER BY created_at`, [field, String(value)]);
    return rows.map((row) => row.data);
  },
  /** The newest `limit` records (or those just before or after a timestamp), returned oldest first. */
  async page(collection, { before = '', after = '', limit = 50 } = {}) {
    const forward = Boolean(after);
    const cursor = after || before;
    const { rows } = await query(
      `SELECT data FROM ${tableName(collection)}
        ${cursor ? `WHERE (data->>'createdAt') ${forward ? '>' : '<'} $2` : ''}
        ORDER BY (data->>'createdAt') ${forward ? 'ASC' : 'DESC'} LIMIT $1`,
      cursor ? [limit, cursor] : [limit],
    );
    const data = rows.map((row) => row.data);
    return forward ? data : data.reverse();
  },
  /** Looks up an account by email using the database index, instead of reading every account. */
  async byEmail(collection, email) {
    const { rows } = await query(`SELECT data FROM ${tableName(collection)} WHERE lower(data->>'email') = $1 AND coalesce(data->>'email', '') <> '' LIMIT 1`, [String(email || '').trim().toLowerCase()]);
    return rows[0]?.data;
  },
  /** Atomically adds a value to a list field, so two people acting at once cannot erase each other. */
  async addToSet(collection, id, field, value) {
    const { rows } = await write(collection, `UPDATE ${tableName(collection)}
         SET data = jsonb_set(data, ARRAY[$2::text], coalesce(data->($2::text), '[]'::jsonb) || to_jsonb($3::text), true)
       WHERE id = $1 AND NOT coalesce(data->($2::text), '[]'::jsonb) ? $3::text
       RETURNING data`,
      [String(id), field, String(value)],
    );
    return rows[0]?.data || this.get(collection, id);
  },
  async find(collection, predicate) {
    return (await this.all(collection)).find(predicate);
  },
  async get(collection, id) {
    const row = await readOne(collection, String(id));
    return row && { ...row };
  },
  async insert(collection, values) {
    const now = new Date().toISOString();
    const item = { _id: randomUUID(), ...values, createdAt: now, updatedAt: now };
    try {
      await write(collection, `INSERT INTO ${tableName(collection)} (id, data) VALUES ($1, $2)`, [item._id, JSON.stringify(item)]);
    } catch (error) { throw duplicate(error); }
    track(collection, 'added', item);
    return item;
  },
  /** Atomic shallow merge: concurrent updates to different fields cannot overwrite each other. */
  async update(collection, id, values) {
    const patch = JSON.parse(JSON.stringify({ ...values, updatedAt: new Date().toISOString() }));
    delete patch._id;
    try {
      const { rows } = await write(collection, `UPDATE ${tableName(collection)} SET data = data || $2::jsonb WHERE id = $1 RETURNING data`, [String(id), JSON.stringify(patch)]);
      track(collection, 'changed', rows[0]?.data, Object.keys(patch).filter((key) => key !== 'updatedAt'));
      return rows[0]?.data || null;
    } catch (error) { throw duplicate(error); }
  },
  /** Atomically adds `delta` to a numeric field; returns null if it would drop below zero. */
  async adjust(collection, id, field, delta) {
    const { rows } = await write(collection, `UPDATE ${tableName(collection)}
         SET data = jsonb_set(data, ARRAY[$2::text], to_jsonb(coalesce((data->>$2)::numeric, 0) + $3::numeric))
       WHERE id = $1 AND coalesce((data->>$2)::numeric, 0) + $3::numeric >= 0
       RETURNING data`,
      [String(id), field, delta],
    );
    return rows[0]?.data || null;
  },
  /** Applies `values` only while `data.status` still equals `fromStatus`, so a transition happens once. */
  async transition(collection, id, fromStatus, values) {
    const patch = { ...values, updatedAt: new Date().toISOString() };
    const { rows } = await write(collection, `UPDATE ${tableName(collection)} SET data = data || $3::jsonb WHERE id = $1 AND data->>'status' = $2 RETURNING data`,
      [String(id), fromStatus, JSON.stringify(patch)],
    );
    track(collection, 'changed', rows[0]?.data, Object.keys(values));
    return rows[0]?.data || null;
  },
  async remove(collection, id) {
    const { rows } = await write(collection, `DELETE FROM ${tableName(collection)} WHERE id = $1 RETURNING data`, [String(id)]);
    track(collection, 'removed', rows[0]?.data);
    return rows[0]?.data || null;
  },
};

/** Filtered, newest-first page of the audit log. Done in SQL because this table grows quickly. */
export async function searchAudit({ search, actorType, category, outcome, from, to, page, pageSize }) {
  const where = [];
  const params = [];
  const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
  if (search) {
    add("concat_ws(' ', data->>'actorName', data->>'actorEmail', data->>'actorStudentId', data->>'action', data->>'path', data->>'ip', data->>'changes') ILIKE ?",
      `%${search.replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (actorType) add("data->>'actorType' = ?", actorType);
  if (category) add("data->>'category' = ?", category);
  if (outcome) add("data->>'outcome' = ?", outcome);
  if (from) add('created_at >= ?::date', from);
  if (to) add("created_at < ?::date + interval '1 day'", to);
  const table = tableName('auditLogs');
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [count, rows, categories] = await Promise.all([
    query(`SELECT count(*)::int AS total FROM ${table} ${filter}`, params),
    query(`SELECT data FROM ${table} ${filter} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, (page - 1) * pageSize]),
    query(`SELECT DISTINCT data->>'category' AS category FROM ${table} ORDER BY 1`),
  ]);
  return { data: rows.rows.map((row) => row.data), total: count.rows[0].total, categories: categories.rows.map((row) => row.category) };
}
