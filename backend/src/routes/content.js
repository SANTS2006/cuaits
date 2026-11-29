/** Announcements, events, leadership, gallery, products, complaints and contact messages. */
import { Router } from 'express';
import { perPerson } from '../lib/limits.js';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, memberAuth, peekAdmin, readSession } from '../lib/session.js';
import { memberRecordFor } from '../lib/memberRecord.js';
import { SIGNATURE } from './membership.js';
import { handle, optionalPhone, phoneNumber, text, universityEmail, validate } from '../lib/validation.js';
import { acceptUpload, commitUpload } from '../services/storage.js';
import { notify } from '../services/notifications.js';
import { sendEmail } from '../lib/mailer.js';

const notFound = (res) => res.status(404).json({ message: 'Not found.' });
const newest = (key) => (a, b) => new Date(b[key] || b.createdAt) - new Date(a[key] || a.createdAt);

/** Multipart forms send everything as text. */
const flag = z.preprocess((v) => (v === 'true' || v === 'on' ? true : v === 'false' ? false : v), z.boolean());
const jsonList = (item, max) => z.preprocess((v) => {
  if (typeof v !== 'string') return v;
  if (!v.trim()) return []; // An emptied list, which older copies of the app send as empty text.
  try { return JSON.parse(v); } catch { return v; }
}, z.array(item).max(max));

const mediaPath = z.string().trim().max(500).optional().or(z.literal(''));
const audienceShape = {
  audience: z.enum(['all', 'selected']).optional(),
  recipients: jsonList(z.string().max(80), 2000).optional(),
};
const registrationField = z.object({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/),
  label: text(120),
  type: z.enum(['text', 'textarea', 'email', 'phone', 'date', 'number', 'select', 'signature']),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
});

/** Items sent to selected students are hidden from everyone else. */
const visibleTo = async (req, items) => {
  const session = await readSession(req);
  if (session?.type === 'admin') return items;
  return items
    .filter((i) => i.audience !== 'selected' || (session && i.recipients?.includes(session.account._id)))
    .map(({ recipients, createdBy, ...item }) => item);
};

