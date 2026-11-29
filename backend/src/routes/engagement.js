/**
 * Likes, comments (with replies at any depth) and shares on blog articles.
 * Readers see counts, comments and commenters' names. Only executives see who liked and shared,
 * and anyone's email or student ID.
 */
import { Router } from 'express';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, readSession } from '../lib/session.js';
import { needsProfile } from '../lib/members.js';
import { memberRecordFor } from '../lib/memberRecord.js';
import { perPerson } from '../lib/limits.js';
import { handle, text, validate } from '../lib/validation.js';
import { notify } from '../services/notifications.js';

export const SHARE_METHODS = ['copy', 'whatsapp', 'facebook', 'x', 'email', 'device'];
const COLLECTIONS = ['articleLikes', 'articleComments', 'articleShares'];
const notFound = (res, message = 'Not found.') => res.status(404).json({ message });
const oldest = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
const of = async (collection, articleId) => (await store.all(collection)).filter((r) => r.articleId === articleId).sort(oldest);

const who = ({ type, account }) => ({
  userId: account._id, userType: type, name: account.fullName || account.name || 'CUAITS member',
  email: account.email || '', studentId: account.studentId || '',
});

/** Totals for each article, for the executives' list. */
export async function engagementCounts() {
  const [likes, comments, shares] = await Promise.all(COLLECTIONS.map((name) => store.all(name)));
  const totals = {};
  const add = (rows, key) => rows.forEach((r) => {
    totals[r.articleId] = totals[r.articleId] || { likes: 0, comments: 0, shares: 0 };
    totals[r.articleId][key] += 1;
  });
  add(likes, 'likes');
  add(comments.filter((c) => !c.deleted), 'comments');
  add(shares, 'shares');
  return totals;
}

export async function removeEngagement(articleId) {
  for (const name of COLLECTIONS) {
    for (const record of await of(name, articleId)) await store.remove(name, record._id);
  }
}

/** What a reader may see. A removed comment stays as an empty place only while replies hang from it. */
function readerComments(all, session) {
  const children = new Map();
  for (const c of all) children.set(c.parentId, [...(children.get(c.parentId) || []), c]);
  const alive = (c) => !c.deleted || (children.get(c._id) || []).some(alive);
  return all.filter(alive).map((c) => {
    const mine = Boolean(session) && c.userId === session.account._id;
    return {
      id: c._id, parentId: c.parentId, createdAt: c.createdAt, deleted: Boolean(c.deleted),
      name: c.deleted ? '' : c.name, executive: !c.deleted && c.userType === 'admin', text: c.deleted ? '' : c.text,
      mine, canRemove: !c.deleted && (mine || session?.type === 'admin'),
    };
  });
}

