/**
 * Dashboard summaries, each in one request. The student summary holds only the signed-in person's own
 * records. The executive summary holds totals; it never includes anyone's quiz content.
 */
import { Router } from 'express';
import { store } from '../store.js';
import { auth, isActiveMember, memberAuth, readSession } from '../lib/session.js';
import { handle } from '../lib/validation.js';
import { quizReady } from '../services/quizAI.js';
import { quizAccess, quizFunds, quizPrice } from '../services/quizMoney.js';
import { donationFunds } from './payments.js';
import { electionSummaryFor, openElectionCount } from './elections.js';
import { isNominationOpen, nominationSettings, nominationStanding } from './nominations.js';
import { fundSummary } from '../services/funds.js';

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const newest = (key) => (a, b) => new Date(b[key] || b.createdAt) - new Date(a[key] || a.createdAt);
const latestArticles = async () => (await store.all('blogs'))
  .filter((a) => a.status === 'published').sort(newest('publishedAt')).slice(0, 3)
  .map(({ _id, title, publishedAt, createdAt }) => ({ _id, title, date: publishedAt || createdAt }));

export default function dashboardRoutes() {
  const router = Router();

  // Students, and executives for their own student record.
  router.get('/dashboard/student', memberAuth, handle(async (req, res) => {
    const session = await readSession(req);
    const student = req.student;
    const member = isActiveMember(student);
    // Executives can always open past questions and the community.
    const members = member || session.type === 'admin';
    const [access, stats, recent, fees, orders] = await Promise.all([
      quizAccess(session),
      store.quizStats(session.account._id, daysAgo(1)),
      store.ownedPage('quizzes', session.account._id, { pageSize: 4, omit: ['questions', 'answers', 'answerGuide', 'result', 'ownerId', 'files'] }),
      store.where('formFees', 'studentRef', student._id),
      store.where('orders', 'studentRef', student._id),
    ]);
    const payments = [
      ...fees.map((f) => ({ ...f, label: f.purpose === 'nomination' ? 'Nomination form' : f.purpose === 'quiz' ? 'Quiz access' : f.purpose === 'idCard' ? 'ID card' : 'Membership form' })),
      ...orders.map((o) => ({ ...o, label: o.productName || 'Shop order' })),
    ];
    const paid = payments.filter((p) => ['paid', 'fulfilled'].includes(p.status));
    const daily = Number(process.env.QUIZ_DAILY_LIMIT) || 5;
    res.json({
      membership: { status: student.membershipStatus || 'none', memberNumber: student.memberNumber || '', active: member, expiresAt: student.idCard?.expiryDate || '' },
      quiz: {
        access: access.state, price: access.price, total: stats.total, marked: stats.marked, average: stats.average, best: stats.best,
        leftToday: Math.max(0, daily - stats.recent), daily,
        recent: access.state === 'open' ? recent.data.map((q) => ({ _id: q._id, title: q.title, type: q.type, status: q.status, percent: q.status === 'marked' ? q.percent : null })) : [],
      },
      // Counts of members-only material are shown to members only.
      pastQuestions: members ? (await store.all('pastPapers')).length : null,
      communityThisWeek: members ? await store.countSince('communityMessages', null, daysAgo(7)) : null,
      elections: await electionSummaryFor(session.account),
      nomination: await nominationStanding(student).then((n) => ({ state: n.state, price: n.price })),
      payments: {
        total: Math.round(paid.reduce((sum, p) => sum + Number(p.amount || p.total || 0), 0) * 100) / 100,
        count: paid.length,
        recent: payments.sort(newest('paidAt')).slice(0, 4).map((p) => ({ id: p._id, label: p.label, amount: Number(p.amount || p.total || 0), status: p.status, date: p.paidAt || p.createdAt })),
      },
      articles: await latestArticles(),
    });
  }));

  router.get('/dashboard/admin', auth, handle(async (req, res) => {
    const [funds, price, quizzes, donations, students, papers, courses, programs, blogs, bans, messages, reported, events] = await Promise.all([
      quizFunds(), quizPrice(), store.quizStats(null, daysAgo(7)), donationFunds(), store.all('students'), store.all('pastPapers'), store.all('courses'),
      store.all('programs'), store.all('blogs'), store.all('communityBans'), store.countSince('communityMessages', null, daysAgo(7)),
      store.countReported('communityMessages'), store.where('moneyEvents', 'fund', 'quiz'),
    ]);
    const paidFees = funds.fees.filter((f) => f.status === 'paid');
    const donated = (await store.all('donations')).filter((d) => d.status === 'paid');
    res.json({
      quiz: {
        price, serviceReady: quizReady(), paidPeople: new Set(paidFees.map((f) => f.studentRef)).size, pendingPayments: funds.fees.filter((f) => f.status === 'pending').length,
        totals: funds.totals, created: quizzes.total, createdThisWeek: quizzes.recent, marked: quizzes.marked, average: quizzes.average,
      },
      donations: { totals: donations.totals, count: donated.length, donors: new Set(donated.map((d) => d.customerEmail)).size },
      members: { students: students.length, active: students.filter(isActiveMember).length, programs: programs.filter((p) => p.active !== false).length },
      learning: { pastQuestions: papers.length, courses: courses.length },
      blog: { published: blogs.filter((a) => a.status === 'published').length, drafts: blogs.filter((a) => a.status !== 'published').length },
      community: { thisWeek: messages, reported, banned: bans.length },
      elections: { open: await openElectionCount() },
      nomination: await (async () => {
        const [settings, applications, money] = await Promise.all([nominationSettings(), store.all('nominations'), fundSummary('nomination')]);
        const current = applications.filter((n) => n.academicYear === settings.academicYear);
        return {
          open: isNominationOpen(settings), academicYear: settings.academicYear, total: current.length,
          awaiting: current.filter((n) => n.status === 'submitted').length, invited: current.filter((n) => n.status === 'invited').length,
          approved: current.filter((n) => n.status === 'approved').length, totals: money.totals,
        };
      })(),
      moneyActivity: events.reverse().slice(0, 5).map(({ _id, type, detail, amount, by, createdAt }) => ({ _id, type, detail, amount, by, createdAt })),
    });
  }));

  return router;
}
