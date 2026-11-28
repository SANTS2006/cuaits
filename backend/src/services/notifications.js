import { holdStream } from '../lib/streams.js';
/** Stored notifications with live delivery over Server-Sent Events and optional email. */
import { Router } from 'express';
import { store } from '../store.js';
import { handle } from '../lib/validation.js';
import { readSession } from '../lib/session.js';
import { appUrl, sendEmail } from '../lib/mailer.js';
import { z } from 'zod';
import { validate } from '../lib/validation.js';
import { endpointHash, isPushEndpoint, pushNotification, vapidKeys } from './push.js';

const clients = new Set();
const push = (match, event) => {
  for (const client of clients) if (match(client)) client.res.write(`data: ${JSON.stringify(event)}\n\n`);
};

const isFor = (item, session) => !item.exclude?.includes(session.account._id) && (session.type === 'admin'
  // Executives also receive what is sent to their own membership record.
  ? item.audience === 'admins' || (item.audience === 'selected' && Boolean(session.account.memberId) && item.recipients?.includes(session.account.memberId))
  : item.audience === 'students' || (item.audience === 'selected' && item.recipients?.includes(session.account._id)));

/**
 * audience: 'admins' | 'students' (every student) | 'selected' (with recipient student ids).
 * A failure here is logged and never breaks the action that triggered it.
 */
export async function notify({ audience, recipients = [], exclude = [], type, title, body = '', href = '', refId = '', email = false }) {
  try {
    const item = await store.insert('notifications', { audience, recipients, exclude, type, title, body: String(body).slice(0, 2000), href, refId, readBy: [] });
    push((c) => isFor(item, c.session), { id: item._id, type, title });
    if (process.env.NODE_ENV !== 'test') pushNotification(item, isFor).catch((error) => console.error('Phone notifications failed:', error.message));
    if (email) {
      emailAudience(item).catch((error) => console.error('Notification emails failed:', error.message));
    }
    return item;
  } catch (error) {
    console.error('Notification failed:', error.message);
    return null;
  }
}

async function emailAudience(item) {
  const accounts = item.audience === 'admins'
    ? await store.all('admins')
    : (await store.all('students')).filter((s) => item.audience === 'students' || item.recipients.includes(s._id));
  // Sent in small batches to stay inside the provider's rate limits.
  for (let index = 0; index < accounts.length; index += 5) {
    await Promise.allSettled(accounts.slice(index, index + 5).map((account) => sendEmail({
      to: account.email,
      subject: item.title,
      paragraphs: [item.body.slice(0, 600)],
      button: { label: 'Open CUAITS', url: `${appUrl()}${item.href || '/'}` },
    })));
  }
}

const view = (item, id) => ({
  id: item._id, type: item.type, title: item.title, body: item.body, href: item.href,
  createdAt: item.createdAt, read: (item.readBy || []).includes(id),
});

export default function notificationRoutes() {
  const router = Router();
  router.use(handle(async (req, res, next) => {
    req.session = await readSession(req);
    if (!req.session) return res.status(401).json({ message: 'Authentication required.' });
    next();
  }));
  // Only the newest few hundred are read, however long the history grows.
  const mine = async (session) => (await store.page('notifications', { limit: 500 }))
    .filter((item) => isFor(item, session) && item.createdAt >= (session.account.createdAt || ''))
    .reverse();

  router.get('/', handle(async (req, res) => {
    const items = (await mine(req.session)).map((item) => view(item, req.session.account._id));
    res.json({ data: items.slice(0, 100), unread: items.filter((item) => !item.read).length });
  }));

  router.get('/stream', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': connected\n\n');
    holdStream(`notify:${req.session.account._id}`, res);
    const client = { res, session: req.session };
    clients.add(client);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
    // Streams are reopened periodically so expired or revoked sessions are re-checked.
    const lifetime = setTimeout(() => res.end(), 10 * 60 * 1000);
    res.on('close', () => { clearInterval(heartbeat); clearTimeout(lifetime); clients.delete(client); });
  });

  const markRead = async (item, id) => ((item.readBy || []).includes(id) ? item : store.addToSet('notifications', item._id, 'readBy', id));

  router.get('/push/key', handle(async (req, res) => res.json({ publicKey: (await vapidKeys()).publicKey })));
  router.post('/push/subscribe', validate(z.object({
    endpoint: z.string().max(1000).refine(isPushEndpoint, 'This browser’s notification service is not supported.'),
    keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  })), handle(async (req, res) => {
    const { endpoint, keys } = req.body;
    const { account, type } = req.session;
    const hash = endpointHash(endpoint);
    const values = { endpoint, endpointHash: hash, keys, accountId: account._id, accountType: type, tokenVersion: account.tokenVersion || 0 };
    // A device belongs to whoever is signed in on it now.
    const existing = (await store.where('pushSubscriptions', 'endpointHash', hash))[0];
    if (existing) await store.update('pushSubscriptions', existing._id, values);
    else {
      const owned = await store.where('pushSubscriptions', 'accountId', account._id);
      for (const old of owned.slice(0, Math.max(0, owned.length - 9))) await store.remove('pushSubscriptions', old._id);
      await store.insert('pushSubscriptions', values);
    }
    res.status(201).json({ ok: true });
  }));
  router.post('/push/unsubscribe', validate(z.object({ endpoint: z.string().max(1000) })), handle(async (req, res) => {
    for (const sub of await store.where('pushSubscriptions', 'endpointHash', endpointHash(req.body.endpoint))) {
      if (sub.accountId === req.session.account._id) await store.remove('pushSubscriptions', sub._id);
    }
    res.status(204).end();
  }));

  router.post('/read-all', handle(async (req, res) => {
    for (const item of await mine(req.session)) await markRead(item, req.session.account._id);
    res.json({ unread: 0 });
  }));

  router.get('/:id', handle(async (req, res) => {
    const item = await store.get('notifications', req.params.id);
    if (!item || !isFor(item, req.session)) return res.status(404).json({ message: 'Notification not found.' });
    const read = await markRead(item, req.session.account._id);
    res.json({ data: view(read, req.session.account._id) });
  }));

  return router;
}
