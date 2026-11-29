import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { generalLimit } from './lib/limits.js';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { studentView } from './lib/members.js';
import { appUrl } from './lib/mailer.js';
import electionRoutes from './routes/elections.js';
import accountRoutes from './routes/accounts.js';
import paymentRoutes from './routes/payments.js';
import publishingRoutes from './routes/publishing.js';
import engagementRoutes from './routes/engagement.js';
import learningRoutes from './routes/learning.js';
import communityRoutes from './routes/community.js';
import donationRoutes from './routes/donations.js';
import quizRoutes from './routes/quizzes.js';
import quizPaymentRoutes from './routes/quizPayments.js';
import dashboardRoutes from './routes/dashboard.js';
import nominationRoutes from './routes/nominations.js';
import { originGuard } from './lib/security.js';
import { compressedAssets, compressedJson } from './lib/compress.js';
import { idempotency } from './lib/idempotency.js';
import auditRoutes, { auditTrail } from './services/audit.js';
import authRoutes from './routes/auth.js';
import contentRoutes from './routes/content.js';
import membershipRoutes from './routes/membership.js';
import shopRoutes from './routes/shop.js';
import adminModuleRoutes from './routes/adminModules.js';
import siteRoutes from './routes/site.js';
import notificationRoutes, { notify } from './services/notifications.js';
import { handleMonimeWebhook } from './services/payments.js';
import { mediaRoutes, uploadsDir } from './services/storage.js';

const isProd = process.env.NODE_ENV === 'production';
const here = dirname(fileURLToPath(import.meta.url));
const clientDir = join(here, '..', '..', 'frontend', 'dist');
const app = express();

if (isProd) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com/gsi/style'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      mediaSrc: ["'self'", 'blob:', 'https:'],
      connectSrc: ["'self'", 'https://accounts.google.com/gsi/'],
      frameSrc: ['https://accounts.google.com/gsi/', 'https://www.google.com', 'https://www.youtube-nocookie.com'],
      upgradeInsecureRequests: isProd ? [] : null,
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Google sign-in popup.
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use((req, res, next) => { res.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()'); next(); });

const allowedOrigins = (process.env.CORS_ORIGIN || (isProd ? 'https://cuaits.onrender.com' : 'https://cuaits.onrender.com,http://localhost:5173')).split(',').map((o) => o.trim()).filter(Boolean);
app.use('/api', cors({ origin: allowedOrigins }));
app.use('/api', originGuard(allowedOrigins));
// Query strings are read as plain text only, never as nested objects or lists.
app.set('query parser', 'simple');

// Only the path is logged: query strings can carry private checkout keys.
morgan.token('path', (req) => (req.originalUrl || req.url).split('?')[0]);
// Complaint submissions are not logged, so an anonymous one cannot be traced to an address.
const privateRequest = (req) => req.method === 'POST' && /\/complaints\/?$/.test((req.originalUrl || req.url).split('?')[0]);
if (process.env.NODE_ENV !== 'test') app.use(morgan(':remote-addr :method :path :status :response-time ms', { skip: privateRequest }));

app.use('/api', compressedJson);
app.use('/api', generalLimit());

// Records activity, so it is registered before every route that changes data.
app.use('/api', auditTrail);

// The webhook needs the raw body, so it is registered before the JSON parser.
app.post('/api/v1/webhooks/monime', express.raw({ type: '*/*', limit: '200kb' }), handleMonimeWebhook);
app.use(express.json({ limit: '200kb' }));
// A repeated submission is answered once.
app.use('/api', idempotency);
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// Private records are only reachable through their authenticated download route.
const blockPrivate = (req, res, next) => (/^[/\\]*private([/\\]|$)/i.test(decodeURIComponent(req.path)) ? res.status(404).end() : next());
app.use('/uploads', blockPrivate, mediaRoutes(), express.static(uploadsDir, {
  dotfiles: 'deny',
  index: false,
  fallthrough: false,
  setHeaders: (res) => res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }),
}));

app.get('/health', (req, res) => res.json({ ok: true, service: 'cuaits' }));

app.use('/api/v1', auditRoutes());
app.use('/api/v1', electionRoutes());
app.use('/api/v1', accountRoutes());
app.use('/api/v1', paymentRoutes());
app.use('/api/v1', publishingRoutes());
app.use('/api/v1', engagementRoutes());
app.use('/api/v1', learningRoutes());
app.use('/api/v1', communityRoutes());
app.use('/api/v1', donationRoutes());
app.use('/api/v1', quizRoutes());
app.use('/api/v1', quizPaymentRoutes());
app.use('/api/v1', dashboardRoutes());
app.use('/api/v1', nominationRoutes());
app.use('/api/v1/auth', authRoutes({ studentView, notify }));
app.use('/api/v1/notifications', notificationRoutes());
app.use('/api/v1', contentRoutes());
app.use('/api/v1', membershipRoutes());
app.use('/api/v1', shopRoutes());
app.use('/api/v1', adminModuleRoutes({ studentView }));
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));

app.use(siteRoutes({ appUrl }));
// Monime sends the browser back to success and cancel pages with a form POST. Reload them as a GET.
app.post(/^\/(?:payment|dashboard|shop|donate|admin)(?:\/|$)/, (req, res) => res.redirect(303, /^\/(?![/\\])/.test(req.originalUrl) ? req.originalUrl : '/'));
if (existsSync(clientDir)) {
  // The built frontend is served by this server (single-service deployment).
  app.use('/assets', compressedAssets(join(clientDir, 'assets')), express.static(join(clientDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(clientDir, { index: false }));
  app.get('*', (req, res) => res.sendFile(join(clientDir, 'index.html')));
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'The request body is not valid JSON.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ message: 'The request is too large.' });
  if (error instanceof URIError) return res.status(400).json({ message: 'Bad request.' });
  const status = Number(error.status || error.statusCode) || 500;
  if (status >= 500) console.error(error);
  // Internal details are never sent to the client.
  const safe = status === 404 ? 'Not found.' : (status < 500 || status === 502 || status === 503) ? error.message : 'An unexpected server error occurred.';
  res.status(status).json({ message: safe });
});

export default app;
