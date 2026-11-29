/** Dashboard summaries for the newer features: quiz, learning, community, payments, donations and more. */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Award, BookOpen, ChevronRight, FileQuestion, HandCoins, Heart, IdCard, MessagesSquare, Newspaper, PenLine, Receipt, Users, Vote, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { useLiveRefresh } from "../lib/live";
import { Badge } from "./UI";

const money = (value) => `SLE ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const day = (value) => (value ? new Date(value).toLocaleDateString() : "");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const QUIZ_STATUS = { generating: "Preparing", ready: "Ready to answer", marking: "Being marked", marked: "Marked", failed: "Not prepared" };
const TONE = { paid: "success", fulfilled: "success", pending: "pending", refunded: "in-review", cancelled: "default", failed: "open" };

function useSummary(path) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState("");
  const load = useCallback(() => api(path)
    .then((x) => { setData(x); setFailed(""); })
    .catch((error) => setFailed(error.message)), [path]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  return { data, failed };
}

const Tile = ({ to, icon: Icon, label, value, note }) => (
  <Link to={to} className="summary-tile">
    <span className="summary-icon"><Icon size={20} aria-hidden="true" /></span>
    <span className="summary-text"><small>{label}</small><strong>{value}</strong><em>{note}</em></span>
    <ChevronRight size={14} aria-hidden="true" />
  </Link>
);

const Panel = ({ title, to, link = "View all", empty, children }) => (
  <section className="dash-panel summary-panel">
    <div className="dash-panel-header">
      <div><h3>{title}</h3></div>
      {to && <Link to={to} className="dash-view-all">{link} <ChevronRight size={12} /></Link>}
    </div>
    {empty ? <p className="text-muted summary-empty">{empty}</p> : <ul className="summary-list">{children}</ul>}
  </section>
);

const Row = ({ to, title, note, end }) => {
  const body = <><span><strong>{title}</strong><small>{note}</small></span><span className="summary-end">{end}</span></>;
  return <li>{to ? <Link to={to}>{body}</Link> : <div>{body}</div>}</li>;
};

const Heading = ({ title, note }) => <div className="summary-heading"><h2 className="section-title">{title}</h2>{note && <p className="text-muted">{note}</p>}</div>;

const NOMINATION = { closed: "Closed", membership: "Members only", payment: "Open", form: "Ready to fill", submitted: "Awaiting approval", invited: "Interview", approved: "Approved", rejected: "Not approved" };
const QUIZ_ACCESS = {
  open: (q) => [q.average === null ? "Open" : `${q.average}% average`, q.total ? `${q.total} ${q.total === 1 ? "quiz" : "quizzes"} · best ${q.best ?? 0}% · ${q.leftToday} left today` : `${q.leftToday} of ${q.daily} left today`],
  payment: (q) => ["Not paid yet", `Pay ${money(q.price)} once to open`],
  membership: () => ["Locked", "Active membership needed"],
  unavailable: () => ["Not available", "Please check again later"],
};

/** The signed-in person's own summary. Executives see theirs with `executive`. */
export function StudentSummary({ executive = false }) {
  const { data, failed } = useSummary("/dashboard/student");
  if (!data) return failed ? <p className="quiz-error">{failed}</p> : <p className="text-muted">Loading your summary…</p>;
  const base = executive ? "/admin" : "/dashboard";
  const { membership, quiz, payments, elections } = data;
  const [quizValue, quizNote] = QUIZ_ACCESS[quiz.access](quiz);
  const membersOnly = "For active members";
  return (
    <div className="summary-block">
      <Heading title={executive ? "My student space" : "Learning and services"} note={executive ? "Your own records as a student." : ""} />
      <div className="summary-grid">
        <Tile to={`${base}/quiz`} icon={PenLine} label="My quiz" value={quizValue} note={quizNote} />
        <Tile to={`${base}/membership`} icon={IdCard} label="My membership" value={membership.active ? "Active" : "Not active"} note={membership.memberNumber ? `${membership.memberNumber}${membership.expiresAt ? ` · expires ${day(membership.expiresAt)}` : ""}` : "Get your ID card"} />
        <Tile to={`${base}/past-questions`} icon={FileQuestion} label="Past questions" value={data.pastQuestions ?? "Locked"} note={data.pastQuestions === null ? membersOnly : "Available to practise"} />
        <Tile to={`${base}/community`} icon={MessagesSquare} label="Community" value={data.communityThisWeek ?? "Locked"} note={data.communityThisWeek === null ? membersOnly : "Messages in the last 7 days"} />
        <Tile to={executive ? "/admin/my-nomination" : "/dashboard/nomination"} icon={Award} label="Presidential nomination" value={NOMINATION[data.nomination.state]} note={data.nomination.state === "payment" ? `Form fee ${money(data.nomination.price)}` : "Apply to lead CUAITS"} />
        <Tile to={`${base}/elections`} icon={Vote} label="Elections" value={elections.open} note={elections.open ? `${elections.waiting} waiting for your vote` : "None open now"} />
        <Tile to={`${base}/membership`} icon={Receipt} label="My payments" value={money(payments.total)} note={plural(payments.count, "successful payment")} />
      </div>
      <div className="summary-columns">
        <Panel title="Recent quizzes" to={`${base}/quiz`} link="Open Quiz" empty={quiz.recent.length ? "" : quiz.access === "open" ? "No quizzes yet. Upload your notes to start." : "Your quizzes appear here once Quiz is open to you."}>
          {quiz.recent.map((q) => <Row key={q._id} to={`${base}/quiz/${q._id}`} title={q.title} note={q.type === "essay" ? "Essay questions" : "Objective questions"} end={q.percent === null ? QUIZ_STATUS[q.status] : `${q.percent}%`} />)}
        </Panel>
        <Panel title="Recent payments" empty={payments.recent.length ? "" : "No payments yet."}>
          {payments.recent.map((p) => <Row key={p.id} title={p.label} note={`${money(p.amount)} · ${day(p.date)}`} end={<Badge variant={TONE[p.status] || "default"}>{p.status}</Badge>} />)}
        </Panel>
        <Panel title="Latest articles" to="/blog" empty={data.articles.length ? "" : "No articles yet."}>
          {data.articles.map((a) => <Row key={a._id} to={`/blog/${a._id}`} title={a.title} note={day(a.date)} />)}
        </Panel>
      </div>
    </div>
  );
}

/** Association-wide totals for executives. */
export function AdminSummary() {
  const { data, failed } = useSummary("/dashboard/admin");
  if (!data) return failed ? <p className="quiz-error">{failed}</p> : <p className="text-muted">Loading summaries…</p>;
  const { quiz, donations, members, learning, blog, community, elections } = data;
  const state = !quiz.serviceReady ? "AI key missing" : !quiz.price ? "No price set" : `Open · ${money(quiz.price)}`;
  return (
    <div className="summary-block">
      <Heading title="Quiz and money" />
      <div className="summary-grid">
        <Tile to="/admin/quiz-payments" icon={PenLine} label="Quiz status" value={state} note={`${plural(quiz.paidPeople, "paid member")} · ${quiz.pendingPayments} pending`} />
        <Tile to="/admin/quiz-payments" icon={Wallet} label="Quiz money available" value={money(quiz.totals.available)} note={`${money(quiz.totals.received)} received`} />
        <Tile to="/admin/quiz-payments" icon={HandCoins} label="Quiz withdrawn" value={money(quiz.totals.withdrawn)} note={`${money(quiz.totals.refunded)} refunded`} />
        <Tile to="/admin/quiz-payments" icon={BookOpen} label="Quizzes created" value={quiz.created} note={`${quiz.createdThisWeek} in 7 days${quiz.average === null ? "" : ` · ${quiz.average}% average score`}`} />
        <Tile to="/admin/donations" icon={Heart} label="Donations received" value={money(donations.totals.received)} note={`${plural(donations.count, "donation")} · ${plural(donations.donors, "donor")}`} />
        <Tile to="/admin/donations" icon={Wallet} label="Donations available" value={money(donations.totals.available)} note={`${money(donations.totals.withdrawn)} withdrawn`} />
      </div>
      <Heading title="Presidential nominations" />
      <div className="summary-grid">
        <Tile to="/admin/nominations" icon={Award} label={`Nominations ${data.nomination.academicYear}`} value={data.nomination.open ? "Open" : "Closed"} note={`${plural(data.nomination.total, "form")} · ${data.nomination.approved} approved`} />
        <Tile to="/admin/nominations" icon={Users} label="Awaiting review" value={data.nomination.awaiting} note={`${data.nomination.invited} invited for interview`} />
        <Tile to="/admin/nomination-payments" icon={Wallet} label="Nomination money available" value={money(data.nomination.totals.available)} note={`${money(data.nomination.totals.received)} received`} />
      </div>
      <Heading title="Members and content" />
      <div className="summary-grid">
        <Tile to="/admin/verified-students/registered" icon={Users} label="Active members" value={members.active} note={`${plural(members.students, "student record")} · ${plural(members.programs, "program")}`} />
        <Tile to="/admin/past-questions" icon={FileQuestion} label="Past questions" value={learning.pastQuestions} note={plural(learning.courses, "course")} />
        <Tile to="/admin/community" icon={MessagesSquare} label="Community this week" value={community.thisWeek} note={`${community.reported} reported · ${community.banned} blocked`} />
        <Tile to="/admin/blog" icon={Newspaper} label="Published articles" value={blog.published} note={plural(blog.drafts, "draft")} />
        <Tile to="/admin/elections" icon={Vote} label="Open elections" value={elections.open} note={elections.open ? "Voting is under way" : "None open now"} />
      </div>
      <Panel title="Latest quiz money activity" to="/admin/quiz-payments" empty={data.moneyActivity.length ? "" : "Nothing recorded yet."}>
        {data.moneyActivity.map((e) => <Row key={e._id} title={e.type} note={`${e.detail} · ${e.by} · ${new Date(e.createdAt).toLocaleString()}`} end={e.amount === null ? "" : money(e.amount)} />)}
      </Panel>
    </div>
  );
}
