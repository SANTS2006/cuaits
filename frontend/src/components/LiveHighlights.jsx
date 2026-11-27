/** Home page introductions to leadership, events and the shop, with live previews. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowRight, FaCalendarAlt, FaShoppingBag, FaUser } from "react-icons/fa";
import { api, mediaUrl } from "../lib/api";

export default function LiveHighlights() {
  const [leaders, setLeaders] = useState([]);
  const [events, setEvents] = useState([]);
  const [products, setProducts] = useState([]);
  useEffect(() => {
    api("/leadership").then((x) => setLeaders((x.data || []).slice(0, 4))).catch(() => {});
    api("/events").then((x) => setEvents((x.data || []).filter((e) => new Date(e.endDate || e.startDate) >= new Date()).slice(0, 3))).catch(() => {});
    api("/products").then((x) => setProducts((x.data || []).filter((p) => p.availability !== "hidden").slice(0, 3))).catch(() => {});
  }, []);

  const card = (key, to, image, icon, meta, title) => (
    <Link key={key} to={to} className="modern-card is-link">
      <div className="modern-card-media">{image ? <img src={mediaUrl(image)} alt="" loading="lazy" /> : icon}</div>
      <div className="modern-card-body">
        <div className="modern-card-meta"><span>{meta}</span></div>
        <h3>{title}</h3>
      </div>
    </Link>
  );

  const section = ({ eyebrow, title, about, to, linkText, items, empty, render }) => (
    <section className="container py-5" data-reveal>
      <div className="section-row">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h2 className="section-title">{title}</h2>
        </div>
        <Link to={to}>{linkText} <FaArrowRight aria-hidden="true" /></Link>
      </div>
      <p className="section-lead">{about}</p>
      {items.length > 0 ? <div className="card-grid">{items.map(render)}</div> : <p className="text-muted">{empty}</p>}
    </section>
  );

  return (
    <>
      {section({
        eyebrow: "LEADERSHIP", title: "Meet our leadership",
        about: "CUAITS is led by a student executive team that represents members, plans activities, handles welfare concerns and manages the association's resources. You can also look back at the teams from earlier academic years.",
        to: "/leadership", linkText: "View all leaders", items: leaders, empty: "The new executive team will be announced soon.",
        render: (l) => card(l._id, "/leadership", l.photo || l.image, <FaUser />, l.position || l.role || "Executive", l.name || l.fullName),
      })}
      {section({
        eyebrow: "EVENTS", title: "Upcoming events",
        about: "Workshops, seminars, training sessions and community gatherings help members build practical skills and connect with each other. Open an event to see the time and venue, and register where registration is available.",
        to: "/events", linkText: "All events", items: events, empty: "No upcoming events right now. Check back soon.",
        render: (e) => card(e._id, `/events/${e._id}`, e.bannerImage, <FaCalendarAlt />, `${new Date(e.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · ${e.location}`, e.title),
      })}
      {section({
        eyebrow: "SHOP", title: "From the CUAITS shop",
        about: "Get official CUAITS items and show your support for the association. Choose an item, place your order and pay securely online.",
        to: "/shop", linkText: "Visit the shop", items: products, empty: "New shop items are coming soon.",
        render: (p) => card(p._id, "/shop", p.image, <FaShoppingBag />, `Le ${Number(p.price).toLocaleString()}`, p.name),
      })}
    </>
  );
}
