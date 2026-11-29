/**
 * Presidential Nomination. While nominations are open, a student who wants to be president buys the
 * form, fills it in and submits it. Executives invite the aspirant to an interview and afterwards
 * approve or reject them. Every step is told to the aspirant in the app and by email.
 */
import { Router } from 'express';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, isActiveMember, memberAuth } from '../lib/session.js';
import { handle, text, validate } from '../lib/validation.js';
import { perPerson } from '../lib/limits.js';
import { acceptUpload, commitUpload } from '../services/storage.js';
import { getForm } from '../services/definitions.js';
import { notify } from '../services/notifications.js';
import { cancelCheckout, cancelPending, syncCheckout } from '../services/payments.js';
import { fundSummary, logMoney, moneyEvents, sle } from '../services/funds.js';
import { createCheckoutSession, monimeReady, toMinorUnits } from '../monime.js';
import { appUrl, sendEmail } from '../lib/mailer.js';
import { registrationSchema } from './membership.js';
import { academicYearFor, studentView } from '../lib/members.js';

const FUND = 'nomination';
const paying = new Set();
const submitting = new Set();
const notFound = (res) => res.status(404).json({ message: 'Nomination not found.' });

export async function nominationSettings() {
  const saved = (await store.all('nominationSettings'))[0];
  return {
    open: false, closesAt: '', academicYear: academicYearFor(), instructions: '', membersOnly: true,
    ...saved,
  };
}
/** Open only while an executive has it open and the closing time (if any) has not passed. */
export const isNominationOpen = (settings, now = Date.now()) => Boolean(settings.open) && (!settings.closesAt || now < new Date(settings.closesAt).getTime());

const feesOf = async (studentRef, year) => (await store.where('formFees', 'studentRef', studentRef))
  .filter((f) => f.purpose === FUND && f.academicYear === year)
  .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

const applicationOf = async (studentRef, year) => (await store.where('nominations', 'studentRef', studentRef))
  .find((n) => n.academicYear === year) || null;

/** What the aspirant sees. Executives' private notes are never included. */
const mine = (n) => n && ({
  _id: n._id, status: n.status, reference: n.reference, academicYear: n.academicYear, answers: n.answers, labels: n.labels,
  submittedAt: n.submittedAt, interview: n.interview || null, decision: n.decision ? { result: n.decision.result, note: n.decision.note, at: n.decision.at } : null,
});
const fee = (f) => f && ({ _id: f._id, status: f.status, amount: f.amount, receipt: f.receipt, checkoutUrl: f.status === 'pending' ? f.checkoutUrl : '' });

/** Where one student stands for the current academic year. */
export async function nominationStanding(student) {
  const [settings, form] = await Promise.all([nominationSettings(), getForm(FUND)]);
  const price = Number(form.price) || 0;
  const [application, fees] = await Promise.all([applicationOf(student._id, settings.academicYear), feesOf(student._id, settings.academicYear)]);
  const paid = fees.find((f) => f.status === 'paid');
  const open = isNominationOpen(settings);
  let state;
  if (application) state = application.status;
  else if (!open) state = 'closed';
  else if (settings.membersOnly && !isActiveMember(student)) state = 'membership';
  else state = price > 0 && !paid ? 'payment' : 'form';
  return { state, open, price, settings, form, application, payment: paid || fees[0] || null, paid: Boolean(paid) };
}

const MESSAGES = {
  closed: 'The presidential nomination form is not open right now.',
  membership: 'Only active members can apply. Get your membership first.',
  payment: 'Pay for the nomination form first.',
};

/** Tells the aspirant in the app, and sends the full details by email. Returns whether the email went. */
async function tell(application, { title, summary, paragraphs }) {
  await notify({ audience: 'selected', recipients: [application.studentRef], type: 'nomination', title, body: [summary, ...paragraphs.filter(Boolean)].join('\n').slice(0, 2000), href: '/dashboard/nomination', refId: application._id });
  try {
    await sendEmail({
      to: application.email, subject: `CUAITS: ${title}`, paragraphs: [`Hello ${application.fullName},`, ...paragraphs.filter(Boolean)],
      button: { label: 'Open my nomination', url: `${appUrl()}/dashboard/nomination` },
    });
    return true;
  } catch (error) {
    console.error('Nomination email failed:', error.message);
    return false;
  }
}

