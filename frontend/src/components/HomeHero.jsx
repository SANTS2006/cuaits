/** Home banner. The highlight card and counts come from live data; empty ones are not shown. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowRight, FaBullhorn, FaCalendarAlt, FaEnvelope } from "react-icons/fa";
import { api } from "../lib/api";
import groupPhoto from "../assets/group pic.jpg";
import logo from "../assets/cuaits logo.jpeg";

const shortDate = (value) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function useHeroData() {
  const [data, setData] = useState({ events: [], announcements: [], leaders: [] });
  useEffect(() => {
    const list = (path) => api(path).then((x) => x.data || []).catch(() => []);
    Promise.all([list("/events"), list("/announcements"), list("/leadership")]).then(([events, announcements, leaders]) => {
      const now = new Date();
      setData({ events: events.filter((e) => new Date(e.endDate || e.startDate) >= now), announcements, leaders });
    });
  }, []);
  return data;
}

export default function HomeHero() {
  const { events, announcements, leaders } = useHeroData();
  const event = events[0];
  const news = announcements[0];
  const stats = [
    [events.length, events.length === 1 ? "Upcoming event" : "Upcoming events", "/events"],
    [announcements.length, announcements.length === 1 ? "Announcement" : "Announcements", "/announcements"],
    [leaders.length, leaders.length === 1 ? "Current executive" : "Current executives", "/leadership"],
  ].filter(([count]) => count > 0);

  return (
    <section className="hero-x">
      <div className="hero-x-glow" aria-hidden="true" />
      <div className="container hero-x-grid">
        <div className="hero-x-copy">
          <span className="hero-x-badge"><img src={logo} alt="" width={26} height={26} /> Central University · Sierra Leone</span>
          <h1>Empowering IT students to <em>lead, innovate</em> and thrive.</h1>
          <p>CUAITS is the official student association for Information Technology students at Central University: a home for representation, learning and community.</p>
          <div className="hero-x-actions">
            <Link to="/about" className="hero-x-primary">Discover our story <FaArrowRight aria-hidden="true" /></Link>
            <Link to="/contact" className="hero-x-secondary"><FaEnvelope aria-hidden="true" /> Get in touch</Link>
          </div>
          {stats.length > 0 && (
            <ul className="hero-x-stats">
              {stats.map(([count, label, to]) => <li key={to}><Link to={to}><strong>{count}</strong><span>{label}</span></Link></li>)}
            </ul>
          )}
        </div>
        <div className="hero-x-visual">
          <div className="hero-x-frame"><img src={groupPhoto} alt="CUAITS student community" fetchPriority="high" /></div>
          {event && (
            <Link to={`/events/${event._id}`} className="hero-x-float is-top">
              <i><FaCalendarAlt aria-hidden="true" /></i>
              <span><small>Next event · {shortDate(event.startDate)}</small><strong>{event.title}</strong></span>
            </Link>
          )}
          {news && (
            <Link to={`/announcements/${news._id}`} className="hero-x-float is-bottom">
              <i><FaBullhorn aria-hidden="true" /></i>
              <span><small>Latest announcement</small><strong>{news.title}</strong></span>
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
