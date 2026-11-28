/**
 * The one-time quiz payment through Monime, and the executives' record of quiz money. Withdrawals and
 * refunds use the shared payout routes, which only the president can use, with their password.
 */
import { Router } from 'express';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, readSession } from '../lib/session.js';
import { handle, validate } from '../lib/validation.js';
import { perPerson } from '../lib/limits.js';
import { createCheckoutSession, monimeReady, toMinorUnits } from '../monime.js';
import { appUrl } from '../lib/mailer.js';
import { cancelCheckout, cancelPending, syncCheckout } from '../services/payments.js';
import { notify } from '../services/notifications.js';
import { quizReady } from '../services/quizAI.js';
import { ACCESS_MESSAGES, QUIZ_PURPOSE, logQuizMoney, quizAccess, quizFeesOf, quizFunds, quizPrice, quizSetting, sle } from '../services/quizMoney.js';

const TITLE = 'CUAITS Quiz access (one-time)';
const paying = new Set();

const mine = (fee) => fee && ({ _id: fee._id, status: fee.status, amount: fee.amount, receipt: fee.receipt, checkoutUrl: fee.status === 'pending' ? fee.checkoutUrl : '', paidAt: fee.paidAt });
const summary = (access) => ({
  state: access.state, price: access.price, currency: 'SLE', message: ACCESS_MESSAGES[access.state] || '', payment: mine(access.payment), checkoutEnabled: monimeReady(),
});

