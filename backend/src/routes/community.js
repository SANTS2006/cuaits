/**
 * Members' community with end-to-end encryption.
 *
 * Messages and attachments are encrypted in the browser with a shared room key. The server only ever
 * stores ciphertext. The room key is given to each member encrypted for that member's own key pair
 * (ECDH P-256 + AES-GCM) by someone who already holds it, so the server cannot read it. A member's
 * private key is stored only in a form locked with their community passcode, which is never sent.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { store } from '../store.js';
import { activeMember, isActiveMember } from '../lib/session.js';
import { handle, validate } from '../lib/validation.js';
import { readStoredFile, removeFile, saveFile, uploadBudget } from '../services/storage.js';
import { holdStream } from '../lib/streams.js';
import { notify } from '../services/notifications.js';
import { profilePicture } from '../lib/members.js';

const MAX_FILE_MB = 15;
const clients = new Set();
const PAGE = 40;
/** Tells open chats what changed: "message", "deleted:<id>" or "keys". No content is ever sent this way. */
const broadcast = (event = 'keys') => { for (const res of clients) res.write(`data: ${event}\n\n`); };

const base64 = (max) => z.string().min(1).max(max).regex(/^[A-Za-z0-9+/=]+$/);
const publicKeyShape = z.string().max(600).refine((value) => {
  try { const k = JSON.parse(value); return k.kty === 'EC' && k.crv === 'P-256' && Boolean(k.x && k.y) && !k.d; } catch { return false; }
}, 'Invalid key.');
const wrappedShape = z.object({ iv: base64(40), data: base64(200), wrapperPublicKey: publicKeyShape });
const keysShape = z.object({ publicKey: publicKeyShape, backup: z.object({ salt: base64(60), iv: base64(40), data: base64(1000) }) });

const uploadOne = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_MB * 1024 * 1024 + 64, files: 1, fields: 2 } }).single('file');

const limit = (windowMs, max, message) => rateLimit({ windowMs, max, keyGenerator: (req) => req.account._id, standardHeaders: true, legacyHeaders: false, message: { message } });

let lastNotice = 0;
let noticeIds = [];

