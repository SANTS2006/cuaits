/**
 * Idempotency. The web app sends an Idempotency-Key with each submission. A repeat of the same one
 * (a double click, or a retry after a dropped connection) gets the first answer back instead of making
 * a second payment, donation, order, upload or quiz.
 */
import { createHash } from 'node:crypto';
import { store } from '../store.js';
import { tokenOwner } from './limits.js';

const KEY = /^[A-Za-z0-9-]{16,80}$/;
const STUCK_AFTER = 5 * 60 * 1000;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const inProgress = (res) => {
  res.set('Retry-After', '3');
  return res.status(409).json({ code: 'in-progress', message: 'This is already being processed. Wait a moment.' });
};

export async function idempotency(req, res, next) {
  const given = req.get('Idempotency-Key');
  // Sign-in replies carry session tokens, so they are never stored. Anonymous complaints leave no record.
  if (req.method !== 'POST' || !given || /^\/v1\/(auth|webhooks)\b/.test(req.path) || req.body?.anonymous) return next();
  if (!KEY.test(given)) return res.status(400).json({ message: 'The request key is not valid.' });
  try {
    // The stored value is a hash that includes the random key, so it cannot be traced back to a person.
    const key = sha256(`${tokenOwner(req) || req.ip}|${req.path}|${given}`);
    const print = req.is('application/json') ? sha256(JSON.stringify(req.body || {})) : '';
    let record;
    for (let tries = 0; !record && tries < 2; tries += 1) {
      try { record = await store.insert('idempotency', { key, print, done: false }); }
      catch (error) {
        if (error.status !== 409) throw error;
        const [first] = await store.where('idempotency', 'key', key);
        if (!first) continue;
        if (first.print !== print) return res.status(422).json({ message: 'This request key was already used for something else.' });
        if (first.done) return res.status(first.status).set('Idempotent-Replayed', 'true').json(first.body);
        if (Date.now() - new Date(first.createdAt) < STUCK_AFTER) return inProgress(res);
        await store.remove('idempotency', first._id);
      }
    }
    if (!record) return inProgress(res);

    // Saved when the reply is written, even if the person's connection has already dropped.
    const send = res.json.bind(res);
    let settled = false;
    res.json = (body) => {
      if (!settled) {
        settled = true;
        // Only successes are remembered; after a failure the same submission may be tried again.
        const saved = res.statusCode < 300
          ? store.update('idempotency', record._id, { done: true, status: res.statusCode, body })
          : store.remove('idempotency', record._id);
        saved.catch((error) => console.error('Request key was not saved:', error.message));
      }
      return send(body);
    };
    return next();
  } catch (error) { return next(error); }
}
