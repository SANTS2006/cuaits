/**
 * Monime payment workflow.
 * A payment changes state only after Monime's own API reports it; webhook bodies and browser
 * redirects are treated purely as hints to go and check. Each transition happens exactly once.
 */
import { store } from '../store.js';
import { getCheckoutSession } from '../monime.js';
import { sendEmail, appUrl } from '../lib/mailer.js';
import { notify } from './notifications.js';
import { FUNDS, logMoney } from './funds.js';

const KINDS = {
  orders: { label: 'order', studentPage: '/dashboard/orders', adminPage: '/admin/orders' },
  formFees: { label: 'form fee', studentPage: '/dashboard/membership', adminPage: '/admin/forms' },
  donations: { label: 'donation', studentPage: '/donate', adminPage: '/admin/donations' },
};

const money = (record) => `SLE ${Number(record.amount).toLocaleString('en-US')}`;

export const releaseStock = async (order) => {
  if (order.productId) await store.adjust('products', order.productId, 'stock', Number(order.quantity));
};

/** Cancels a pending record once, returning reserved stock for orders. */
export async function cancelPending(collection, record, monimeStatus = 'cancelled') {
  const cancelled = await store.transition(collection, record._id, 'pending', { status: 'cancelled', monimeStatus, cancelledAt: new Date().toISOString() });
  if (!cancelled) return store.get(collection, record._id);
  if (collection === 'orders') await releaseStock(cancelled);
  if (FUNDS[cancelled.purpose]) await logMoney(cancelled.purpose, `Payment ${['failed', 'expired'].includes(monimeStatus) ? monimeStatus : 'cancelled'}`, `${cancelled.studentName} · ${cancelled.receipt}`, { amount: cancelled.amount, refId: cancelled._id });
  return cancelled;
}

export async function markPaid(collection, record, { transactionRef, confirmedBy }) {
  const now = new Date().toISOString();
  const paid = await store.transition(collection, record._id, 'pending', {
    status: 'paid', paidAt: now, confirmedAt: now, confirmedBy,
    transactionRef: transactionRef || record.transactionRef || '',
    ...(confirmedBy === 'Monime' ? { monimeStatus: 'completed' } : {}),
  });
  if (!paid) return store.get(collection, record._id);
  const special = {
    quiz: { label: 'quiz access', studentPage: '/dashboard/quiz', adminPage: '/admin/quiz-payments' },
    nomination: { label: 'nomination form', studentPage: '/dashboard/nomination', adminPage: '/admin/nomination-payments' },
  }[paid.purpose];
  const kind = special || KINDS[collection];
  if (special) await logMoney(paid.purpose, 'Payment received', `${paid.studentName} · ${paid.receipt}`, { by: confirmedBy, amount: paid.amount, refId: paid._id });
  const payer = paid.studentName || paid.customerName || 'A customer';
  await notify({ audience: 'admins', type: 'payment', title: 'Payment received', body: `${payer} paid ${money(paid)} for ${kind.label} ${paid.receipt}.`, href: kind.adminPage, refId: paid._id });
  if (paid.studentRef) {
    await notify({ audience: 'selected', recipients: [paid.studentRef], type: 'payment', title: 'Payment confirmed', body: `Your payment of ${money(paid)} (${paid.receipt}) is confirmed.`, href: kind.studentPage, refId: paid._id });
  }
  const to = paid.studentEmail || paid.customerEmail;
  if (to) {
    sendEmail({
      to, subject: `CUAITS receipt ${paid.receipt}`,
      paragraphs: [`Hello ${payer},`, `We received your payment of ${money(paid)} for ${paid.productName || paid.title || 'the CUAITS registration form'}.`, `Receipt number: ${paid.receipt}`],
      button: { label: 'Visit CUAITS', url: appUrl() },
    }).catch((error) => console.error('Receipt email failed:', error.message));
  }
  return paid;
}

/** The session total must match what we asked Monime to collect. */
const amountMatches = (session, record) => {
  const lines = session.lineItems?.data || session.lineItems || [];
  if (!Array.isArray(lines) || !lines.length) return true;
  const total = lines.reduce((sum, line) => sum + Number(line.price?.value || 0) * Number(line.quantity || 1), 0);
  return total === Math.round(Number(record.amount) * 100);
};

/** Asks Monime for the real state of a checkout and applies it. */
export async function syncCheckout(collection, record) {
  if (!record?.checkoutSessionId || record.status !== 'pending') return record;
  const session = await getCheckoutSession(record.checkoutSessionId).catch(() => null);
  if (!session) return record;
  if (session.status === 'completed') {
    if (!amountMatches(session, record)) {
      console.error(`Amount mismatch for ${collection} ${record._id}; left pending for review.`);
      return store.update(collection, record._id, { monimeStatus: 'completed', adminNotes: 'Monime amount differs from this record. Review before confirming.' });
    }
    return markPaid(collection, record, { transactionRef: session.orderNumber, confirmedBy: 'Monime' });
  }
  if (['cancelled', 'expired'].includes(session.status)) return cancelPending(collection, record, session.status);
  return record;
}

/**
 * Customer-initiated cancel. If Monime cannot be reached for an existing checkout, the record
 * stays pending so a payment that actually succeeded is never thrown away.
 */
export async function cancelCheckout(collection, record) {
  if (record.status !== 'pending' || record.monimeStatus === 'completed') return record;
  if (!record.checkoutSessionId) return cancelPending(collection, record);
  const session = await getCheckoutSession(record.checkoutSessionId).catch(() => null);
  if (!session) return record;
  if (session.status === 'completed' || ['cancelled', 'expired'].includes(session.status)) return syncCheckout(collection, record);
  return cancelPending(collection, record);
}

/** Webhook: find the record the event refers to, then verify it with Monime. */
export async function handleMonimeWebhook(req, res) {
  let payload;
  try { payload = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '{}'); }
  catch { return res.status(400).json({ message: 'Invalid webhook payload.' }); }
  const ids = new Set([
    payload?.object?.id, payload?.data?.id, payload?.data?.reference, payload?.data?.metadata?.orderId,
  ].filter((value) => typeof value === 'string' && value));
  if (!ids.size) return res.json({ ok: true });
  try {
    for (const collection of Object.keys(KINDS)) {
      const record = await store.find(collection, (item) => ids.has(item._id) || (item.checkoutSessionId && ids.has(item.checkoutSessionId)));
      if (record) { await syncCheckout(collection, record); break; }
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Monime webhook processing failed:', error.message);
    res.status(500).json({ message: 'Webhook processing failed.' }); // Monime retries.
  }
}

/** Re-checks pending checkouts in case a webhook or redirect was missed. */
export async function reconcilePendingPayments() {
  for (const collection of Object.keys(KINDS)) {
    const pending = (await store.all(collection)).filter((item) => item.status === 'pending' && item.checkoutSessionId);
    for (const record of pending.slice(0, 50)) await syncCheckout(collection, record);
  }
}