export default function communityRoutes() {
  const router = Router();
  router.use('/community', activeMember);
  const postLimit = limit(60 * 1000, 30, 'You are sending messages too quickly. Wait a moment.');
  const fileLimit = limit(15 * 60 * 1000, 30, 'Too many uploads. Try again later.');
  const keyLimit = limit(15 * 60 * 1000, 200, 'Too many requests. Try again shortly.');

  const keyOf = async (userId) => (await store.where('communityKeys', 'userId', userId))[0];
  const room = async () => (await store.all('communityRoom'))[0] || null;
  const isBanned = async (userId) => (await store.where('communityBans', 'userId', userId)).length > 0;
  const notBanned = handle(async (req, res, next) => ((await isBanned(req.account._id))
    ? res.status(403).json({ message: 'An executive has paused your community access.' }) : next()));
  const displayName = (account) => account.fullName || account.name || 'Member';
  const picture = (req) => (req.accountType === 'admin' ? req.account.photo || '' : profilePicture(req.account));

  /** Every account that may currently take part. */
  const eligible = async () => {
    const admins = await store.all('admins');
    const students = (await store.all('students')).filter(isActiveMember);
    return new Set([...admins.map((a) => a._id), ...students.map((s) => s._id)]);
  };

  const announceMessage = async (req) => {
    if (Date.now() - lastNotice < 2 * 60 * 1000) return;
    lastNotice = Date.now();
    const previous = noticeIds;
    noticeIds = [];
    for (const old of previous) await store.remove('notifications', old);
    const allowed = await eligible();
    const banned = new Set((await store.all('communityBans')).map((b) => b.userId));
    const admins = new Set((await store.all('admins')).map((a) => a._id));
    const members = [...allowed].filter((userId) => !admins.has(userId) && !banned.has(userId));
    // The words are encrypted, so the notice only says who wrote.
    const common = { type: 'community', title: 'New community message', body: `${displayName(req.account)} wrote in the CUAITS community.`, exclude: [req.account._id] };
    const items = await Promise.all([
      notify({ ...common, audience: 'selected', recipients: members, href: '/dashboard/community' }),
      notify({ ...common, audience: 'admins', href: '/admin/community' }),
    ]);
    noticeIds = items.filter(Boolean).map((item) => item._id);
  };

  router.get('/community/state', notBanned, handle(async (req, res) => {
    const mine = await keyOf(req.account._id);
    const keys = await store.all('communityKeys');
    const allowed = await eligible();
    // Only people who already hold the room key are asked to share it with others.
    const pending = mine?.wrappedKey ? keys.filter((k) => !k.wrappedKey && allowed.has(k.userId)).map((k) => ({ userId: k.userId, name: k.name, publicKey: k.publicKey })) : [];
    res.json({
      me: { id: req.account._id, name: displayName(req.account), isExecutive: req.accountType === 'admin' },
      keys: mine ? { publicKey: mine.publicKey, backup: mine.backup, wrappedKey: mine.wrappedKey || null } : null,
      roomExists: Boolean(await room()),
      // True when nobody else can share the key, so a new one has to be started.
      canRestart: !keys.some((k) => k.userId !== req.account._id && k.wrappedKey && allowed.has(k.userId)),
      pending,
      banned: req.accountType === 'admin' ? await store.all('communityBans') : [],
    });
  }));

  router.put('/community/keys', keyLimit, notBanned, validate(keysShape), handle(async (req, res) => {
    const mine = await keyOf(req.account._id);
    const values = { userId: req.account._id, name: displayName(req.account), publicKey: req.body.publicKey, backup: req.body.backup, wrappedKey: null };
    if (mine) await store.update('communityKeys', mine._id, values);
    else await store.insert('communityKeys', values);
    broadcast();
    res.json({ ok: true });
  }));

  /** Starts the room key. Allowed when there is none, or when nobody else is able to share the old one. */
  router.post('/community/room', keyLimit, notBanned, validate(wrappedShape), handle(async (req, res) => {
    const mine = await keyOf(req.account._id);
    if (!mine) return res.status(400).json({ message: 'Set up your community passcode first.' });
    const existing = await room();
    if (existing) {
      const allowed = await eligible();
      const holders = (await store.all('communityKeys')).filter((k) => k.userId !== mine.userId && k.wrappedKey && allowed.has(k.userId));
      if (holders.length) return res.status(409).json({ message: 'Another member needs to share the key with you.' });
      await store.update('communityRoom', existing._id, { version: (existing.version || 1) + 1 });
      for (const k of await store.all('communityKeys')) if (k.wrappedKey) await store.update('communityKeys', k._id, { wrappedKey: null });
    } else {
      try { await store.insert('communityRoom', { name: 'main', version: 1 }); }
      catch (error) { if (error.status === 409) return res.status(409).json({ message: 'The community was just started. Refresh the page.' }); throw error; }
    }
    await store.update('communityKeys', mine._id, { wrappedKey: req.body });
    broadcast();
    return res.status(201).json({ ok: true });
  }));

  router.post('/community/keys/:userId/grant', keyLimit, notBanned, validate(wrappedShape), handle(async (req, res) => {
    const mine = await keyOf(req.account._id);
    if (!mine?.wrappedKey || req.body.wrapperPublicKey !== mine.publicKey) return res.status(403).json({ message: 'You cannot share the key.' });
    const target = await keyOf(req.params.userId);
    if (!target || !(await eligible()).has(target.userId)) return res.status(404).json({ message: 'Member not found.' });
    // An existing key is never overwritten by someone else.
    if (!target.wrappedKey) { await store.update('communityKeys', target._id, { wrappedKey: req.body }); broadcast(); }
    return res.json({ ok: true });
  }));

  router.get('/community/messages', notBanned, handle(async (req, res) => {
    const stamp = (value) => (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(String(value || '')) ? String(value) : '');
    const before = stamp(req.query.before);
    const after = stamp(req.query.after);
    // One extra row shows whether there is anything further, without counting the whole table.
    const rows = await store.page('communityMessages', { before, after, limit: PAGE + 1 });
    const more = rows.length > PAGE;
    const page = !more ? rows : after ? rows.slice(0, PAGE) : rows.slice(1);
    res.json({ data: page.map(({ reports, ...m }) => ({ ...m, ...(req.accountType === 'admin' ? { reportCount: reports?.length || 0 } : {}) })), more });
  }));

  router.post('/community/messages', postLimit, notBanned, validate(z.object({ iv: base64(40), ciphertext: base64(30000), fileId: z.string().max(80).optional() })), handle(async (req, res) => {
    if (!(await keyOf(req.account._id))?.wrappedKey) return res.status(403).json({ message: 'You do not have the community key yet.' });
    const { iv, ciphertext, fileId } = req.body;
    if (fileId) {
      const file = await store.get('communityFiles', fileId);
      if (!file || file.userId !== req.account._id) return res.status(400).json({ message: 'Upload the attachment again.' });
    }
    const data = await store.insert('communityMessages', {
      userId: req.account._id, name: displayName(req.account), role: req.accountType === 'admin' ? 'Executive' : 'Member', photo: picture(req),
      iv, ciphertext, fileId: fileId || '', roomVersion: (await room())?.version || 1,
    });
    broadcast('message');
    announceMessage(req).catch((error) => console.error('Community notification failed:', error.message));
    return res.status(201).json({ data });
  }));

  // Attachments arrive already encrypted, so they are stored as unreadable bytes.
  router.post('/community/files', fileLimit, notBanned, uploadBudget, (req, res, next) => uploadOne(req, res, (error) => (error
    ? res.status(400).json({ message: `Attachments must be ${MAX_FILE_MB} MB or smaller.` }) : next())), handle(async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Nothing to upload.' });
    const path = await saveFile('private', req.file.buffer, { ext: '.bin', mime: 'application/octet-stream' });
    const file = await store.insert('communityFiles', { userId: req.account._id, path, size: req.file.size });
    res.status(201).json({ id: file._id });
  }));
  router.get('/community/files/:id', notBanned, handle(async (req, res) => {
    const file = await store.get('communityFiles', req.params.id);
    if (!file) return res.status(404).json({ message: 'Not found.' });
    const contents = await readStoredFile(file.path);
    res.set({ 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    return res.send(contents);
  }));

  router.delete('/community/messages/:id', notBanned, handle(async (req, res) => {
    const message = await store.get('communityMessages', req.params.id);
    if (!message) return res.status(404).json({ message: 'Not found.' });
    if (message.userId !== req.account._id && req.accountType !== 'admin') return res.status(403).json({ message: 'You can only delete your own messages.' });
    await store.remove('communityMessages', message._id);
    const file = message.fileId ? await store.remove('communityFiles', message.fileId) : null;
    if (file) await removeFile(file.path).catch(() => {});
    broadcast(`deleted:${message._id}`);
    return res.status(204).end();
  }));

  router.post('/community/messages/:id/report', postLimit, notBanned, handle(async (req, res) => {
    const message = await store.get('communityMessages', req.params.id);
    if (!message) return res.status(404).json({ message: 'Not found.' });
    if (!message.reports?.includes(req.account._id)) {
      await store.addToSet('communityMessages', message._id, 'reports', req.account._id);
      await notify({ audience: 'admins', type: 'complaint', title: 'Community message reported', body: `A message from ${message.name} was reported. Open the community to review it.`, href: '/admin/community', refId: message._id });
    }
    res.json({ ok: true });
  }));

  const executivesOnly = (req, res, next) => (req.accountType === 'admin' ? next() : res.status(403).json({ message: 'Executives only.' }));
  router.post('/community/bans/:userId', executivesOnly, handle(async (req, res) => {
    if (await store.find('admins', (a) => a._id === req.params.userId)) return res.status(400).json({ message: 'Executives cannot be paused.' });
    const key = await keyOf(req.params.userId);
    if (!(await isBanned(req.params.userId))) await store.insert('communityBans', { userId: req.params.userId, name: key?.name || 'Member', by: displayName(req.account) });
    broadcast();
    res.status(201).json({ ok: true });
  }));
  router.delete('/community/bans/:userId', executivesOnly, handle(async (req, res) => {
    const ban = await store.find('communityBans', (b) => b.userId === req.params.userId);
    if (ban) await store.remove('communityBans', ban._id);
    res.status(204).end();
  }));

  // Live updates say only that something changed; the client then fetches through the checks above.
  router.get('/community/stream', notBanned, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': connected\n\n');
    holdStream(`community:${req.account._id}`, res);
    clients.add(res);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
    const lifetime = setTimeout(() => res.end(), 10 * 60 * 1000);
    res.on('close', () => { clearInterval(heartbeat); clearTimeout(lifetime); clients.delete(res); });
  });

  return router;
}
