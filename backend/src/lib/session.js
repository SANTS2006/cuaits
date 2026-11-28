import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { isRevoked } from './revoked.js';
import { store } from '../store.js';
import { needsProfile } from './members.js';
import { memberRecordFor } from './memberRecord.js';

/** A student who has not finished their profile may read, but not submit anything outside /auth. */
const profileBlocked = (req, type, account) => type === 'student' && req.method !== 'GET'
  && !req.originalUrl.startsWith('/api/v1/auth/') && needsProfile(account);
const PROFILE_MESSAGE = 'Complete your profile first.';

/** "Remember me" keeps a session for 30 days; otherwise it lasts 8 hours. */
export const signSession = (account, type, remember = false) => jwt.sign(
  { id: account._id, type, v: account.tokenVersion || 0, jti: randomUUID(), ...(account.role ? { role: account.role } : {}) },
  process.env.JWT_SECRET,
  { expiresIn: remember ? '30d' : '8h', algorithm: 'HS256' },
);

export const readSession = async (req) => {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  let payload;
  try { payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); } catch { return null; }
  if (await isRevoked(payload.jti)) return null;
  const type = payload.type === 'student' ? 'student' : 'admin';
  const account = await store.get(type === 'student' ? 'students' : 'admins', payload.id);
  // Changing the password bumps tokenVersion, which signs out every older session.
  if (!account || (account.tokenVersion || 0) !== (payload.v || 0)) return null;
  return { type, account };
};

const requireType = (type, key, message) => async (req, res, next) => {
  try {
    const session = await readSession(req);
    if (session?.type !== type) return res.status(401).json({ message });
    if (profileBlocked(req, session.type, session.account)) return res.status(403).json({ message: PROFILE_MESSAGE });
    req[key] = session.account;
    next();
  } catch (error) { next(error); }
};

export const auth = requireType('admin', 'admin', 'Authentication required.');
export const studentAuth = requireType('student', 'student', 'Student authentication required.');
export const superAdminOnly = (req, res, next) => (req.admin?.role === 'super-admin'
  ? next() : res.status(403).json({ message: 'Only the president account can do this.' }));
/** Membership is open to students and executives; `req.student` is the membership record either way. */
export const memberAuth = async (req, res, next) => {
  try {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Sign in to continue.' });
    if (profileBlocked(req, session.type, session.account)) return res.status(403).json({ message: PROFILE_MESSAGE });
    req.student = session.type === 'admin' ? await memberRecordFor(session.account) : session.account;
    return next();
  } catch (error) { return next(error); }
};

/** An active member has paid, registered and been issued an ID card. */
export const isActiveMember = (student) => student.membershipStatus === 'active' && Boolean(student.memberNumber);

/** Executives and active members only. */
export const activeMember = async (req, res, next) => {
  try {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Sign in to continue.' });
    if (session.type !== 'admin' && !isActiveMember(session.account)) {
      return res.status(403).json({ code: 'membership-required', message: 'This is available to active CUAITS members only.' });
    }
    req.account = session.account;
    req.accountType = session.type;
    if (session.type === 'admin') req.admin = session.account;
    return next();
  } catch (error) { return next(error); }
};

/** Voting is open to students and executives. */
export const voterAuth = async (req, res, next) => {
  try {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Sign in to vote.' });
    if (profileBlocked(req, session.type, session.account)) return res.status(403).json({ message: PROFILE_MESSAGE });
    req.voter = session.account;
    return next();
  } catch (error) { return next(error); }
};

export const peekAdmin = async (req) => {
  const session = await readSession(req);
  return session?.type === 'admin' ? session.account : null;
};
