import BrandName from "./BrandName";
import { CircleUserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { FaBars, FaEnvelope, FaPhoneAlt, FaRegEnvelope, FaSignInAlt, FaTimes } from "../lib/icons";
import { FaFacebookF, FaInstagram, FaLinkedinIn, FaTiktok, FaWhatsapp, FaYoutube } from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { ThemeToggle } from "../lib/theme";
import { NotificationBell } from "./NotificationBell";
import { SESSION_EVENT, getRole } from "../lib/session";
import { useSite, useUnseen } from "../lib/site";
import logo from "../assets/cuaits logo.jpeg";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/about", label: "About" },
  { to: "/leadership", label: "Leadership" },
  { to: "/announcements", label: "Announcements", count: "announcements" },
  { to: "/events", label: "Events", count: "events" },
  { to: "/blog", label: "Blog" },
  { to: "/shop", label: "Shop" },
  { to: "/donate", label: "Donate" },
  { to: "/contact", label: "Contact" },
];

export const SOCIAL_ICONS = {
  whatsapp: FaWhatsapp, facebook: FaFacebookF, x: FaXTwitter, instagram: FaInstagram,
  linkedin: FaLinkedinIn, youtube: FaYoutube, tiktok: FaTiktok,
};

export function SocialLinks({ social = {}, className = "social-row" }) {
  return (
    <div className={className}>
      {Object.entries(SOCIAL_ICONS).filter(([key]) => social[key]).map(([key, Icon]) => (
        <a key={key} href={social[key]} target="_blank" rel="noopener noreferrer" aria-label={`CUAITS on ${key}`}><Icon /></a>
      ))}
    </div>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(getRole);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);
  const site = useSite();
  const counts = { announcements: useUnseen("announcements"), events: useUnseen("events") };

  // The menu closes whenever the page changes.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const onSession = () => setRole(getRole());
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener(SESSION_EVENT, onSession);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener(SESSION_EVENT, onSession);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const links = LINKS.map((item) => (
    <NavLink key={item.to} to={item.to} end={item.end} className="site-link">
      <span>{item.label}</span>
      {counts[item.count] > 0 && <b className="count-pill" aria-label={`${counts[item.count]} new`}>{counts[item.count] > 9 ? "9+" : counts[item.count]}</b>}
    </NavLink>
  ));
  const dashboard = role === "admin" ? "/admin" : "/dashboard";
  const account = role
    ? <Link to={dashboard} className="site-nav-btn site-nav-btn-login"><CircleUserRound size={16} /><span>Account</span></Link>
    : <Link to="/login" className="site-nav-btn site-nav-btn-login"><FaSignInAlt size={14} /><span>Login</span></Link>;

  return (
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
      <div className="site-topbar">
        <div className="site-topbar-contact">
          {site.phones[0] && <a href={`tel:${site.phones[0].replace(/\s/g, "")}`}><FaPhoneAlt size={11} /> {site.phones[0]}</a>}
          {site.emails[0] && <a className="topbar-email" href={`mailto:${site.emails[0]}`}><FaEnvelope size={11} /> <span>{site.emails[0]}</span></a>}
        </div>
        <SocialLinks social={site.social} />
      </div>
      <nav className="site-navbar-modern" aria-label="Main">
        <Link to="/" className="site-brand">
          <img src={logo} alt="" width={42} height={42} />
          <BrandName />
        </Link>
        <div className="site-links d-none d-xl-flex">{links}</div>
        <div className="site-nav-actions">
          <ThemeToggle />
          {role && <NotificationBell />}
          <Link to="/complaint-box" className="site-nav-btn site-nav-btn-primary d-none d-xxl-inline-flex"><FaRegEnvelope size={14} /><span>Complaint Box</span></Link>
          <span className="d-none d-sm-inline-flex">{account}</span>
          <button type="button" className="hamburger d-xl-none" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}><FaBars size={18} /></button>
        </div>
      </nav>
      <div className={`site-drawer-backdrop ${open ? "is-open" : ""}`} onClick={() => setOpen(false)} />
      <aside className={`site-drawer ${open ? "is-open" : ""}`} aria-hidden={!open} inert={!open}>
        <div className="site-drawer-head">
          <Link to="/" className="site-brand"><img src={logo} alt="" width={38} height={38} /><strong>CUAITS</strong></Link>
          <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close menu"><FaTimes /></button>
        </div>
        <div className="site-drawer-links">{links}</div>
        <div className="site-drawer-actions">
          <Link to="/complaint-box" className="site-nav-btn site-nav-btn-primary site-nav-btn-block"><FaRegEnvelope size={14} /> Complaint Box</Link>
          {account}
        </div>
      </aside>
    </header>
  );
}
