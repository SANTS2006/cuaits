import { randomUUID } from 'node:crypto';
import { ensureSchema, getPool, tableName } from './db.js';

const query = async (text, params) => {
  await ensureSchema();
  return getPool().query(text, params);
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
    return item;
  },
  /** Atomic shallow merge: concurrent updates to different fields cannot overwrite each other. */
  async update(collection, id, values) {
    const patch = JSON.parse(JSON.stringify({ ...values, updatedAt: new Date().toISOString() }));
    delete patch._id;
    try {
      const { rows } = await query(`UPDATE ${tableName(collection)} SET data = data || $2::jsonb WHERE id = $1 RETURNING data`, [String(id), JSON.stringify(patch)]);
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
    return rows[0]?.data || null;
  },
  async remove(collection, id) {
    const { rows } = await query(`DELETE FROM ${tableName(collection)} WHERE id = $1 RETURNING data`, [String(id)]);
    return rows[0]?.data || null;
  },
};
