import { findProgram, nameKey, tidyName } from '../services/definitions.js';
import { notify } from '../services/notifications.js';
import { DEPARTMENT, FACULTY } from '../lib/members.js';
/** Executive-only modules: verified students, contributions, records, forms and website content. */
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, readSession } from '../lib/session.js';
import { handle, isUniversityEmail, text, universityEmail, validate } from '../lib/validation.js';
import { detectType, readStoredFile, receiveFile, removeFile, saveFile } from '../services/storage.js';
import { splitEmails, textFromFile } from '../services/emailImport.js';
import { getForm, getSite, saveForm, saveSite, saveTemplate, DEFAULT_FORMS } from '../services/definitions.js';

const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
const notFound = (res) => res.status(404).json({ message: 'Not found.' });
const removeRoute = (collection) => handle(async (req, res) => ((await store.remove(collection, req.params.id)) ? res.status(204).end() : notFound(res)));

async function addVerified(source, addedBy, via) {
  const { valid, invalid } = splitEmails(source);
  const existing = new Set((await store.all('verifiedStudents')).map((item) => item.email));
  let added = 0;
  for (const email of valid) {
    if (existing.has(email)) continue;
    try { await store.insert('verifiedStudents', { email, addedBy, via }); added += 1; }
    catch (error) { if (error.status !== 409) throw error; }
  }
  return { added, duplicates: valid.length - added, rejected: invalid };
}

const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');

const formShape = z.object({
  title: text(160),
  price: z.coerce.number().min(0).max(100000),
  fields: z.array(z.object({
    id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/),
    label: text(120),
    type: z.enum(['text', 'textarea', 'email', 'phone', 'date', 'number', 'select', 'multiselect', 'photo', 'signature']),
    required: z.boolean(),
    enabled: z.boolean(),
    options: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  })).min(1).max(60).refine((fields) => new Set(fields.map((f) => f.id)).size === fields.length, 'Field names must be unique.')
    .refine((fields) => fields.filter((f) => f.type === 'signature').length <= 1, 'You can add one more signature field.'),
});

const templateImage = z.string().regex(/^\/uploads\/templates\/[\w-]+\.(jpg|png|webp)$/, 'Upload the picture again.');
const percent = z.number().min(0).max(100);
export const templateShape = z.object({
  pages: z.array(z.object({ image: templateImage, width: z.number().int().positive().max(20000), height: z.number().int().positive().max(20000) })).max(4),
  placements: z.array(z.object({
    id: z.string().regex(/^[\w-]{1,40}$/), field: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/), page: z.number().int().min(0).max(3),
    x: percent, y: percent, w: percent, h: percent, size: z.number().min(0.5).max(20),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/), bold: z.boolean(), align: z.enum(['left', 'center', 'right']), match: z.string().max(80),
  })).max(150),
});

const link = z.string().trim().max(500).regex(/^$|^https:\/\/\S+$/, 'Links must start with https://');
const siteShape = z.object({
  emails: z.array(z.string().trim().email().max(200)).max(6),
  phones: z.array(z.string().trim().regex(/^\+?[0-9\s-]{7,20}$/, 'Enter a valid phone number.')).max(6),
  address: z.string().trim().max(300),
  officeHours: z.string().trim().max(200),
  mapUrl: link,
  about: z.string().trim().max(1000),
  social: z.object({ facebook: link, instagram: link, x: link, linkedin: link, youtube: link, tiktok: link, whatsapp: link }),
});

