import { perPerson } from '../lib/limits.js';
/** Membership form fee, registration, ID card issuing and public verification. */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, memberAuth } from '../lib/session.js';
import { handle, phoneNumber, universityEmail, validate } from '../lib/validation.js';
import { createCheckoutSession, monimeReady, toMinorUnits } from '../monime.js';
import { appUrl } from '../lib/mailer.js';
import { cancelCheckout, cancelPending, markPaid, syncCheckout } from '../services/payments.js';
import { acceptUpload, commitUpload } from '../services/storage.js';
import { PROGRAM_MESSAGE, activePrograms, getForm, saveCardExpiry } from '../services/definitions.js';
import { notify } from '../services/notifications.js';
import { memberRecordFor } from '../lib/memberRecord.js';
import { DEPARTMENT, FACULTY, academicYearFor, latestFormFee, nextMemberNumber, publicMemberView, registrationCard, studentView, withPayerProfile } from '../lib/members.js';

const PURPOSES = { membership: 'membership', 'id-card': 'idCard' };
const feeFor = async (purpose) => Number((await getForm(purpose)).price) || 0;

const startCheckout = async (fee, student, title) => {
  const back = `${appUrl()}/dashboard/membership`;
  const done = `${appUrl()}/payment/success?feeId=${fee._id}`;
  const session = await createCheckoutSession({
    name: title.slice(0, 150),
    description: `${title} for ${student.fullName} (${fee.receipt})`.slice(0, 1000),
    orderId: fee._id,
    successUrl: done,
    cancelUrl: `${back}?checkout=cancelled&feeId=${fee._id}`,
    lineItems: [{
      type: 'custom', name: title.slice(0, 100), quantity: 1,
      price: { currency: 'SLE', value: toMinorUnits(fee.amount) },
      reference: fee._id.slice(0, 100), description: title.slice(0, 100),
    }],
  });
  return store.update('formFees', fee._id, {
    checkoutSessionId: session.id || '', checkoutUrl: session.redirectUrl || '', transactionRef: session.orderNumber || '',
  });
};

/** Builds validation from the form the executives have configured. */
/** A signature drawn on screen, stored as a small PNG. */
export const SIGNATURE = /^data:image\/png;base64,[A-Za-z0-9+/=]{100,150000}$/;
const signature = z.string({ error: 'Sign in the signature box.' }).regex(SIGNATURE, 'Sign in the signature box.');
const thisYear = () => new Date().getFullYear();
/** A field left out altogether is reported by its name, like an empty one. */
const missing = (f) => ({ error: `${f.label} is required.` });

export function registrationSchema(form) {
  const shape = {};
  const custom = {};
  for (const f of form.fields.filter((item) => item.enabled)) {
    let rule;
    if (f.id === 'signature') rule = signature;
    // An added signature field is drawn and checked in the same way as the applicant's own.
    else if (f.type === 'signature') {
      const message = `Sign in the “${f.label}” box.`;
      rule = z.string({ error: message }).regex(SIGNATURE, message);
    }
    else if (f.id === 'yearOfAdmission') {
      rule = z.string().trim().regex(/^(19|20)\d{2}$/, 'Enter the year as four digits.').refine((v) => Number(v) <= thisYear(), 'The year of admission cannot be in the future.');
    } else if (f.type === 'email') rule = universityEmail;
    else if (f.type === 'phone') rule = phoneNumber;
    else if (f.type === 'multiselect') {
      rule = z.preprocess((value) => {
        if (Array.isArray(value)) return value.filter(Boolean);
        if (typeof value !== 'string' || !value.trim()) return [];
        try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter(Boolean) : []; }
        catch { return value.split('|').map((item) => item.trim()).filter(Boolean); }
      }, z.array(z.string().max(80)).max(30));
    } else if (f.type === 'select' && f.options?.length) rule = z.enum(f.options, { error: `Choose a valid ${f.label}.` });
    else if (f.type === 'number') rule = z.string(missing(f)).trim().regex(/^-?\d+(\.\d+)?$/, `${f.label} must be a number.`);
    else if (f.type === 'date') rule = z.string(missing(f)).trim().regex(/^\d{4}-\d{2}-\d{2}$/, `Choose a valid ${f.label}.`);
    else if (f.type === 'photo') rule = z.string(missing(f)).max(500);
    else rule = z.string(missing(f)).trim().min(1, `${f.label} is required.`).max(f.type === 'textarea' ? 2000 : 300);
    const required = f.required && f.type !== 'multiselect';
    const target = f.builtin ? shape : custom;
    target[f.id] = required ? rule : rule.optional();
  }
  return z.object({
    ...shape, ...custom,
    interestOther: z.string().trim().max(120).optional(),
    declaration: z.enum(['true', 'on', 'yes'], { error: 'Accept the declaration to continue.' }),
  });
}

