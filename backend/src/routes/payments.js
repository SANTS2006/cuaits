/**
 * Payments and funds: every Monime transaction, saved mobile money numbers and withdrawals.
 * Withdrawals are limited to the president, need their password, and carry an idempotency key so a
 * repeated request can never pay twice.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from '../lib/password.js';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, superAdminOnly } from '../lib/session.js';
import { handle, text, validate } from '../lib/validation.js';
import { createPayout, getBalance, getPayout, monimeReady, toMinorUnits } from '../monime.js';
import { releaseStock, reconcilePendingPayments } from '../services/payments.js';
import { sendEmail } from '../lib/mailer.js';
import { notify } from '../services/notifications.js';
import { FUNDS, fundSummary, logMoney } from '../services/funds.js';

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
  refundStatus: record.refundStatus || '', refundedAt: record.refundedAt || '', paidAt: record.paidAt || '', cancelledAt: record.cancelledAt || '', confirmedBy: record.confirmedBy || '', notes: record.adminNotes || '',
});

async function transactions() {
  const fees = (await store.all('formFees')).map((f) => ({
    ...common(f), type: f.purpose === 'nomination' ? 'Nomination form' : f.purpose === 'quiz' ? 'Quiz access' : f.purpose === 'idCard' ? 'ID card' : 'Registration form', purpose: f.title || (f.purpose === 'idCard' ? 'ID card fee' : 'Membership form fee'),
    payer: f.studentName || '', email: f.studentEmail || '', studentId: f.studentId || '', phone: '',
  }));
  const orders = (await store.all('orders')).map((o) => ({
    ...common(o), type: 'Shop', purpose: `${o.quantity || 1} x ${o.productName || 'Product'}`,
    payer: o.customerName || o.studentName || '', email: o.customerEmail || o.studentEmail || '', studentId: o.studentId || '', phone: o.customerPhone || o.phone || '',
  }));
  const donations = (await store.all('donations')).map((d) => ({
    ...common(d), type: 'Donation', purpose: d.frequency === 'once' ? 'Donation' : `Donation (${d.frequency})`,
    payer: d.customerName || '', email: d.customerEmail || '', studentId: '', phone: d.customerPhone || '',
  }));
  return [...fees, ...orders, ...donations].sort(newest);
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
const SOURCES = { donation: 'donations', shop: 'orders', fee: 'formFees' };

/** What has been donated, refunded and withdrawn, with a line for every movement. */
export async function donationFunds() {
  const donations = await store.all('donations');
  const payouts = (await store.all('payouts')).filter((p) => p.fund === 'donations');
  const received = donations.filter((d) => ['paid', 'refunded'].includes(d.status));
  const sum = (list) => Math.round(list.reduce((total, item) => total + Number(item.amount), 0) * 100) / 100;
  const refunded = received.filter((d) => d.status === 'refunded');
  const withdrawals = payouts.filter((p) => p.purpose !== 'refund');
  const live = (list) => list.filter((p) => p.status !== 'failed');
  const pendingRefunds = live(payouts.filter((p) => p.purpose === 'refund' && p.status !== 'completed'));
  const ledger = [
    ...received.map((d) => ({ id: `in-${d._id}`, date: d.paidAt || d.createdAt, type: 'Donation received', detail: `${d.customerName} · ${d.receipt}`, amount: d.amount, status: 'successful' })),
    ...refunded.map((d) => ({ id: `re-${d._id}`, date: d.refundedAt || d.createdAt, type: 'Refund', detail: `${d.customerName} · ${d.receipt}${d.refundNote ? ` · ${d.refundNote}` : ''}`, amount: -d.amount, status: 'completed' })),
    ...withdrawals.map((p) => ({ id: `out-${p._id}`, date: p.createdAt, type: 'Withdrawal', detail: `${p.accountName} · ${p.phone} · by ${p.requestedBy}`, amount: p.status === 'failed' ? 0 : -p.amount, status: p.status })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  let balance = 0;
  for (const entry of ledger) { balance = Math.round((balance + entry.amount) * 100) / 100; entry.balance = balance; }
  const totals = { received: sum(received), refunded: sum(refunded), withdrawn: sum(live(withdrawals)), reserved: sum(pendingRefunds) };
  return {
    ledger: ledger.reverse(),
    withdrawals: withdrawals.sort(newest),
    totals: { ...totals, available: Math.round((totals.received - totals.refunded - totals.withdrawn - totals.reserved) * 100) / 100 },
  };
}

/** Marks the original payment once its refund has really happened (or failed). */
async function settleRefund(payout) {
  if (FUNDS[payout?.fund]) {
    await logMoney(payout.fund, `${payout.purpose === 'refund' ? 'Refund' : 'Withdrawal'} ${payout.status}`, `${payout.accountName} · ${payout.phone}${payout.failureReason ? ` · ${payout.failureReason}` : ''}`, { by: payout.requestedBy, amount: payout.amount, refId: payout._id });
  }
  if (payout?.purpose !== 'refund') return payout;
  const { collection, id } = payout.refundOf;
  const record = await store.get(collection, id);
  if (!record || record.status === 'refunded') return payout;
  if (payout.status === 'completed') await markRefunded(collection, record, payout.requestedBy, payout.note);
  else if (payout.status === 'failed') await store.update(collection, id, { refundStatus: 'failed' });
  return payout;
}

async function markRefunded(collection, record, by, note = '') {
  const done = await store.transition(collection, record._id, record.status, {
    status: 'refunded', refundStatus: 'completed', refundedAt: new Date().toISOString(), refundedBy: by, refundNote: note,
  });
  if (!done) return;
  // Refunding the quiz fee also closes Quiz for that person.
  if (FUNDS[done.purpose]) await logMoney(done.purpose, 'Refund completed', `${done.studentName} · ${done.receipt}${note ? ` · ${note}` : ''}`, { by, amount: done.amount, refId: done._id });
  // Stock returns to the shop, and a refunded recurring donation stops its reminders.
  if (collection === 'orders') await releaseStock(done);
  if (collection === 'donations') await store.update(collection, done._id, { recurringStopped: true });
  const amount = `SLE ${Number(done.amount).toLocaleString('en-US')}`;
  await notify({ audience: 'admins', type: 'payment', title: 'Refund completed', body: `${amount} was refunded to ${done.studentName || done.customerName || 'a customer'} by ${by}.`, href: '/admin/payments', refId: done._id });
  if (done.studentRef) await notify({ audience: 'selected', recipients: [done.studentRef], type: 'payment', title: 'Refund completed', body: `${amount} has been refunded to you.`, href: '/dashboard', refId: done._id });
  const to = done.studentEmail || done.customerEmail;
  if (to) {
    sendEmail({ to, subject: `CUAITS refund ${done.receipt || ''}`.trim(), paragraphs: [`Hello ${done.studentName || done.customerName || ''},`, `Your payment of SLE ${Number(done.amount).toLocaleString('en-US')} has been refunded.`] })
      .catch((error) => console.error('Refund email failed:', error.message));
  }
}

/** Sends (or safely re-sends, with the same idempotency key) one withdrawal. */
async function send(payout) {
  try {
    const result = await createPayout({
      amountMinor: toMinorUnits(payout.amount), providerId: payout.provider, phoneNumber: payout.phone,
      idempotencyKey: payout.requestId, metadata: { payoutId: payout._id },
    });
    return settleRefund(await store.update('payouts', payout._id, { status: result.status || 'pending', monimeId: result.id || '', failureReason: result.failureDetail?.message || result.failureDetail?.code || '' }));
  } catch (error) {
    // A clear refusal means nothing was sent. Anything else is unknown and must not be assumed to have failed.
    const refused = error.status >= 400 && error.status < 500 && ![408, 409, 429].includes(error.status);
    return settleRefund(await store.update('payouts', payout._id, {
      status: refused ? 'failed' : 'unconfirmed',
      failureReason: refused ? error.message : 'Monime did not confirm this request. Check your Monime dashboard, then use "Check again".',
    }));
  }
}

async function refresh(payout) {
  if (!payout.monimeId || ['completed', 'failed'].includes(payout.status)) return payout;
  const result = await getPayout(payout.monimeId).catch(() => null);
  if (!result?.status || result.status === payout.status) return payout;
  return settleRefund(await store.update('payouts', payout._id, { status: result.status, failureReason: result.failureDetail?.message || result.failureDetail?.code || '' }));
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
    password: z.string().min(1, 'Enter your password.').max(200), requestId: z.uuid(), fund: z.enum(['general', 'donations', 'quiz', 'nomination']).default('general'),
  })), handle(async (req, res) => {
    const task = queue.then(async () => {
      const { accountId, password, requestId } = req.body;
      const amount = Math.round(req.body.amount * 100) / 100;
      if (!monimeReady()) return res.status(503).json({ message: 'Monime is not configured.' });
      if (!(await bcrypt.compare(password, req.admin.password))) {
        if (FUNDS[req.body.fund]) await logMoney(req.body.fund, 'Withdrawal blocked', 'Wrong password', { by: req.admin.name, amount });
        return res.status(400).json({ message: 'Your password is not correct.' });
      }
      const account = await store.get('payoutAccounts', accountId);
      if (!account) return res.status(404).json({ message: 'Choose a saved mobile money number.' });
      const payouts = await store.all('payouts');
      if (payouts.some((p) => p.requestId === requestId)) return res.status(409).json({ message: 'This withdrawal was already submitted.' });
      if (payouts.some((p) => OPEN.includes(p.status))) return res.status(409).json({ message: 'An earlier withdrawal is not confirmed yet. Check it first.' });
      const balance = await getBalance().catch(() => null);
      if (balance !== null && amount > balance) return res.status(400).json({ message: `The Monime balance is only SLE ${balance.toLocaleString('en-US')}.` });
      if (req.body.fund === 'donations') {
        const { totals } = await donationFunds();
        if (amount > totals.available) return res.status(400).json({ message: `Only SLE ${totals.available.toLocaleString('en-US')} of donations is available.` });
      }
      if (FUNDS[req.body.fund]) {
        const { totals } = await fundSummary(req.body.fund);
        if (amount > totals.available) return res.status(400).json({ message: `Only SLE ${totals.available.toLocaleString('en-US')} of ${FUNDS[req.body.fund].label} money is available.` });
      }
      const saved = await store.insert('payouts', {
        requestId, amount, currency: 'SLE', provider: account.provider, providerName: PROVIDERS[account.provider],
        fund: req.body.fund, purpose: 'withdrawal', phone: account.phone, accountName: account.name, status: 'sending', monimeId: '', failureReason: '', requestedBy: req.admin.name,
      });
      if (FUNDS[saved.fund]) await logMoney(saved.fund, 'Withdrawal requested', `${saved.accountName} · ${saved.phone}`, { by: req.admin.name, amount, refId: saved._id });
      const data = await send(saved);
      await notify({ audience: 'admins', type: 'payment', title: `Withdrawal ${data.status}`, body: `${req.admin.name} requested SLE ${amount.toLocaleString('en-US')} to ${account.phone}.`, href: '/admin/payments', refId: data._id });
      return res.status(201).json({ data });
    });
    queue = task.catch(() => {});
    await task;
  }));

  router.post('/refunds', auth, superAdminOnly, withdrawLimit, validate(z.object({
    source: z.enum(Object.keys(SOURCES)), id: text(80), method: z.enum(['mobile-money', 'manual']), provider: z.enum(Object.keys(PROVIDERS)).optional(),
    phone: z.string().max(20).optional(), note: z.string().trim().max(300).optional(), password: z.string().min(1, 'Enter your password.').max(200), requestId: z.uuid(),
  })), handle(async (req, res) => {
    const task = queue.then(async () => {
      const { source, id, method, provider, password, requestId, note = '' } = req.body;
      if (!(await bcrypt.compare(password, req.admin.password))) return res.status(400).json({ message: 'Your password is not correct.' });
      const collection = SOURCES[source];
      const record = await store.get(collection, id);
      if (!record) return res.status(404).json({ message: 'Payment not found.' });
      if (!['paid', 'fulfilled'].includes(record.status)) return res.status(400).json({ message: 'Only a successful payment can be refunded.' });
      const payouts = await store.all('payouts');
      if (record.refundStatus === 'pending' || payouts.some((p) => p.refundOf?.id === id && p.status !== 'failed')) {
        return res.status(409).json({ message: 'A refund for this payment is already in progress.' });
      }
      if (method === 'manual') {
        if (!note) return res.status(400).json({ message: 'Say how the money was returned.' });
        await markRefunded(collection, record, req.admin.name, note);
        return res.status(201).json({ status: 'completed' });
      }
      const phone = normalisePhone(req.body.phone);
      if (!provider || !phone) return res.status(400).json({ message: 'Enter the mobile money number to refund.' });
      if (!monimeReady()) return res.status(503).json({ message: 'Monime is not configured.' });
      if (payouts.some((p) => OPEN.includes(p.status))) return res.status(409).json({ message: 'An earlier withdrawal or refund is not confirmed yet. Check it first.' });
      const amount = Number(record.amount);
      const balance = await getBalance().catch(() => null);
      if (balance !== null && amount > balance) return res.status(400).json({ message: `The Monime balance is only SLE ${balance.toLocaleString('en-US')}.` });
      const payout = await store.insert('payouts', {
        requestId, amount, currency: 'SLE', provider, providerName: PROVIDERS[provider], phone, note,
        accountName: record.studentName || record.customerName || 'Refund', status: 'sending', monimeId: '', failureReason: '', requestedBy: req.admin.name,
        purpose: 'refund', fund: source === 'donation' ? 'donations' : FUNDS[record.purpose] ? record.purpose : 'general', refundOf: { collection, id },
      });
      await store.update(collection, id, { refundStatus: 'pending' });
      const data = await send(payout);
      return res.status(201).json({ status: data.status, message: data.failureReason });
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