const contributionShape = z.object({
  contributorName: text(160),
  contributorEmail: z.union([universityEmail, z.literal('')]).optional(),
  type: z.enum(['dues', 'donation', 'sponsorship', 'in-kind', 'fundraising', 'other']),
  amount: z.coerce.number().min(0).max(1e9),
  method: z.enum(['cash', 'mobile-money', 'bank', 'monime', 'in-kind', 'other']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.'),
  purpose: text(300),
  notes: z.string().trim().max(2000).optional(),
});

export default function adminModuleRoutes({ studentView }) {
  const router = Router();

  /* ---------- Verified and registered students ---------- */
  router.get('/verified-students', auth, handle(async (req, res) => {
    const registered = new Set((await store.all('students')).map((s) => s.email));
    const data = (await store.all('verifiedStudents')).sort(newest).map((item) => ({ ...item, registered: registered.has(item.email) }));
    res.json({ data });
  }));
  router.post('/verified-students', auth, validate(z.object({ emails: text(100000) })), handle(async (req, res) => {
    res.status(201).json(await addVerified(req.body.emails, req.admin.name, 'manual'));
  }));
  router.post('/verified-students/upload', auth, (req, res, next) => importUpload(req, res, (error) => (error ? res.status(400).json({ message: 'Upload a file of 5 MB or less.' }) : next())), handle(async (req, res) => {
    const file = req.file;
    const extension = String(file?.originalname || '').toLowerCase().split('.').pop();
    if (!file || !['pdf', 'docx', 'xlsx', 'csv', 'txt'].includes(extension)) return res.status(400).json({ message: 'Upload a PDF, Excel (.xlsx), Word (.docx), CSV or text file.' });
    let source;
    try { source = await textFromFile(file, detectType(file.buffer)); }
    catch { return res.status(400).json({ message: 'We could not read that file.' }); }
    const result = await addVerified(source, req.admin.name, 'upload');
    if (!result.added && !result.duplicates) return res.status(400).json({ message: 'No central.edu.sl email addresses were found in that file.', ...result });
    res.status(201).json(result);
  }));
  router.put('/verified-students/:id', auth, validate(z.object({ email: universityEmail })), handle(async (req, res) => {
    if (!isUniversityEmail(req.body.email)) return res.status(400).json({ message: 'Invalid email.' });
    const data = await store.update('verifiedStudents', req.params.id, req.body);
    return data ? res.json({ data }) : notFound(res);
  }));
  router.delete('/verified-students/:id', auth, removeRoute('verifiedStudents'));
  router.get('/registered-students', auth, handle(async (req, res) => {
    const admins = await store.all('admins');
    const roleName = (admin) => (!admin ? 'Student' : admin.role === 'super-admin' ? 'President' : 'Admin');
    const adminOf = new Map(admins.map((a) => [a.email, a]));
    const students = await store.all('students');
    const studentEmails = new Set(students.map((s) => s.email));
    const paidForm = new Set((await store.all('formFees')).filter((f) => (f.purpose || 'membership') === 'membership' && f.status === 'paid').map((f) => f.studentRef));
    const data = [
      ...students.map((s) => ({
        ...studentView(s), createdAt: s.createdAt, authProvider: s.authProvider || 'password', accountRole: roleName(adminOf.get(s.email)),
        formInvite: s.formInvite || null, formPaid: paidForm.has(s._id), emailVerifiedAt: s.emailVerifiedAt || null, termsAcceptedAt: s.termsAcceptedAt || null, customFields: s.customFields || {},
      })),
      // Executives without a separate student record are listed too.
      ...admins.filter((a) => !studentEmails.has(a.email)).map((a) => ({
        id: a._id, fullName: a.name, email: a.email, studentId: a.studentId || '', phone: a.phone || '', profileImage: a.photo || '',
        department: DEPARTMENT, faculty: FACULTY, membershipStatus: 'none', createdAt: a.createdAt, authProvider: a.authProvider || 'password',
        accountRole: roleName(a), executiveOnly: true, customFields: {},
      })),
    ].sort(newest);
    res.json({ data });
  }));

  /* ---------- Contributions ---------- */
  router.get('/contributions', auth, handle(async (req, res) => {
    const data = (await store.all('contributions')).sort((a, b) => b.date.localeCompare(a.date));
    const byType = {};
    for (const item of data) byType[item.type] = (byType[item.type] || 0) + Number(item.amount);
    res.json({ data, summary: { count: data.length, total: data.reduce((t, i) => t + Number(i.amount), 0), byType } });
  }));
  router.post('/contributions', auth, validate(contributionShape), handle(async (req, res) => {
    const data = await store.insert('contributions', { ...req.body, currency: 'SLE', recordedBy: req.admin.name });
    await notify({ audience: 'admins', exclude: [req.admin._id], type: 'payment', title: 'Contribution recorded', body: `${req.admin.name} recorded SLE ${Number(data.amount).toLocaleString('en-US')} from ${data.contributorName}.`, href: '/admin/contributions', refId: data._id });
    res.status(201).json({ data });
  }));
  router.put('/contributions/:id', auth, validate(contributionShape.partial()), handle(async (req, res) => {
    const data = await store.update('contributions', req.params.id, { ...req.body, updatedBy: req.admin.name });
    return data ? res.json({ data }) : notFound(res);
  }));
  router.delete('/contributions/:id', auth, removeRoute('contributions'));

  /* ---------- Records: private files, downloadable only by signed-in executives ---------- */
  const recordShape = z.object({ title: text(200), category: text(80), description: z.string().trim().max(2000).optional() });
  const withoutPath = ({ path, ...record }) => record;
  router.get('/records', auth, handle(async (req, res) => res.json({ data: (await store.all('records')).sort(newest).map(withoutPath) })));
  router.post('/records', auth, receiveFile('file', { kinds: ['image', 'video', 'document'], maxMb: 50 }), validate(recordShape), handle(async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Choose a file to upload.' });
    const path = await saveFile('private', req.file.buffer, req.fileType);
    const record = await store.insert('records', {
      ...req.body, path, kind: req.fileType.kind, mimeType: req.fileType.mime, size: req.file.size,
      originalName: String(req.file.originalname).replace(/[^\w.\- ()]/g, '_').slice(0, 160), uploadedBy: req.admin.name,
    });
    await notify({ audience: 'admins', exclude: [req.admin._id], type: 'content', title: 'New record uploaded', body: `${req.admin.name} uploaded “${record.title}”.`, href: '/admin/records', refId: record._id });
    res.status(201).json({ data: withoutPath(record) });
  }));
  router.get('/records/:id/file', auth, handle(async (req, res) => {
    const record = await store.get('records', req.params.id);
    if (!record) return notFound(res);
    const contents = await readStoredFile(record.path);
    res.attachment(record.originalName); // Always a download, never rendered on this site.
    res.set({ 'Content-Type': record.mimeType, 'X-Content-Type-Options': 'nosniff' });
    return res.send(contents);
  }));
  router.delete('/records/:id', auth, handle(async (req, res) => {
    const record = await store.remove('records', req.params.id);
    if (!record) return notFound(res);
    await removeFile(record.path).catch((error) => console.error('Stored file was not deleted:', error.message));
    return res.status(204).end();
  }));

  /* ---------- Form builder (membership form and ID card) ---------- */
  router.get('/forms/:key', handle(async (req, res) => {
    if (!Object.hasOwn(DEFAULT_FORMS, req.params.key)) return notFound(res);
    res.json({ data: await getForm(req.params.key) });
  }));
  router.put('/forms/:key', auth, validate(formShape), handle(async (req, res) => {
    if (!Object.hasOwn(DEFAULT_FORMS, req.params.key)) return notFound(res);
    res.json({ data: await saveForm(req.params.key, req.body) });
  }));

  /* ---------- Picture templates for the registration form and ID card ---------- */
  const knownForm = (req, res, next) => (Object.hasOwn(DEFAULT_FORMS, req.params.key) ? next() : notFound(res));
  router.post('/forms/:key/template-image', auth, knownForm, receiveFile('image', { kinds: ['image'], maxMb: 8 }), handle(async (req, res) => {
    if (!req.file || req.fileType.ext === '.gif') return res.status(400).json({ message: 'Upload a JPG, PNG or WebP picture.' });
    return res.status(201).json({ path: await saveFile('templates', req.file.buffer, req.fileType) });
  }));
  router.put('/forms/:key/template', auth, knownForm, validate(templateShape), handle(async (req, res) => {
    res.json({ data: await saveTemplate(req.params.key, req.body) });
  }));
  // Same-origin copy of a stored picture, so signed-in users can download a filled form or card.
  router.get('/media-file', handle(async (req, res) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Authentication required.' });
    const path = String(req.query.path || '');
    const match = /^\/uploads\/(?:templates|members|profiles)\/[\w-]+\.(jpg|png|webp|gif)$/.exec(path);
    if (!match) return notFound(res);
    // A member's photo and signature are theirs: other students are told the file does not exist.
    if (session.type !== 'admin' && !path.startsWith('/uploads/templates/') && !JSON.stringify(session.account).includes(JSON.stringify(path))
      && !(await store.where('nominations', 'studentRef', session.account._id)).some((n) => n.answers?.photo === path)) return notFound(res);
    const contents = await readStoredFile(path);
    res.set({ 'Content-Type': `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`, 'X-Content-Type-Options': 'nosniff' });
    return res.send(contents);
  }));

  /* ---------- Programs: public to read (registration needs it), executive to change ---------- */
  const programShape = z.object({
    name: text(150), code: z.string().trim().max(30).optional(), department: z.string().trim().max(120).optional(), active: z.boolean().optional(),
  });
  router.get('/programs', handle(async (req, res) => {
    const all = (await store.all('programs')).sort((a, b) => a.name.localeCompare(b.name));
    const executive = (await readSession(req))?.type === 'admin';
    res.json({ data: executive ? all : all.filter((p) => p.active !== false).map(({ _id, name }) => ({ _id, name })) });
  }));
  const duplicateName = (res, error) => {
    if (error.status !== 409) throw error;
    return res.status(409).json({ message: 'A program with this name already exists.' });
  };
  router.post('/programs', auth, validate(programShape), handle(async (req, res) => {
    if (await findProgram(req.body.name)) return res.status(409).json({ message: 'A program with this name already exists.' });
    try { return res.status(201).json({ data: await store.insert('programs', { active: true, ...req.body, name: tidyName(req.body.name), key: nameKey(req.body.name) }) }); }
    catch (error) { return duplicateName(res, error); }
  }));
  router.put('/programs/:id', auth, validate(programShape.partial()), handle(async (req, res) => {
    const { name } = req.body;
    if (name) {
      const same = await findProgram(name);
      if (same && same._id !== req.params.id) return res.status(409).json({ message: 'A program with this name already exists.' });
    }
    try {
      const data = await store.update('programs', req.params.id, { ...req.body, ...(name ? { name: tidyName(name), key: nameKey(name) } : {}) });
      return data ? res.json({ data }) : notFound(res);
    } catch (error) { return duplicateName(res, error); }
  }));
  router.delete('/programs/:id', auth, removeRoute('programs'));

  /* ---------- Website content ---------- */
  router.get('/site', handle(async (req, res) => {
    const { _id, createdAt, updatedAt, ...data } = await getSite();
    res.json({ data });
  }));
  router.put('/site', auth, validate(siteShape), handle(async (req, res) => res.json({ data: await saveSite(req.body) })));

  return router;
}
