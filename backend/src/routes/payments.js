/**
 * Payments and funds: every Monime transaction, saved mobile money numbers and withdrawals.
 * Withdrawals are limited to the president, need their password, and carry an idempotency key so a
 * repeated request can never pay twice.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, superAdminOnly } from '../lib/session.js';
import { handle, text, validate } from '../lib/validation.js';
import { createPayout, getBalance, getPayout, monimeReady, toMinorUnits } from '../monime.js';
import { reconcilePendingPayments } from '../services/payments.js';
import { notify } from '../services/notifications.js';

export const PROVIDERS = { m17: 'Orange Money', m18: 'Afrimoney (Africell)' };
const HANGING_AFTER = 30 * 60 * 1000;
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);

/** One plain status for any payment record. */
export function outcomeOf(record, now = Date.now()) {
  if (['paid', 'fulfilled'].includes(record.status)) return 'successful';
  if (record.status === 'refunded') return 'refunded';
  if (record.monimeStatus === 'expired') return 'expired';
  if (record.monimeStatus === 'failed' || record.status === 'failed') return 'failed';
  if (record.status === 'cancelled') return 'cancelled';
  return now - new Date(record.createdAt).getTime() > HANGING_AFTER ? 'hanging' : 'pending';
}

const common = (record) => ({
  id: record._id, amount: Number(record.amount || 0), currency: 'SLE', outcome: outcomeOf(record), status: record.status,
  monimeStatus: record.monimeStatus || '', receipt: record.receipt || '', method: record.paymentMethod || 'monime',
  transactionRef: record.transactionRef || '', checkoutSessionId: record.checkoutSessionId || '', createdAt: record.createdAt,
  paidAt: record.paidAt || '', cancelledAt: record.cancelledAt || '', confirmedBy: record.confirmedBy || '', notes: record.adminNotes || '',
});

async function transactions() {
  const fees = (await store.all('formFees')).map((f) => ({
    ...common(f), type: f.purpose === 'idCard' ? 'ID card' : 'Registration form', purpose: f.title || (f.purpose === 'idCard' ? 'ID card fee' : 'Membership form fee'),
    payer: f.studentName || '', email: f.studentEmail || '', studentId: f.studentId || '', phone: '',
  }));
  const orders = (await store.all('orders')).map((o) => ({
    ...common(o), type: 'Shop', purpose: `${o.quantity || 1} x ${o.productName || 'Product'}`,
    payer: o.customerName || o.studentName || '', email: o.customerEmail || o.studentEmail || '', studentId: o.studentId || '', phone: o.customerPhone || o.phone || '',
  }));
  return [...fees, ...orders].sort(newest);
}

/** +232XXXXXXXX from the ways people usually type a Sierra Leone number. */
export function normalisePhone(value) {
  let digits = String(value || '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+232')) digits = digits.slice(4);
  else if (digits.startsWith('232')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return /^\d{8}$/.test(digits) ? `+232${digits}` : '';
}

const OPEN = ['sending', 'unconfirmed'];

/** Sends (or safely re-sends, with the same idempotency key) one withdrawal. */
async function send(payout) {
  try {
    const result = await createPayout({
      amountMinor: toMinorUnits(payout.amount), providerId: payout.provider, phoneNumber: payout.phone,
      idempotencyKey: payout.requestId, metadata: { payoutId: payout._id },
    });
    return store.update('payouts', payout._id, { status: result.status || 'pending', monimeId: result.id || '', failureReason: result.failureDetail?.message || result.failureDetail?.code || '' });
  } catch (error) {
    // A clear refusal means nothing was sent. Anything else is unknown and must not be assumed to have failed.
    const refused = error.status >= 400 && error.status < 500 && ![408, 409, 429].includes(error.status);
    return store.update('payouts', payout._id, {
      status: refused ? 'failed' : 'unconfirmed',
      failureReason: refused ? error.message : 'Monime did not confirm this request. Check your Monime dashboard, then use "Check again".',
    });
  }
}

async function refresh(payout) {
  if (!payout.monimeId || ['completed', 'failed'].includes(payout.status)) return payout;
  const result = await getPayout(payout.monimeId).catch(() => null);
  if (!result?.status || result.status === payout.status) return payout;
  return store.update('payouts', payout._id, { status: result.status, failureReason: result.failureDetail?.message || result.failureDetail?.code || '' });
}

