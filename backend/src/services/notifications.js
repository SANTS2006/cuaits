/** Stored notifications with live delivery over Server-Sent Events and optional email. */
import { Router } from 'express';
import { store } from '../store.js';
import { handle } from '../lib/validation.js';
import { readSession } from '../lib/session.js';
import { appUrl, sendEmail } from '../lib/mailer.js';

const clients = new Set();
const push = (match, event) => {
  for (const client of clients) if (match(client)) client.res.write(`data: ${JSON.stringify(event)}\n\n`);
};

const isFor = (item, session) => (session.type === 'admin'
  // Executives also receive what is sent to their own membership record.
  ? item.audience === 'admins' || (item.audience === 'selected' && Boolean(session.account.memberId) && item.recipients?.includes(session.account.memberId))
  : item.audience === 'students' || (item.audience === 'selected' && item.recipients?.includes(session.account._id)));

/**
 * audience: 'admins' | 'students' (every student) | 'selected' (with recipient student ids).
 * A failure here is logged and never breaks the action that triggered it.
 */
export async function notify({ audience, recipients = [], type, title, body = '', href = '', refId = '', email = false }) {
  try {
    const item = await store.insert('notifications', { audience, recipients, type, title, body: String(body).slice(0, 2000), href, refId, readBy: [] });
    push((c) => isFor(item, c.session), { id: item._id, type, title });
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
  const mine = async (session) => (await store.all('notifications'))
    .filter((item) => isFor(item, session) && item.createdAt >= (session.account.createdAt || ''))
    .reverse();

  router.get('/', handle(async (req, res) => {
    const items = (await mine(req.session)).map((item) => view(item, req.session.account._id));
    res.json({ data: items.slice(0, 100), unread: items.filter((item) => !item.read).length });
  }));

  router.get('/stream', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': connected\n\n');
    const client = { res, session: req.session };
    clients.add(client);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
    // Streams are reopened periodically so expired or revoked sessions are re-checked.
    const lifetime = setTimeout(() => res.end(), 10 * 60 * 1000);
    req.on('close', () => { clearInterval(heartbeat); clearTimeout(lifetime); clients.delete(client); });
  });

  const markRead = async (item, id) => ((item.readBy || []).includes(id)
    ? item
    : store.update('notifications', item._id, { readBy: [...(item.readBy || []), id] }));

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
