/**
 * Audit trail: who did what, from where, and which records changed.
 * Entries can only be added and read; there is deliberately no route to edit or delete them.
 */
import { Router } from 'express';
import { z } from 'zod';
import { activity, searchAudit, store } from '../store.js';
import { auth, readSession } from '../lib/session.js';
import { handle, validate } from '../lib/validation.js';

const SECRET = /password|token|credential|secret|accesskey|^key$|^code$/i;

/** A copy of submitted data that is safe to keep: secrets are hidden and long values shortened. */
export function sanitize(value, depth = 0) {
  if (value === null || value === undefined) return value;
  // Drawn signatures are never copied into the activity log.
  if (typeof value === 'string' && value.startsWith('data:image/')) return '[signature]';
  if (typeof value === 'string') return value.length > 500 ? `${value.slice(0, 500)}… (${value.length} characters)` : value;
  if (typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || depth > 3) return '[not recorded]';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 60).map(([k, v]) => [k, SECRET.test(k) ? '[hidden]' : sanitize(v, depth + 1)]));
}

/* [method, path pattern, category, description] */
const RULES = [
  ['POST', /^\/audit\/visit$/, 'visit', 'Visited a page'],
  ['POST', /^\/auth\/(signin|login|student\/login)$/, 'authentication', 'Signed in'],
  ['POST', /^\/auth\/google$/, 'authentication', 'Signed in with Google'],
  ['POST', /^\/auth\/student\/complete-profile$/, 'profile', 'Completed their profile'],
  ['POST', /^\/auth\/signout$/, 'authentication', 'Signed out'],
  ['POST', /^\/auth\/student\/register$/, 'authentication', 'Started account registration'],
  ['POST', /^\/auth\/student\/register\/resend$/, 'authentication', 'Requested a new registration code'],
  ['POST', /^\/auth\/student\/register\/confirm$/, 'authentication', 'Confirmed email and created an account'],
  ['POST', /^\/auth\/password\/forgot$/, 'authentication', 'Requested a password reset'],
  ['POST', /^\/auth\/password\/reset$/, 'authentication', 'Reset a password'],
  ['POST', /^\/auth\/password\/change$/, 'authentication', 'Changed a password'],
  ['PATCH', /^\/auth\/(admin|student)\/me$/, 'profile', 'Updated their profile'],
  ['POST', /^\/student\/membership\/register$/, 'membership', 'Submitted the membership registration form'],
  ['POST', /^\/student\/form-fees$/, 'payment', 'Started a registration form payment'],
  ['POST', /^\/student\/id-card-fees$/, 'payment', 'Started an ID card payment'],
  ['POST', /^\/student\/form-fees\/[^/]+\/verify$/, 'payment', 'Checked a payment'],
  ['POST', /^\/student\/form-fees\/[^/]+\/cancel$/, 'payment', 'Cancelled a payment'],
  ['PATCH', /^\/form-fees\//, 'payment', 'Updated a form fee payment'],
  ['POST', /^\/members\/[^/]+\/issue-card$/, 'membership', 'Issued or resent an ID card'],
  ['POST', /^\/forms\/[^/]+\/template-image$/, 'forms', 'Uploaded a form or ID card picture'],
  ['PUT', /^\/forms\/[^/]+\/template$/, 'forms', 'Saved a form or ID card design'],
  ['PUT', /^\/forms\//, 'forms', 'Changed form settings'],
  ['POST', /^\/student\/elections\/[^/]+\/vote$/, 'voting', 'Cast a vote'],
  ['POST', /^\/elections\/[^/]+\/status$/, 'voting', 'Opened or closed an election'],
  [null, /^\/elections(\/[^/]+)?\/candidates/, 'voting', 'Changed election candidates'],
  ['POST', /^\/elections$/, 'voting', 'Created an election'],
  ['PUT', /^\/elections\//, 'voting', 'Changed election settings'],
  ['DELETE', /^\/elections\//, 'voting', 'Deleted an election'],
  ['POST', /^\/refunds$/, 'payment', 'Requested a refund'],
  ['POST', /^\/quiz-access\/pay$/, 'payment', 'Started the quiz payment'],
  ['POST', /^\/nomination\/pay$/, 'payment', 'Started a nomination form payment'],
  ['POST', /^\/nomination\/submit$/, 'nomination', 'Submitted a presidential nomination form'],
  ['PUT', /^\/nominations\/settings$/, 'nomination', 'Changed the nomination form settings'],
  ['POST', /^\/nominations\/[^/]+\/invite$/, 'nomination', 'Sent an interview invitation'],
  ['POST', /^\/nominations\/[^/]+\/decision$/, 'nomination', 'Decided a presidential nomination'],
  ['POST', /^\/nominations\/[^/]+\/resend$/, 'nomination', 'Sent a nomination message again'],
  ['POST', /^\/members\/send-form$/, 'membership', 'Sent the membership form to students'],
  ['PUT', /^\/quiz-payments\/price$/, 'payment', 'Changed the quiz price'],
  ['PUT', /^\/blogs\/[^/]+\/like$/, 'content', 'Liked or unliked an article'],
  ['POST', /^\/blogs\/[^/]+\/comments$/, 'content', 'Commented or replied on an article'],
  ['DELETE', /^\/blogs\/[^/]+\/comments\/[^/]+$/, 'content', 'Removed an article comment'],
  ['POST', /^\/blogs\/[^/]+\/shares$/, 'content', 'Shared an article link'],
  [null, /^\/blogs/, 'content', 'Changed a blog article'],
  ['PUT', /^\/page-content\//, 'content', 'Changed website page content'],
  ['POST', /^\/content-media$/, 'content', 'Uploaded website media'],
  [null, /^\/past-papers/, 'learning', 'Changed or downloaded past questions'],
  ['POST', /^\/community\/messages$/, 'community', 'Sent a community message'],
  [null, /^\/community\//, 'community', 'Community activity'],
  [null, /^\/donations/, 'donation', 'Donation activity'],
  ['POST', /^\/payouts$/, 'payment', 'Requested a withdrawal'],
  ['POST', /^\/payouts\/[^/]+\/check$/, 'payment', 'Checked a withdrawal'],
  [null, /^\/payout-accounts/, 'payment', 'Changed saved mobile money numbers'],
  ['PUT', /^\/accounts\/[^/]+\/role$/, 'account', 'Changed an account role'],
  ['POST', /^\/auth\/email-change\/request$/, 'profile', 'Requested an email change'],
  ['POST', /^\/auth\/email-change\/confirm$/, 'profile', 'Changed their email'],
  [null, /\/expiry$/, 'membership', 'Changed an ID card expiry date'],
  ['POST', /^\/events\/[^/]+\/register$/, 'events', 'Registered for an event'],
  ['POST', /^\/contact\/[^/]+\/reply$/, 'contact', 'Replied to a contact message'],
  ['POST', /^\/webhooks\//, 'payment', 'Payment provider notification'],
  ['GET', /^\/records\/[^/]+\/file$/, 'records', 'Downloaded a private record'],
];
const VERBS = { POST: 'Created', PUT: 'Updated', PATCH: 'Updated', DELETE: 'Deleted' };

export function describe(method, path) {
  const rule = RULES.find(([m, pattern]) => (!m || m === method) && pattern.test(path));
  if (rule) return { category: rule[2], action: rule[3] };
  const resource = path.split('/').filter(Boolean)[0] || 'system';
  return { category: resource, action: `${VERBS[method] || method}: ${resource.replaceAll('-', ' ')}` };
}

const actorFrom = (type, account) => ({
  actorType: type === 'admin' ? 'executive' : 'student', actorId: account._id || account.id || '',
  actorName: account.name || account.fullName || '', actorEmail: account.email || '', actorStudentId: account.studentId || '',
});

export function auditTrail(req, res, next) {
  const method = req.method;
  const path = req.path.replace(/^\/v1/, '').replace(/\/+$/, '') || '/';
  const download = method === 'GET' && /^\/(records|past-papers)\/[^/]+\/file$/.test(path);
  if (!download && !['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next();

  // The session is read before the request runs: a password change ends the old session.
  const session = readSession(req).catch(() => null);
  let signedIn = null;
  const json = res.json.bind(res);
  res.json = (body) => {
    if (body?.role && (body.admin || body.student)) signedIn = actorFrom(body.role, body.admin || body.student);
    return json(body);
  };
  const ip = req.ip || '';
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  const changes = [];

  res.on('finish', async () => {
    try {
      const current = await session;
      if (res.locals.anonymous) {
        await store.insert('auditLogs', {
          actorType: 'guest', actorId: '', actorName: 'Anonymous', actorEmail: '', actorStudentId: '', category: 'complaints',
          action: 'Submitted an anonymous complaint', method, path, status: res.statusCode, outcome: res.statusCode < 400 ? 'success' : 'failed',
          ip: '', userAgent: '', changes: [], details: {}, file: null,
        });
        return;
      }
      const body = Buffer.isBuffer(req.body) ? {} : req.body || {};
      const webhook = path.startsWith('/webhooks/');
      const actor = signedIn
        || (current ? actorFrom(current.type, current.account) : null)
        || {
          actorType: webhook ? 'system' : 'guest', actorId: '', actorName: webhook ? 'Payment provider' : String(body.fullName || body.name || body.customerName || '').slice(0, 160),
          actorEmail: String(body.email || body.customerEmail || '').slice(0, 200), actorStudentId: String(body.studentId || '').slice(0, 100),
        };
      const { category, action } = describe(method, path);
      await store.insert('auditLogs', {
        ...actor, category, action: category === 'visit' ? `Visited ${String(body.path || '/').slice(0, 200)}` : action,
        method, path, status: res.statusCode, outcome: res.statusCode < 400 ? 'success' : 'failed', ip, userAgent, changes,
        details: category === 'visit' || /\/vote$/i.test(path) || path.startsWith('/community') || path.startsWith('/notifications/push') ? {} : sanitize(body),
        file: req.file ? { name: String(req.file.originalname).slice(0, 160), size: req.file.size, type: req.file.mimetype } : null,
      });
    } catch (error) {
      console.error('Audit entry was not saved:', error.message);
    }
  });
  // Every record the request adds, changes or removes is collected here.
  return activity.run(changes, next);
}

const day = z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).optional();

export default function auditRoutes() {
  const router = Router();
  // Page visits are recorded by auditTrail itself.
  router.post('/audit/visit', validate(z.object({ path: z.string().regex(/^\/[^?#]*$/).max(200) })), (req, res) => res.status(204).end());
  router.get('/audit-logs', auth, handle(async (req, res) => {
    const query = z.object({
      search: z.string().max(200).optional(), actorType: z.enum(['', 'executive', 'student', 'guest', 'system']).optional(),
      category: z.string().max(60).optional(), outcome: z.enum(['', 'success', 'failed']).optional(), from: day, to: day,
      page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(5000).default(25),
    }).safeParse(req.query);
    if (!query.success) return res.status(400).json({ message: 'Check the filters and try again.' });
    return res.json(await searchAudit(query.data));
  }));
  return router;
}
