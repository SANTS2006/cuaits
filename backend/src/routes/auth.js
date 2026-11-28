import { needsProfile, realStudentId } from '../lib/members.js';
import { Router } from 'express';
import { passwordGuard, perPerson } from '../lib/limits.js';
import jwt from 'jsonwebtoken';
import { revoke } from '../lib/revoked.js';
import bcrypt from '../lib/password.js';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { store } from '../store.js';
import { receiveFile, removeFile, saveFile } from '../services/storage.js';
import { PROGRAM_MESSAGE, activePrograms, createProgram, findProgram } from '../services/definitions.js';
import { memberRecordFor } from '../lib/memberRecord.js';
import { googleReady, verifyGoogleCredential } from '../googleAuth.js';
import { appUrl, sendEmail } from '../lib/mailer.js';
import { EMAIL_RULE_MESSAGE, handle, isUniversityEmail, optionalPhone, phoneNumber, strongPassword, text, universityEmail, validate } from '../lib/validation.js';
import { auth, readSession, signSession, studentAuth } from '../lib/session.js';

const NOT_VERIFIED = 'This email is not on the verified students list. Please contact the CUAITS president.';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alike characters
const CODE_MINUTES = 15;
const RESET_MINUTES = 30;
const MAX_CODE_ATTEMPTS = 5;

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const sameHash = (a, b) => timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
const expiry = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
/** Six random characters, always mixing letters and digits. */
const newCode = () => {
  let code = '';
  do code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  while (!/[A-Z]/.test(code) || !/\d/.test(code));
  return code;
};
const byEmail = (collection, email) => (collection === 'emailCodes'
  ? store.find(collection, (item) => String(item.email).toLowerCase() === email)
  : store.byEmail(collection, email));
const NO_ACCOUNT_HASH = await bcrypt.hash(randomUUID(), 12);
export const isVerifiedStudent = async (email) => Boolean(await byEmail('verifiedStudents', email));

const limiter = (max, message) => perPerson(max, message);
const loginLimit = passwordGuard;

const adminView = (admin) => ({
  authProvider: admin.authProvider || 'password',
  id: admin._id, name: admin.name, email: admin.email, role: admin.role, photo: admin.photo || '',
  studentId: admin.studentId || '', phone: admin.phone || '',
});