export default function engagementRoutes() {
  const router = Router();

  const article = async (req, res) => {
    const found = await store.get('blogs', req.params.id);
    if (found?.status === 'published') return found;
    notFound(res, 'This article was not found.');
    return null;
  };
  const signedIn = handle(async (req, res, next) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Sign in to like or comment.' });
    if (session.type === 'student' && needsProfile(session.account)) return res.status(403).json({ message: 'Complete your profile first.' });
    req.reader = session;
    return next();
  });

  router.get('/blogs/:id/engagement', handle(async (req, res) => {
    const found = await article(req, res);
    if (!found) return;
    const session = await readSession(req);
    const [likes, comments, shares] = await Promise.all(COLLECTIONS.map((name) => of(name, found._id)));
    res.json({
      data: {
        likes: likes.length,
        liked: Boolean(session) && likes.some((l) => l.userId === session.account._id),
        shares: shares.length,
        commentCount: comments.filter((c) => !c.deleted).length,
        comments: readerComments(comments, session),
      },
    });
  }));

  // The wanted state is sent, not "toggle", so a repeated request cannot undo itself.
  router.put('/blogs/:id/like', perPerson(120, 'Too many likes. Try again later.'), signedIn, validate(z.object({ liked: z.boolean() })), handle(async (req, res) => {
    const found = await article(req, res);
    if (!found) return;
    const key = `${found._id}:${req.reader.account._id}`;
    const mine = (await store.where('articleLikes', 'key', key))[0];
    if (req.body.liked && !mine) {
      await store.insert('articleLikes', { key, articleId: found._id, ...who(req.reader) })
        .catch((error) => { if (error.status !== 409) throw error; });
    } else if (!req.body.liked && mine) await store.remove('articleLikes', mine._id);
    res.json({ data: { liked: req.body.liked, likes: (await of('articleLikes', found._id)).length } });
  }));

  router.post('/blogs/:id/comments', perPerson(30, 'You are commenting very quickly. Try again in a few minutes.'), signedIn,
    validate(z.object({ text: text(2000), parentId: z.string().max(80).optional() })), handle(async (req, res) => {
      const found = await article(req, res);
      if (!found) return;
      let parent = null;
      if (req.body.parentId) {
        parent = await store.get('articleComments', req.body.parentId);
        if (!parent || parent.articleId !== found._id || parent.deleted) return notFound(res, 'The comment you are replying to was removed.');
      }
      const { type, account } = req.reader;
      // Executives receive personal notices through their membership record.
      const notifyId = type === 'admin' ? account.memberId || (await memberRecordFor(account))._id : account._id;
      const saved = await store.insert('articleComments', {
        articleId: found._id, parentId: parent?._id || '', text: req.body.text, notifyId, deleted: false, ...who(req.reader),
      });
      const notice = { type: 'blog', body: `${saved.name}: ${saved.text}`.slice(0, 300), href: `/blog/${found._id}`, refId: found._id };
      if (parent && parent.userId !== account._id) {
        await notify({ ...notice, audience: 'selected', recipients: [parent.notifyId], title: `New reply on “${found.title}”` });
      }
      await notify({ ...notice, audience: 'admins', exclude: [account._id], title: `New ${parent ? 'reply' : 'comment'} on “${found.title}”`, href: '/admin/blog' });
      return res.status(201).json({ data: { id: saved._id } });
    }));

  router.delete('/blogs/:id/comments/:commentId', signedIn, handle(async (req, res) => {
    const comment = await store.get('articleComments', req.params.commentId);
    if (!comment || comment.articleId !== req.params.id || comment.deleted) return notFound(res);
    const { type, account } = req.reader;
    if (type !== 'admin' && comment.userId !== account._id) return res.status(403).json({ message: 'You can only remove your own comments.' });
    // Kept for the executives' record; readers no longer see the words or the name.
    await store.update('articleComments', comment._id, { deleted: true, deletedBy: account.fullName || account.name || '', deletedAt: new Date().toISOString() });
    return res.status(204).end();
  }));

  // Anyone may share. A signed-in reader is named; a visitor is counted without personal details.
  router.post('/blogs/:id/shares', perPerson(60, 'Too many shares. Try again later.'), validate(z.object({ method: z.enum(SHARE_METHODS) })), handle(async (req, res) => {
    const found = await article(req, res);
    if (!found) return;
    const session = await readSession(req);
    const person = session ? who(session) : { userId: '', userType: 'guest', name: '', email: '', studentId: '' };
    await store.insert('articleShares', { articleId: found._id, method: req.body.method, ...person });
    res.status(201).json({ data: { shares: (await of('articleShares', found._id)).length } });
  }));

  router.get('/blogs/:id/engagement/people', auth, handle(async (req, res) => {
    const found = await store.get('blogs', req.params.id);
    if (!found) return notFound(res);
    const [likes, comments, shares] = await Promise.all(COLLECTIONS.map((name) => of(name, found._id)));
    const byId = new Map(comments.map((c) => [c._id, c]));
    const person = (r) => ({ id: r._id, name: r.name, email: r.email, studentId: r.studentId, userType: r.userType, at: r.createdAt });
    res.json({
      data: {
        title: found.title,
        likes: likes.map(person).reverse(),
        comments: comments.map((c) => ({
          ...person(c), text: c.text, replyTo: byId.get(c.parentId)?.name || '', deleted: Boolean(c.deleted), deletedBy: c.deletedBy || '',
        })).reverse(),
        shares: shares.map((s) => ({ ...person(s), method: s.method })).reverse(),
      },
    });
  }));

  return router;
}
