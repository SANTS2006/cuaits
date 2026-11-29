/**
 * Money for the one-off fees that have their own records (quiz access and presidential nomination
 * forms): a permanent activity log, and totals with a running statement.
 */
import { store } from '../store.js';

export const FUNDS = {
  quiz: { label: 'quiz', payment: 'Quiz payment', page: '/admin/quiz-payments' },
  nomination: { label: 'nomination form', payment: 'Nomination form payment', page: '/admin/nomination-payments' },
};

const round = (value) => Math.round(value * 100) / 100;
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
export const sle = (value) => `SLE ${Number(value).toLocaleString('en-US')}`;

/** Adds one line to a money log. Entries are only ever added: nothing edits or removes them. */
export const logMoney = (fund, type, detail, { by = 'System', amount = null, refId = '' } = {}) => store
  .insert('moneyEvents', { fund, type, detail: String(detail).slice(0, 500), by, amount, refId })
  .catch((error) => console.error('Money event was not recorded:', error.message));

export const moneyEvents = async (fund) => (await store.where('moneyEvents', 'fund', fund)).reverse();

/** Money received, refunded and withdrawn for one fund, with a running statement. */
export async function fundSummary(fund) {
  const fees = (await store.where('formFees', 'purpose', fund)).sort(newest);
  const payouts = (await store.all('payouts')).filter((p) => p.fund === fund);
  const sum = (list) => round(list.reduce((total, item) => total + Number(item.amount), 0));
  const received = fees.filter((f) => ['paid', 'refunded'].includes(f.status));
  const refunded = received.filter((f) => f.status === 'refunded');
  const withdrawals = payouts.filter((p) => p.purpose !== 'refund');
  const live = withdrawals.filter((p) => p.status !== 'failed');
  const pendingRefunds = payouts.filter((p) => p.purpose === 'refund' && !['failed', 'completed'].includes(p.status));
  const ledger = [
    ...received.map((f) => ({ id: `in-${f._id}`, date: f.paidAt || f.createdAt, type: FUNDS[fund].payment, detail: `${f.studentName} · ${f.receipt}`, amount: Number(f.amount), status: 'successful' })),
    ...refunded.map((f) => ({ id: `re-${f._id}`, date: f.refundedAt || f.createdAt, type: 'Refund', detail: `${f.studentName} · ${f.receipt}${f.refundNote ? ` · ${f.refundNote}` : ''}`, amount: -Number(f.amount), status: 'completed' })),
    ...withdrawals.map((p) => ({ id: `out-${p._id}`, date: p.createdAt, type: 'Withdrawal', detail: `${p.accountName} · ${p.phone} · by ${p.requestedBy}`, amount: p.status === 'failed' ? 0 : -Number(p.amount), status: p.status })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  let balance = 0;
  for (const entry of ledger) { balance = round(balance + entry.amount); entry.balance = balance; }
  const totals = { received: sum(received), refunded: sum(refunded), withdrawn: sum(live), reserved: sum(pendingRefunds) };
  return {
    fees, ledger: ledger.reverse(), withdrawals: withdrawals.sort(newest),
    totals: { ...totals, available: round(totals.received - totals.refunded - totals.withdrawn - totals.reserved) },
  };
}