export default function authRoutes({ studentView, notify }) {
  const router = Router();
  const level = z.enum(['1', '2', '3', '4'], { error: 'Choose your level.' });
  const programName = z.string().trim().min(2, 'Enter your program.').max(150).regex(/\p{L}{2}/u, 'Enter the name of your program.');
  /**
   * The program to save. A typed one must be new; a chosen one must be on the list. `current` is what the
   * person already has, which stays valid.
   */
  const useProgram = async (value, isNew, who, current = '') => {
    if (!isNew) {
      if (current && value === current) return current;
      const listed = await findProgram(value);
      if (listed && listed.active !== false) return listed.name;
      throw Object.assign(new Error('Choose your program from the dropdown, or choose “Program not seen” to add it.'), { status: 400 });
    }
    const name = await createProgram(value, who);
    await notify?.({ audience: 'admins', type: 'account', title: 'New program added', body: `${who} added “${name}” to the programs list.`, href: '/admin/programs' });
    return name;
  };
  router.get('/config', (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' }));

  /** One sign-in form serves both executives and students. */
  const signIn = (allowAdmin, allowStudent) => handle(async (req, res) => {
    const { email, password, remember } = req.body;
    const admin = allowAdmin ? await byEmail('admins', email) : null;
    const student = !admin && allowStudent ? await byEmail('students', email) : null;
    const account = admin || student;
    const matches = await bcrypt.compare(password, account?.password || NO_ACCOUNT_HASH);
    if (!account || !matches) return res.status(401).json({ message: 'Invalid email or password.' });
    const role = admin ? 'admin' : 'student';
    res.json({ role, token: signSession(account, role, remember), ...(admin ? { admin: adminView(admin) } : { student: studentView(student) }) });
  });
  const credentials = z.object({ email: universityEmail, password: z.string().min(1, 'Enter your password.').max(200), remember: z.boolean().optional() });
  router.post('/signin', loginLimit(), validate(credentials), signIn(true, true));
  router.post('/login', loginLimit(), validate(credentials), signIn(true, false));
  router.post('/student/login', loginLimit(), validate(credentials), signIn(false, true));

  /* Registration: the account is only created after the emailed code is confirmed. */
  const registration = z.object({
    fullName: text(100), email: universityEmail, password: strongPassword,
    acceptTerms: z.literal(true, { error: 'You must agree to the Terms of Use and Privacy Policy.' }),
  });
  const issueCode = async (email, fullName) => {
    const code = newCode();
    await sendEmail({
      to: email,
      subject: 'Confirm your CUAITS email',
      paragraphs: [`Hello ${fullName},`, 'Enter this code to finish creating your CUAITS account.'],
      code,
      footnote: `The code expires in ${CODE_MINUTES} minutes. Ignore this email if you did not request it.`,
    });
    return { codeHash: sha256(code), expiresAt: expiry(CODE_MINUTES), attempts: 0, sentAt: new Date().toISOString() };
  };
  const isTaken = async (email) => Boolean(await byEmail('students', email)) || Boolean(await byEmail('admins', email));
  /** Holds a sign-up until its emailed code is confirmed. */
  const holdSignUp = async (email, profile) => {
    const pendingCode = await issueCode(email, profile.fullName);
    for (const old of (await store.all('emailCodes')).filter((item) => item.email === email)) await store.remove('emailCodes', old._id);
    await store.insert('emailCodes', { email, profile, termsAcceptedAt: new Date().toISOString(), ...pendingCode });
  };
  const PENDING_MESSAGE = 'We sent a 6-character code to your university email.';

  router.post('/student/register', limiter(10, 'Too many registration attempts. Try again later.'), validate(registration), handle(async (req, res) => {
    const { password, acceptTerms: _accepted, ...profile } = req.body;
    if (!(await isVerifiedStudent(profile.email))) return res.status(403).json({ message: NOT_VERIFIED });
    if (await isTaken(profile.email)) return res.status(409).json({ message: 'An account already exists with this email.' });
    await holdSignUp(profile.email, { ...profile, password: await bcrypt.hash(password, 12) });
    res.status(202).json({ pending: true, email: profile.email, message: PENDING_MESSAGE });
  }));

  router.post('/student/register/resend', limiter(5, 'Too many code requests. Try again later.'), validate(z.object({ email: universityEmail })), handle(async (req, res) => {
    const pending = await byEmail('emailCodes', req.body.email);
    if (pending) {
      if (Date.now() - new Date(pending.sentAt).getTime() < 60000) return res.status(429).json({ message: 'Wait a minute before requesting another code.' });
      await store.update('emailCodes', pending._id, await issueCode(pending.email, pending.profile.fullName));
    }
    res.json({ message: 'If a registration is waiting for this email, a new code is on its way.' });
  }));

  router.post('/student/register/confirm', limiter(20, 'Too many attempts. Try again later.'), validate(z.object({
    email: universityEmail,
    code: z.string().trim().toUpperCase().length(6, 'Enter the 6-character code.'),
    remember: z.boolean().optional(),
  })), handle(async (req, res) => {
    const pending = await byEmail('emailCodes', req.body.email);
    if (!pending || new Date(pending.expiresAt) < new Date()) return res.status(400).json({ message: 'This code has expired. Register again or request a new code.' });
    // Count the attempt atomically before comparing, so parallel guesses cannot skip the limit.
    const counted = await store.adjust('emailCodes', pending._id, 'attempts', 1);
    if (!counted || counted.attempts > MAX_CODE_ATTEMPTS) return res.status(429).json({ message: 'Too many wrong codes. Request a new code.' });
    if (!sameHash(sha256(req.body.code), pending.codeHash)) return res.status(400).json({ message: 'That code is not correct.' });
    if (!(await isVerifiedStudent(pending.email))) return res.status(403).json({ message: NOT_VERIFIED });
    if (await isTaken(pending.email)) return res.status(409).json({ message: 'An account already exists with this email.' });
    const student = await store.insert('students', {
      studentId: '', phone: '', programme: '', departmentLevel: '', ...pending.profile, membershipStatus: 'none', emailVerifiedAt: new Date().toISOString(), termsAcceptedAt: pending.termsAcceptedAt,
    });
    await store.remove('emailCodes', pending._id);
    await notify?.({ audience: 'admins', type: 'account', title: 'New student account', body: `${student.fullName} registered.`, href: '/admin/verified-students/registered' });
    res.status(201).json({ role: 'student', token: signSession(student, 'student', req.body.remember), student: studentView(student) });
  }));

  router.post('/google', loginLimit(), validate(z.object({ credential: z.string().min(20).max(4096), remember: z.boolean().optional() })), handle(async (req, res) => {
    if (!googleReady()) return res.status(503).json({ message: 'Google sign-in is not configured.' });
    let profile;
    try { profile = await verifyGoogleCredential(req.body.credential); }
    catch (error) { return res.status(error.status || 401).json({ message: 'Google sign-in failed.' }); }
    if (!isUniversityEmail(profile.email)) return res.status(403).json({ message: EMAIL_RULE_MESSAGE });
    const admin = await byEmail('admins', profile.email);
    if (admin) return res.json({ role: 'admin', token: signSession(admin, 'admin', req.body.remember), admin: adminView(admin) });
    let student = await byEmail('students', profile.email);
    if (!student) {
      if (!(await isVerifiedStudent(profile.email))) return res.status(403).json({ message: NOT_VERIFIED });
      // A new Google account is also created only after its emailed code is confirmed.
      const pending = await byEmail('emailCodes', profile.email);
      const justSent = pending?.profile?.googleId === profile.googleId && Date.now() - new Date(pending.sentAt).getTime() < 60000;
      if (!justSent) {
        await holdSignUp(profile.email, {
          fullName: profile.name, email: profile.email, password: await bcrypt.hash(randomUUID(), 12),
          googleId: profile.googleId, authProvider: 'google', avatar: profile.picture,
        });
      }
      return res.status(202).json({ pending: true, email: profile.email, message: PENDING_MESSAGE });
    }
    if (!student.googleId) {
      student = await store.update('students', student._id, { googleId: profile.googleId, avatar: student.avatar || profile.picture });
    }
    res.json({ role: 'student', token: signSession(student, 'student', req.body.remember), student: studentView(student) });
  }));

  /* Forgot password: a single-use, hashed, expiring link sent by email. */
  const RESET_REPLY = { message: 'If an account exists for this email, a reset link has been sent.' };
  router.post('/password/forgot', limiter(5, 'Too many reset requests. Try again later.'), validate(z.object({ email: universityEmail })), handle(async (req, res) => {
    const admin = await byEmail('admins', req.body.email);
    const account = admin || await byEmail('students', req.body.email);
    if (account) {
      const token = randomBytes(32).toString('hex');
      for (const old of (await store.all('passwordResets')).filter((r) => r.accountId === account._id)) await store.remove('passwordResets', old._id);
      await store.insert('passwordResets', { tokenHash: sha256(token), accountId: account._id, collection: admin ? 'admins' : 'students', expiresAt: expiry(RESET_MINUTES) });
      // Not awaited, so response time does not reveal whether the account exists.
      // The token travels in the URL fragment so it never reaches server logs.
      sendEmail({
        to: account.email,
        subject: 'Reset your CUAITS password',
        paragraphs: ['We received a request to reset your password.'],
        button: { label: 'Reset password', url: `${appUrl()}/reset-password#token=${token}` },
        footnote: `The link works once and expires in ${RESET_MINUTES} minutes. Ignore this email if you did not ask for it.`,
      }).catch((error) => console.error('Password reset email failed:', error.message));
    }
    res.json(RESET_REPLY);
  }));

  router.post('/password/reset', limiter(10, 'Too many attempts. Try again later.'), validate(z.object({
    token: z.string().regex(/^[a-f0-9]{64}$/, 'This reset link is not valid.'),
    password: strongPassword,
  })), handle(async (req, res) => {
    const hash = sha256(req.body.token);
    const reset = await store.find('passwordResets', (r) => r.tokenHash === hash);
    // Removing first guarantees the link can only be used once.
    const claimed = reset && await store.remove('passwordResets', reset._id);
    if (!claimed || new Date(claimed.expiresAt) < new Date()) return res.status(400).json({ message: 'This reset link has expired. Request a new one.' });
    const account = await store.get(claimed.collection, claimed.accountId);
    if (!account) return res.status(400).json({ message: 'This reset link is not valid.' });
    await store.update(claimed.collection, account._id, { password: await bcrypt.hash(req.body.password, 12), tokenVersion: (account.tokenVersion || 0) + 1 });
    res.json({ message: 'Your password was changed. Sign in with the new password.' });
  }));

  router.post('/password/change', loginLimit(), validate(z.object({ currentPassword: z.string().min(1).max(200), newPassword: strongPassword })), handle(async (req, res) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Authentication required.' });
    const collection = session.type === 'admin' ? 'admins' : 'students';
    if (!(await bcrypt.compare(req.body.currentPassword, session.account.password))) return res.status(400).json({ message: 'Your current password is not correct.' });
    const updated = await store.update(collection, session.account._id, { password: await bcrypt.hash(req.body.newPassword, 12), tokenVersion: (session.account.tokenVersion || 0) + 1 });
    res.json({ message: 'Password changed.', token: signSession(updated, session.type) });
  }));

  router.get('/me', handle(async (req, res) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Authentication required.' });
    res.json({ role: session.type, user: session.type === 'admin' ? adminView(session.account) : studentView(session.account) });
  }));
  router.get('/admin/me', auth, (req, res) => res.json({ admin: adminView(req.admin) }));
  const ownView = (s) => ({
    ...studentView(s), createdAt: s.createdAt, authProvider: s.authProvider || 'password',
    emailVerifiedAt: s.emailVerifiedAt || null, termsAcceptedAt: s.termsAcceptedAt || null,
  });
  router.get('/admin/member', auth, handle(async (req, res) => res.json({ student: ownView(await memberRecordFor(req.admin)) })));
  router.get('/student/me', studentAuth, (req, res) => res.json({ student: ownView(req.student) }));
  router.patch('/admin/me', auth, receiveFile('photo', { kinds: ['image'], maxMb: 5 }), validate(z.object({
    name: text(100), studentId: z.string().trim().max(100).optional(), phone: optionalPhone, removePhoto: z.enum(['true']).optional(),
    programme: programName.optional(), level: level.optional(), newProgram: z.enum(['true']).optional(),
  })), handle(async (req, res) => {
    const { removePhoto, programme: wanted, newProgram, level: chosenLevel, ...patch } = req.body;
    // The program is checked first, so a refused one leaves nothing half saved.
    const mine = (await store.all('students')).find((s) => String(s.email).toLowerCase() === String(req.admin.email).toLowerCase());
    const locked = Boolean(mine?.registrationCompletedAt || mine?.memberNumber);
    const programme = wanted && !locked ? await useProgram(wanted, Boolean(newProgram), req.admin.name, mine?.programme) : '';
    const previous = req.admin.photo || '';
    if (req.file) patch.photo = await saveFile('profiles', req.file.buffer, req.fileType);
    else if (removePhoto) patch.photo = '';
    const updated = await store.update('admins', req.admin._id, patch);
    if (patch.photo !== undefined && previous.startsWith('/uploads/profiles/')) {
      await removeFile(previous).catch((error) => console.error('Old profile picture was not deleted:', error.message));
    }
    const record = programme || chosenLevel
      ? await memberRecordFor(updated)
      : (await store.all('students')).find((s) => String(s.email).toLowerCase() === String(updated.email).toLowerCase());
    // Once the membership form is submitted, those details are changed through membership instead.
    if (record && !record.registrationCompletedAt && !record.memberNumber) {
      const own = { fullName: updated.name, phone: updated.phone || record.phone || '' };
      const wanted = String(updated.studentId || '').toLowerCase();
      if (wanted && !(await store.find('students', (s) => s._id !== record._id && String(s.studentId || '').toLowerCase() === wanted))) own.studentId = updated.studentId;
      if (programme) own.programme = programme;
      if (chosenLevel) own.level = chosenLevel;
      await store.update('students', record._id, own);
    }
    res.json({ admin: adminView(updated) });
  }));
  // Ends this session on the server, so a copy of its token stops working too.
  router.post('/signout', handle(async (req, res) => {
    const [scheme, token] = String(req.headers.authorization || '').split(' ');
    if (scheme === 'Bearer' && token) {
      let payload;
      try { payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); } catch { payload = null; }
      if (payload?.jti) await revoke(payload.jti);
    }
    res.status(204).end();
  }));
  router.post('/student/complete-profile', studentAuth, validate(z.object({
    studentId: text(100), phone: phoneNumber, programme: programName, level, newProgram: z.boolean().optional(),
  })), handle(async (req, res) => {
    if (!needsProfile(req.student)) return res.status(409).json({ message: 'Your profile is already complete.' });
    // A student ID that is already set cannot be changed here.
    const studentId = realStudentId(req.student) || req.body.studentId;
    if (/^G-\d+$/.test(studentId)) return res.status(400).json({ message: 'Enter your university student ID.' });
    const taken = await store.find('students', (s) => s._id !== req.student._id && String(s.studentId || '').toLowerCase() === studentId.toLowerCase());
    if (taken) return res.status(409).json({ message: 'Another account already uses this student ID.' });
    const programme = await useProgram(req.body.programme, req.body.newProgram, req.student.fullName);
    const updated = await store.update('students', req.student._id, { studentId, phone: req.body.phone, programme, level: req.body.level });
    res.json({ student: studentView(updated) });
  }));
  router.patch('/student/me', studentAuth, validate(z.object({
    fullName: text(100).optional(), phone: optionalPhone, departmentLevel: z.string().trim().max(100).optional(),
    programme: z.string().trim().max(150).optional(), studentId: text(100).optional(), level: level.optional(),
  })), handle(async (req, res) => {
    if (req.body.phone === '') return res.status(400).json({ message: 'Your phone number is required.' });
    const patch = { ...req.body };
    const current = studentView(req.student).programme;
    if (!patch.level || patch.level === String(studentView(req.student).level || '')) delete patch.level;
    else if (req.student.registrationCompletedAt || req.student.memberNumber) {
      return res.status(400).json({ message: 'Your level is on your membership record. Ask an executive to change it.' });
    }
    if (!patch.programme || patch.programme === current) delete patch.programme;
    else if (req.student.registrationCompletedAt || req.student.memberNumber) {
      return res.status(400).json({ message: 'Your program is on your membership record. Ask an executive to change it.' });
    } else if (!(await activePrograms()).includes(patch.programme)) return res.status(400).json({ message: PROGRAM_MESSAGE });
    if (!patch.studentId || patch.studentId === req.student.studentId) delete patch.studentId;
    else {
      if (/^G-\d+$/.test(patch.studentId)) return res.status(400).json({ message: 'Enter your university student ID.' });
      const wanted = patch.studentId.toLowerCase();
      if (await store.find('students', (s) => s._id !== req.student._id && String(s.studentId || '').toLowerCase() === wanted)) {
        return res.status(409).json({ message: 'Another account already uses this student ID.' });
      }
    }
    // The ID card keeps the details shown after registration, so keep both in step.
    if (req.student.idCard && (patch.studentId || patch.fullName)) {
      patch.idCard = { ...req.student.idCard, ...(patch.studentId ? { studentId: patch.studentId } : {}), ...(patch.fullName ? { fullName: patch.fullName } : {}) };
    }
    // A new full name replaces the separate first, middle and surname.
    if (patch.fullName && patch.fullName !== studentView(req.student).fullName) patch.nameParts = false;
    res.json({ student: studentView(await store.update('students', req.student._id, patch)) });
  }));

  return router;
}
