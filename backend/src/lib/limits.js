/**
 * Rate limits. Many students share one campus network address, so limits count each person
 * (their account, or the email they are trying) and keep only a generous ceiling per address.
 */
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';

const QUARTER_HOUR = 15 * 60 * 1000;
const emailOf = (req) => String(req.body?.email || '').trim().toLowerCase().slice(0, 200);

/** The signed-in account, only when its token is genuine, so a made-up token cannot buy a fresh allowance. */
export function tokenOwner(req) {
  if (req.tokenOwner !== undefined) return req.tokenOwner;
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  let owner = '';
  if (scheme === 'Bearer' && token && token.length < 4096) {
    try { owner = String(jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }).id || ''); } catch { owner = ''; }
  }
  req.tokenOwner = owner;
  return owner;
}

const limiter = (max, keyGenerator, message, extra = {}) => rateLimit({
  windowMs: QUARTER_HOUR, max, keyGenerator, standardHeaders: true, legacyHeaders: false, message: { message }, ...extra,
});

/** Every API request. */
export const generalLimit = () => limiter(
  (req) => (tokenOwner(req) ? 3000 : 30000),
  (req) => (tokenOwner(req) ? `user:${tokenOwner(req)}` : `ip:${req.ip}`),
  'Too many requests. Try again shortly.',
);

/** For forms: `max` for each person, and a high ceiling for the whole network address. */
export const perPerson = (max, message = 'Too many attempts. Try again later.', ceiling = Math.max(1500, max * 50)) => [
  limiter(ceiling, (req) => `ip:${req.ip}`, message),
  limiter(max, (req) => (tokenOwner(req) ? `user:${tokenOwner(req)}` : `who:${req.ip}|${emailOf(req)}`), message),
];

/**
 * For passwords: only failures count. Ten for one email from one address, fifty for one account from
 * anywhere (slows guessing spread over many addresses), and a ceiling for each address.
 */
export const passwordGuard = () => {
  const failures = { skipSuccessfulRequests: true };
  const message = 'Too many failed attempts. Wait 15 minutes, or reset your password.';
  const who = (req) => emailOf(req) || tokenOwner(req) || 'unknown';
  return [
    limiter(300, (req) => `ip:${req.ip}`, message, failures),
    limiter(10, (req) => `pair:${req.ip}|${who(req)}`, message, failures),
    limiter(50, (req) => `account:${who(req)}`, message, failures),
  ];
};
