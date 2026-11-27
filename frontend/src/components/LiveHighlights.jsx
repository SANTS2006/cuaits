/** Home page sections filled from live data: next events and shop items. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowRight, FaCalendarAlt, FaShoppingBag } from "react-icons/fa";
import { api, mediaUrl } from "../lib/api";

export default function LiveHighlights() {
  const [events, setEvents] = useState([]);
  const [products, setProducts] = useState([]);
  useEffect(() => {
    api("/events").then((x) => setEvents((x.data || []).filter((e) => new Date(e.endDate || e.startDate) >= new Date()).slice(0, 3))).catch(() => {});
    api("/products").then((x) => setProducts((x.data || []).filter((p) => p.availability !== "hidden").slice(0, 3))).catch(() => {});
  }, []);

  const section = (title, to, linkText, items, render) => items.length > 0 && (
    <section className="container py-5" data-reveal>
      <div className="section-row">
        <h2 className="section-title">{title}</h2>
        <Link to={to}>{linkText} <FaArrowRight aria-hidden="true" /></Link>
      </div>
      <div className="card-grid">{items.map(render)}</div>
    </section>
  );

  const card = (key, to, image, icon, meta, title) => (
    <Link key={key} to={to} className="modern-card is-link">
      <div className="modern-card-media">{image ? <img src={mediaUrl(image)} alt="" loading="lazy" /> : icon}</div>
      <div className="modern-card-body">
        <div className="modern-card-meta"><span>{meta}</span></div>
        <h3>{title}</h3>
      </div>
    </Link>
  );

  return (
    <>
      {section("Upcoming events", "/events", "All events", events, (e) => card(e._id, `/events/${e._id}`, e.bannerImage, <FaCalendarAlt />, `${new Date(e.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · ${e.location}`, e.title))}
      {section("From the shop", "/shop", "Visit the shop", products, (p) => card(p._id, "/shop", p.image, <FaShoppingBag />, `Le ${Number(p.price).toLocaleString()}`, p.name))}
    </>
  );
}
