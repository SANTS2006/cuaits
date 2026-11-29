/**
 * Paying for Quiz. It is open to active members who have paid the one-time quiz fee, and only while
 * an executive has set a price. Everything that happens to quiz money is written to a permanent log.
 */
import { store } from '../store.js';
import { quizReady } from './quizAI.js';
import { fundSummary, logMoney, sle } from './funds.js';
import { isActiveMember } from '../lib/session.js';
import { memberRecordFor } from '../lib/memberRecord.js';

export const QUIZ_PURPOSE = 'quiz';
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
export { sle };

export const quizSetting = async () => (await store.all('quizSettings'))[0] || null;
/** The price in leones, or 0 when none is set. */
export const quizPrice = async () => Number((await quizSetting())?.price) || 0;

export const logQuizMoney = (type, detail, options) => logMoney(QUIZ_PURPOSE, type, detail, options);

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

export const quizFunds = () => fundSummary(QUIZ_PURPOSE);
