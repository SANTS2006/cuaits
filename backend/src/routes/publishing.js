/** Blog articles and the website builder. Both are made of the same validated content blocks. */
import { Router } from 'express';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, peekAdmin } from '../lib/session.js';
import { handle, text, validate } from '../lib/validation.js';
import { receiveFile, saveFile } from '../services/storage.js';
import { notify } from '../services/notifications.js';
import { engagementCounts, removeEngagement } from './engagement.js';

export const PAGES = ['home', 'about', 'leadership', 'announcements', 'events', 'blog', 'shop', 'donate', 'contact', 'complaint-box', 'terms', 'privacy'];

/* Only uploaded files, https addresses and pages of this site are accepted. Never javascript: or data: links. */
const media = z.string().trim().max(500).regex(/^$|^\/uploads\/content\/[\w-]+\.\w+$|^https:\/\/\S+$/, 'Upload the file or use a link that starts with https://');
const link = z.string().trim().max(500).regex(/^$|^https:\/\/\S+$|^\/(?!\/)\S*$|^mailto:\S+$|^tel:[+0-9 -]+$/, 'Links must start with https:// or /');
const line = (max = 200) => z.string().trim().max(max).default('');
const long = z.string().max(20000).default('');
const id = z.string().regex(/^[\w-]{1,40}$/);
const item = z.object({ title: line(), text: long, image: media.default(''), caption: line(300), linkLabel: line(60), linkUrl: link.default(''), value: line(40), label: line(80) });

export const BLOCK_TYPES = ['heading', 'paragraph', 'quote', 'list', 'image', 'gallery', 'video', 'link', 'cards', 'accordion', 'carousel', 'stats', 'banner', 'split'];
const block = z.object({
  id, type: z.enum(BLOCK_TYPES), title: line(), text: long, author: line(120), caption: line(300), image: media.default(''), url: line(500),
  buttonLabel: line(60), buttonUrl: link.default(''),
  layout: z.enum(['full', 'center', 'left', 'right']).default('full'), columns: z.coerce.number().int().min(1).max(4).default(3),
  level: z.coerce.number().int().min(2).max(3).default(2), autoplay: z.boolean().default(true),
  items: z.array(item).max(40).default([]),
}).superRefine((b, ctx) => {
  const bad = (b.type === 'video' && b.url && !media.safeParse(b.url).success) || (b.type === 'link' && b.url && !link.safeParse(b.url).success);
  if (bad) ctx.addIssue({ code: 'custom', message: 'Check the link in one of your blocks.', path: ['url'] });
});
const blocks = z.array(block).max(80);

const articleShape = z.object({
  title: text(200), excerpt: z.string().trim().max(400).default(''), cover: media.default(''), author: z.string().trim().max(120).default(''),
  status: z.enum(['draft', 'published']), blocks,
});
const pageShape = z.object({
  hero: z.object({ title: line(), subtitle: line(400), image: media.default('') }),
  sections: z.array(z.object({
    id, position: z.enum(['top', 'bottom']), hidden: z.boolean().default(false),
    background: z.enum(['plain', 'muted', 'brand']).default('plain'), animation: z.enum(['fade', 'rise', 'zoom', 'none']).default('rise'), blocks,
  })).max(40),
});

const published = (a) => a.status === 'published';
const summary = ({ blocks: _blocks, ...article }) => article;
const newest = (a, b) => new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt);
const notFound = (res) => res.status(404).json({ message: 'Not found.' });

export default function publishingRoutes() {
  const router = Router();

  router.post('/content-media', auth, receiveFile('file', { kinds: ['image', 'video'], maxMb: 40 }), handle(async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Choose a picture or video.' });
    return res.status(201).json({ path: await saveFile('content', req.file.buffer, req.fileType), kind: req.fileType.kind });
  }));

  router.get('/blogs', handle(async (req, res) => {
    const admin = await peekAdmin(req);
    const data = (await store.all('blogs')).filter((a) => admin || published(a)).sort(newest).map(summary);
    // Totals only: who liked and shared is never part of this list.
    const totals = await engagementCounts();
    return res.json({ data: data.map((a) => ({ ...a, engagement: totals[a._id] || { likes: 0, comments: 0, shares: 0 } })) });
  }));
  router.get('/blogs/:id', handle(async (req, res) => {
    const article = await store.get('blogs', req.params.id);
    if (!article || (!published(article) && !(await peekAdmin(req)))) return notFound(res);
    return res.json({ data: article });
  }));
  const announce = (a, actor) => Promise.all(['students', 'admins'].map((audience) => notify({
    audience, exclude: [actor], type: 'blog', title: `New article: ${a.title}`, body: a.excerpt || 'Read it on the CUAITS blog.', href: `/blog/${a._id}`, refId: a._id,
  })));
  router.post('/blogs', auth, validate(articleShape), handle(async (req, res) => {
    const data = await store.insert('blogs', {
      ...req.body, author: req.body.author || req.admin.name, publishedAt: published(req.body) ? new Date().toISOString() : '', createdBy: req.admin._id,
    });
    if (published(data)) await announce(data, req.admin._id);
    res.status(201).json({ data });
  }));
  router.put('/blogs/:id', auth, validate(articleShape), handle(async (req, res) => {
    const before = await store.get('blogs', req.params.id);
    if (!before) return notFound(res);
    const first = published(req.body) && !before.publishedAt;
    const data = await store.update('blogs', before._id, { ...req.body, ...(first ? { publishedAt: new Date().toISOString() } : {}) });
    if (first) await announce(data, req.admin._id);
    return res.json({ data });
  }));
  router.delete('/blogs/:id', auth, handle(async (req, res) => {
    if (!(await store.remove('blogs', req.params.id))) return notFound(res);
    await removeEngagement(req.params.id);
    return res.status(204).end();
  }));

  router.get('/page-content', handle(async (req, res) => {
    const admin = await peekAdmin(req);
    const data = {};
    for (const record of await store.all('pageContent')) {
      data[record.page] = { hero: record.hero, sections: admin ? record.sections : record.sections.filter((s) => !s.hidden) };
    }
    res.json({ data });
  }));
  router.put('/page-content/:page', auth, validate(pageShape), handle(async (req, res) => {
    const { page } = req.params;
    if (!PAGES.includes(page)) return notFound(res);
    const saved = await store.find('pageContent', (r) => r.page === page);
    const data = saved ? await store.update('pageContent', saved._id, req.body) : await store.insert('pageContent', { page, ...req.body });
    await notify({ audience: 'admins', exclude: [req.admin._id], type: 'content', title: 'Website page updated', body: `${req.admin.name} updated the ${page} page.`, href: '/admin/page-builder', refId: data._id });
    return res.json({ data });
  }));

  return router;
}