export default function quizPaymentRoutes() {
  const router = Router();
  const signedIn = handle(async (req, res, next) => {
    req.session = await readSession(req);
    return req.session ? next() : res.status(401).json({ message: 'Sign in to use Quiz.' });
  });

  router.get('/quiz-access', signedIn, handle(async (req, res) => res.json(summary(await quizAccess(req.session)))));

  /** Starts, or returns to, the one-time payment. The amount always comes from the server. */
  router.post('/quiz-access/pay', perPerson(15), signedIn, handle(async (req, res) => {
    let access = await quizAccess(req.session);
    if (['unavailable', 'membership'].includes(access.state)) return res.status(403).json({ code: `quiz-${access.state}`, message: ACCESS_MESSAGES[access.state] });
    if (access.state === 'open') return res.json({ ...summary(access), redirectUrl: '' });
    const { student, price } = access;
    if (paying.has(student._id)) return res.status(409).json({ code: 'in-progress', message: 'Your payment is already being started.' });
    paying.add(student._id);
    try {
      // An earlier checkout may have been paid since. It is checked with Monime before another can start.
      let open = null;
      for (const fee of (await quizFeesOf(student._id)).filter((f) => f.status === 'pending')) {
        let latest = await syncCheckout('formFees', fee);
        // A checkout for an old price is closed so the current price is charged.
        if (latest.status === 'pending' && Number(latest.amount) !== price) latest = await cancelCheckout('formFees', latest);
        if (latest.status === 'pending') {
          if (latest.checkoutUrl) open = open || latest;
          else await cancelPending('formFees', latest, 'failed');
        }
      }
      access = await quizAccess(req.session);
      if (access.state === 'open') return res.json({ ...summary(access), redirectUrl: '' });
      if (open) return res.json({ ...summary({ ...access, payment: open }), redirectUrl: open.checkoutUrl });
      if (!monimeReady()) return res.status(503).json({ message: 'Online payment is not available right now.' });

      const created = await store.insert('formFees', {
        purpose: QUIZ_PURPOSE, title: TITLE, productName: TITLE, amount: price, currency: 'SLE', status: 'pending', monimeStatus: '',
        receipt: `QUIZ-${Date.now().toString(36).toUpperCase()}`, paymentMethod: 'monime', transactionRef: '', checkoutSessionId: '', checkoutUrl: '',
        studentRef: student._id, studentName: student.fullName, studentId: student.studentId, studentEmail: student.email, paidAt: null, confirmedAt: null, confirmedBy: '',
      });
      try {
        const checkout = await createCheckoutSession({
          name: TITLE, description: `${TITLE} for ${student.fullName} (${created.receipt})`.slice(0, 1000), orderId: created._id,
          successUrl: `${appUrl()}/payment/success?feeId=${created._id}`,
          cancelUrl: `${appUrl()}/dashboard/quiz?checkout=cancelled&feeId=${created._id}`,
          lineItems: [{ type: 'custom', name: TITLE, quantity: 1, price: { currency: 'SLE', value: toMinorUnits(price) }, reference: created._id.slice(0, 100), description: TITLE }],
        });
        const fee = await store.update('formFees', created._id, { checkoutSessionId: checkout.id || '', checkoutUrl: checkout.redirectUrl || '', transactionRef: checkout.orderNumber || '' });
        await logQuizMoney('Payment started', `${student.fullName} · ${fee.receipt}`, { by: student.fullName, amount: price, refId: fee._id });
        return res.status(201).json({ ...summary({ ...access, payment: fee }), redirectUrl: fee.checkoutUrl });
      } catch (error) {
        console.error('Quiz checkout failed:', error.message);
        await cancelPending('formFees', created, 'failed');
        return res.status(502).json({ message: 'Monime checkout could not be started. Please try again.' });
      }
    } finally { paying.delete(student._id); }
  }));

  /* ---------- Executives ---------- */
  router.get('/quiz-payments', auth, handle(async (req, res) => {
    const setting = await quizSetting();
    const funds = await quizFunds();
    const events = (await store.where('moneyEvents', 'fund', QUIZ_PURPOSE)).reverse();
    const paidBy = {};
    for (const fee of funds.fees.filter((f) => f.status === 'paid')) paidBy[fee.studentRef] = (paidBy[fee.studentRef] || 0) + 1;
    const counts = {};
    for (const fee of funds.fees) counts[fee.status] = (counts[fee.status] || 0) + 1;
    res.json({
      serviceReady: quizReady(),
      price: Number(setting?.price) || 0, priceSetBy: setting?.updatedBy || '', priceSetAt: setting?.changedAt || '',
      // Someone with two successful payments paid twice and is owed a refund.
      data: funds.fees.map(({ checkoutUrl, ...fee }) => ({ ...fee, duplicate: fee.status === 'paid' && paidBy[fee.studentRef] > 1 })),
      ledger: funds.ledger, withdrawals: funds.withdrawals, totals: funds.totals, counts, members: Object.keys(paidBy).length,
      events, canManage: req.admin.role === 'super-admin',
    });
  }));

  router.put('/quiz-payments/price', auth, perPerson(20), validate(z.object({
    price: z.number({ error: 'Enter the price as a number.' }).min(0, 'The price cannot be negative.').max(100000, 'That price is too high.')
      .refine((v) => v === 0 || v >= 1, 'The smallest price is SLE 1. Use 0 to close Quiz.'),
  })), handle(async (req, res) => {
    const price = Math.round(req.body.price * 100) / 100;
    const before = await quizPrice();
    const values = { price, updatedBy: req.admin.name, changedAt: new Date().toISOString() };
    const setting = await quizSetting();
    if (setting) await store.update('quizSettings', setting._id, values);
    else await store.insert('quizSettings', { key: QUIZ_PURPOSE, ...values });
    if (price !== before) {
      await logQuizMoney(price ? 'Price set' : 'Price removed', price ? `${before ? sle(before) : 'No price'} changed to ${sle(price)}` : `Quiz closed. The price was ${sle(before)}`, { by: req.admin.name, amount: price || null });
      await notify({ audience: 'admins', exclude: [req.admin._id], type: 'payment', title: price ? 'Quiz price changed' : 'Quiz closed', body: price ? `${req.admin.name} set the quiz fee to ${sle(price)}.` : `${req.admin.name} removed the quiz price.`, href: '/admin/quiz-payments' });
      if (price && !before && quizReady()) await notify({ audience: 'students', type: 'content', title: 'Quiz is now available', body: 'Active members can open Quiz after a one-time payment.', href: '/dashboard/quiz' });
    }
    res.json({ price });
  }));

  return router;
}
