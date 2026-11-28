/**
 * Paying for Quiz. It is open to active members who have paid the one-time quiz fee, and only while
 * an executive has set a price. Everything that happens to quiz money is written to a permanent log.
 */
import { store } from '../store.js';
import { quizReady } from './quizAI.js';
import { isActiveMember } from '../lib/session.js';
import { memberRecordFor } from '../lib/memberRecord.js';

export const QUIZ_PURPOSE = 'quiz';
const round = (value) => Math.round(value * 100) / 100;
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
export const sle = (value) => `SLE ${Number(value).toLocaleString('en-US')}`;

export const quizSetting = async () => (await store.all('quizSettings'))[0] || null;
/** The price in leones, or 0 when none is set. */
export const quizPrice = async () => Number((await quizSetting())?.price) || 0;

/** Adds one line to the money log. Entries are only ever added: nothing edits or removes them. */
export const logQuizMoney = (type, detail, { by = 'System', amount = null, refId = '' } = {}) => store
  .insert('moneyEvents', { fund: QUIZ_PURPOSE, type, detail: String(detail).slice(0, 500), by, amount, refId })
  .catch((error) => console.error('Quiz money event was not recorded:', error.message));

export const quizFeesOf = async (studentRef) => (await store.where('formFees', 'studentRef', studentRef))
  .filter((fee) => fee.purpose === QUIZ_PURPOSE).sort(newest);

/** Where this person stands: unavailable, membership (needed), payment (needed) or open. */
export async function quizAccess(session) {
  const price = await quizPrice();
  const student = session.type === 'admin' ? await memberRecordFor(session.account) : session.account;
  // Nobody is asked to pay while Quiz cannot work.
  if (price <= 0 || !quizReady()) return { state: 'unavailable', price: 0, student, payment: null };
  if (!isActiveMember(student)) return { state: 'membership', price, student, payment: null };
  const fees = await quizFeesOf(student._id);
  // One successful payment opens Quiz for good, even if the price changes later. A refund closes it.
  const paid = fees.find((fee) => fee.status === 'paid');
  return { state: paid ? 'open' : 'payment', price, student, payment: paid || fees[0] || null };
}

export const ACCESS_MESSAGES = {
  unavailable: 'The quiz feature is not available right now.',
  membership: 'Quiz is for active members. Get your membership first.',
  payment: 'Pay the one-time quiz fee to open Quiz.',
};

/** Quiz money received, refunded and withdrawn, with a running statement. */
export async function quizFunds() {
  const fees = (await store.where('formFees', 'purpose', QUIZ_PURPOSE)).sort(newest);
  const payouts = (await store.all('payouts')).filter((p) => p.fund === QUIZ_PURPOSE);
  const sum = (list) => round(list.reduce((total, item) => total + Number(item.amount), 0));
  const received = fees.filter((f) => ['paid', 'refunded'].includes(f.status));
  const refunded = received.filter((f) => f.status === 'refunded');
  const withdrawals = payouts.filter((p) => p.purpose !== 'refund');
  const live = withdrawals.filter((p) => p.status !== 'failed');
  const pendingRefunds = payouts.filter((p) => p.purpose === 'refund' && !['failed', 'completed'].includes(p.status));
  const ledger = [
    ...received.map((f) => ({ id: `in-${f._id}`, date: f.paidAt || f.createdAt, type: 'Quiz payment', detail: `${f.studentName} · ${f.receipt}`, amount: Number(f.amount), status: 'successful' })),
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
