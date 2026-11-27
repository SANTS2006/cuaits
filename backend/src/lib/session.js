import jwt from 'jsonwebtoken';
import { store } from '../store.js';

/** "Remember me" keeps a session for 30 days; otherwise it lasts 8 hours. */
export const signSession = (account, type, remember = false) => jwt.sign(
  { id: account._id, type, v: account.tokenVersion || 0, ...(account.role ? { role: account.role } : {}) },
  process.env.JWT_SECRET,
  { expiresIn: remember ? '30d' : '8h', algorithm: 'HS256' },
);

export const readSession = async (req) => {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  let payload;
  try { payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); } catch { return null; }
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
    req[key] = session.account;
    next();
  } catch (error) { next(error); }
};

export const auth = requireType('admin', 'admin', 'Authentication required.');
export const studentAuth = requireType('student', 'student', 'Student authentication required.');
export const peekAdmin = async (req) => {
  const session = await readSession(req);
  return session?.type === 'admin' ? session.account : null;
};