const day = (value) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const invitationEmail = (n) => {
  const i = n.interview;
  return {
    title: 'Invitation for interview',
    summary: `Your presidential nomination interview is on ${day(i.date)} at ${i.time}, ${i.venue}. Open it for all the details.`,
    paragraphs: [
      `Your presidential nomination form (${n.reference}) has been reviewed. You are invited for an interview.`,
      `Date: ${day(i.date)}`, `Time: ${i.time}`, `Type: ${i.mode}`, `Venue: ${i.venue}`,
      i.link && `Meeting link: ${i.link}`, i.contact && `Contact person: ${i.contact}`, i.message,
    ],
  };
};
const decisionEmail = (n) => {
  const approved = n.decision.result === 'approved';
  return {
    title: approved ? 'Your nomination was approved' : 'Your nomination was not approved',
    summary: `${approved ? 'Congratulations. Your presidential nomination has been approved.' : 'Your presidential nomination was not approved.'}${n.decision.note ? ` ${n.decision.note}` : ''}`,
    paragraphs: [
      approved
        ? `Congratulations. Your nomination for CUAITS president (${n.reference}) has been approved.`
        : `Thank you for applying. Your nomination for CUAITS president (${n.reference}) was not approved.`,
      n.decision.note && `Note from the executives: ${n.decision.note}`,
    ],
  };
};

