/** Self-service account changes (email, student profile picture) and executive role management. */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, readSession, studentAuth, superAdminOnly } from '../lib/session.js';
import { handle, universityEmail, validate } from '../lib/validation.js';
import { receiveFile, removeFile, saveFile } from '../services/storage.js';
import { sendEmail } from '../lib/mailer.js';
import { notify } from '../services/notifications.js';
import { studentView } from '../lib/members.js';

const CODE_MINUTES = 10;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const newCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
const emailOf = (value) => String(value || '').toLowerCase();

const limiter = (max) => rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many attempts. Try again later.' } });

export default function accountRoutes() {
  const router = Router();
  const anyAccount = handle(async (req, res, next) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Authentication required.' });
    req.account = session.account;
    req.collection = session.type === 'admin' ? 'admins' : 'students';
    return next();
  });

  /** True when another person already uses the address. A promoted executive's two records count as one person. */
  const emailTaken = async (email, account) => {
    const mine = emailOf(account.email);
    const others = [...await store.all('admins'), ...await store.all('students')]
      .filter((item) => item._id !== account._id && emailOf(item.email) !== mine);
    return others.some((item) => emailOf(item.email) === email);
  };

  /* ---------- Changing the sign-in email: only to a university address proven by an emailed code ---------- */
  router.post('/auth/email-change/request', limiter(6), anyAccount, validate(z.object({ email: universityEmail, password: z.string().max(200).optional() })), handle(async (req, res) => {
    const { email, password } = req.body;
    // Google accounts have no password of their own; the emailed code is their proof.
    if (req.account.authProvider !== 'google' && !(await bcrypt.compare(password || '', req.account.password))) {
      return res.status(400).json({ message: 'Your current password is not correct.' });
    }
    if (email === emailOf(req.account.email)) return res.status(400).json({ message: 'That is already your email.' });
    if (await emailTaken(email, req.account)) return res.status(409).json({ message: 'Another account already uses this email.' });
    const code = newCode();
    await sendEmail({
      to: email, subject: 'Confirm your new CUAITS email',
      paragraphs: [`Enter this code in CUAITS to change your sign-in email to ${email}.`], code,
      footnote: `The code expires in ${CODE_MINUTES} minutes. Ignore this email if you did not ask for it.`,
    });
    for (const old of (await store.all('emailChanges')).filter((c) => c.accountId === req.account._id)) await store.remove('emailChanges', old._id);
    await store.insert('emailChanges', { accountId: req.account._id, newEmail: email, codeHash: sha256(code), attempts: 0, expiresAt: new Date(Date.now() + CODE_MINUTES * 60000).toISOString() });
    return res.status(202).json({ message: `We sent a 6-character code to ${email}.` });
  }));

  router.post('/auth/email-change/confirm', limiter(20), anyAccount, validate(z.object({ code: z.string().trim().toUpperCase().length(6, 'Enter the 6-character code.') })), handle(async (req, res) => {
    const pending = (await store.all('emailChanges')).find((c) => c.accountId === req.account._id);
    if (!pending || new Date(pending.expiresAt) < new Date()) return res.status(400).json({ message: 'This code has expired. Request a new one.' });
    const counted = await store.adjust('emailChanges', pending._id, 'attempts', 1);
    if (!counted || counted.attempts > 5) return res.status(429).json({ message: 'Too many wrong codes. Request a new code.' });
    if (!timingSafeEqual(Buffer.from(sha256(req.body.code), 'hex'), Buffer.from(pending.codeHash, 'hex'))) return res.status(400).json({ message: 'That code is not correct.' });
    const email = pending.newEmail;
    if (await emailTaken(email, req.account)) return res.status(409).json({ message: 'Another account already uses this email.' });
    const oldEmail = emailOf(req.account.email);
    // Old addresses are remembered so an election cannot be voted in twice by changing email.
    const previousEmails = [...new Set([...(req.account.previousEmails || []), oldEmail])];
    let updated;
    for (const collection of ['students', 'admins']) {
      for (const record of (await store.all(collection)).filter((r) => r._id === req.account._id || emailOf(r.email) === oldEmail)) {
        const saved = await store.update(collection, record._id, { email, previousEmails, ...(record.universityEmail && emailOf(record.universityEmail) === oldEmail ? { universityEmail: email } : {}) });
        if (record._id === req.account._id) updated = saved;
      }
    }
    // The verified list moves with the person, so the old address cannot register a second account.
    const verified = await store.all('verifiedStudents');
    const entry = verified.find((v) => emailOf(v.email) === oldEmail);
    if (entry && verified.some((v) => emailOf(v.email) === email)) await store.remove('verifiedStudents', entry._id);
    else if (entry) await store.update('verifiedStudents', entry._id, { email });
    await store.remove('emailChanges', pending._id);
    sendEmail({ to: oldEmail, subject: 'Your CUAITS email was changed', paragraphs: [`The sign-in email on your CUAITS account was changed to ${email}.`, 'If this was not you, contact the CUAITS executives immediately.'] })
      .catch((error) => console.error('Email change notice failed:', error.message));
    return res.json({ email: updated.email, message: 'Your email was changed.' });
  }));

  /* ---------- Student profile picture (separate from the passport photo on the ID card) ---------- */
  router.patch('/auth/student/me/photo', studentAuth, receiveFile('photo', { kinds: ['image'], maxMb: 5 }), handle(async (req, res) => {
    const previous = req.student.profilePhoto || '';
    let profilePhoto;
    if (req.file) profilePhoto = await saveFile('profiles', req.file.buffer, req.fileType);
    else if (req.body?.removePhoto === 'true') profilePhoto = '';
    else return res.status(400).json({ message: 'Choose a picture.' });
    const updated = await store.update('students', req.student._id, { profilePhoto });
    if (previous.startsWith('/uploads/profiles/')) await removeFile(previous).catch((error) => console.error('Old picture was not deleted:', error.message));
    return res.json({ student: studentView(updated) });
  }));

  /* ---------- Roles: only the president may make or remove executives ---------- */
  router.put('/accounts/:id/role', auth, superAdminOnly, validate(z.object({ role: z.enum(['admin', 'student']) })), handle(async (req, res) => {
    const student = await store.get('students', req.params.id);
    if (!student) return res.status(404).json({ message: 'Student account not found.' });
    const admin = (await store.all('admins')).find((a) => emailOf(a.email) === emailOf(student.email));
    if (req.body.role === 'admin') {
      if (admin) return res.status(409).json({ message: 'This person is already an executive.' });
      await store.insert('admins', {
        name: student.fullName, email: student.email, password: student.password, role: 'admin', studentRef: student._id,
        studentId: student.studentId || '', phone: student.phone || '', photo: student.profilePhoto || '', authProvider: student.authProvider || 'password', tokenVersion: 0,
      });
      // Ends their student session so the next sign-in opens the executive console.
      await store.update('students', student._id, { tokenVersion: (student.tokenVersion || 0) + 1 });
      await notify({ audience: 'selected', recipients: [student._id], type: 'account', title: 'You are now a CUAITS executive', body: 'Sign in again to open the executive console.', href: '/login', email: true });
      return res.json({ role: 'admin' });
    }
    if (!admin) return res.status(409).json({ message: 'This person is not an executive.' });
    if (admin._id === req.admin._id) return res.status(400).json({ message: 'You cannot remove your own executive role.' });
    if (admin.role === 'super-admin') return res.status(400).json({ message: 'The president account cannot be changed here.' });
    await store.update('students', student._id, { password: admin.password, tokenVersion: (student.tokenVersion || 0) + 1 });
    await store.remove('admins', admin._id);
    return res.json({ role: 'student' });
  }));

  return router;
}
