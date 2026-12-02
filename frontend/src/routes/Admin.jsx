import { Award } from "lucide-react";
import { AdminSummary, StudentSummary } from "../components/DashboardSummary";
import { useLiveRefresh } from "../lib/live";
import { FileQuestion, HeartHandshake, LayoutTemplate, MessagesSquare, Newspaper, PenLine } from "lucide-react";
import { WebsiteLink } from "../components/ConsoleParts";
import { RefundDialog } from "../components/RefundDialog";
import { isDrawnSignature } from "../lib/constants";
import { FileDrop } from "../components/FileDrop";
import { FaGraduationCap } from "../lib/icons";
import { ExportBar, FilterBar, useTableTools } from "../components/TableTools";
import { FaHistory, FaVoteYea } from "../lib/icons";
import { TemplateSheet } from "../components/TemplateSheet";
import { hasTemplate, sheetValues } from "../lib/sheet";
import { useNotifications } from "../lib/live";
import { SESSION_EVENT, updateSession } from "../lib/session";
import { useSeo } from "../lib/seo";
import { getToken, getUser } from "../lib/session";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, Navigate, useNavigate, useLocation } from "react-router-dom";
import { FaBell, FaGlobe, FaWpforms, FaHandHoldingUsd, FaFolderOpen, FaBars, FaHome, FaBullhorn, FaCalendarAlt, FaUsers, FaExclamationTriangle, FaEnvelope, FaSignOutAlt, FaCog, FaEdit, FaTrash, FaEye, FaEyeSlash, FaLock, FaPlus, FaSearch, FaUserCog, FaArrowUp, FaArrowDown, FaMinus, FaUserPlus, FaInbox, FaTimes, FaSpinner, FaChevronRight, FaArrowRight, FaShoppingBag, FaBox, FaIdCard, FaPrint } from "../lib/icons";
import { api, apiForm, mediaUrl } from "../lib/api";
import { Send } from "lucide-react";
import { SendFormDialog } from "../components/SendFormDialog";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { MemberIdCard } from "../components/MemberIdCard";
import { NotificationBell } from "../components/NotificationBell";
import { ThemeToggle } from "../lib/theme";
import { CuaitsPaperForm, RegistrationDocument, formFromStudent } from "./Membership";
import { Avatar, PasswordCard, SidebarBrand, SidebarProfile, TopbarLogo, useLogout } from "../components/ConsoleParts";
import { LogoutOverlay } from "../components/Loaders";
import { AudiencePicker, EventRegistrationEditor, OrdersSummary } from "./AdminModules";
import {
  Button, Card, CardHeader, Badge, Input, Select, Textarea,
  EmptyState, SkeletonTable, Pagination, RowMenu, useToast,
  DataTable, PageHeader, Modal,
} from "../components/UI";

/* ───────────────────────────────────────────────────────
 *  Auth guard
 * ─────────────────────────────────────────────────────── */
export function RequireAuth() {
  return getToken("admin") ? <Outlet /> : <Navigate to="/login" replace />;
}

const getAdminName = () => {
  try {
    const admin = getUser("admin");
    if (admin?.name) return admin;
  } catch {}
  return { name: "Executive", email: "", role: "" };
};

/** The signed-in executive, kept current when the profile changes. */
function useAdmin() {
  const [admin, setAdmin] = useState(getAdminName);
  useEffect(() => {
    const refresh = () => setAdmin(getAdminName());
    window.addEventListener(SESSION_EVENT, refresh);
    api("/auth/admin/me").then((x) => updateSession("admin", { user: x.admin })).catch(() => {});
    return () => window.removeEventListener(SESSION_EVENT, refresh);
  }, []);
  return admin;
}

/* ───────────────────────────────────────────────────────
 *  Dashboard — redesigned to match brand screenshot
 * ─────────────────────────────────────────────────────── */