export default function nominationRoutes() {
  const router = Router();

  /* ---------- The aspirant (students, and executives for their own student record) ---------- */
  router.get('/nomination', memberAuth, handle(async (req, res) => {
    const s = await nominationStanding(req.student);
    res.json({
      state: s.state, open: s.open, price: s.price, paid: s.paid, checkoutEnabled: monimeReady(),
      academicYear: s.settings.academicYear, closesAt: s.settings.closesAt, instructions: s.settings.instructions,
      form: s.form, application: mine(s.application), payment: fee(s.payment), student: studentView(req.student),
    });
  }));

  router.post('/nomination/pay', perPerson(15), memberAuth, handle(async (req, res) => {
    const student = req.student;
    const s = await nominationStanding(student);
    if (s.application) return res.status(409).json({ message: 'You have already submitted your nomination form.' });
    if (s.state === 'form') return res.json({ redirectUrl: '' });
    if (s.state !== 'payment') return res.status(403).json({ message: MESSAGES[s.state] });
    if (paying.has(student._id)) return res.status(409).json({ code: 'in-progress', message: 'Your payment is already being started.' });
    paying.add(student._id);
    try {
      const year = s.settings.academicYear;
      // An earlier checkout may have been paid since, so Monime is asked before another can start.
      let waiting = null;
      for (const earlier of (await feesOf(student._id, year)).filter((f) => f.status === 'pending')) {
        let latest = await syncCheckout('formFees', earlier);
        if (latest.status === 'pending' && Number(latest.amount) !== s.price) latest = await cancelCheckout('formFees', latest);
        if (latest.status === 'pending') {
          if (latest.checkoutUrl) waiting = waiting || latest;
          else await cancelPending('formFees', latest, 'failed');
        }
      }
      if ((await feesOf(student._id, year)).some((f) => f.status === 'paid')) return res.json({ redirectUrl: '' });
      if (waiting) return res.json({ redirectUrl: waiting.checkoutUrl });
      if (!monimeReady()) return res.status(503).json({ message: 'Online payment is not available right now.' });
      const title = s.form.title.slice(0, 150);
      const created = await store.insert('formFees', {
        purpose: FUND, academicYear: year, title, productName: title, amount: s.price, currency: 'SLE', status: 'pending', monimeStatus: '',
        receipt: `NOM-${Date.now().toString(36).toUpperCase()}`, paymentMethod: 'monime', transactionRef: '', checkoutSessionId: '', checkoutUrl: '',
        studentRef: student._id, studentName: student.fullName, studentId: student.studentId, studentEmail: student.email, paidAt: null, confirmedAt: null, confirmedBy: '',
      });
      try {
        const checkout = await createCheckoutSession({
          name: title, description: `${title} for ${student.fullName} (${created.receipt})`.slice(0, 1000), orderId: created._id,
          successUrl: `${appUrl()}/payment/success?feeId=${created._id}`,
          cancelUrl: `${appUrl()}/dashboard/nomination?checkout=cancelled&feeId=${created._id}`,
          lineItems: [{ type: 'custom', name: title.slice(0, 100), quantity: 1, price: { currency: 'SLE', value: toMinorUnits(s.price) }, reference: created._id.slice(0, 100), description: title.slice(0, 100) }],
        });
        const saved = await store.update('formFees', created._id, { checkoutSessionId: checkout.id || '', checkoutUrl: checkout.redirectUrl || '', transactionRef: checkout.orderNumber || '' });
        await logMoney(FUND, 'Payment started', `${student.fullName} · ${saved.receipt}`, { by: student.fullName, amount: s.price, refId: saved._id });
        return res.status(201).json({ redirectUrl: saved.checkoutUrl });
      } catch (error) {
        console.error('Nomination checkout failed:', error.message);
        await cancelPending('formFees', created, 'failed');
        return res.status(502).json({ message: 'Monime checkout could not be started. Please try again.' });
      }
    } finally { paying.delete(student._id); }
  }));

  /** Only someone who may fill the form gets as far as uploading a photograph. */
  const mayFill = handle(async (req, res, next) => {
    const standing = await nominationStanding(req.student);
    if (standing.application) return res.status(409).json({ message: 'You have already submitted your nomination form.' });
    if (standing.state !== 'form') return res.status(403).json({ message: MESSAGES[standing.state] });
    req.standing = standing;
    return next();
  });
  const checkAnswers = (req, res, next) => validate(registrationSchema(req.standing.form))(req, res, next);

  router.post('/nomination/submit', perPerson(20), memberAuth, mayFill, acceptUpload('members', 'photo'), checkAnswers, commitUpload('members', 'photo'), handle(async (req, res) => {
    const { standing, student } = req;
    if (submitting.has(student._id)) return res.status(409).json({ code: 'in-progress', message: 'Your form is already being submitted.' });
    submitting.add(student._id);
    try {
      const year = standing.settings.academicYear;
      const { declaration, interestOther, ...answers } = req.body;
      const labels = Object.fromEntries(standing.form.fields.filter((f) => f.enabled !== false).map((f) => [f.id, f.label]));
      const now = new Date().toISOString();
      let application;
      try {
        application = await store.insert('nominations', {
          key: `${student._id}|${year}`, studentRef: student._id, academicYear: year, status: 'submitted',
          reference: `PNF-${year.slice(0, 4)}-${Date.now().toString(36).toUpperCase()}`,
          fullName: student.fullName, email: student.email, studentId: student.studentId || '', answers, labels,
          submittedAt: now, interview: null, decision: null, adminNotes: '', history: [{ at: now, by: student.fullName, action: 'Form submitted' }],
        });
      } catch (error) {
        if (error.status === 409) return res.status(409).json({ message: 'You have already submitted your nomination form.' });
        throw error;
      }
      await notify({ audience: 'admins', type: 'nomination', title: 'New presidential nomination', body: `${student.fullName} submitted a nomination form.`, href: '/admin/nominations', refId: application._id });
      await tell(application, {
        title: 'Nomination form received', summary: 'Your form was received. Wait for approval and an invitation for interview.',
        paragraphs: [`We received your presidential nomination form (${application.reference}).`, 'Please wait for approval and an invitation for interview.'],
      });
      return res.status(201).json({ data: mine(application) });
    } finally { submitting.delete(student._id); }
  }));

  /* ---------- Executives ---------- */
  router.get('/nominations', auth, handle(async (req, res) => {
    const [settings, form] = await Promise.all([nominationSettings(), getForm(FUND)]);
    const applications = (await store.all('nominations')).reverse();
    const used = new Set(applications.map((n) => `${n.studentRef}|${n.academicYear}`));
    const payments = (await store.where('formFees', 'purpose', FUND)).reverse()
      .map(({ checkoutUrl, ...f }) => ({ ...f, submitted: used.has(`${f.studentRef}|${f.academicYear}`) }));
    res.json({ settings, isOpen: isNominationOpen(settings), price: Number(form.price) || 0, form, data: applications, payments });
  }));

  router.put('/nominations/settings', auth, perPerson(40), validate(z.object({
    open: z.boolean(), membersOnly: z.boolean(),
    academicYear: z.string().trim().regex(/^\d{4}\/\d{4}$/, 'Use the format 2026/2027.'),
    closesAt: z.union([z.literal(''), z.iso.datetime({ offset: true, error: 'Choose a valid closing date and time.' })]),
    instructions: z.string().trim().max(1500),
    price: z.number({ error: 'Enter the price as a number.' }).min(0).max(100000),
  })), handle(async (req, res) => {
    const { price, ...values } = req.body;
    if (values.open && values.closesAt && new Date(values.closesAt) <= new Date()) return res.status(400).json({ message: 'The closing time has already passed. Choose a later one or leave it empty.' });
    const before = await nominationSettings();
    const saved = (await store.all('nominationSettings'))[0];
    const record = { ...values, updatedBy: req.admin.name };
    if (saved) await store.update('nominationSettings', saved._id, record);
    else await store.insert('nominationSettings', { key: FUND, ...record });
    const form = await getForm(FUND);
    if (Number(form.price) !== price) {
      const stored = (await store.where('formDefinitions', 'key', FUND))[0];
      const next = { key: FUND, title: form.title, price, fields: form.fields };
      if (stored) await store.update('formDefinitions', stored._id, next);
      else await store.insert('formDefinitions', next);
      await logMoney(FUND, 'Price set', `${sle(form.price)} changed to ${sle(price)}`, { by: req.admin.name, amount: price });
    }
    const wasOpen = isNominationOpen(before);
    const nowOpen = isNominationOpen({ ...before, ...values });
    if (wasOpen !== nowOpen) {
      await logMoney(FUND, nowOpen ? 'Nominations opened' : 'Nominations closed', `Academic year ${values.academicYear}`, { by: req.admin.name });
      if (nowOpen) await notify({ audience: 'students', type: 'nomination', title: 'Presidential nominations are open', body: `The nomination form for ${values.academicYear} is now available.`, href: '/dashboard/nomination' });
    }
    res.json({ settings: await nominationSettings(), isOpen: nowOpen });
  }));

  /** An executive may not decide on their own application. */
  const reviewable = handle(async (req, res, next) => {
    const application = await store.get('nominations', req.params.id);
    if (!application) return notFound(res);
    if (String(application.email).toLowerCase() === String(req.admin.email).toLowerCase()) return res.status(403).json({ message: 'You cannot review your own nomination. Another executive must do it.' });
    req.nomination = application;
    return next();
  });
  const entry = (req, action) => [...(req.nomination.history || []), { at: new Date().toISOString(), by: req.admin.name, action }];

  router.post('/nominations/:id/invite', auth, perPerson(60), reviewable, validate(z.object({
    date: z.iso.date('Choose the interview date.'), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose the interview time.'),
    mode: z.enum(['In person', 'Online']), venue: text(200),
    link: z.union([z.literal(''), z.string().trim().max(500).regex(/^https:\/\/\S+$/, 'The meeting link must start with https://')]).default(''),
    contact: z.string().trim().max(200).default(''), message: text(3000),
  })), handle(async (req, res) => {
    const from = req.nomination.status;
    if (!['submitted', 'invited'].includes(from)) return res.status(409).json({ message: 'A decision has already been made on this nomination.' });
    if (new Date(`${req.body.date}T23:59:59Z`) < new Date()) return res.status(400).json({ message: 'The interview date has already passed.' });
    const interview = { ...req.body, sentAt: new Date().toISOString(), sentBy: req.admin.name };
    const updated = await store.transition('nominations', req.nomination._id, from, { status: 'invited', interview, history: entry(req, from === 'invited' ? 'Interview details changed and sent again' : 'Approved for interview; invitation sent') });
    if (!updated) return res.status(409).json({ message: 'This nomination changed just now. Reload and try again.' });
    const emailSent = await tell(updated, invitationEmail(updated));
    const data = await store.update('nominations', updated._id, { emailSent });
    return res.json({ data, emailSent });
  }));

  router.post('/nominations/:id/decision', auth, perPerson(60), reviewable, validate(z.object({
    result: z.enum(['approved', 'rejected']), note: z.string().trim().max(3000).default(''),
  })), handle(async (req, res) => {
    const from = req.nomination.status;
    const { result, note } = req.body;
    // Approval follows the interview; a form may be turned down before or after it.
    if (result === 'approved' && from !== 'invited') return res.status(409).json({ message: from === 'submitted' ? 'Invite the aspirant for an interview first.' : 'A decision has already been made.' });
    if (!['submitted', 'invited'].includes(from)) return res.status(409).json({ message: 'A decision has already been made on this nomination.' });
    const updated = await store.transition('nominations', req.nomination._id, from, {
      status: result, decision: { result, note, at: new Date().toISOString(), by: req.admin.name }, history: entry(req, result === 'approved' ? 'Approved after interview' : 'Rejected'),
    });
    if (!updated) return res.status(409).json({ message: 'This nomination changed just now. Reload and try again.' });
    const emailSent = await tell(updated, decisionEmail(updated));
    const data = await store.update('nominations', updated._id, { emailSent });
    return res.json({ data, emailSent });
  }));

  /** Sends the latest invitation or decision again, for example when the email did not go. */
  router.post('/nominations/:id/resend', auth, perPerson(20), reviewable, handle(async (req, res) => {
    const n = req.nomination;
    const message = n.decision ? decisionEmail(n) : n.interview ? invitationEmail(n) : null;
    if (!message) return res.status(409).json({ message: 'Nothing has been sent to this aspirant yet.' });
    const emailSent = await tell(n, message);
    await store.update('nominations', n._id, { emailSent, history: entry(req, 'Message sent again') });
    return res.json({ emailSent });
  }));

  router.patch('/nominations/:id/notes', auth, reviewable, validate(z.object({ adminNotes: z.string().trim().max(3000) })), handle(async (req, res) => {
    res.json({ data: await store.update('nominations', req.nomination._id, { adminNotes: req.body.adminNotes }) });
  }));

  router.get('/nomination-payments', auth, handle(async (req, res) => {
    const funds = await fundSummary(FUND);
    const paid = funds.fees.filter((f) => f.status === 'paid');
    const times = {};
    for (const f of paid) times[`${f.studentRef}|${f.academicYear}`] = (times[`${f.studentRef}|${f.academicYear}`] || 0) + 1;
    const counts = {};
    for (const f of funds.fees) counts[f.status] = (counts[f.status] || 0) + 1;
    res.json({
      data: funds.fees.map(({ checkoutUrl, ...f }) => ({ ...f, duplicate: f.status === 'paid' && times[`${f.studentRef}|${f.academicYear}`] > 1 })),
      ledger: funds.ledger, withdrawals: funds.withdrawals, totals: funds.totals, counts,
      payers: Object.keys(times).length, events: await moneyEvents(FUND), canManage: req.admin.role === 'super-admin',
    });
  }));

  return router;
}
