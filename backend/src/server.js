import 'dotenv/config';
import app from './app.js';
import { ensureSchema } from './db.js';
import { store } from './store.js';
import { saveAdmin } from './bootstrap.js';
const { sendDonationReminders } = await import('./routes/donations.js');
import { reconcilePendingPayments } from './services/payments.js';
import { objectStorageReady } from './services/storage.js';

const port = Number(process.env.PORT) || 5000;
const isProd = process.env.NODE_ENV === 'production';
const secret = process.env.JWT_SECRET || '';

const stop = (message) => { console.error(message); process.exit(1); };
if (secret.length < 32) stop('JWT_SECRET must be set to a random string of at least 32 characters.');
if (isProd && /local-development|change-before-deployment|replace-with/i.test(secret)) stop('JWT_SECRET is still a placeholder.');
if (isProd && !objectStorageReady()) stop('Object storage settings (AWS_*) are required in production.');

try { await ensureSchema(); }
catch (error) { stop(`Database setup failed: ${error.message}`); }

if (!(await store.all('admins')).length) {
  await saveAdmin()
    .then((admin) => console.log(`Created the first executive account: ${admin.email}`))
    .catch((error) => console.warn(`No executive account yet. ${error.message}`));
}

// Monthly and yearly donors are emailed when their next donation is due.
const remind = () => sendDonationReminders().catch((error) => console.error('Donation reminders failed:', error.message));
setTimeout(remind, 60 * 1000).unref();
setInterval(remind, 6 * 60 * 60 * 1000).unref();

// Catches payments whose webhook or return redirect never arrived.
setInterval(() => reconcilePendingPayments().catch((error) => console.error('Payment check failed:', error.message)), 5 * 60 * 1000).unref();

app.listen(port, isProd ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`CUAITS listening on port ${port} (${isProd ? 'production' : 'development'})`);
});
