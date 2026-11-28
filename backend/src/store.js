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
const UNTRACKED = new Set(['auditLogs', 'notifications', 'votes', 'communityMessages', 'communityKeys', 'communityFiles', 'communityRoom', 'pushSubscriptions', 'pushKeys']);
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

export const store = {
  async all(collection) {
    const { rows } = await query(`SELECT data FROM ${tableName(collection)} ORDER BY created_at`);
    return rows.map((row) => row.data);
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
    const { rows } = await query(
      `UPDATE ${tableName(collection)}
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
    const { rows } = await query(`SELECT data FROM ${tableName(collection)} WHERE id = $1`, [String(id)]);
    return rows[0]?.data;
  },
  async insert(collection, values) {
    const now = new Date().toISOString();
    const item = { _id: randomUUID(), ...values, createdAt: now, updatedAt: now };
    try {
      await query(`INSERT INTO ${tableName(collection)} (id, data) VALUES ($1, $2)`, [item._id, JSON.stringify(item)]);
    } catch (error) { throw duplicate(error); }
    track(collection, 'added', item);
    return item;
  },
  /** Atomic shallow merge: concurrent updates to different fields cannot overwrite each other. */
  async update(collection, id, values) {
    const patch = JSON.parse(JSON.stringify({ ...values, updatedAt: new Date().toISOString() }));
    delete patch._id;
    try {
      const { rows } = await query(`UPDATE ${tableName(collection)} SET data = data || $2::jsonb WHERE id = $1 RETURNING data`, [String(id), JSON.stringify(patch)]);
      track(collection, 'changed', rows[0]?.data, Object.keys(patch).filter((key) => key !== 'updatedAt'));
      return rows[0]?.data || null;
    } catch (error) { throw duplicate(error); }
  },
  /** Atomically adds `delta` to a numeric field; returns null if it would drop below zero. */
  async adjust(collection, id, field, delta) {
    const { rows } = await query(
      `UPDATE ${tableName(collection)}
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
    const { rows } = await query(
      `UPDATE ${tableName(collection)} SET data = data || $3::jsonb WHERE id = $1 AND data->>'status' = $2 RETURNING data`,
      [String(id), fromStatus, JSON.stringify(patch)],
    );
    track(collection, 'changed', rows[0]?.data, Object.keys(values));
    return rows[0]?.data || null;
  },
  async remove(collection, id) {
    const { rows } = await query(`DELETE FROM ${tableName(collection)} WHERE id = $1 RETURNING data`, [String(id)]);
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