let numberQueue = Promise.resolve();
const numbered = (save) => {
  const task = numberQueue.then(async () => save(await nextMemberNumber()));
  numberQueue = task.catch(() => {});
  return task;
};

// One send at a time, so two executives sending together cannot send anyone the form twice.
let sendQueue = Promise.resolve();
const oneSendAtATime = (run) => {
  const task = sendQueue.then(run);
  sendQueue = task.catch(() => {});
  return task;
};

export default function membershipRoutes() {
  const router = Router();
  const payLimit = perPerson(30);

  router.get('/membership/config', handle(async (req, res) => {
    const form = await getForm('membership');
    res.json({ fee: Number(form.price), idCardFee: await feeFor('idCard'), currency: 'SLE', title: form.title, academicYear: academicYearFor(), checkoutEnabled: monimeReady() });
  }));

  router.get('/student/membership', memberAuth, handle(async (req, res) => {
    const payment = await latestFormFee(req.student._id);
    // A student the executives sent the form to pays neither the form fee nor the ID card fee.
    const free = Boolean(req.student.formInvite);
    const fee = free ? 0 : await feeFor('membership');
    res.json({
      student: studentView(req.student), payment, fee,
      invite: free ? { sentAt: req.student.formInvite.sentAt } : null,
      idCardFee: free ? 0 : await feeFor('idCard'),
      idCardPayment: await latestFormFee(req.student._id, 'idCard'),
      form: await getForm('membership'),
      formUnlocked: fee === 0 || payment?.status === 'paid',
      registered: Boolean(req.student.registrationCompletedAt || req.student.memberNumber),
      cardIssued: Boolean(req.student.memberNumber),
    });
  }));

  /** Starts (or resumes) payment for the registration form or the ID card. */
  const pay = (purpose) => handle(async (req, res) => {
    const registered = Boolean(req.student.memberNumber || req.student.registrationCompletedAt);
    if (purpose === 'membership' && registered) return res.status(409).json({ message: 'You already completed CUAITS registration.' });
    if (purpose === 'idCard' && !registered) return res.status(400).json({ message: 'Complete the registration form first.' });
    const amount = req.student.formInvite ? 0 : await feeFor(purpose);
    if (amount <= 0) return res.status(400).json({ message: 'No payment is needed.' });
    let fee = await latestFormFee(req.student._id, purpose);
    if (fee?.status === 'pending') fee = await syncCheckout('formFees', fee); // Never start a second charge blindly.
    if (fee?.status === 'paid') return res.json({ data: fee, redirectUrl: '' });
    if (fee?.status === 'pending' && fee.checkoutUrl) return res.json({ data: fee, redirectUrl: fee.checkoutUrl });
    if (!monimeReady()) return res.status(503).json({ message: 'Online payment is not available right now.' });
    const title = (await getForm(purpose)).title;
    const created = fee?.status === 'pending' ? fee : await store.insert('formFees', {
      purpose, title, amount, currency: 'SLE', status: 'pending', monimeStatus: '',
      receipt: `${purpose === 'idCard' ? 'CARD' : 'FORM'}-${Date.now().toString(36).toUpperCase()}`,
      paymentMethod: 'monime', transactionRef: '', checkoutSessionId: '', checkoutUrl: '',
      studentRef: req.student._id, studentName: req.student.fullName, studentId: req.student.studentId, studentEmail: req.student.email,
      paidAt: null, confirmedAt: null, confirmedBy: '',
    });
    try {
      const updated = await startCheckout(created, req.student, title);
      return res.status(201).json({ data: updated, redirectUrl: updated.checkoutUrl });
    } catch (error) {
      console.error('Fee checkout failed:', error.message);
      await cancelPending('formFees', created, 'failed');
      return res.status(502).json({ message: 'Monime checkout could not be started. Please try again.' });
    }
  });
  router.post('/student/form-fees', memberAuth, payLimit, pay('membership'));
  router.post('/student/id-card-fees', memberAuth, payLimit, pay(PURPOSES['id-card']));

  const ownFee = handle(async (req, res, next) => {
    const fee = await store.get('formFees', req.params.id);
    if (!fee || fee.studentRef !== req.student._id) return res.status(404).json({ message: 'Payment not found.' });
    req.fee = fee;
    next();
  });
  router.post('/student/form-fees/:id/verify', memberAuth, ownFee, handle(async (req, res) => res.json({ data: await syncCheckout('formFees', req.fee) })));
  router.post('/student/form-fees/:id/cancel', memberAuth, ownFee, handle(async (req, res) => res.json({ data: await cancelCheckout('formFees', req.fee) })));

  router.get('/form-fees', auth, handle(async (req, res) => {
    const data = await withPayerProfile((await store.all('formFees')).filter((f) => !['quiz', 'nomination'].includes(f.purpose)).reverse());
    const paid = data.filter((f) => f.status === 'paid');
    res.json({ data, summary: { total: data.length, paid: paid.length, pending: data.filter((f) => f.status === 'pending').length, revenue: paid.reduce((t, f) => t + Number(f.amount), 0) } });
  }));
  router.patch('/form-fees/:id', auth, validate(z.object({ status: z.enum(['paid', 'cancelled']).optional(), adminNotes: z.string().max(2000).optional() })), handle(async (req, res) => {
    let fee = await store.get('formFees', req.params.id);
    if (!fee || ['quiz', 'nomination'].includes(fee.purpose)) return res.status(404).json({ message: 'Not found.' });
    const { status, adminNotes } = req.body;
    if (status && status !== fee.status) {
      if (fee.status !== 'pending') return res.status(400).json({ message: `A ${fee.status} payment cannot be marked ${status}.` });
      fee = status === 'paid'
        ? await markPaid('formFees', fee, { confirmedBy: req.admin.name || req.admin.email })
        : await cancelPending('formFees', fee);
    }
    if (adminNotes !== undefined) fee = await store.update('formFees', fee._id, { adminNotes });
    res.json({ data: fee });
  }));

  /* ---------- Registration ---------- */
  const requireUnlocked = handle(async (req, res, next) => {
    if (req.student.memberNumber || req.student.registrationCompletedAt) return res.status(409).json({ message: 'You already completed CUAITS registration.' });
    req.membershipForm = await getForm('membership');
    req.payment = await latestFormFee(req.student._id);
    if (!req.student.formInvite && Number(req.membershipForm.price) > 0 && req.payment?.status !== 'paid') return res.status(403).json({ message: 'Pay the registration form fee before registering.' });
    next();
  });
  router.post('/student/membership/register', memberAuth, payLimit, requireUnlocked, acceptUpload('members', 'photo'),
    (req, res, next) => validate(registrationSchema(req.membershipForm))(req, res, next),
    (req, res, next) => (req.body.photo ? next() : res.status(400).json({ message: 'Upload a passport photograph.' })),
    handle(async (req, res, next) => {
      const programs = await activePrograms();
      if (programs.length && req.body.programme !== undefined && !programs.includes(req.body.programme)) return res.status(400).json({ message: PROGRAM_MESSAGE });
      return next();
    }),
    commitUpload('members', 'photo'),
    handle(async (req, res) => {
      const { declaration, ...input } = req.body;
      // Form numbers are handed out one at a time, so two submissions can never share one.
      const studentId = input.studentId.trim();
      if (await store.find('students', (s) => s._id !== req.student._id && String(s.studentId).toLowerCase() === studentId.toLowerCase())) {
        return res.status(409).json({ message: 'Another account already uses this student ID.' });
      }
      const customFields = {};
      for (const f of req.membershipForm.fields.filter((item) => !item.builtin)) {
        if (input[f.id] !== undefined) customFields[f.id] = { label: f.label, value: input[f.id] };
        delete input[f.id];
      }
      const firstName = String(input.firstName || '').trim();
      const middleName = String(input.middleName || '').trim();
      const surname = String(input.surname || '').trim();
      const fullName = [firstName, middleName, surname].filter(Boolean).join(' ').replace(/\s+/g, ' ');
      const now = new Date().toISOString();
      const idCard = {
        fullName, studentId, programme: input.programme, level: input.level, sex: input.sex,
        position: 'Member', photo: input.photo, academicYear: academicYearFor(),
      };
      // The sign-in email stays unchanged; `universityEmail` is recorded alongside it.
      const student = await numbered(async (formNumber) => store.update('students', req.student._id, {
        ...input, customFields, fullName, studentId, firstName, middleName, surname, nameParts: true, otherNames: middleName,
        formNumber, department: DEPARTMENT, faculty: FACULTY, departmentLevel: `${DEPARTMENT} · Year ${input.level}`,
        position: 'Member', academicYear: idCard.academicYear, idCard, formFeeRef: req.payment?._id || '',
        officialApprovedBy: '', officialPosition: '', officialSignature: '', officialDate: '',
        membershipStatus: 'pending', membershipAppliedAt: now, registrationCompletedAt: now,
      }));
      if (req.payment) await store.update('formFees', req.payment._id, { usedAt: now });
      await notify({ audience: 'admins', type: 'id-card', title: 'Registration ready for ID card', body: `${fullName} submitted the membership form.`, href: '/admin/id-cards', refId: student._id });
      res.status(201).json({ student: studentView(student) });
    }));

  /* ---------- Members and ID cards ---------- */
  router.get('/members/verify/:memberNumber', rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many checks. Try again later.' } }), handle(async (req, res) => {
    const number = String(req.params.memberNumber).trim().toUpperCase();
    const student = await store.find('students', (s) => String(s.memberNumber || '').toUpperCase() === number);
    if (!student || student.membershipStatus !== 'active') return res.status(404).json({ message: 'This membership ID could not be verified.' });
    res.json({ data: publicMemberView(student) });
  }));

  router.get('/members', auth, handle(async (req, res) => {
    const fees = (await store.all('formFees')).filter((f) => (f.purpose || 'membership') === 'membership' && f.status === 'paid');
    const paid = new Map(fees.map((f) => [f.studentRef, f]));
    const data = (await store.all('students'))
      .filter((s) => s.registrationCompletedAt || s.memberNumber || paid.has(s._id) || s.formInvite)
      .map((s) => ({
        ...studentView(s), customFields: s.customFields || {}, formInvite: s.formInvite || null,
        paymentConfirmed: paid.has(s._id) || Boolean(s.formFeeRef),
        formReceipt: paid.get(s._id)?.receipt || '', formPaidAt: paid.get(s._id)?.paidAt || null,
      }))
      .sort((a, b) => new Date(b.cardIssuedAt || b.registrationCompletedAt || b.formPaidAt || 0) - new Date(a.cardIssuedAt || a.registrationCompletedAt || a.formPaidAt || 0));
    res.json({ data });
  }));

  /** Sends the registration form, free of charge, to students the executives choose. Each student receives it once, and never after paying. */
  router.post('/members/send-form', auth, validate(z.object({
    studentIds: z.array(z.string().min(1).max(80)).min(1, 'Choose at least one student.').max(500, 'Send to at most 500 students at a time.'),
  })), handle((req, res) => oneSendAtATime(async () => {
    const paid = new Set((await store.all('formFees')).filter((f) => (f.purpose || 'membership') === 'membership' && f.status === 'paid').map((f) => f.studentRef));
    const invite = { sentAt: new Date().toISOString(), sentBy: req.admin.name || req.admin.email };
    const sent = [];
    let skipped = 0;
    const send = async (id) => {
      let student = await store.get('students', id);
      if (!student) {
        // An executive who has never opened Membership has no student record yet.
        const admin = await store.get('admins', id);
        if (admin) student = await memberRecordFor(admin);
      }
      if (!student || student.formInvite || paid.has(student._id) || student.memberNumber || student.registrationCompletedAt) { skipped += 1; return; }
      await store.update('students', student._id, { formInvite: invite });
      sent.push(student._id);
    };
    const ids = [...new Set(req.body.studentIds)];
    // A few at a time, so a long list is quick without crowding the database.
    for (let index = 0; index < ids.length; index += 10) await Promise.all(ids.slice(index, index + 10).map(send));
    if (sent.length) {
      await notify({ audience: 'selected', recipients: sent, type: 'id-card', title: 'Your CUAITS membership form is ready', body: 'CUAITS has sent you the membership registration form. No payment is needed. Open your membership page to fill, preview and submit it.', href: '/dashboard/membership', email: true });
    }
    res.json({ sent: sent.length, skipped });
  })));

  const shortText = (max) => z.string().trim().max(max).optional();
  router.post('/members/:id/issue-card', auth, validate(z.object({
    approvedBy: shortText(120), position: shortText(80), memberPosition: shortText(80), signature: signature.optional(), date: shortText(20), memberNumber: shortText(40),
    expiryDate: z.union([z.literal(''), z.iso.date()]).optional(),
  })), handle(async (req, res) => {
    const student = await store.get('students', req.params.id);
    if (!student) return res.status(404).json({ message: 'Student not found.' });
    if (!student.registrationCompletedAt && !student.memberNumber) return res.status(400).json({ message: 'This student has not completed the registration form yet.' });
    if (!student.memberNumber && !student.formInvite && await feeFor('idCard') > 0 && (await latestFormFee(student._id, 'idCard'))?.status !== 'paid') {
      return res.status(403).json({ message: 'This student has not paid the ID card fee.' });
    }
    const official = {
      approvedBy: req.body.approvedBy || student.officialApprovedBy || '',
      position: req.body.position || student.officialPosition || '',
      signature: req.body.signature || student.officialSignature || '',
      date: req.body.date || student.officialDate || '',
    };
    if (Object.values(official).some((value) => !value)) return res.status(400).json({ message: 'Complete FOR OFFICIAL USE ONLY (approved by, position, signature, and date) before generating the ID card.' });
    const card = { ...(student.idCard || registrationCard(student)) };
    if (['fullName', 'studentId', 'photo'].some((key) => !String(card[key] || '').trim())) return res.status(400).json({ message: 'The registration is missing the photo, full name or student ID.' });
    const memberNumber = String(req.body.memberNumber || student.memberNumber || student.formNumber || await nextMemberNumber()).trim().toUpperCase();
    if (await store.find('students', (s) => s._id !== student._id && String(s.memberNumber || '').toUpperCase() === memberNumber)) {
      return res.status(409).json({ message: 'That membership number is already assigned.' });
    }
    // The member's own position goes on the card; `official.position` is that of the person approving.
    const position = req.body.memberPosition || student.idCard?.position || student.position || 'Member';
    const now = new Date().toISOString();
    const issued = await store.update('students', student._id, {
      memberNumber, position, membershipStatus: 'active',
      officialApprovedBy: official.approvedBy, officialPosition: official.position, officialSignature: official.signature, officialDate: official.date,
      cardIssuedAt: student.cardIssuedAt || now, cardSentAt: now, cardIssuedBy: req.admin.name || req.admin.email,
      idCard: { ...card, position, memberNumber, ...(req.body.expiryDate !== undefined ? { expiryDate: req.body.expiryDate } : {}) },
    });
    await notify({ audience: 'selected', recipients: [issued._id], type: 'id-card', title: 'Your CUAITS ID card is ready', body: `Membership number ${memberNumber}.`, href: '/dashboard/membership', refId: issued._id, email: true });
    res.json({ student: studentView(issued), sent: true });
  }));

  /* ---------- ID card expiry: a default for every card, or a date for one member ---------- */
  const expiryShape = validate(z.object({ expiryDate: z.union([z.literal(''), z.iso.date('Choose a valid date.')]) }));
  router.put('/forms/idCard/expiry', auth, expiryShape, handle(async (req, res) => res.json({ data: await saveCardExpiry(req.body.expiryDate) })));
  router.patch('/members/:id/expiry', auth, expiryShape, handle(async (req, res) => {
    const student = await store.get('students', req.params.id);
    if (!student) return res.status(404).json({ message: 'Student not found.' });
    const card = { ...(student.idCard || registrationCard(student)), expiryDate: req.body.expiryDate };
    res.json({ student: studentView(await store.update('students', student._id, { idCard: card })) });
  }));

  return router;
}
