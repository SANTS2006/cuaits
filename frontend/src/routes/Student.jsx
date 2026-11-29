import { StudentSummary } from "../components/DashboardSummary";
import { LevelField, levelName } from "../components/StudyFields";
import { useLiveRefresh } from "../lib/live";
import { Award, FileQuestion, MessagesSquare, PenLine } from "lucide-react";
import { WebsiteLink } from "../components/ConsoleParts";
import { Card } from "../components/UI";
import { DEPARTMENT } from "../lib/constants";
import { EmailCard, ProfilePictureCard } from "../components/AccountCards";
import { StudentInfo } from "../components/StudentDetails";
import { SelectMenu } from "../components/SelectMenu";
import { usePrograms } from "../lib/programs";
import { ExportBar, FilterBar, useTableTools } from "../components/TableTools";
import { useSeo } from "../lib/seo";
import { getToken, getUser, updateSession } from "../lib/session";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { FaBell, FaHome, FaIdCard, FaRegCommentDots, FaSignOutAlt, FaUserCog, FaEnvelope, FaLock, FaEye, FaEyeSlash, FaSpinner, FaArrowRight, FaExclamationTriangle, FaUsers, FaBullhorn, FaBars, FaSearch, FaCalendarAlt, FaCog, FaChevronRight, FaArrowUp, FaArrowDown, FaMinus, FaInbox, FaPlus, FaTimes, FaMapMarkerAlt, FaShoppingBag, FaBox, FaVoteYea } from "../lib/icons";
import { api, studentApi } from "../lib/api";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { NotificationBell } from "../components/NotificationBell";
import { useNotifications } from "../lib/live";
import { ThemeToggle } from "../lib/theme";
import { Avatar, PasswordCard, SidebarBrand, SidebarProfile, TopbarLogo, useLogout } from "../components/ConsoleParts";
import { LogoutOverlay, PageLoader } from "../components/Loaders";
import { SESSION_EVENT } from "../lib/session";
import {
  Button, Badge, Input, Select, Textarea, EmptyState, SkeletonTable,
  Pagination, DataTable, PageHeader, Modal, useToast,
} from "../components/UI";