export default function contentRoutes() {
  const router = Router();
  const publicLimit = (max) => perPerson(max, 'Too many submissions. Try again later.');

  /** Standard CRUD for content managed by executives. */
  function resource(name, { collection = name, shape, sort, fileField, filter, present, onCreate }) {
    const before = fileField ? [acceptUpload(name, fileField)] : [];
    const after = fileField ? [commitUpload(name, fileField)] : [];
    router.get(`/${name}`, handle(async (req, res) => {
      let data = await store.all(collection);
      if (filter) data = await filter(req, data);
      if (present) data = await present(req, data);
      res.json({ data: data.sort(sort) });
    }));
    router.get(`/${name}/:id`, handle(async (req, res, next) => {
      let data = await store.all(collection);
      if (filter) data = await filter(req, data);
      if (present) data = await present(req, data);
      const item = data.find((entry) => entry._id === req.params.id);
      return item ? res.json({ data: item }) : next();
    }));
    router.post(`/${name}`, auth, ...before, validate(shape), ...after, handle(async (req, res) => {
      const data = await store.insert(collection, { ...req.body, createdBy: req.admin._id });
      await onCreate?.(data);
      res.status(201).json({ data });
    }));
    router.put(`/${name}/:id`, auth, ...before, validate(shape.partial()), ...after, handle(async (req, res) => {
      const data = await store.update(collection, req.params.id, req.body);
      return data ? res.json({ data }) : notFound(res);
    }));
    router.delete(`/${name}/:id`, auth, handle(async (req, res) => ((await store.remove(collection, req.params.id)) ? res.status(204).end() : notFound(res))));
  }

  const announce = (type, page) => (item) => notify({
    audience: item.audience === 'selected' ? 'selected' : 'students',
    recipients: item.recipients || [],
    type,
    title: `New ${type}: ${item.title}`,
    body: item.body || `${item.description} Location: ${item.location}.`,
    href: `${page}/${item._id}`,
    refId: item._id,
    email: true,
  });

  resource('announcements', {
    shape: z.object({ title: text(200), body: text(10000), image: mediaPath, publishedAt: z.coerce.date().optional(), ...audienceShape }),
    sort: newest('publishedAt'),
    fileField: 'image',
    filter: visibleTo,
    onCreate: announce('announcement', '/announcements'),
  });

  resource('events', {
    shape: z.object({
      title: text(200), description: text(10000), location: text(200),
      startDate: z.coerce.date(), endDate: z.coerce.date().optional(), bannerImage: mediaPath,
      capacity: z.coerce.number().int().min(0).max(100000).optional(),
      registrationEnabled: flag.optional(),
      registrationFields: jsonList(registrationField, 20)
        .refine((fields) => fields.filter((f) => f.type === 'signature').length <= 1, 'A form can have one signature field.').optional(),
      ...audienceShape,
    }),
    sort: (a, b) => new Date(a.startDate) - new Date(b.startDate),
    fileField: 'bannerImage',
    filter: visibleTo,
    present: async (req, events) => {
      const registrations = await store.all('eventRsvps');
      return events.map((e) => ({ ...e, registeredCount: registrations.filter((r) => r.eventId === e._id).length }));
    },
    onCreate: announce('event', '/events'),
  });

  /* ---------- Event registration ---------- */
  const registrationShape = z.object({
    fullName: text(100), email: universityEmail, studentId: text(100), phone: optionalPhone,
    answers: z.record(z.string(), z.string().max(150100)).optional(), website: z.string().optional(),
  });
  let queue = Promise.resolve(); // One registration at a time, so capacity cannot be exceeded.
  const register = handle(async (req, res) => {
    if (req.body.website) return res.status(201).json({ data: {} });
    const task = queue.then(async () => {
      const event = (await visibleTo(req, await store.all('events'))).find((e) => e._id === req.params.id);
      if (!event) return notFound(res);
      if (!event.registrationEnabled) return res.status(400).json({ message: 'Registration is not open for this event.' });
      if (new Date(event.endDate || event.startDate) < new Date()) return res.status(400).json({ message: 'This event has already ended.' });
      const answers = {};
      for (const field of event.registrationFields || []) {
        const value = String(req.body.answers?.[field.id] || '').trim();
        const signed = field.type === 'signature';
        if (field.required && !value) return res.status(400).json({ message: signed ? 'Sign in the signature box.' : `${field.label} is required.` });
        // A signature is accepted only as a small drawn picture, exactly as on the membership form.
        if (value && signed && !SIGNATURE.test(value)) return res.status(400).json({ message: 'Sign in the signature box.' });
        if (!signed && value.length > 2000) return res.status(400).json({ message: `${field.label} is too long.` });
        if (value && field.type === 'select' && !field.options?.includes(value)) return res.status(400).json({ message: `Choose a valid ${field.label}.` });
        if (value && field.type === 'email' && !universityEmail.safeParse(value).success) return res.status(400).json({ message: `${field.label} must end in central.edu.sl.` });
        if (value && field.type === 'phone' && !phoneNumber.safeParse(value).success) return res.status(400).json({ message: `Enter a valid ${field.label}.` });
        if (value) answers[field.id] = { label: field.label, value };
      }
      const mine = (await store.all('eventRsvps')).filter((r) => r.eventId === event._id);
      if (mine.some((r) => r.email === req.body.email)) return res.status(409).json({ message: 'This email is already registered for the event.' });
      if (event.capacity > 0 && mine.length >= event.capacity) return res.status(400).json({ message: 'This event is fully booked.' });
      const session = await readSession(req);
      const { website, answers: _raw, ...details } = req.body;
      const data = await store.insert('eventRsvps', {
        ...details, answers, eventId: event._id, eventTitle: event.title,
        studentRef: session?.type === 'student' ? session.account._id : '', rsvpedAt: new Date().toISOString(),
      });
      await notify({ audience: 'admins', type: 'event', title: 'New event registration', body: `${data.fullName} registered for ${event.title}.`, href: '/admin/events', refId: event._id });
      return res.status(201).json({ data: { id: data._id }, remaining: event.capacity > 0 ? event.capacity - mine.length - 1 : null });
    });
    queue = task.catch(() => {});
    await task;
  });
  router.post('/events/:id/register', publicLimit(20), validate(registrationShape), register);
  router.get('/events/:id/rsvps', auth, handle(async (req, res) => {
    const event = await store.get('events', req.params.id);
    if (!event) return notFound(res);
    const rsvps = (await store.all('eventRsvps')).filter((r) => r.eventId === event._id).sort(newest('rsvpedAt'));
    res.json({ data: { event, rsvps } });
  }));
  router.get('/student/event-registrations', memberAuth, handle(async (req, res) => {
    const data = (await store.all('eventRsvps')).filter((r) => r.studentRef === req.student._id || r.email === req.student.email).sort(newest('rsvpedAt'));
    res.json({ data });
  }));

  /* ---------- Leadership with history by academic year ---------- */
  const academicYear = z.string().trim().regex(/^\d{4}\/\d{4}$/, 'Use the format 2025/2026.');
  router.get('/leadership/history', handle(async (req, res) => {
    const years = new Map();
    for (const person of (await store.all('leadership')).filter((p) => p.archivedAt)) {
      if (!years.has(person.academicYear)) years.set(person.academicYear, []);
      years.get(person.academicYear).push(person);
    }
    const data = [...years].sort(([a], [b]) => b.localeCompare(a))
      .map(([year, members]) => ({ academicYear: year, members: members.sort((a, b) => (a.order || 0) - (b.order || 0)).map(({ createdBy, ...m }) => m) }));
    res.json({ data });
  }));
  router.post('/leadership/archive', auth, validate(z.object({ confirm: z.literal(true) })), handle(async (req, res) => {
    const current = (await store.all('leadership')).filter((p) => !p.archivedAt);
    if (!current.length) return res.status(400).json({ message: 'There are no current executives to archive.' });
    if (current.some((p) => !p.academicYear)) return res.status(400).json({ message: 'Give every current executive an academic year first.' });
    const archivedAt = new Date().toISOString();
    for (const person of current) await store.update('leadership', person._id, { archivedAt, archivedBy: req.admin.name });
    res.json({ archived: current.length });
  }));
  resource('leadership', {
    shape: z.object({ name: text(100), position: text(100), academicYear, photo: mediaPath, bio: z.string().max(1000).optional(), order: z.coerce.number().int().min(0).max(1000).optional() }),
    sort: (a, b) => (a.order || 0) - (b.order || 0),
    fileField: 'photo',
    // The main list is the sitting executive; archived terms live under /leadership/history.
    filter: async (req, data) => data.filter((p) => !p.archivedAt),
  });

  /* ---------- Gallery and products ---------- */
  resource('gallery', {
    collection: 'galleryImages',
    shape: z.object({ image: z.string().min(1, 'Choose an image.').max(500), caption: z.string().max(500).optional(), eventRef: z.string().max(200).optional(), order: z.coerce.number().optional() }),
    sort: (a, b) => (b.order || 0) - (a.order || 0) || new Date(b.createdAt) - new Date(a.createdAt),
    fileField: 'image',
  });
  resource('products', {
    shape: z.object({
      name: text(120), description: text(2000), category: text(80),
      price: z.coerce.number().positive().max(1e7), stock: z.coerce.number().int().min(0).max(100000),
      availability: z.enum(['available', 'hidden']).optional(), image: mediaPath,
    }),
    sort: (a, b) => a.name.localeCompare(b.name),
    fileField: 'image',
    filter: async (req, data) => ((await peekAdmin(req)) ? data : data.filter((p) => p.availability !== 'hidden')),
    onCreate: (p) => (p.availability === 'hidden' ? null : notify({ audience: 'students', type: 'shop', title: `New in the shop: ${p.name}`, body: `SLE ${Number(p.price).toLocaleString('en-US')}`, href: '/shop', refId: p._id })),
  });

  /* ---------- Complaints: `response` is visible to the student, `adminNotes` never is ---------- */
  const studentComplaint = ({ adminNotes, handledBy, ...complaint }) => complaint;
  const signedIn = handle(async (req, res, next) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Sign in to send a complaint.' });
    req.account = session.account;
    req.accountType = session.type;
    return next();
  });
  router.post('/complaints', publicLimit(10), signedIn, validate(z.object({
    category: text(100), message: text(5000), departmentLevel: z.string().max(100).optional(), website: z.string().optional(), anonymous: z.boolean().optional(),
  })), handle(async (req, res) => {
    if (req.body.website) return res.status(201).json({ data: {} });
    const anonymous = Boolean(req.body.anonymous);
    res.locals.anonymous = anonymous; // Keeps the sender out of the audit trail.
    const who = anonymous
      ? { studentName: 'Anonymous', studentId: '', studentRef: '', departmentLevel: '' }
      : {
        studentName: req.account.fullName || req.account.name, studentId: req.account.studentId || '',
        studentRef: req.accountType === 'student' ? req.account._id : (await memberRecordFor(req.account))._id, departmentLevel: req.body.departmentLevel || req.account.departmentLevel || '',
      };
    const data = await store.insert('complaints', {
      ...who, anonymous, category: req.body.category, message: req.body.message,
      status: 'open', response: '', adminNotes: '', submittedAt: new Date().toISOString(),
    });
    await notify({ audience: 'admins', type: 'complaint', title: 'New complaint', body: `${data.studentName}: ${data.category}`, href: '/admin/complaints', refId: data._id });
    res.status(201).json({ data: anonymous ? { anonymous: true } : studentComplaint(data) });
  }));
  router.get('/complaints', auth, handle(async (req, res) => res.json({ data: (await store.all('complaints')).sort(newest('submittedAt')) })));
  router.patch('/complaints/:id', auth, validate(z.object({
    status: z.enum(['open', 'in-review', 'resolved']).optional(),
    response: z.string().trim().max(5000).optional(),
    adminNotes: z.string().trim().max(5000).optional(),
  })), handle(async (req, res) => {
    const before = await store.get('complaints', req.params.id);
    if (!before) return notFound(res);
    const data = await store.update('complaints', before._id, { ...req.body, handledBy: req.admin.name });
    const replied = data.response && data.response !== before.response;
    if (data.studentRef && (replied || data.status !== before.status)) {
      await notify({ audience: 'selected', recipients: [data.studentRef], type: 'complaint', title: replied ? 'Reply to your complaint' : `Complaint ${data.status}`, body: replied ? data.response : `Your ${data.category} complaint is now ${data.status}.`, href: '/dashboard/complaints', refId: data._id, email: true });
    }
    res.json({ data });
  }));
  router.get('/student/complaints', memberAuth, handle(async (req, res) => {
    const data = (await store.all('complaints')).filter((c) => c.studentRef === req.student._id).sort(newest('submittedAt'));
    res.json({ data: data.map(studentComplaint) });
  }));

  /* ---------- Contact messages ---------- */
  router.post('/contact', publicLimit(10), validate(z.object({ fullName: text(100), email: z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.')), phone: phoneNumber, subject: text(200), message: text(5000), website: z.string().optional() })), handle(async (req, res) => {
    if (req.body.website) return res.status(201).json({ data: {} });
    const { website, ...message } = req.body;
    const data = await store.insert('contactMessages', { ...message, status: 'new', replies: [], submittedAt: new Date().toISOString() });
    await notify({ audience: 'admins', type: 'message', title: 'New contact message', body: `${data.fullName}: ${data.subject}`, href: '/admin/messages', refId: data._id });
    res.status(201).json({ data: { id: data._id } });
  }));
  router.get('/contact', auth, handle(async (req, res) => res.json({ data: (await store.all('contactMessages')).sort(newest('submittedAt')) })));
  router.patch('/contact/:id', auth, validate(z.object({ status: z.enum(['new', 'read', 'replied', 'closed']).optional(), adminNotes: z.string().trim().max(5000).optional() })), handle(async (req, res) => {
    const data = await store.update('contactMessages', req.params.id, req.body);
    return data ? res.json({ data }) : notFound(res);
  }));
  router.post('/contact/:id/reply', auth, validate(z.object({ message: text(5000) })), handle(async (req, res) => {
    const item = await store.get('contactMessages', req.params.id);
    if (!item) return notFound(res);
    if (!item.email) return res.status(400).json({ message: 'This message has no email address.' });
    await sendEmail({ to: item.email, subject: `Re: ${item.subject}`.slice(0, 200), paragraphs: [`Hello ${item.fullName},`, req.body.message] });
    const replies = [...(item.replies || []), { message: req.body.message, by: req.admin.name, at: new Date().toISOString() }];
    res.json({ data: await store.update('contactMessages', item._id, { replies, status: 'replied' }) });
  }));

  /* ---------- Newsletter subscribers ---------- */
  router.post('/subscribers', publicLimit(10), validate(z.object({ name: text(100), email: universityEmail, website: z.string().optional() })), handle(async (req, res) => {
    if (!req.body.website && !(await store.find('subscribers', (s) => s.email === req.body.email))) {
      await store.insert('subscribers', { name: req.body.name, email: req.body.email, active: true, subscribedAt: new Date().toISOString() });
    }
    res.status(201).json({ subscribed: true });
  }));
  router.get('/subscribers', auth, handle(async (req, res) => res.json({ data: (await store.all('subscribers')).sort(newest('subscribedAt')) })));
  router.delete('/subscribers/:id', auth, handle(async (req, res) => ((await store.remove('subscribers', req.params.id)) ? res.status(204).end() : notFound(res))));

  return router;
}