export default function paymentRoutes() {
  const router = Router();

  router.get('/payments', auth, handle(async (req, res) => {
    const items = await transactions();
    const payouts = (await store.all('payouts')).sort(newest);
    const sum = (list) => list.reduce((total, item) => total + Number(item.amount), 0);
    const counts = {};
    for (const item of items) counts[item.outcome] = (counts[item.outcome] || 0) + 1;
    res.json({
      data: items, payouts, counts,
      accounts: (await store.all('payoutAccounts')).sort(newest),
      providers: PROVIDERS,
      canWithdraw: req.admin.role === 'super-admin',
      monimeReady: monimeReady(),
      summary: {
        collected: sum(items.filter((i) => i.outcome === 'successful' && i.method === 'monime')),
        waiting: sum(items.filter((i) => ['pending', 'hanging'].includes(i.outcome))),
        withdrawn: sum(payouts.filter((p) => p.status === 'completed')),
        balance: await getBalance().catch(() => null),
      },
    });
  }));

  router.post('/payments/sync', auth, handle(async (req, res) => {
    await reconcilePendingPayments();
    for (const payout of (await store.all('payouts')).slice(-50)) await refresh(payout);
    res.json({ message: 'Statuses checked with Monime.' });
  }));

  router.post('/payout-accounts', auth, superAdminOnly, validate(z.object({ name: text(100), provider: z.enum(Object.keys(PROVIDERS)), phone: text(20) })), handle(async (req, res) => {
    const phone = normalisePhone(req.body.phone);
    if (!phone) return res.status(400).json({ message: 'Enter a Sierra Leone mobile number, such as 076 123456.' });
    const data = await store.insert('payoutAccounts', { name: req.body.name, provider: req.body.provider, phone, addedBy: req.admin.name });
    return res.status(201).json({ data });
  }));
  router.delete('/payout-accounts/:id', auth, superAdminOnly, handle(async (req, res) => ((await store.remove('payoutAccounts', req.params.id))
    ? res.status(204).end() : res.status(404).json({ message: 'Not found.' }))));

  const withdrawLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyGenerator: (req) => req.admin._id, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many withdrawal attempts. Try again later.' } });
  let queue = Promise.resolve(); // One withdrawal is handled at a time.
  router.post('/payouts', auth, superAdminOnly, withdrawLimit, validate(z.object({
    accountId: text(80), amount: z.coerce.number().min(1, 'The smallest withdrawal is SLE 1.').max(1e7),
    password: z.string().min(1, 'Enter your password.').max(200), requestId: z.uuid(),
  })), handle(async (req, res) => {
    const task = queue.then(async () => {
      const { accountId, password, requestId } = req.body;
      const amount = Math.round(req.body.amount * 100) / 100;
      if (!monimeReady()) return res.status(503).json({ message: 'Monime is not configured.' });
      if (!(await bcrypt.compare(password, req.admin.password))) return res.status(400).json({ message: 'Your password is not correct.' });
      const account = await store.get('payoutAccounts', accountId);
      if (!account) return res.status(404).json({ message: 'Choose a saved mobile money number.' });
      const payouts = await store.all('payouts');
      if (payouts.some((p) => p.requestId === requestId)) return res.status(409).json({ message: 'This withdrawal was already submitted.' });
      if (payouts.some((p) => OPEN.includes(p.status))) return res.status(409).json({ message: 'An earlier withdrawal is not confirmed yet. Check it first.' });
      const balance = await getBalance().catch(() => null);
      if (balance !== null && amount > balance) return res.status(400).json({ message: `The Monime balance is only SLE ${balance.toLocaleString('en-US')}.` });
      const saved = await store.insert('payouts', {
        requestId, amount, currency: 'SLE', provider: account.provider, providerName: PROVIDERS[account.provider],
        phone: account.phone, accountName: account.name, status: 'sending', monimeId: '', failureReason: '', requestedBy: req.admin.name,
      });
      const data = await send(saved);
      await notify({ audience: 'admins', type: 'payment', title: `Withdrawal ${data.status}`, body: `${req.admin.name} requested SLE ${amount.toLocaleString('en-US')} to ${account.phone}.`, href: '/admin/payments', refId: data._id });
      return res.status(201).json({ data });
    });
    queue = task.catch(() => {});
    await task;
  }));

  router.post('/payouts/:id/check', auth, superAdminOnly, handle(async (req, res) => {
    const payout = await store.get('payouts', req.params.id);
    if (!payout) return res.status(404).json({ message: 'Not found.' });
    // Without a Monime ID the original request is repeated with the same key, so Monime cannot pay it twice.
    const data = !payout.monimeId && OPEN.includes(payout.status) ? await send(payout) : await refresh(payout);
    return res.json({ data });
  }));

  return router;
}