const readStudent = () => {
  try { return getUser("student"); }
  catch { return null; }
};
const saveStudent = (student) => updateSession("student", { user: student });
const title = (value) => (value || "none").replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase());
const statusVariant = (status) => ({
  active: "success", pending: "pending", resolved: "resolved",
  "in-review": "in-review", open: "open", none: "default",
}[status] || "default");
const initials = (name) => (name || "S").split(" ").map((s) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

/** The signed-in student, kept current when the profile changes. */
function useStudent() {
  const [student, setStudent] = useState(readStudent);
  useEffect(() => {
    const refresh = () => setStudent(readStudent());
    window.addEventListener(SESSION_EVENT, refresh);
    studentApi("/auth/student/me").then((x) => updateSession("student", { user: x.student })).catch(() => {});
    return () => window.removeEventListener(SESSION_EVENT, refresh);
  }, []);
  return student;
}

export function RequireStudent() {
  const loc = useLocation();
  const token = getToken("student");
  const [student, setStudent] = useState(readStudent);
  useEffect(() => {
    const refresh = () => setStudent(readStudent());
    window.addEventListener(SESSION_EVENT, refresh);
    return () => window.removeEventListener(SESSION_EVENT, refresh);
  }, []);
  // Sessions saved earlier may not know yet whether the profile is complete.
  useEffect(() => {
    if (token) studentApi("/auth/student/me").then((x) => updateSession("student", { user: x.student })).catch(() => {});
  }, [token]);
  const here = encodeURIComponent(loc.pathname + loc.search);
  // Pages that executives have too: payment and notification links open the executive copy.
  if (!token && getToken("admin") && ["/dashboard/membership", "/dashboard/quiz", "/dashboard/nomination"].includes(loc.pathname)) return <Navigate to={`${loc.pathname.replace("/dashboard", "/admin").replace("/admin/nomination", "/admin/my-nomination")}${loc.search}`} replace />;
  if (!token) return <Navigate to={`/login?next=${here}`} replace />;
  const completing = loc.pathname === "/complete-profile";
  if (student?.needsProfile && !completing) return <Navigate to={`/complete-profile?next=${here}`} replace />;
  return <Outlet />;
}

/** The ballot and payment pages are for any signed-in account: students and executives. */
export function RequireVoter() {
  return getToken("admin") ? <Outlet /> : <RequireStudent />;
}

function Sparkline({ data = [], color = "var(--primary-500)" }) {
  const w = 120, h = 40;
  const max = Math.max(1, ...data);
  const pts = data.map((v, i) => `${(i / Math.max(data.length - 1, 1)) * w},${h - (v / max) * (h - 6)}`).join(" ");
  const area = `0,${h} ${pts} ${w},${h}`;
  const id = `sg-${color.replace(/[^a-z]/gi, "")}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${id})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}


const sidebarNav = [
  { section: "Main" },
  { to: "/dashboard", label: "Dashboard", icon: <FaHome />, key: "dashboard", end: true },
  { to: "/dashboard/events", label: "Events", icon: <FaCalendarAlt />, key: "events" },
  { to: "/dashboard/notifications", label: "Notifications", icon: <FaBell />, key: "notifications", badgeFrom: "notifications" },
  { to: "/dashboard/elections", label: "Elections", icon: <FaVoteYea />, key: "elections" },
  { section: "Learning" },
  { to: "/dashboard/quiz", label: "Quiz", icon: <PenLine size="1em" />, key: "quiz" },
  { to: "/dashboard/past-questions", label: "Past questions", icon: <FileQuestion size="1em" />, key: "past-questions" },
  { to: "/dashboard/community", label: "Community", icon: <MessagesSquare size="1em" />, key: "community" },
  { section: "Services" },
  { to: "/dashboard/membership", label: "Membership", icon: <FaIdCard />, key: "membership" },
  { to: "/dashboard/nomination", label: "Presidential nomination", icon: <Award size="1em" />, key: "nomination" },
  { to: "/dashboard/complaints", label: "My complaints", icon: <FaExclamationTriangle />, key: "complaints", badgeFrom: "complaints" },
  { section: "Account" },
  { to: "/dashboard/settings", label: "Settings", icon: <FaCog />, key: "settings" },
];

export function StudentLayout() {
  useSeo({ title: "Dashboard", noindex: true });
  const nav = useNavigate();
  const location = useLocation();
  const { signingOut, logout } = useLogout();
  const student = useStudent();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [openComplaints, setOpenComplaints] = useState(0);
  const avatarRef = useRef(null);

  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    studentApi("/student/complaints")
      .then((data) => setOpenComplaints((data.data || []).filter((c) => c.status !== "resolved").length))
      .catch(() => {});
  }, [location.pathname]);
  useEffect(() => {
    if (!avatarOpen) return;
    const h = (e) => !avatarRef.current?.contains(e.target) && setAvatarOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [avatarOpen]);

  const { unread } = useNotifications();
  const counts = { complaints: openComplaints, notifications: unread };

  return (
    <div className="admin-v2">
      {mobileOpen && <div className="admin-v2-backdrop show" onClick={() => setMobileOpen(false)} />}
      <aside className={`admin-v2-sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <SidebarBrand to="/dashboard" />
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
        <SidebarProfile name={student?.fullName || "Student"} email={student?.email} studentId={student?.studentId} programme={student?.programme} role="Student" photo={student?.profileImage ?? (student?.photo || student?.avatar)} to="/dashboard/settings" />
        <button type="button" onClick={logout} className="sidebar-signout"><FaSignOutAlt /> <span>Sign out</span></button>
      </aside>

      <div className="admin-v2-main">
        <div className="admin-v2-topbar">
          <button className="admin-v2-mobile-toggle" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <FaBars />
          </button>
          <TopbarLogo to="/dashboard" />
          <div className="admin-v2-topbar-spacer" />
          <WebsiteLink />
          <ThemeToggle />
          <NotificationBell />
          <div className="admin-v2-avatar-menu" ref={avatarRef}>
            <button className="admin-v2-avatar-trigger" onClick={() => setAvatarOpen((o) => !o)} aria-label="Student menu">
              <div className="admin-v2-avatar">
                <Avatar name={student?.fullName} photo={student?.profileImage ?? (student?.photo || student?.avatar)} size={36} />
              </div>
              <div className="admin-v2-avatar-meta d-none d-md-flex">
                <strong>{student?.fullName || "Student"}</strong>
                <span>{student?.studentId || "Student"}</span>
                {student?.programme && <span className="avatar-program">{student.programme}</span>}
              </div>
            </button>
            {avatarOpen && (
              <div className="admin-v2-avatar-dropdown">
                <div className="user-card">
                  <strong>{student?.fullName}</strong>
                  <small>{student?.email}</small>
                  {student?.studentId && <small>ID: {student.studentId}</small>}
                  {student?.programme && <small>{student.programme}</small>}
                </div>
                <button className="menu-item" onClick={() => { setAvatarOpen(false); nav("/dashboard/settings"); }}>
                  <FaCog /> Settings
                </button>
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

export function StudentOverview() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ complaints: [], events: [], registrations: [] });
  const nav = useNavigate();
  const student = readStudent();
  const today = new Date();

  useEffect(() => {
    setLoading(true);
    Promise.all([
      studentApi("/student/complaints").catch(() => ({ data: [] })),
      api("/events").catch(() => ({ data: [] })),
      api("/student/event-registrations").catch(() => ({ data: [] })),
    ]).then(([c, e, r]) => {
      setData({ complaints: c.data || [], events: e.data || [], registrations: r.data || [] });
    }).finally(() => setLoading(false));
  }, []);

  const openComplaints = data.complaints.filter((c) => c.status !== "resolved").length;
  const upcomingEvents = data.events.filter((e) => new Date(e.startDate) >= today).length;

  const sevenDayBuckets = useMemo(() => Array.from({ length: 7 }, (_, i) => {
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
      complaints: inRange(data.complaints, "submittedAt"),
      registrations: inRange(data.registrations, "rsvpedAt"),
      events: inRange(data.events, "createdAt"),
      isToday: d.toDateString() === today.toDateString(),
    };
  }), [data]);

  const membershipLabel = title(student?.membershipStatus);
  const statCards = [
    {
      label: "Membership",
      value: membershipLabel,
      total: student?.membershipStatus === "active" ? "Active member" : "Apply to join",
      icon: <FaIdCard />,
      iconBg: "#eef2ff", iconColor: "#6366f1",
      sparkData: Array(7).fill(student?.membershipStatus === "active" ? 1 : 0),
      sparkColor: "#6366f1",
      trend: student?.membershipStatus === "active" ? "up" : "flat",
      href: "/dashboard/membership",
    },
    {
      label: "Open complaints",
      value: openComplaints,
      total: `${data.complaints.length} submitted`,
      icon: <FaExclamationTriangle />,
      iconBg: "#fff7ed", iconColor: "#f97316",
      sparkData: sevenDayBuckets.map((b) => b.complaints),
      sparkColor: "#f97316",
      trend: openComplaints > 0 ? "up" : "flat",
      href: "/dashboard/complaints",
    },
    {
      label: "Upcoming events",
      value: upcomingEvents,
      total: `${data.events.length} listed`,
      icon: <FaCalendarAlt />,
      iconBg: "#f0f9ff", iconColor: "#0ea5e9",
      sparkData: sevenDayBuckets.map((b) => b.events),
      sparkColor: "#0ea5e9",
      trend: "flat",
      href: "/dashboard/events",
    },
    {
      label: "My registrations",
      value: data.registrations.length,
      total: "Events you joined",
      icon: <FaUsers />,
      iconBg: "#ecfdf5", iconColor: "#10b981",
      sparkData: sevenDayBuckets.map((b) => b.registrations),
      sparkColor: "#10b981",
      trend: "flat",
      href: "/dashboard/events",
    },
  ];

  const recentActivity = useMemo(() => {
    const items = [];
    data.complaints.forEach((c) => items.push({
      icon: <FaExclamationTriangle />, iconBg: "#fef3c7", iconColor: "#d97706",
      text: <>You submitted a complaint — <strong>{c.category}</strong></>,
      time: c.submittedAt || c.createdAt, statusLabel: c.status, statusVariant: c.status, href: "/dashboard/complaints",
    }));
    data.events.forEach((e) => items.push({
      icon: <FaCalendarAlt />, iconBg: "#fdf4ff", iconColor: "#9333ea",
      text: <>{e.title}</>,
      time: e.startDate || e.createdAt, statusLabel: "Event", statusVariant: "info", href: "/dashboard/events",
    }));
    return items.filter((x) => x.time).sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 6);
  }, [data]);

  const hour = today.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = student?.fullName?.split(" ")[0] || "Student";
  const chartMax = useMemo(
    () => Math.max(1, ...sevenDayBuckets.flatMap((b) => [b.complaints, b.registrations, b.events])),
    [sevenDayBuckets],
  );

  return (
    <div className="dash-root">
      <div className="dash-greeting">
        <div>
          <p className="dash-greeting-sub">{greeting},</p>
          <h1 className="dash-greeting-name">{firstName}</h1>
          <p className="dash-greeting-caption">Here is your CUAITS student space for today.</p>
        </div>
        <div className="dash-date-badge">
          <FaCalendarAlt style={{ color: "var(--primary-color)" }} />
          <div>
            <strong>{today.toLocaleDateString("en-GB", { month: "long", day: "numeric", year: "numeric" })}</strong>
            <span>{today.toLocaleDateString("en-GB", { weekday: "long" })}</span>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="row g-3 mb-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="col-sm-6 col-xl-3"><SkeletonTable rows={2} /></div>)}
        </div>
      ) : (
        <div className="row g-3 mb-4">
          {statCards.map((s) => (
            <div key={s.label} className="col-sm-6 col-xl-3">
              <div className="dash-stat-card" onClick={() => nav(s.href)} style={{ cursor: "pointer" }}>
                <div className="dash-stat-top">
                  <div className="dash-stat-icon" style={{ background: s.iconBg, color: s.iconColor }}>{s.icon}</div>
                  <FaChevronRight size={12} style={{ color: "var(--gray-300)" }} />
                </div>
                <p className="dash-stat-label">{s.label}</p>
                <h2 className="dash-stat-value">{s.value}</h2>
                <div className="dash-stat-footer">
                  <span className={`dash-stat-trend ${s.trend}`}>
                    {s.trend === "up" && <><FaArrowUp size={9} /> {s.total}</>}
                    {s.trend === "down" && <><FaArrowDown size={9} /> {s.total}</>}
                    {s.trend === "flat" && <><FaMinus size={9} /> {s.total}</>}
                  </span>
                  <Sparkline data={s.sparkData} color={s.sparkColor} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <StudentSummary />

      <div className="row g-3">
        <div className="col-lg-6">
          <div className="dash-panel">
            <div className="dash-panel-header">
              <div>
                <h3>Recent activity</h3>
                <p>Your complaints and CUAITS events</p>
              </div>
              <Link to="/dashboard/complaints" className="dash-view-all">View all <FaChevronRight size={10} /></Link>
            </div>
            <div className="dash-activity-list">
              {loading ? <SkeletonTable rows={4} /> : recentActivity.length === 0 ? (
                <EmptyState icon={<FaInbox />} title="No recent activity" description="Complaints and events will appear here." />
              ) : recentActivity.map((a, i) => (
                <Link key={i} to={a.href} className="dash-activity-row">
                  <div className="dash-activity-icon" style={{ background: a.iconBg, color: a.iconColor }}>{a.icon}</div>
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

        <div className="col-lg-6">
          <div className="dash-panel">
            <div className="dash-panel-header">
              <div><h3>Overview</h3></div>
              <span className="dash-period-badge">Last 7 days ▾</span>
            </div>
            <div className="dash-chart-legend">
              {[
                { label: "Complaints", color: "#f97316" },
                { label: "Registrations", color: "#10b981" },
                { label: "Events", color: "#0ea5e9" },
              ].map((l) => (
                <span key={l.label} className="dash-legend-item">
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: l.color, display: "inline-block" }} />
                  {l.label}
                </span>
              ))}
            </div>
            {loading ? <SkeletonTable rows={5} /> : (
              <div className="dash-line-chart">
                <div className="dash-y-axis">
                  {[chartMax, Math.floor(chartMax * 0.66), Math.floor(chartMax * 0.33), 0].map((v, i) => <span key={i}>{v}</span>)}
                </div>
                <div className="dash-chart-area">
                  <svg width="100%" height="160" viewBox="0 0 560 160" preserveAspectRatio="none">
                    {[0, 0.33, 0.66, 1].map((t, i) => (
                      <line key={i} x1="0" y1={t * 140 + 10} x2="560" y2={t * 140 + 10} stroke="var(--gray-100)" strokeWidth="1" />
                    ))}
                    {[
                      ["complaints", "#f97316"],
                      ["registrations", "#10b981"],
                      ["events", "#0ea5e9"],
                    ].map(([key, color]) => {
                      const pts = sevenDayBuckets.map((b, i) => `${(i / 6) * 540 + 10},${150 - (b[key] / chartMax) * 140}`);
                      return (
                        <g key={key}>
                          <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                          {pts.map((p, i) => { const [x, y] = p.split(","); return <circle key={i} cx={x} cy={y} r="3.5" fill={color} />; })}
                        </g>
                      );
                    })}
                  </svg>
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
            <div className="dash-chart-footer">
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#eef2ff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <FaUsers size={12} style={{ color: "#6366f1" }} />
              </div>
              <p>Submit a complaint or register for an upcoming event.</p>
              <FaChevronRight size={11} style={{ color: "var(--gray-300)", flexShrink: 0 }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StudentEvents() {
  const [state, setState] = useState({ loading: true, events: [], registrations: [] });

  useEffect(() => {
    Promise.all([
      api("/events").catch(() => ({ data: [] })),
      studentApi("/student/event-registrations").catch(() => ({ data: [] })),
    ]).then(([events, mine]) => setState({ loading: false, events: events.data || [], registrations: mine.data || [] }));
  }, []);

  const registered = new Set(state.registrations.map((r) => r.eventId));
  const upcoming = state.events.filter((e) => new Date(e.endDate || e.startDate) >= new Date());

  return (
    <div>
      <PageHeader eyebrow="CALENDAR" title="Events" description="Upcoming events and the ones you have registered for." />
      {state.loading ? <PageLoader label="Loading events…" /> : (
        <>
          <h2 className="section-title">Upcoming events</h2>
          <DataTable
            columns={[
              { header: "Event", accessor: "title", width: "30%", cell: (r) => <strong>{r.title}</strong> },
              { header: "When", accessor: "startDate", width: "24%", cell: (r) => new Date(r.startDate).toLocaleString() },
              { header: "Location", accessor: "location", width: "22%", cell: (r) => <span className="text-muted"><FaMapMarkerAlt size={11} /> {r.location}</span> },
              { header: "", minWidth: 140, cell: (r) => (registered.has(r._id)
                ? <Badge variant="success">Registered</Badge>
                : <Link to={`/events/${r._id}`} className="ui-btn ui-btn-primary ui-btn-sm"><span>{r.registrationEnabled ? "Register" : "View"}</span></Link>) },
            ]}
            rows={upcoming}
            name="upcoming-events"
            fields={[
              { label: "Event", get: (r) => r.title }, { label: "Location", filter: true, get: (r) => r.location },
              { label: "Starts", filter: "date", raw: (r) => r.startDate, get: (r) => new Date(r.startDate).toLocaleString() },
              { label: "My status", filter: true, get: (r) => (registered.has(r._id) ? "Registered" : "Not registered") },
            ]}
            empty={<EmptyState icon={<FaCalendarAlt />} title="No upcoming events" description="Check back soon." />}
          />
          <h2 className="section-title">My registrations</h2>
          <DataTable
            columns={[
              { header: "Event", accessor: "eventTitle", width: "40%", cell: (r) => <Link to={`/events/${r.eventId}`}>{r.eventTitle || "Event"}</Link> },
              { header: "Registered", accessor: "rsvpedAt", width: "30%", cell: (r) => new Date(r.rsvpedAt).toLocaleString() },
              { header: "Details given", cell: (r) => Object.values(r.answers || {}).map((a) => `${a.label}: ${a.value}`).join(", ") || "—" },
            ]}
            rows={state.registrations}
            name="my-event-registrations"
            fields={[
              { label: "Event", filter: true, get: (r) => r.eventTitle },
              { label: "Registered", filter: "date", raw: (r) => r.rsvpedAt, get: (r) => new Date(r.rsvpedAt).toLocaleString() },
              { label: "Details given", get: (r) => Object.values(r.answers || {}).map((a) => `${a.label}: ${a.value}`).join(", ") },
            ]}
            empty={<EmptyState icon={<FaInbox />} title="No registrations yet" description="Events you register for appear here." />}
          />
        </>
      )}
    </div>
  );
}

export { StudentMembership } from "./Membership.jsx";
const COMPLAINT_FIELDS = [
  { label: "Category", filter: true, get: (r) => r.category }, { label: "Status", get: (r) => title(r.status) },
  { label: "Submitted", filter: "date", raw: (r) => r.submittedAt || r.createdAt, get: (r) => new Date(r.submittedAt || r.createdAt).toLocaleString() },
  { label: "Message", get: (r) => r.message }, { label: "Executive reply", get: (r) => r.response },
];

export function StudentComplaints() {
  const student = readStudent();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ category: "Academic", message: "", departmentLevel: student?.departmentLevel || DEPARTMENT, website: "" });

  const load = useCallback((quiet) => {
    if (quiet !== true) setLoading(true);
    api("/student/complaints")
      .then((x) => setItems(x.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);
  useLiveRefresh(load);

  const shown = useMemo(() => (status === "all" ? items : items.filter((r) => r.status === status)), [items, status]);
  const tools = useTableTools(shown, COMPLAINT_FIELDS);
  const [page, setPage] = useState(1);
  const filterKey = `${tools.key}|${status}`;
  useEffect(() => { setPage(1); }, [filterKey]);
  const total = tools.filtered.length;
  const paged = tools.filtered.slice((page - 1) * 8, page * 8);
  const selected = useMemo(() => items.find((i) => i._id === selectedId) || null, [items, selectedId]);
  const statuses = ["all", "open", "in-review", "resolved"];

  const submit = async (e) => {
    e.preventDefault();
    if (!form.message.trim()) {
      toast.error("Please describe what happened.");
      return;
    }
    setSaving(true);
    try {
      await api("/complaints", { method: "POST", body: JSON.stringify(form) });
      toast.success("Complaint submitted", "The executive team will review it.");
      setForm({ category: "Academic", message: "", departmentLevel: student?.departmentLevel || DEPARTMENT, website: "" });
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="inbox-page">
      <PageHeader
        eyebrow="SUPPORT"
        title="My complaints"
        description="Submit a concern and follow executive updates on your cases."
        action={<Button variant="primary" size="md" icon={<FaPlus />} onClick={() => setModalOpen(true)}>New complaint</Button>}
      />
      <div className="inbox-toolbar">
        <div className="inbox-filters">
          {statuses.map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`inbox-filter-btn ${status === s ? "active" : ""}`}>
              {s === "all" ? "All" : title(s)}
            </button>
          ))}
        </div>
      </div>

      <FilterBar tools={tools} placeholder="Search complaints…" />
      <ExportBar name="my-complaints" title="My complaints" fields={COMPLAINT_FIELDS} filtered={tools.filtered} all={items} isFiltered={tools.active || status !== "all"} onError={toast.error} />
      <div className="inbox-layout">
        <div className={`inbox-list-col ${selected ? "inbox-split" : ""}`}>
          {loading ? <SkeletonTable rows={6} /> : paged.length === 0 ? (
            <EmptyState
              icon={<FaRegCommentDots />}
              title="No complaints yet"
              description="Submit a confidential concern and it will appear here with status updates."
              action={<Button variant="primary" icon={<FaPlus />} onClick={() => setModalOpen(true)}>New complaint</Button>}
            />
          ) : (
            <>
              <div className="inbox-list">
                {paged.map((r) => (
                  <div key={r._id} className={`inbox-row ${selectedId === r._id ? "inbox-row-active" : ""}`} onClick={() => setSelectedId(r._id)}>
                    <div className="inbox-row-avatar">{initials(r.category)}</div>
                    <div className="inbox-row-body">
                      <div className="inbox-row-top">
                        <strong className="inbox-row-name">{r.category}</strong>
                        <span className="inbox-row-time">{new Date(r.submittedAt || r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                      </div>
                      <p className="inbox-row-preview">{(r.message || "").slice(0, 90)}{r.message?.length > 90 ? "…" : ""}</p>
                    </div>
                    <Badge variant={statusVariant(r.status)} size="sm">{title(r.status)}</Badge>
                  </div>
                ))}
              </div>
              <Pagination page={page} pageSize={8} total={total} onChange={setPage} />
            </>
          )}
        </div>

        {selected && (
          <div className="inbox-detail-col">
            <div className="inbox-detail">
              <div className="inbox-detail-head">
                <div className="inbox-detail-avatar">{initials(selected.category)}</div>
                <div className="inbox-detail-info">
                  <h3>{selected.category}</h3>
                  <p>{selected.studentId}</p>
                </div>
                <Badge variant={statusVariant(selected.status)}>{title(selected.status)}</Badge>
              </div>
              <div className="inbox-meta-grid">
                {[
                  { label: "Category", value: selected.category },
                  { label: "Submitted", value: new Date(selected.submittedAt || selected.createdAt).toLocaleString() },
                  { label: "Department / level", value: selected.departmentLevel || "—" },
                ].map((m) => (
                  <div key={m.label} className="inbox-meta-item">
                    <label>{m.label}</label>
                    <span>{m.value}</span>
                  </div>
                ))}
              </div>
              <div className="inbox-detail-section-label">Your message</div>
              <div className="inbox-detail-message">{selected.message}</div>
              <div className="inbox-detail-section-label" style={{ marginTop: 16 }}>Executive update</div>
              <div className="inbox-detail-message">{selected.response || "No reply yet. The executive team will answer here."}</div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                <Button variant="outline" size="md" icon={<FaTimes />} onClick={() => setSelectedId(null)}>Close</Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Submit a complaint"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={saving} type="submit" form="complaint-form">{saving ? "Submitting…" : "Submit complaint"}</Button>
          </>
        }
      >
        <form id="complaint-form" onSubmit={submit}>
        <p className="text-muted" style={{ marginTop: 0 }}>Signed in as <strong>{student?.fullName}</strong> ({student?.studentId}).</p>
        <input className="d-none" name="website" value={form.website} readOnly tabIndex={-1} />
        <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {["Academic", "Welfare", "Harassment", "Facilities", "Other"].map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Input label="Department / level (optional)" value={form.departmentLevel} onChange={(e) => setForm({ ...form, departmentLevel: e.target.value })} />
        <Textarea label="Tell us what happened" required rows={6} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        </form>
      </Modal>
    </div>
  );
}

export function StudentSettings() {
  const programs = usePrograms();
  const toast = useToast();
  const [form, setForm] = useState(readStudent() || {});
  const [saving, setSaving] = useState(false);
  const [student, setStudent] = useState(readStudent);
  // Kept current when the picture, email or details change.
  useEffect(() => {
    const refresh = () => setStudent(readStudent());
    window.addEventListener(SESSION_EVENT, refresh);
    studentApi("/auth/student/me").then((x) => { updateSession("student", { user: x.student }); setForm(x.student); }).catch(() => {});
    return () => window.removeEventListener(SESSION_EVENT, refresh);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await studentApi("/auth/student/me", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: form.fullName,
          studentId: (form.studentId || "").trim() || undefined,
          phone: form.phone || "",
          level: String(form.level || "") || undefined,
          programme: form.programme || "",
        }),
      });
      setForm(data.student);
      saveStudent(data.student);
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="ACCOUNT"
        title="Settings"
        description="Manage your student profile and contact details."
      />
      <div className="settings-grid">
        <div className="settings-section">
          <div className="settings-section-header">
            <h3>Account information</h3>
            <p>Your student identity on file.</p>
          </div>
          <div className="settings-section-body">
            <div className="settings-profile-card">
              <div className="settings-profile-avatar">
                <Avatar name={student?.fullName} photo={student?.profileImage ?? (student?.photo || student?.avatar)} size={64} />
              </div>
              <div>
                <h4>{student?.fullName}</h4>
                <p>{title(student?.membershipStatus)} membership</p>
              </div>
            </div>
            {[
              { label: "Full name", value: student?.fullName },
              { label: "Student ID", value: student?.studentId },
              { label: "Department", value: DEPARTMENT },
              { label: "Program", value: student?.programme || "Not set" },
              { label: "Level", value: levelName(student?.level) },
              { label: "Email address", value: student?.email },
            ].map((r) => (
              <div key={r.label} className="settings-field-row">
                <span className="settings-field-label">{r.label}</span>
                <span className="settings-field-value">{r.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section-header">
            <h3>Editable details</h3>
            <p>Your name, student ID and contact details.</p>
          </div>
          <div className="settings-section-body">
            <form onSubmit={submit}>
              <Input label="Full name" required value={form.fullName || ""} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              <Input label="Student ID" required maxLength={100} value={form.studentId || ""} onChange={(e) => setForm({ ...form, studentId: e.target.value })} />
              <Input label="Email" disabled value={student?.email || ""} hint="Use “Change email” below." />
              <Input label="Phone" required value={form.phone || ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} type="tel" />
              {student?.registrationCompletedAt || student?.memberNumber || !programs.length ? (
                <Input label="Program" disabled value={form.programme || ""} placeholder="Not set" />
              ) : (
                <SelectMenu label="Program" required value={form.programme || ""} options={programs} placeholder="Choose your program" onChange={(value) => setForm((f) => ({ ...f, programme: value }))} />
              )}
              <Input label="Department" disabled value={DEPARTMENT} />
              <LevelField value={String(form.level || "")} required={false} disabled={Boolean(student?.registrationCompletedAt || student?.memberNumber)} onChange={(value) => setForm((f) => ({ ...f, level: value }))} />
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                <Button type="submit" variant="primary" loading={saving}>{saving ? "Saving…" : "Save changes"}</Button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div className="row g-3 mt-1">
        <div className="col-lg-6"><ProfilePictureCard student={student} /></div>
        <div className="col-lg-6"><EmailCard /></div>
        <div className="col-12"><PasswordCard /></div>
      </div>
      <section className="mt-4">
        <h2 className="section-title">My information</h2>
        <Card><StudentInfo student={student || {}} own /></Card>
      </section>
    </>
  );
}