/* Mini sparkline — pure SVG wave line */
function Sparkline({ data = [], color = "var(--primary-500)", fill = "var(--primary-50)" }) {
  const w = 120, h = 40;
  const max = Math.max(1, ...data);
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - (v / max) * (h - 6);
    return `${x},${y}`;
  }).join(" ");
  const area = `0,${h} ${pts} ${w},${h}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`sg-${color.replace(/[^a-z]/gi, "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#sg-${color.replace(/[^a-z]/gi, "")})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ complaints: [], messages: [], events: [], announcements: [], leadership: [] });
  const nav = useNavigate();
  const admin = getAdminName();

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api("/complaints").catch(() => ({ data: [] })),
      api("/contact").catch(() => ({ data: [] })),
      api("/events").catch(() => ({ data: [] })),
      api("/announcements").catch(() => ({ data: [] })),
      api("/leadership").catch(() => ({ data: [] })),
    ]).then(([c, m, e, a, l]) => {
      setData({
        complaints: c.data || [],
        messages:   m.data || [],
        events:     e.data || [],
        announcements: a.data || [],
        leadership: l.data || [],
      });
    }).finally(() => setLoading(false));
  }, []);

  const today = new Date();
  const openComplaints  = data.complaints.filter((c) => c.status !== "resolved").length;
  const newMessages     = data.messages.filter((m) => m.status === "new").length;
  const upcomingEvents  = data.events.filter((e) => new Date(e.startDate) >= today).length;

  /* build 7-day buckets for sparklines & chart */
  const sevenDayBuckets = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      d.setHours(0, 0, 0, 0);
      const next = new Date(d); next.setDate(d.getDate() + 1);
      const inRange = (arr, key) => arr.filter((x) => {
        const t = new Date(x[key] || x.createdAt);
        return t >= d && t < next;
      }).length;
      return {
        label: d.toLocaleDateString("en-GB", { month: "short", day: "numeric" }),
        dayLabel: d.toLocaleDateString("en-GB", { weekday: "short" }),
        complaints: inRange(data.complaints, "submittedAt"),
        messages:   inRange(data.messages,   "submittedAt"),
        events:     inRange(data.events,      "createdAt"),
        isToday:    d.toDateString() === today.toDateString(),
      };
    });
  }, [data]);

  /* stat cards config */
  const statCards = [
    {
      label: "Open Complaints",
      value: openComplaints,
      total: data.complaints.length,
      icon: <FaExclamationTriangle />,
      iconBg: "#eef2ff",
      iconColor: "#6366f1",
      sparkData: sevenDayBuckets.map((b) => b.complaints),
      sparkColor: "#6366f1",
      trend: openComplaints === 0 ? "flat" : "down",
      href: "/admin/complaints",
    },
    {
      label: "New Messages",
      value: newMessages,
      total: data.messages.length,
      icon: <FaEnvelope />,
      iconBg: "#ecfdf5",
      iconColor: "#10b981",
      sparkData: sevenDayBuckets.map((b) => b.messages),
      sparkColor: "#10b981",
      trend: newMessages > 0 ? "up" : "flat",
      href: "/admin/messages",
    },
    {
      label: "Upcoming Events",
      value: upcomingEvents,
      total: data.events.length,
      icon: <FaCalendarAlt />,
      iconBg: "#f0f9ff",
      iconColor: "#0ea5e9",
      sparkData: sevenDayBuckets.map((b) => b.events),
      sparkColor: "#0ea5e9",
      trend: "flat",
      href: "/admin/events",
    },
    {
      label: "Leadership Team",
      value: data.leadership.length,
      total: data.leadership.length,
      icon: <FaUsers />,
      iconBg: "#fff7ed",
      iconColor: "#f97316",
      sparkData: Array(7).fill(data.leadership.length),
      sparkColor: "#f97316",
      trend: "flat",
      href: "/admin/leadership",
    },
  ];

  /* recent activity */
  const recentActivity = useMemo(() => {
    const items = [];
    data.complaints.forEach((c) => items.push({
      type: "complaint",
      icon: <FaExclamationTriangle />,
      iconBg: "#fef3c7", iconColor: "#d97706",
      text: <><strong>{c.studentName}</strong> submitted a complaint — {c.category}</>,
      time: c.submittedAt || c.createdAt,
      statusLabel: c.status,
      statusVariant: c.status,
      href: "/admin/complaints",
    }));
    data.messages.forEach((m) => items.push({
      type: "message",
      icon: <FaEnvelope />,
      iconBg: "#dbeafe", iconColor: "#2563eb",
      text: <>New message received</>,
      subtext: m.subject,
      time: m.submittedAt || m.createdAt,
      statusLabel: m.status === "new" ? "Unread" : m.status,
      statusVariant: m.status === "new" ? "primary" : m.status,
      href: "/admin/messages",
    }));
    data.announcements.forEach((a) => items.push({
      type: "announcement",
      icon: <FaBullhorn />,
      iconBg: "#f0fdf4", iconColor: "#16a34a",
      text: <>{a.title}</>,
      time: a.publishedAt || a.createdAt,
      statusLabel: "Announcement",
      statusVariant: "success",
      href: "/admin/announcements",
    }));
    data.events.forEach((e) => items.push({
      type: "event",
      icon: <FaCalendarAlt />,
      iconBg: "#fdf4ff", iconColor: "#9333ea",
      text: <>{e.title}</>,
      time: e.createdAt,
      statusLabel: "Event",
      statusVariant: "info",
      href: "/admin/events",
    }));
    return items
      .filter((x) => x.time)
      .sort((a, b) => new Date(b.time) - new Date(a.time))
      .slice(0, 6);
  }, [data]);

  /* greeting */
  const hour = today.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const dateStr  = today.toLocaleDateString("en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  /* chart max */
  const chartMax = useMemo(() => Math.max(1, ...sevenDayBuckets.flatMap((b) => [b.complaints, b.messages, b.events])), [sevenDayBuckets]);

  return (
    <div className="dash-root">
      {/* ── greeting header ── */}
      <div className="dash-greeting">
        <div>
          <p className="dash-greeting-sub">{greeting},</p>
          <h1 className="dash-greeting-name">{admin.name}</h1>
          <p className="dash-greeting-caption">Here's what's happening with your community today.</p>
        </div>
        <div className="dash-date-badge">
          <FaCalendarAlt style={{ color: "var(--primary-color)" }} />
          <div>
            <strong>{today.toLocaleDateString("en-GB", { month: "long", day: "numeric", year: "numeric" })}</strong>
            <span>{today.toLocaleDateString("en-GB", { weekday: "long" })}</span>
          </div>
        </div>
      </div>

      {/* ── stat cards ── */}
      {loading ? (
        <div className="row g-3 mb-4">
          {[0,1,2,3].map((i) => <div key={i} className="col-sm-6 col-xl-3"><SkeletonTable rows={2} /></div>)}
        </div>
      ) : (
        <div className="row g-3 mb-4">
          {statCards.map((s, i) => (
            <div key={i} className="col-sm-6 col-xl-3">
              <div className="dash-stat-card" onClick={() => nav(s.href)} style={{ cursor: "pointer" }}>
                <div className="dash-stat-top">
                  <div className="dash-stat-icon" style={{ background: s.iconBg, color: s.iconColor }}>
                    {s.icon}
                  </div>
                  <FaChevronRight size={12} style={{ color: "var(--gray-300)" }} />
                </div>
                <p className="dash-stat-label">{s.label}</p>
                <h2 className="dash-stat-value">{s.value}</h2>
                <div className="dash-stat-footer">
                  <span className={`dash-stat-trend ${s.trend}`}>
                    {s.trend === "up"   && <><FaArrowUp   size={9} /> {s.total} total</>}
                    {s.trend === "down" && <><FaArrowDown size={9} /> {s.total} total</>}
                    {s.trend === "flat" && <><FaMinus     size={9} /> {s.total} total</>}
                  </span>
                  <Sparkline data={s.sparkData} color={s.sparkColor} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <AdminSummary />
      <StudentSummary executive />

      {/* ── bottom row: recent activity + overview chart ── */}
      <div className="row g-3">
        {/* Recent Activity */}
        <div className="col-lg-6">
          <div className="dash-panel">
            <div className="dash-panel-header">
              <div>
                <h3>Recent Activity</h3>
                <p>Latest submissions and content</p>
              </div>
              <Link to="/admin/complaints" className="dash-view-all">View all <FaChevronRight size={10} /></Link>
            </div>
            <div className="dash-activity-list">
              {loading ? <SkeletonTable rows={4} /> : recentActivity.length === 0 ? (
                <EmptyState icon={<FaInbox />} title="No recent activity" description="Submissions will appear here." />
              ) : recentActivity.map((a, i) => (
                <Link key={i} to={a.href} className="dash-activity-row">
                  <div className="dash-activity-icon" style={{ background: a.iconBg, color: a.iconColor }}>
                    {a.icon}
                  </div>
                  <div className="dash-activity-body">
                    <p>{a.text}</p>
                    <span>{new Date(a.time).toLocaleString("en-GB", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <span className={`dash-activity-badge badge-${a.statusVariant}`}>{a.statusLabel}</span>
                  <FaChevronRight size={11} style={{ color: "var(--gray-300)", flexShrink: 0 }} />
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Overview chart */}
        <div className="col-lg-6">
          <div className="dash-panel">
            <div className="dash-panel-header">
              <div>
                <h3>Overview</h3>
              </div>
              <span className="dash-period-badge">Last 7 days ▾</span>
            </div>
            {/* legend */}
            <div className="dash-chart-legend">
              {[
                { label: "Complaints", color: "#6366f1" },
                { label: "Messages",   color: "#10b981" },
                { label: "Events",     color: "#f97316" },
              ].map((l) => (
                <span key={l.label} className="dash-legend-item">
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: l.color, display: "inline-block" }} />
                  {l.label}
                </span>
              ))}
            </div>

            {loading ? <SkeletonTable rows={5} /> : (
              <div className="dash-line-chart">
                {/* Y axis labels */}
                <div className="dash-y-axis">
                  {[chartMax, Math.floor(chartMax*0.66), Math.floor(chartMax*0.33), 0].map((v, i) => (
                    <span key={i}>{v}</span>
                  ))}
                </div>
                {/* chart area */}
                <div className="dash-chart-area">
                  <svg width="100%" height="160" viewBox={`0 0 560 160`} preserveAspectRatio="none">
                    {/* grid lines */}
                    {[0, 0.33, 0.66, 1].map((t, i) => (
                      <line key={i} x1="0" y1={t * 140 + 10} x2="560" y2={t * 140 + 10} stroke="var(--gray-100)" strokeWidth="1" />
                    ))}
                    {/* complaint line */}
                    {(() => {
                      const pts = sevenDayBuckets.map((b, i) => {
                        const x = (i / 6) * 540 + 10;
                        const y = 150 - (b.complaints / chartMax) * 140;
                        return `${x},${y}`;
                      });
                      return <>
                        <polyline points={pts.join(" ")} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        {pts.map((p, i) => { const [x,y] = p.split(","); return <circle key={i} cx={x} cy={y} r="3.5" fill="#6366f1" />; })}
                      </>;
                    })()}
                    {/* messages line */}
                    {(() => {
                      const pts = sevenDayBuckets.map((b, i) => {
                        const x = (i / 6) * 540 + 10;
                        const y = 150 - (b.messages / chartMax) * 140;
                        return `${x},${y}`;
                      });
                      return <>
                        <polyline points={pts.join(" ")} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        {pts.map((p, i) => { const [x,y] = p.split(","); return <circle key={i} cx={x} cy={y} r="3.5" fill="#10b981" />; })}
                      </>;
                    })()}
                    {/* events line */}
                    {(() => {
                      const pts = sevenDayBuckets.map((b, i) => {
                        const x = (i / 6) * 540 + 10;
                        const y = 150 - (b.events / chartMax) * 140;
                        return `${x},${y}`;
                      });
                      return <>
                        <polyline points={pts.join(" ")} fill="none" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        {pts.map((p, i) => { const [x,y] = p.split(","); return <circle key={i} cx={x} cy={y} r="3.5" fill="#f97316" />; })}
                      </>;
                    })()}
                  </svg>
                  {/* X axis labels */}
                  <div className="dash-x-labels">
                    {sevenDayBuckets.map((b, i) => (
                      <span key={i} style={{ fontWeight: b.isToday ? 700 : 400, color: b.isToday ? "var(--primary-color)" : "var(--text-muted)" }}>
                        {b.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* footer tip */}
            <div className="dash-chart-footer">
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#f0fdf4", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <FaBullhorn size={12} style={{ color: "#16a34a" }} />
              </div>
              <p>Keep up the great work! Your community is active and engaged.</p>
              <FaChevronRight size={11} style={{ color: "var(--gray-300)", flexShrink: 0 }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────
 *  Sidebar Nav Items
 * ─────────────────────────────────────────────────────── */
const sidebarNav = [
  { section: "Main" },
  { to: "/admin", label: "Dashboard", icon: <FaHome />, key: "dashboard", end: true },
  { to: "/admin/notifications", label: "Notifications", icon: <FaBell />, key: "notifications", badgeFrom: "notifications" },
  { section: "As a student" },
  { to: "/admin/quiz", label: "Quiz", icon: <PenLine size="1em" />, key: "quiz" },
  { to: "/admin/my-events", label: "My events", icon: <FaCalendarAlt />, key: "my-events" },
  { to: "/admin/my-complaints", label: "My complaints", icon: <FaExclamationTriangle />, key: "my-complaints" },
  { to: "/admin/membership", label: "My membership", icon: <FaIdCard />, key: "my-membership" },
  { to: "/admin/my-nomination", label: "My nomination", icon: <Award size="1em" />, key: "my-nomination" },
  { section: "Leadership elections" },
  { to: "/admin/nominations", label: "Presidential nominations", icon: <Award size="1em" />, key: "nominations" },
  { section: "Content" },
  { to: "/admin/announcements", label: "Announcements", icon: <FaBullhorn />, key: "announcements" },
  { to: "/admin/events", label: "Events", icon: <FaCalendarAlt />, key: "events" },
  { to: "/admin/leadership", label: "Leadership", icon: <FaUsers />, key: "leadership" },
  { to: "/admin/website", label: "Website content", icon: <FaGlobe />, key: "website" },
  { to: "/admin/page-builder", label: "Website builder", icon: <LayoutTemplate size="1em" />, key: "page-builder" },
  { to: "/admin/blog", label: "Blog and articles", icon: <Newspaper size="1em" />, key: "blog" },
  { section: "Students" },
  { to: "/admin/programs", label: "Programs", icon: <FaGraduationCap />, key: "programs" },
  { to: "/admin/past-questions", label: "Past questions", icon: <FileQuestion size="1em" />, key: "past-questions" },
  { to: "/admin/community", label: "Community", icon: <MessagesSquare size="1em" />, key: "community" },
  { to: "/admin/verified-students", label: "Verified students", icon: <FaUserPlus />, key: "verified" },
  { to: "/admin/forms", label: "Forms", icon: <FaWpforms />, key: "forms", badgeFrom: "formFees" },
  { to: "/admin/id-cards", label: "ID cards", icon: <FaIdCard />, key: "id-cards", badgeFrom: "idCards" },
  { to: "/admin/elections", label: "Elections", icon: <FaVoteYea />, key: "elections" },
  { section: "Shop and finance" },
  { to: "/admin/products", label: "Products", icon: <FaShoppingBag />, key: "products" },
  { to: "/admin/orders", label: "Orders", icon: <FaBox />, key: "orders", badgeFrom: "orders" },
  { to: "/admin/payments", label: "Payments and funds", icon: <FaHandHoldingUsd />, key: "payments" },
  { to: "/admin/donations", label: "Donations", icon: <HeartHandshake size="1em" />, key: "donations" },
  { to: "/admin/quiz-payments", label: "Quiz payments", icon: <PenLine size="1em" />, key: "quiz-payments" },
  { to: "/admin/nomination-payments", label: "Nomination payments", icon: <Award size="1em" />, key: "nomination-payments" },
  { to: "/admin/contributions", label: "Contributions", icon: <FaHandHoldingUsd />, key: "contributions" },
  { to: "/admin/records", label: "Records", icon: <FaFolderOpen />, key: "records" },
  { section: "Inbox" },
  { to: "/admin/complaints", label: "Complaints", icon: <FaExclamationTriangle />, key: "complaints", badgeFrom: "complaints" },
  { to: "/admin/messages", label: "Messages", icon: <FaEnvelope />, key: "messages", badgeFrom: "contact" },
  { section: "System" },
  { to: "/admin/audit-logs", label: "Audit logs", icon: <FaHistory />, key: "audit-logs" },
  { to: "/admin/settings", label: "Settings", icon: <FaCog />, key: "settings" },
];

const useAdminCounts = () => {
  const { unread } = useNotifications();
  const location = useLocation();
  const [counts, setCounts] = useState({ complaints: 0, contact: 0, orders: 0, formFees: 0, idCards: 0 });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    Promise.all([
      api("/complaints").catch(() => ({ data: [] })),
      api("/contact").catch(() => ({ data: [] })),
      api("/orders").catch(() => ({ data: [] })),
      api("/form-fees").catch(() => ({ data: [] })),
      api("/members").catch(() => ({ data: [] })),
    ]).then(([c, m, o, f, members]) => {
      setCounts({
        complaints: (c.data || []).filter((x) => x.status !== "resolved").length,
        contact:    (m.data || []).filter((x) => x.status === "new").length,
        orders:     (o.data || []).filter((x) => x.status === "pending").length,
        formFees:   (f.data || []).filter((x) => x.status === "pending").length,
        idCards:    (members.data || []).filter((x) => x.registrationCompletedAt && !x.memberNumber).length,
      });
    }).finally(() => setLoading(false));
  }, [location.pathname, unread]);
  return { counts: { ...counts, notifications: unread }, loading };
};

/* ───────────────────────────────────────────────────────
 *  AdminLayout (redesigned: sidebar + topbar + content)
 * ─────────────────────────────────────────────────────── */
/* ───────────────────────────────────────────────────────
 *  Shared: usePaginated + useSearchFilter hooks
 * ─────────────────────────────────────────────────────── */

/* ───────────────────────────────────────────────────────
 *  AdminResource — list + CRUD with DataTable, filters,
 *  modal form, RowMenu, empty state
 * ─────────────────────────────────────────────────────── */
const resourceMeta = {
  announcements: {
    titles: ["Announcements", "Create your first announcement", "Write announcements to keep students informed."],
    eyebrow: "CONTENT",
    description: "Publish and manage announcements visible to everyone on the website.",
    primaryLabel: "New announcement",
    statusKey: null,
    fields: [
      { key: "title",       label: "Title",        required: true },
      { key: "body",        label: "Body",         required: true,  textarea: true, full: true },
      { key: "image",       label: "Image",        required: false, file: true, accept: "image/jpeg,image/png,image/webp,image/gif" },
      { key: "publishedAt", label: "Published at", required: false, type: "datetime-local" },
      { key: "audience", custom: "audience" },
      { key: "recipients", hidden: true, default: [] },
    ],
    onCreateText: "Announcement created.",
    onUpdateText: "Announcement updated.",
    onDeleteText: "Announcement deleted.",
  },
  events: {
    titles: ["Events", "No events scheduled yet", "Create an event to share with the community."],
    eyebrow: "EVENTS",
    description: "Schedule upcoming events and manage past gatherings.",
    primaryLabel: "New event",
    fields: [
      { key: "title",        label: "Event title",   required: true },
      { key: "description",  label: "Description",   required: true,  textarea: true, full: true },
      { key: "location",     label: "Location",      required: true },
      { key: "startDate",    label: "Start date/time", required: true, type: "datetime-local" },
      { key: "endDate",      label: "End date/time", required: false, type: "datetime-local" },
      { key: "bannerImage",  label: "Banner image",  required: false, file: true, accept: "image/jpeg,image/png,image/webp,image/gif" },
      { key: "capacity",     label: "Capacity (0 = unlimited)", required: false, type: "number" },
      { key: "registrationEnabled", custom: "registration", default: false },
      { key: "registrationFields", hidden: true, default: [] },
      { key: "audience", custom: "audience" },
      { key: "recipients", hidden: true, default: [] },
    ],
    onCreateText: "Event created.",
    onUpdateText: "Event updated.",
    onDeleteText: "Event deleted.",
  },
  leadership: {
    titles: ["Leadership", "No leadership profiles yet", "Add your first executive profile."],
    eyebrow: "TEAM",
    description: "Manage executive profiles, order, and bios shown on the Leadership page.",
    primaryLabel: "Add member",
    fields: [
      { key: "name",      label: "Full name",       required: true },
      { key: "position",  label: "Position / role", required: true },
      { key: "academicYear", label: "Academic year (e.g. 2025/2026)", required: true, pattern: "[0-9]{4}/[0-9]{4}" },
      { key: "photo",     label: "Photo",           required: false, file: true, accept: "image/jpeg,image/png,image/webp,image/gif" },
      { key: "order",     label: "Display order",   required: false, type: "number" },
      { key: "bio",       label: "Short bio",       required: false, textarea: true, full: true },
    ],
    onCreateText: "Leadership member added.",
    onUpdateText: "Profile updated.",
    onDeleteText: "Member removed.",
  },
  products: {
    titles: ["Products", "No products yet", "Add merchandise to sell in the website shop."],
    eyebrow: "SHOP",
    description: "Publish association products. They appear on the public website shop.",
    primaryLabel: "New product",
    fields: [
      { key: "name",          label: "Product name", required: true },
      { key: "category",      label: "Category",     required: true },
      { key: "price",         label: "Price (SLE)",   required: true,  type: "number" },
      { key: "stock",         label: "Quantity available", required: true,  type: "number" },
      { key: "availability",  label: "Visibility",   required: true,  select: true, options: [
        { value: "available", label: "On sale in the shop" },
        { value: "hidden", label: "Hidden" },
      ], default: "available" },
      { key: "image",         label: "Product image", required: false, file: true, accept: "image/jpeg,image/png,image/webp,image/gif" },
      { key: "description",   label: "Description",  required: true,  textarea: true, full: true },
    ],
    onCreateText: "Product published.",
    onUpdateText: "Product updated.",
    onDeleteText: "Product removed.",
  },
};

function useTableColumns({ handlers }) {
  return {
    announcements: [
      { header: "Title",       accessor: "title",    width: "30%", cell: (r) => (
        <div className="product-cell">
          {r.image ? <img src={mediaUrl(r.image)} alt="" className="product-thumb" /> : <span className="product-thumb product-thumb-empty" />}
          <strong style={{ color: "var(--text-primary)" }}>{r.title}</strong>
        </div>
      ) },
      { header: "Published",   accessor: "publishedAt", width: "22%", cell: (r) => new Date(r.publishedAt || r.createdAt).toLocaleString() },
      { header: "Preview",     accessor: "body",     cell: (r) => <span className="text-muted" style={{ fontSize: 13 }}>{(r.body || "").slice(0, 90)}{r.body && r.body.length > 90 ? "…" : ""}</span> },
      { header: "Actions",     minWidth: 72, className: "ui-td-actions", cell: (r) => handlers(r) },
    ],
    events: [
      { header: "Event",       accessor: "title",       width: "28%", cell: (r) => (
        <div className="product-cell">
          {r.bannerImage ? <img src={mediaUrl(r.bannerImage)} alt="" className="product-thumb" /> : <span className="product-thumb product-thumb-empty" />}
          <strong style={{ color: "var(--text-primary)" }}>{r.title}</strong>
        </div>
      ) },
      { header: "When",        accessor: "startDate",   width: "22%", cell: (r) => new Date(r.startDate).toLocaleString() },
      { header: "Location",    accessor: "location",    width: "20%", cell: (r) => <span className="text-muted">{r.location}</span> },
      { header: "Preview",     accessor: "description", cell: (r) => <span className="text-muted" style={{ fontSize: 13 }}>{(r.description || "").slice(0, 80)}{r.description && r.description.length > 80 ? "…" : ""}</span> },
      { header: "Actions",     minWidth: 72, className: "ui-td-actions", cell: (r) => handlers(r) },
    ],
    leadership: [
      { header: "Member",    accessor: "name",      width: "28%", cell: (r) => (
        <div className="product-cell">
          {r.photo ? <img src={mediaUrl(r.photo)} alt="" className="product-thumb" /> : <span className="product-thumb product-thumb-empty" />}
          <strong style={{ color: "var(--text-primary)" }}>{r.name}</strong>
        </div>
      ) },
      { header: "Position",  accessor: "position",  width: "28%", cell: (r) => <Badge variant="primary">{r.position}</Badge> },
      { header: "Order",     accessor: "order",     width: "12%", cell: (r) => r.order ?? "—" },
      { header: "Bio",       accessor: "bio",       cell: (r) => <span className="text-muted" style={{ fontSize: 13 }}>{(r.bio || "").slice(0, 70) || "—"}</span> },
      { header: "Actions",   minWidth: 72, className: "ui-td-actions", cell: (r) => handlers(r) },
    ],
    products: [
      { header: "Product", accessor: "name", width: "28%", cell: (r) => (
        <div className="product-cell">
          {r.image ? <img src={mediaUrl(r.image)} alt="" className="product-thumb" /> : <span className="product-thumb product-thumb-empty" />}
          <strong style={{ color: "var(--text-primary)" }}>{r.name}</strong>
        </div>
      ) },
      { header: "Category", accessor: "category", width: "14%", cell: (r) => <Badge variant="primary">{r.category}</Badge> },
      { header: "Price", accessor: "price", width: "14%", cell: (r) => `SLE ${Number(r.price || 0).toLocaleString()}` },
      { header: "Qty available", accessor: "stock", width: "12%" },
      { header: "Status", accessor: "availability", width: "14%", cell: (r) => <Badge variant={r.availability === "hidden" ? "default" : "success"}>{r.availability === "hidden" ? "Hidden" : "Available"}</Badge> },
      { header: "Actions", minWidth: 72, className: "ui-td-actions", cell: (r) => handlers(r) },
    ],
  };
}

/** Ends the sitting executive's tenure and shows past terms. */
function LeadershipHistory({ items, onArchived }) {
  const toast = useToast();
  const [history, setHistory] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api("/leadership/history").then((x) => setHistory(x.data || [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const archive = async () => {
    setBusy(true);
    try {
      const result = await api("/leadership/archive", { method: "POST", body: JSON.stringify({ confirm: true }) });
      toast.success(`${result.archived} executives moved to history`);
      setConfirming(false);
      load();
      onArchived();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="section-row">
        <div>
          <h3>Tenure and history</h3>
          <p className="text-muted">{history.length ? `${history.length} past ${history.length === 1 ? "term" : "terms"}: ${history.map((t) => `${t.academicYear} (${t.members.length})`).join(", ")}` : "No past terms yet."}</p>
        </div>
        <Button variant="outline" disabled={!items.length} onClick={() => setConfirming(true)}>End current tenure</Button>
      </div>
      <Modal open={confirming} onClose={() => !busy && setConfirming(false)} title="End the current tenure?" size="sm"
        footer={<><Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} onClick={archive}>Move to history</Button></>}>
        <p>All {items.length} current executives move to history under their own academic year. The current list will be empty, ready for the new team.</p>
      </Modal>
    </Card>
  );
}

/** Text that may be left empty; numbers, dates and choices are not cleared this way. */
const isTextField = (f) => !f.select && !f.file && !f.custom && !f.hidden && (!f.type || f.type === "text" || f.type === "url");

export function AdminResource({ resource }) {
  const meta = resourceMeta[resource] || resourceMeta.announcements;
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const toast = useToast();

  const load = useCallback(() => {
    setLoading(true); setError("");
    api(`/${resource}`)
      .then((x) => setItems(x.data || []))
      .catch((e) => { setError(e.message); setItems([]); })
      .finally(() => setLoading(false));
  }, [resource]);

  useEffect(load, [load]);


  const fileField = meta.fields.find((f) => f.file);

  const openNew = () => {
    setEditing(null);
    setForm(Object.fromEntries(meta.fields.map((f) => [f.key, f.default ?? (f.custom === "audience" ? "all" : "")])));
    setImageFile(null);
    setImagePreview("");
    setModalOpen(true);
  };
  const openEdit = (row) => {
    setEditing(row);
    // Date inputs need local "YYYY-MM-DDTHH:mm" values.
    const local = (value) => { const d = new Date(value); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
    setForm({ ...row, ...Object.fromEntries(meta.fields.filter((f) => f.type === "datetime-local" && row[f.key]).map((f) => [f.key, local(row[f.key])])) });
    setImageFile(null);
    const current = fileField ? row[fileField.key] : "";
    setImagePreview(current ? mediaUrl(current) : "");
    setModalOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url    = editing ? `/${resource}/${editing._id}` : `/${resource}`;
      const method = editing ? "PUT" : "POST";
      if (fileField) {
        const data = new FormData();
        const emptied = editing ? meta.fields.filter((f) => !f.file && !f.required && isTextField(f) && editing[f.key] && !String(form[f.key] ?? "").trim()).map((f) => f.key) : [];
        if (emptied.length) data.append("clearFields", emptied.join(","));
        meta.fields.filter((f) => !f.file).forEach((f) => {
          const value = form[f.key] ?? "";
          if (value === "" && !f.required) return;
          data.append(f.key, typeof value === "object" ? JSON.stringify(value) : value);
        });
        if (editing?.[fileField.key]) data.append("existingImage", editing[fileField.key]);
        if (imageFile) data.append(fileField.key, imageFile);
        await apiForm(url, { method, body: data });
      } else {
        const payload = { ...form };
        if (payload.capacity !== undefined && payload.capacity !== "") payload.capacity = Number(payload.capacity);
        if (payload.order    !== undefined && payload.order    !== "") payload.order    = Number(payload.order);
        Object.keys(payload).forEach((k) => {
          if (payload[k] === "") {
            const f = meta.fields.find((x) => x.key === k);
            // An emptied text field is sent when editing, so that it is really cleared.
            if (!f?.required && !(editing && f && isTextField(f))) delete payload[k];
          }
        });
        await api(url, { method, body: JSON.stringify(payload) });
      }
      setModalOpen(false); setEditing(null); setForm({}); setImageFile(null); setImagePreview("");
      toast.success(editing ? meta.onUpdateText : meta.onCreateText);
      load();
    } catch (err) { toast.error(err.message, "Could not save"); }
    finally { setSaving(false); }
  };

  const remove = async (row) => {
    try {
      await api(`/${resource}/${row._id}`, { method: "DELETE" });
      toast.success(meta.onDeleteText);
      setConfirmDel(null); load();
    } catch (err) { toast.error(err.message, "Delete failed"); }
  };

  const navigate = useNavigate();
  const actions = (r) => (
    <RowMenu actions={[
      ...(resource === "events" ? [{ label: "Registrations", icon: <FaUsers />, onClick: () => navigate(`/admin/events/${r._id}`) }] : []),
      { label: "Edit",   icon: <FaEdit />,  onClick: () => openEdit(r) },
      { label: "Delete", icon: <FaTrash />, danger: true, onClick: () => setConfirmDel(r) },
    ]} />
  );
  const columnMap = useTableColumns({ handlers: actions });
  const columns    = columnMap[resource];

  return (
    <div className="ar-page">
      {/* Header */}
      <PageHeader
        eyebrow={meta.eyebrow}
        title={meta.titles[0]}
        description={meta.description}
        action={
          <Button variant="primary" size="md" icon={<FaPlus />} onClick={openNew}>
            {meta.primaryLabel}
          </Button>
        }
      />

      {resource === "leadership" && <LeadershipHistory items={items} onArchived={load} />}

      {/* Error */}
      {error && (
        <div className="ar-error-bar">
          <FaExclamationTriangle size={14} /> {error}
        </div>
      )}

      {/* Table */}
      {loading ? <SkeletonTable rows={6} /> : (
        <>
          <DataTable
            columns={columns}
            rows={items}
            key={resource}
            name={resource}
            fields={resourceFields(meta)}
            empty={
              <EmptyState
                icon={<FaPlus />}
                title={meta.titles[1]}
                description={meta.titles[2]}
                action={
                  <Button variant="primary" size="md" icon={<FaPlus />} onClick={openNew}>
                    {meta.primaryLabel}
                  </Button>
                }
              />
            }
          />
        </>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={`${editing ? "Edit" : "Create"} ${meta.titles[0].replace(/s$/, "")}`}
        size="lg"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</Button>
            <Button variant="primary" size="md" type="submit" form="resource-form" loading={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : `Create ${meta.titles[0].replace(/s$/, "")}`}
            </Button>
          </>
        }
      >
        <form id="resource-form" onSubmit={submit}>
          <div className="row g-3">
            {meta.fields.map((f) => {
              if (f.hidden) return null;
              if (f.custom === "audience") {
                return <div key={f.key} className="col-12"><AudiencePicker audience={form.audience || "all"} recipients={form.recipients || []} onChange={(audience, recipients) => setForm((c) => ({ ...c, audience, recipients }))} /></div>;
              }
              if (f.custom === "registration") {
                return <div key={f.key} className="col-12"><EventRegistrationEditor enabled={form.registrationEnabled} fields={form.registrationFields || []} onChange={(registrationEnabled, registrationFields) => setForm((c) => ({ ...c, registrationEnabled, registrationFields }))} /></div>;
              }
              if (f.select) {
                return (
                  <div key={f.key} className={f.full ? "col-12" : "col-md-6"}>
                    <Select
                      label={f.label}
                      required={f.required}
                      value={form[f.key] || f.default || ""}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    >
                      {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                  </div>
                );
              }
              if (f.file) {
                return (
                  <div key={f.key} className="col-12">
                    <FileDrop label={f.label} file={imageFile} preview={imagePreview} accept={f.accept || "image/*"} maxMb={5} required={f.required && !editing}
                      hint="JPG, PNG, WebP or GIF, up to 5 MB"
                      onFile={(file) => {
                        setImageFile(file);
                        setImagePreview(file ? "" : (form[f.key] ? mediaUrl(form[f.key]) : ""));
                      }} />
                  </div>
                );
              }
              const Comp = f.textarea ? Textarea : Input;
              return (
                <div key={f.key} className={f.full ? "col-12" : "col-md-6"}>
                  <Comp
                    label={f.label}
                    id={`field-${f.key}`}
                    {...(f.pattern ? { pattern: f.pattern } : {})}
                    {...(f.key === "endDate" ? { "data-after": "field-startDate" } : {})}
                    type={f.type || "text"}
                    value={form[f.key] || ""}
                    required={f.required}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  />
                </div>
              );
            })}
          </div>
        </form>
      </Modal>

      {/* Delete confirm Modal */}
      <Modal
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        title="Delete this item?"
        size="sm"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setConfirmDel(null)}>Cancel</Button>
            <Button variant="danger"  size="md" onClick={() => confirmDel && remove(confirmDel)}>Delete permanently</Button>
          </>
        }
      >
        <p style={{ color: "var(--text-secondary)", margin: 0, lineHeight: 1.6 }}>
          You're about to permanently delete{" "}
          <strong style={{ color: "var(--text-primary)" }}>
            {confirmDel?.title || confirmDel?.name || "this item"}
          </strong>.
          This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}

/* ───────────────────────────────────────────────────────
 *  AdminComplaints — inbox with status filter, detail view
 * ─────────────────────────────────────────────────────── */
export function AdminComplaints() {
  return (
    <AdminInboxV2
      endpoint="complaints"
      config={{
        title: "Complaints",
        eyebrow: "STUDENT SUPPORT",
        description: "Review, triage, and respond to complaints submitted through the Complaint Box.",
        emptyTitle: "No complaints right now",
        emptyDesc: "All caught up! New submissions from students will appear here with status Open.",
        statuses: ["all", "open", "in-review", "resolved"],
        nameKey: "studentName",
        idKey: "studentId",
        categoryKey: "category",
        meta: [
          { key: "studentName",       label: "Student name" },
          { key: "studentId",         label: "Student ID" },
          { key: "departmentLevel",   label: "Department / Level" },
          { key: "category",          label: "Category" },
          { key: "submittedAt",       label: "Submitted", format: (v) => new Date(v).toLocaleString() },
        ],
        notesField: true,
        replyField: true,
      }}
    />
  );
}

export function AdminMessages() {
  return (
    <AdminInboxV2
      endpoint="contact"
      config={{
        title: "Messages",
        eyebrow: "INBOX",
        description: "Contact submissions from the website. Mark as read once you've followed up.",
        emptyTitle: "Your inbox is empty",
        emptyDesc: "As people reach out via the Contact form, their messages will land here.",
        statuses: ["all", "new", "read", "replied", "closed"],
        nameKey: "fullName",
        idKey: "email",
        categoryKey: "subject",
        meta: [
          { key: "fullName",    label: "Name" },
          { key: "email",       label: "Email" },
          { key: "phone",       label: "Phone" },
          { key: "subject",     label: "Subject" },
          { key: "submittedAt", label: "Received", format: (v) => new Date(v).toLocaleString() },
        ],
        notesField: false,
        emailReply: true,
      }}
    />
  );
}

const paymentLabel = (method) => ({
  monime: "Monime",
  "orange-money": "Orange Money",
  afrimoney: "AfriMoney",
  "bank-transfer": "Bank transfer",
}[method] || method);

const checkoutWasCancelled = (row) => ["cancelled", "expired"].includes(row?.status) || ["cancelled", "expired"].includes(row?.monimeStatus);
const checkoutCompleted = (row) => row?.monimeStatus === "completed";

const formFeeProgress = (row) => {
  if (checkoutWasCancelled(row)) return { label: "Cancelled", variant: "cancelled" };
  if (row.status !== "paid") {
    if (checkoutCompleted(row)) return { label: "Awaiting confirmation", variant: "warning" };
    return { label: "Pending checkout", variant: "pending" };
  }
  if (row.memberNumber) return { label: "ID issued", variant: "success" };
  if (row.registrationCompletedAt) return { label: "Form submitted", variant: "paid" };
  return { label: "Paid", variant: "paid" };
};

function PaymentConfirmModal({ open, row, kind, saving, onClose, onConfirm }) {
  const [ack, setAck] = useState(false);
  useEffect(() => { setAck(false); }, [row?._id, open]);
  if (!row) return null;
  const cancelled = checkoutWasCancelled(row);
  const completed = checkoutCompleted(row);
  const amount = `SLE ${Number(row.amount || 0).toLocaleString()}`;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={kind === "order" ? "Confirm product payment" : "Confirm form payment"}
      footer={cancelled ? (
        <Button variant="outline" onClick={onClose}>Close</Button>
      ) : (
        <>
          <Button variant="outline" onClick={onClose}>Not yet</Button>
          <Button variant="primary" disabled={!completed && !ack} loading={saving} onClick={onConfirm}>Confirm full payment</Button>
        </>
      )}
    >
      {cancelled ? (
        <p>This checkout was cancelled. It is not paid and cannot be confirmed. The student must start a new payment.</p>
      ) : (
        <>
          <p style={{ marginTop: 0 }}>Confirm only after the full amount has been received. A cancelled checkout must never be marked paid.</p>
          <div className="inbox-meta-grid">
            <div className="inbox-meta-item"><label>Student</label><span>{row.studentName}<div className="text-muted" style={{ fontSize: 12 }}>{row.studentEmail || row.studentId}</div></span></div>
            <div className="inbox-meta-item"><label>Amount</label><span>{amount}</span></div>
            <div className="inbox-meta-item"><label>Receipt</label><span>{row.receipt}</span></div>
            <div className="inbox-meta-item"><label>Monime</label><span>{completed ? "Completed" : (row.monimeStatus || "Not completed")}</span></div>
            <div className="inbox-meta-item"><label>Reference</label><span>{row.transactionRef || "—"}</span></div>
            {kind === "order" ? <div className="inbox-meta-item"><label>Product</label><span>{row.productName}</span></div> : null}
          </div>
          {!completed ? (
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 16 }}>
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I have verified this full payment outside Monime (for example Orange Money or a bank receipt).</span>
            </label>
          ) : (
            <p className="text-muted" style={{ marginBottom: 0 }}>Monime reported this checkout as completed. Confirming will mark it paid and keep the student on the paid list.</p>
          )}
        </>
      )}
    </Modal>
  );
}

const idCardStage = (row) => {
  if (row.memberNumber) return "sent";
  if (row.registrationCompletedAt) return "awaiting";
  if (row.formInvite && !row.formPaidAt) return "invited";
  return "paid";
};

const idCardStageMeta = {
  paid: { label: "Paid", variant: "paid" },
  invited: { label: "Form sent", variant: "in-review" },
  awaiting: { label: "Awaiting card", variant: "pending" },
  sent: { label: "Sent", variant: "success" },
};

/* ───────────── Table fields used for filtering and export ───────────── */
const dateTime = (value) => (value ? new Date(value).toLocaleString() : "");
const dateField = (label, key) => ({ label, filter: "date", raw: (r) => r[key], get: (r) => dateTime(r[key]) });
const plain = (label, key, filter) => ({ label, filter, get: (r) => r[key] });

const resourceFields = (meta) => meta.fields.filter((f) => !f.file && !f.custom && !f.hidden).map((f) => {
  if (f.type?.startsWith("date")) return dateField(f.label, f.key);
  return {
    label: f.label,
    filter: f.select || ["academicYear", "position", "category", "location"].includes(f.key) || undefined,
    get: (r) => (f.select ? f.options.find((o) => String(o.value) === String(r[f.key]))?.label || r[f.key] : r[f.key]),
  };
});

const ORDER_FIELDS = [
  plain("Receipt", "receipt"), plain("Student", "studentName"), plain("Email", "studentEmail"), plain("Student ID", "studentId"),
  plain("Product", "productName", true), plain("Quantity", "quantity"), { label: "Amount (SLE)", get: (r) => Number(r.amount || 0) },
  { label: "Payment method", filter: true, get: (r) => paymentLabel(r.paymentMethod) }, plain("Monime", "monimeStatus", true),
  plain("Status", "status", true), dateField("Ordered", "createdAt"), dateField("Paid", "paidAt"),
];
const FEE_FIELDS = [
  plain("Receipt", "receipt"), plain("Student", "studentName"), plain("Email", "studentEmail"), plain("Student ID", "studentId"),
  { label: "Payment for", filter: true, get: (r) => (r.purpose === "idCard" ? "ID card" : "Registration form") },
  { label: "Amount (SLE)", get: (r) => Number(r.amount || 0) }, plain("Monime", "monimeStatus", true), plain("Status", "status", true),
  { label: "Progress", filter: true, get: (r) => formFeeProgress(r).label }, plain("Confirmed by", "confirmedBy"),
  dateField("Created", "createdAt"), dateField("Paid", "paidAt"),
];
const CARD_FIELDS = [
  plain("Name", "fullName"), plain("Student ID", "studentId"), plain("Email", "email"), plain("Phone", "phone"),
  plain("Program", "programme", true), plain("Level", "level", true), plain("Sex", "sex", true),
  plain("Form receipt", "formReceipt"), plain("Member ID", "memberNumber"),
  { label: "Sent free by", get: (r) => r.formInvite?.sentBy || "" },
  { label: "Card status", filter: true, get: (r) => idCardStageMeta[idCardStage(r)].label },
  dateField("Paid", "formPaidAt"), dateField("Registered", "registrationCompletedAt"),
];

export function AdminOrders() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("paid");
  const [saving, setSaving] = useState("");
  const [refunding, setRefunding] = useState(null);
  const [confirmRow, setConfirmRow] = useState(null);

  const load = useCallback((quiet) => {
    if (quiet !== true) setLoading(true);
    api("/orders")
      .then((x) => setItems(x.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);
  useLiveRefresh(load);
  const shown = useMemo(() => (status === "all" ? items : items.filter((r) => r.status === status)), [items, status]);
  const counts = useMemo(() => ({
    all: items.length,
    pending: items.filter((r) => r.status === "pending").length,
    paid: items.filter((r) => r.status === "paid").length,
    fulfilled: items.filter((r) => r.status === "fulfilled").length,
    cancelled: items.filter((r) => r.status === "cancelled").length,
    refunded: items.filter((r) => r.status === "refunded").length,
  }), [items]);

  const patch = async (row, nextStatus) => {
    setSaving(row._id);
    try {
      await api(`/orders/${row._id}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      toast.success(nextStatus === "paid" ? "Full payment confirmed. The student stays on the paid list." : `Order marked ${nextStatus}`);
      setConfirmRow(null);
      setStatus(nextStatus);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving("");
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="SHOP"
        title="Orders"
        description="Payments are confirmed automatically by Monime. Mark one paid by hand only after you have received the full amount."
      />
      <OrdersSummary />
      <div className="inbox-toolbar">
        <div className="inbox-filters">
          {["all", "pending", "paid", "fulfilled", "cancelled", "refunded"].map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`inbox-filter-btn ${status === s ? "active" : ""}`}>
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)} ({counts[s] || 0})
            </button>
          ))}
        </div>
      </div>
      {loading ? <SkeletonTable rows={6} /> : (
        <>
          <DataTable
            columns={[
              { header: "Receipt", accessor: "receipt", width: "12%", cell: (r) => <strong>{r.receipt}</strong> },
              { header: "Student", accessor: "studentName", width: "20%", cell: (r) => <>{r.studentName}<div className="text-muted" style={{ fontSize: 12 }}>{r.studentEmail || r.studentId}</div></> },
              { header: "Product", accessor: "productName", width: "16%", cell: (r) => <>{r.productName}<div className="text-muted" style={{ fontSize: 12 }}>{paymentLabel(r.paymentMethod)}</div></> },
              { header: "Amount", accessor: "amount", width: "10%", cell: (r) => `SLE ${Number(r.amount || 0).toLocaleString()}` },
              { header: "Paid", accessor: "paidAt", width: "10%", cell: (r) => r.paidAt ? new Date(r.paidAt).toLocaleDateString() : "—" },
              { header: "Monime", accessor: "monimeStatus", width: "12%", cell: (r) => checkoutWasCancelled(r) ? "Cancelled" : (checkoutCompleted(r) ? "Completed" : (r.monimeStatus || "—")) },
              { header: "Status", accessor: "status", width: "10%", cell: (r) => <Badge variant={r.status}>{r.status}</Badge> },
              {
                header: "", minWidth: 180, cell: (r) => {
                  if (r.status === "pending") {
                    return (
                      <div style={{ display: "flex", gap: 6 }}>
                        <Button size="sm" variant="primary" loading={saving === r._id} onClick={() => setConfirmRow(r)}>Confirm payment</Button>
                        <Button size="sm" variant="outline" onClick={() => patch(r, "cancelled")}>Cancel</Button>
                      </div>
                    );
                  }
                  if (r.status === "paid") {
                    return (
                      <div style={{ display: "flex", gap: 6 }}>
                        <Button size="sm" variant="primary" loading={saving === r._id} onClick={() => patch(r, "fulfilled")}>Fulfill</Button>
                        <Button size="sm" variant="outline" disabled={r.refundStatus === "pending"} onClick={() => setRefunding({ source: "shop", id: r._id, amount: r.amount, name: r.studentName || r.customerName, phone: r.customerPhone })}>{r.refundStatus === "pending" ? "Refund pending" : "Refund"}</Button>
                      </div>
                    );
                  }
                  if (r.status === "fulfilled") {
                    return <Button size="sm" variant="outline" disabled={r.refundStatus === "pending"} onClick={() => setRefunding({ source: "shop", id: r._id, amount: r.amount, name: r.studentName || r.customerName, phone: r.customerPhone })}>{r.refundStatus === "pending" ? "Refund pending" : "Refund"}</Button>;
                  }
                  return null;
                },
              },
            ]}
            rows={shown}
            allRows={items}
            name="product-orders"
            fields={ORDER_FIELDS}
            empty={<EmptyState icon={<FaBox />} title={status === "paid" ? "No paid product orders yet" : "No orders in this view"} description="Orders appear here once Monime confirms payment." />}
          />
        </>
      )}
      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={load} />
      <PaymentConfirmModal
        open={Boolean(confirmRow)}
        row={confirmRow}
        kind="order"
        saving={saving === confirmRow?._id}
        onClose={() => setConfirmRow(null)}
        onConfirm={() => confirmRow && patch(confirmRow, "paid")}
      />
    </div>
  );
}

export function AdminFormFees() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("paid");
  const [saving, setSaving] = useState("");
  const [refunding, setRefunding] = useState(null);
  const [confirmRow, setConfirmRow] = useState(null);

  const load = useCallback((quiet) => {
    if (quiet !== true) setLoading(true);
    api("/form-fees")
      .then((x) => setItems(x.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);
  useLiveRefresh(load);
  const shown = useMemo(() => (status === "all" ? items : items.filter((r) => r.status === status)), [items, status]);
  const counts = useMemo(() => ({
    all: items.length,
    pending: items.filter((r) => r.status === "pending").length,
    paid: items.filter((r) => r.status === "paid").length,
    cancelled: items.filter((r) => r.status === "cancelled").length,
  }), [items]);

  const patch = async (row, nextStatus) => {
    setSaving(row._id);
    try {
      await api(`/form-fees/${row._id}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      toast.success(nextStatus === "paid" ? "Full payment confirmed. The student stays on the paid list." : `Marked ${nextStatus}`);
      setConfirmRow(null);
      setStatus(nextStatus);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving("");
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="MEMBERSHIP"
        title="Forms"
        description="Payments are confirmed automatically by Monime. Mark one paid by hand only after you have received the full amount."
      />
      <div className="inbox-toolbar">
        <div className="inbox-filters">
          {["all", "pending", "paid", "cancelled"].map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`inbox-filter-btn ${status === s ? "active" : ""}`}>
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)} ({counts[s] || 0})
            </button>
          ))}
        </div>
      </div>
      {loading ? <SkeletonTable rows={6} /> : (
        <>
          <DataTable
            columns={[
              { header: "Receipt", accessor: "receipt", width: "12%", cell: (r) => <strong>{r.receipt}</strong> },
              { header: "Student", accessor: "studentName", width: "20%", cell: (r) => <>{r.studentName}<div className="text-muted" style={{ fontSize: 12 }}>{r.studentEmail || r.studentId}</div></> },
              { header: "Amount", accessor: "amount", width: "10%", cell: (r) => `SLE ${Number(r.amount || 0).toLocaleString()}` },
              { header: "Paid", accessor: "paidAt", width: "10%", cell: (r) => r.paidAt ? new Date(r.paidAt).toLocaleDateString() : "—" },
              { header: "Monime", accessor: "monimeStatus", width: "12%", cell: (r) => checkoutWasCancelled(r) ? "Cancelled" : (checkoutCompleted(r) ? "Completed" : (r.monimeStatus || "—")) },
              { header: "Progress", minWidth: 120, cell: (r) => { const p = formFeeProgress(r); return <Badge variant={p.variant}>{p.label}</Badge>; } },
              {
                header: "", minWidth: 180, cell: (r) => {
                  if (r.status === "paid") {
                    return <Button size="sm" variant="outline" disabled={r.refundStatus === "pending"} onClick={() => setRefunding({ source: "fee", id: r._id, amount: r.amount, name: r.studentName })}>{r.refundStatus === "pending" ? "Refund pending" : "Refund"}</Button>;
                  }
                  if (r.status !== "pending") return r.confirmedBy ? <span className="text-muted">Confirmed by {r.confirmedBy}</span> : null;
                  return (
                    <div style={{ display: "flex", gap: 6 }}>
                      <Button size="sm" variant="primary" loading={saving === r._id} onClick={() => setConfirmRow(r)}>Confirm payment</Button>
                      <Button size="sm" variant="outline" onClick={() => patch(r, "cancelled")}>Cancel</Button>
                    </div>
                  );
                },
              },
            ]}
            rows={shown}
            allRows={items}
            name="form-payments"
            fields={FEE_FIELDS}
            empty={<EmptyState icon={<FaIdCard />} title={status === "paid" ? "No paid students yet" : "No form payments in this view"} description="When a student pays the fee and you confirm the full payment, they remain on the Paid list. Cancelled checkouts never appear as paid." />}
          />
        </>
      )}
      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={load} />
      <PaymentConfirmModal
        open={Boolean(confirmRow)}
        row={confirmRow}
        kind="form"
        saving={saving === confirmRow?._id}
        onClose={() => setConfirmRow(null)}
        onConfirm={() => confirmRow && patch(confirmRow, "paid")}
      />
    </div>
  );
}

export function AdminIdCards() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("all");
  const [saving, setSaving] = useState("");
  const [review, setReview] = useState(null);
  const [preview, setPreview] = useState(null);
  const [official, setOfficial] = useState({ memberNumber: "", approvedBy: "", position: "", memberPosition: "", signature: "", date: "" });
  const [membershipForm, setMembershipForm] = useState(null);
  useEffect(() => { api("/forms/membership").then((x) => setMembershipForm(x.data)).catch(() => {}); }, []);

  const load = useCallback((quiet) => {
    if (quiet !== true) setLoading(true);
    api("/members")
      .then((x) => setItems(x.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);
  useLiveRefresh(load);

  const filtered = useMemo(() => (status === "all" ? items : items.filter((row) => idCardStage(row) === status)), [items, status]);
  const counts = useMemo(() => ({
    all: items.length,
    paid: items.filter((row) => idCardStage(row) === "paid").length,
    invited: items.filter((row) => idCardStage(row) === "invited").length,
    awaiting: items.filter((row) => idCardStage(row) === "awaiting").length,
    sent: items.filter((row) => idCardStage(row) === "sent").length,
  }), [items]);


  const openForm = (row) => {
    let approvedBy = "";
    try {
      const admin = getUser("admin");
      approvedBy = admin?.name || admin?.email || "";
    } catch { approvedBy = ""; }
    setOfficial({
      memberNumber: row.memberNumber || row.officialUse?.memberNumber || "",
      approvedBy: row.officialUse?.approvedBy || approvedBy,
      position: row.officialUse?.position || "",
      memberPosition: row.position || "Member",
      signature: isDrawnSignature(row.officialUse?.signature) ? row.officialUse.signature : "",
      date: row.officialUse?.date || "",
    });
    setReview(row);
  };

  const setOfficialField = (name, value) => setOfficial((prev) => ({ ...prev, [name]: value }));

  const [sending, setSending] = useState(false);
  const closeSending = useCallback(() => setSending(false), []);
  const [expiring, setExpiring] = useState(null);
  const saveExpiry = async (event) => {
    event.preventDefault();
    setSaving(expiring.id);
    try {
      await api(`/members/${expiring.id}/expiry`, { method: "PATCH", body: JSON.stringify({ expiryDate: expiring.date }) });
      toast.success("Expiry date saved");
      setExpiring(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving("");
    }
  };

  const issue = async (row, fromForm = false) => {
    setSaving(row.id);
    try {
      const data = await api(`/members/${row.id}/issue-card`, {
        method: "POST",
        body: JSON.stringify(fromForm ? official : {}),
      });
      toast.success("ID card sent", `The CUAITS ID card is now in ${data.student.fullName}'s account.`);
      setReview(null);
      setPreview(data.student);
      setStatus("sent");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving("");
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="MEMBERSHIP"
        title="CUAITS ID cards"
        description="Students who paid, or whom you sent the form, stay on this list. Open a submitted form, complete FOR OFFICIAL USE ONLY, then generate the QR ID card."
        action={<Button icon={<Send size={16} />} onClick={() => setSending(true)}>Send form to students</Button>}
      />
      <div className="inbox-toolbar">
        <div className="inbox-filters">
          {[
            { id: "all", label: "All" },
            { id: "paid", label: "Paid" },
            { id: "invited", label: "Form sent" },
            { id: "awaiting", label: "Awaiting card" },
            { id: "sent", label: "Sent" },
          ].map((s) => (
            <button key={s.id} onClick={() => setStatus(s.id)} className={`inbox-filter-btn ${status === s.id ? "active" : ""}`}>
              {s.label} ({counts[s.id] || 0})
            </button>
          ))}
        </div>
      </div>
      {loading ? <SkeletonTable rows={6} /> : (
        <>
          <DataTable
            columns={[
              { header: "Student", accessor: "fullName", width: "20%", cell: (r) => <>{r.fullName}<div className="text-muted" style={{ fontSize: 12 }}>{r.email}</div></> },
              { header: "Student ID", accessor: "studentId", width: "12%" },
              { header: "Programme", accessor: "programme", width: "16%", cell: (r) => r.programme ? `${r.programme}${r.level ? ` · Year ${r.level}` : ""}` : "—" },
              { header: "Paid", accessor: "formPaidAt", width: "12%", cell: (r) => r.formPaidAt ? new Date(r.formPaidAt).toLocaleDateString() : (r.paymentConfirmed ? "Paid" : r.formInvite ? "Free" : "—") },
              { header: "Member ID", accessor: "memberNumber", width: "12%", cell: (r) => r.memberNumber || "—" },
              { header: "Status", minWidth: 110, cell: (r) => { const stage = idCardStageMeta[idCardStage(r)]; return <Badge variant={stage.variant}>{stage.label}</Badge>; } },
              {
                header: "", minWidth: 220, cell: (r) => (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {r.registrationCompletedAt ? (
                      <Button size="sm" variant="outline" onClick={() => openForm(r)}>View form</Button>
                    ) : (
                      <span className="text-muted" style={{ fontSize: 12 }}>Awaiting form</span>
                    )}
                    {r.memberNumber ? (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setPreview(r)}>View card</Button>
                        <Button size="sm" variant="outline" onClick={() => setExpiring({ id: r.id, name: r.fullName, date: r.idCard?.expiryDate || "" })}>Expiry</Button>
                        <Button size="sm" variant="primary" loading={saving === r.id} onClick={() => issue(r)}>Send again</Button>
                      </>
                    ) : null}
                  </div>
                ),
              },
            ]}
            rows={filtered}
            allRows={items}
            name="id-cards"
            fields={CARD_FIELDS}
            empty={<EmptyState icon={<FaIdCard />} title={status === "all" || status === "paid" ? "No paid students yet" : "No students in this view"} description="After you confirm a form payment, that student stays here through registration and ID issue." />}
          />
        </>
      )}
      {sending && <SendFormDialog onClose={closeSending} onSent={load} />}
      <Modal open={Boolean(review)} title="Submitted membership form" onClose={() => setReview(null)} size="xl"
        footer={review && !review.memberNumber ? null : (review ? <Button variant="outline" onClick={() => { setPreview(review); setReview(null); }}>View ID card</Button> : null)}
      >
        {review && hasTemplate(membershipForm) ? (
          <div className="mb-3">
            <TemplateSheet template={membershipForm.template} values={sheetValues(review, membershipForm, { approvedBy: official.approvedBy, officialPosition: official.position, officialSignature: official.signature, officialDate: official.date, ...(review.memberNumber ? {} : { position: official.memberPosition }) })} actions filename={`cuaits-registration-${review.studentId || "form"}`} />
          </div>
        ) : null}
        {review && !hasTemplate(membershipForm) ? (
          <div className="mb-3"><RegistrationDocument student={review} definition={membershipForm} official={{ ...official }} /></div>
        ) : null}
        {review ? (
          <CuaitsPaperForm
            form={formFromStudent(review)}
            set={() => () => {}}
            toggleInterest={() => {}}
            photoUrl=""
            studentPhoto={review.photo ? mediaUrl(review.photo) : ""}
            onPhoto={() => {}}
            onSubmit={(e) => { e.preventDefault(); issue(review, true); }}
            saving={saving === review.id}
            studentLocked
            official={official}
            onOfficial={setOfficialField}
            officialEditable={!review.memberNumber}
            showActions={!review.memberNumber}
            actionLabel="Approve & generate ID"
          />
        ) : null}
      </Modal>
      <Modal open={Boolean(expiring)} title={expiring ? `ID card expiry: ${expiring.name}` : ""} onClose={() => setExpiring(null)} size="sm">
        {expiring && (
          <form className="stack-form" onSubmit={saveExpiry}>
            <Input id="card-expiry" label="Expiry date" type="date" value={expiring.date} onChange={(e) => setExpiring((x) => ({ ...x, date: e.target.value }))} hint="Leave empty to use the date set in Card settings." />
            <div><Button type="submit" loading={saving === expiring.id}>Save expiry date</Button></div>
          </form>
        )}
      </Modal>
      <Modal open={Boolean(preview)} title="CUAITS ID card" onClose={() => setPreview(null)} size="lg"
        footer={preview ? <Button variant="primary" icon={<FaPrint />} onClick={() => window.print()}>Print card</Button> : null}
      >
        {preview ? (
          <div className="id-card-stage">
            <p className="text-muted no-print">This card has been sent to {preview.fullName} ({preview.email}). They can open it from Membership in their dashboard.</p>
            <MemberIdCard student={preview} actions />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function AdminInboxV2({ endpoint, config }) {
  const [loading, setLoading]     = useState(true);
  const [items, setItems]         = useState([]);
  const [status, setStatus]       = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving]       = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [reply, setReply] = useState({ id: null, text: "" });
  const toast = useToast();

  const load = useCallback((quiet) => {
    if (quiet !== true) setLoading(true);
    api(`/${endpoint}`)
      .then((x) => setItems(x.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [endpoint]);

  useEffect(load, [load]);
  useLiveRefresh(load);

  const shown = useMemo(() => (status === "all" ? items : items.filter((r) => r.status === status)), [items, status]);
  const fields = useMemo(() => [
    ...config.meta.map((m) => (m.key === "submittedAt"
      ? dateField(m.label, m.key)
      : plain(m.label, m.key, ["category", "departmentLevel"].includes(m.key) || undefined))),
    plain("Status", "status", true), plain("Message", "message"),
    { label: "Replies", get: (r) => r.response || (r.replies || []).map((x) => x.message).join(" | ") },
  ], [config]);
  const tools = useTableTools(shown, fields);
  const [page, setPage] = useState(1);
  const filterKey = `${tools.key}|${status}`;
  useEffect(() => { setPage(1); }, [filterKey]);
  const total = tools.filtered.length;
  const paged = tools.filtered.slice((page - 1) * 8, page * 8);

  const selected = useMemo(() => items.find((i) => i._id === selectedId) || null, [items, selectedId]);

  useEffect(() => { setNoteDraft(selected?.adminNotes || ""); }, [selected?._id, selected?.adminNotes]);

  const patchStatus = async (row, newStatus) => {
    setSaving(true);
    try {
      await api(`/${endpoint}/${row._id}`, { method: "PATCH", body: JSON.stringify({ status: newStatus }) });
      toast.success(`Marked as ${newStatus}`);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  const saveNotes = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await api(`/${endpoint}/${selected._id}`, { method: "PATCH", body: JSON.stringify({ adminNotes: noteDraft }) });
      toast.success("Notes saved");
      load();
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  const replyText = reply.id === selectedId ? reply.text : "";
  const sendReply = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (config.emailReply) await api(`/${endpoint}/${selected._id}/reply`, { method: "POST", body: JSON.stringify({ message: replyText }) });
      else await api(`/${endpoint}/${selected._id}`, { method: "PATCH", body: JSON.stringify({ response: replyText }) });
      toast.success(config.emailReply ? "Reply emailed" : "Reply sent to the student");
      setReply({ id: null, text: "" });
      load();
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  /* avatar initials */
  const initials = (name) => (name || "?").split(" ").map((s) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

  return (
    <div className="inbox-page">
      <PageHeader
        eyebrow={config.eyebrow}
        title={config.title}
        description={config.description}
        action={selectedId
          ? <Button variant="outline" size="md" icon={<FaTimes />} onClick={() => setSelectedId(null)}>Close</Button>
          : null}
      />

      {/* Toolbar */}
      <div className="inbox-toolbar">
        <div className="inbox-filters">
          {config.statuses.map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={`inbox-filter-btn ${status === s ? "active" : ""}`}
            >
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <FilterBar tools={tools} placeholder={`Search ${config.title.toLowerCase()}…`} />
      <ExportBar name={endpoint === "contact" ? "messages" : endpoint} title={config.title} fields={fields} filtered={tools.filtered} all={items} isFiltered={tools.active || status !== "all"} onError={toast.error} />

      <div className="inbox-layout">
        {/* List */}
        <div className={`inbox-list-col ${selected ? "inbox-split" : ""}`}>
          {loading ? <SkeletonTable rows={6} /> : (
            <>
              {paged.length === 0 ? (
                <EmptyState icon={<FaInbox />} title={config.emptyTitle} description={config.emptyDesc} />
              ) : (
                <div className="inbox-list">
                  {paged.map((r) => (
                    <div
                      key={r._id}
                      className={`inbox-row ${selectedId === r._id ? "inbox-row-active" : ""}`}
                      onClick={() => setSelectedId(r._id)}
                    >
                      {/* avatar */}
                      <div className="inbox-row-avatar">
                        {initials(r[config.nameKey])}
                      </div>
                      {/* content */}
                      <div className="inbox-row-body">
                        <div className="inbox-row-top">
                          <strong className="inbox-row-name">{r[config.nameKey]}</strong>
                          <span className="inbox-row-time">
                            {new Date(r.submittedAt || r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                          </span>
                        </div>
                        <p className="inbox-row-subject">{r[config.categoryKey]}</p>
                        <p className="inbox-row-preview">{(r.message || "").slice(0, 90)}{r.message?.length > 90 ? "…" : ""}</p>
                      </div>
                      {/* status badge */}
                      <Badge variant={r.status} size="sm">{r.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
              <Pagination page={page} pageSize={8} total={total} onChange={setPage} />
            </>
          )}
        </div>

        {/* Detail panel */}
        {selected && (
          <div className="inbox-detail-col">
            <div className="inbox-detail">
              {/* detail header */}
              <div className="inbox-detail-head">
                <div className="inbox-detail-avatar">{initials(selected[config.nameKey])}</div>
                <div className="inbox-detail-info">
                  <h3>{selected[config.nameKey]}</h3>
                  <p>{selected[config.idKey]}</p>
                </div>
                <Badge variant={selected.status} size="md">{selected.status}</Badge>
              </div>

              {/* meta grid */}
              <div className="inbox-meta-grid">
                {config.meta.map((m) => (
                  <div key={m.key} className="inbox-meta-item">
                    <label>{m.label}</label>
                    <span>{m.format ? m.format(selected[m.key]) : (selected[m.key] || "—")}</span>
                  </div>
                ))}
              </div>

              {/* message */}
              <div className="inbox-detail-section-label">Message</div>
              <div className="inbox-detail-message">{selected.message}</div>

              {/* status actions */}
              <div className="inbox-detail-section-label" style={{ marginTop: 16 }}>Update status</div>
              <div className="inbox-status-actions">
                {config.statuses.filter((s) => s !== "all").map((s) => (
                  <Button
                    key={s}
                    variant={selected.status === s ? "primary" : "outline"}
                    size="sm"
                    onClick={() => patchStatus(selected, s)}
                    disabled={saving}
                  >
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </Button>
                ))}
              </div>

              {(config.replyField || config.emailReply) && (
                <form onSubmit={sendReply}>
                  <div className="inbox-detail-section-label" style={{ marginTop: 16 }}>{config.emailReply ? "Reply by email" : "Reply to the student (they can see this)"}</div>
                  {selected.response && <div className="inbox-detail-message">{selected.response}</div>}
                  {(selected.replies || []).map((r) => <div className="inbox-detail-message" key={r.at}>{r.message}<br /><small>{r.by} · {new Date(r.at).toLocaleString()}</small></div>)}
                  <Textarea id="inbox-reply" required rows={4} containerClass="mb-2" placeholder="Enter your reply" value={replyText} onChange={(e) => setReply({ id: selected._id, text: e.target.value })} />
                  <Button type="submit" size="md" loading={saving} disabled={config.emailReply && !selected.email}>Send reply</Button>
                </form>
              )}

              {/* admin notes */}
              {config.notesField && (
                <>
                  <div className="inbox-detail-section-label" style={{ marginTop: 16 }}>Private notes (never shown to students)</div>
                  <Textarea
                    placeholder="Enter your private notes"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    rows={4}
                    containerClass="mb-3"
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <Button variant="outline" size="md" onClick={() => setNoteDraft(selected.adminNotes || "")}>Reset</Button>
                    <Button variant="primary" size="md" onClick={saveNotes} loading={saving}>
                      {saving ? "Saving…" : "Save notes"}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminLayout() {
  useSeo({ title: "Admin", noindex: true });
  const nav = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef(null);
  const admin = useAdmin();
  const { signingOut, logout } = useLogout();
  const { counts } = useAdminCounts();

  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    if (!avatarOpen) return;
    const h = (e) => !avatarRef.current?.contains(e.target) && setAvatarOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [avatarOpen]);

  return (
    <div className="admin-v2">
      {mobileOpen && <div className="admin-v2-backdrop show" onClick={() => setMobileOpen(false)} />}
      <aside className={`admin-v2-sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <SidebarBrand to="/admin" />

        <nav className="admin-v2-nav">
          {sidebarNav.map((item, idx) =>
            item.section ? (
              <div key={idx} className="admin-v2-section-label">{item.section}</div>
            ) : (
              <NavLink
                end={item.end}
                key={item.key}
                to={item.to}
                className={({ isActive }) => `admin-v2-nav-link ${isActive ? "active" : ""}`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badgeFrom && counts[item.badgeFrom] > 0 && (
                  <span className="nav-badge">{counts[item.badgeFrom]}</span>
                )}
              </NavLink>
            ),
          )}
        </nav>
        <SidebarProfile name={admin.name} email={admin.email} studentId={admin.studentId} role={admin.role === "super-admin" ? "President" : admin.role || "Executive"} photo={admin.photo} to="/admin/settings" />
        <button type="button" onClick={logout} className="sidebar-signout"><FaSignOutAlt /> <span>Sign out</span></button>
      </aside>

      <div className="admin-v2-main">
        <div className="admin-v2-topbar">
          <button className="admin-v2-mobile-toggle" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <FaBars />
          </button>

          <TopbarLogo to="/admin" />

          <div className="admin-v2-topbar-spacer" />

          <WebsiteLink />
          <ThemeToggle />
          <NotificationBell />

          <div className="admin-v2-avatar-menu" ref={avatarRef}>
            <button className="admin-v2-avatar-trigger" onClick={() => setAvatarOpen((o) => !o)} aria-label="Admin menu">
              <div className="admin-v2-avatar">
                <Avatar name={admin.name} photo={admin.photo} size={36} />
              </div>
              <div className="admin-v2-avatar-meta d-none d-md-flex">
                <strong>{admin.name}</strong>
                <span>{admin.studentId || (admin.role === "super-admin" ? "President" : admin.role || "Executive")}</span>
              </div>
            </button>
            {avatarOpen && (
              <div className="admin-v2-avatar-dropdown">
                <div className="user-card">
                  <strong>{admin.name}</strong>
                  <small>{admin.email}</small>
                  {admin.studentId && <small>ID: {admin.studentId}</small>}
                </div>
                <button className="menu-item" onClick={() => { setAvatarOpen(false); nav("/admin/settings"); }}><FaCog /> Settings</button>
                <button className="menu-item danger" onClick={logout}><FaSignOutAlt /> Sign out</button>
              </div>
            )}
          </div>
        </div>

        <div className="admin-v2-content">
          <Outlet />
        </div>
      </div>
      {signingOut && <LogoutOverlay />}
    </div>
  );
}
