import { PageSections } from "../components/PageSections";
import { RecentArticles } from "./Blog";
import { HomeDonations } from "./Donate";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { FaInfoCircle, FaUsers, FaBullhorn, FaCalendarAlt, FaArrowRight, FaEnvelope, FaExclamationCircle } from "../lib/icons";
import { api } from "../lib/api";
import { CTA } from "./Public";
import { SkeletonCard } from "../components/UI";
import { useSeo } from "../lib/seo";
import LiveHighlights from "../components/LiveHighlights";
import HomeHero from "../components/HomeHero";
import groupPic from "../assets/group pic.jpg";

const navCards = [
  {
    to: "/about",
    title: "About CUAITS",
    desc: "Our story, vision, mission, and the values that drive everything we do.",
    icon: <FaInfoCircle />,
  },
  {
    to: "/leadership",
    title: "Our Leadership",
    desc: "Meet the executive team serving the student community.",
    icon: <FaUsers />,
  },
  {
    to: "/announcements",
    title: "Announcements",
    desc: "Official notices, updates, and news straight from the executives.",
    icon: <FaBullhorn />,
  },
  {
    to: "/events",
    title: "Events",
    desc: "Upcoming workshops, seminars, and community gatherings.",
    icon: <FaCalendarAlt />,
  },
];

export default function Home() {
  useSeo();
  const [announcements, setAnnouncements] = useState([]);
  const [loadingAnn, setLoadingAnn] = useState(true);

  useEffect(() => {
    api("/announcements")
      .then((d) => setAnnouncements((d.data || []).slice(0, 3)))
      .catch(() => {})
      .finally(() => setLoadingAnn(false));
  }, []);

  return (
    <>
      <HomeHero />
      <PageSections position="top" />

      <main>
        {/* ── Explore cards ── */}
        <section className="container py-5">
          <div className="section-heading">
            <span>EXPLORE CUAITS</span>
            <h2>Everything you need, in one community.</h2>
          </div>
          <div className="row g-4">
            {navCards.map((x) => (
              <div className="col-md-6 col-lg-3" key={x.to}>
                <Link className="feature-card" to={x.to}>
                  <span className="feature-icon">{x.icon}</span>
                  <h4>{x.title}</h4>
                  <p>{x.desc}</p>
                  <span
                    className="d-inline-flex align-items-center gap-1 mt-auto"
                    style={{
                      color: "var(--primary-color)",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                    }}
                  >
                    Learn more <FaArrowRight size={11} />
                  </span>
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* ── Recent announcements ── */}
        <section className="announcement-section">
          <div className="container py-5">
            <div className="d-flex justify-content-between align-items-end mb-4 flex-wrap gap-2">
              <div className="section-heading mb-0">
                <span>LATEST UPDATES</span>
                <h2>Recent announcements</h2>
              </div>
              <Link
                to="/announcements"
                className="d-inline-flex align-items-center gap-1 fw-semibold text-decoration-none"
                style={{ color: "var(--primary-color)", fontSize: "0.9rem" }}
              >
                View all <FaArrowRight size={12} />
              </Link>
            </div>

            {loadingAnn ? (
              <div className="row g-4">
                {[0, 1, 2].map((i) => (
                  <div className="col-md-4" key={i}>
                    <SkeletonCard />
                  </div>
                ))}
              </div>
            ) : announcements.length ? (
              <div className="row g-4">
                {announcements.map((a) => (
                  <div className="col-md-4" key={a._id}>
                    <Link to={`/announcements/${a._id}`} className="content-card h-100 d-block text-decoration-none">
                      <small className="text-muted">
                        {new Date(a.publishedAt || a.createdAt).toLocaleDateString("en-GB", {
                          day: "numeric", month: "long", year: "numeric",
                        })}
                      </small>
                      <h4 className="mt-1 mb-2" style={{ color: "var(--primary-color)" }}>
                        {a.title}
                      </h4>
                      <p className="mb-0 text-muted" style={{ fontSize: "0.92rem" }}>
                        {a.body.length > 160 ? a.body.slice(0, 157) + "…" : a.body}
                      </p>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted d-flex align-items-center gap-2">
                <FaExclamationCircle style={{ color: "var(--accent-500)" }} />
                No announcements yet — check back soon.
              </p>
            )}
          </div>
        </section>

        <RecentArticles />

        <LiveHighlights />

        <HomeDonations />

        {/* ── Group photo section ── */}
        <section className="container py-5">
          <div className="row g-5 align-items-center">
            <div className="col-lg-6">
              <div
                style={{
                  borderRadius: "var(--radius-xl)",
                  overflow: "hidden",
                  border: "4px solid var(--yelloButtons-color)",
                  boxShadow: "var(--shadow-xl)",
                }}
              >
                <img
                  src={groupPic}
                  alt="CUAITS student community"
                  style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", display: "block" }}
                  loading="lazy"
                />
              </div>
            </div>
            <div className="col-lg-6">
              <div className="eyebrow">WHO WE ARE</div>
              <h2
                className="fw-bold mt-3 mb-3"
                style={{ color: "var(--primary-color)", lineHeight: 1.25 }}
              >
                A united community of IT students
              </h2>
              <p style={{ color: "var(--text-secondary)", lineHeight: 1.75 }}>
                CUAITS bridges the gap between academic knowledge and real-world
                application. We provide mentorship, practical learning opportunities,
                and collaborative platforms — connecting junior students with
                experienced peers and industry-relevant skills.
              </p>
              <p style={{ color: "var(--text-secondary)", lineHeight: 1.75 }}>
                Whether you're looking for representation, career guidance, or just a
                community of like-minded people — you belong here.
              </p>
              <Link
                to="/about"
                className="btn fw-bold px-4 py-2 mt-2 d-inline-flex align-items-center gap-2"
                style={{
                  background: "var(--primary-color)",
                  color: "#fff",
                  borderRadius: "var(--radius-md)",
                  boxShadow: "var(--shadow-md)",
                }}
              >
                Our story <FaArrowRight size={13} />
              </Link>
            </div>
          </div>
        </section>

        {/* ── CTA ── */}
        <div className="container pb-5">
          <CTA />
        </div>
      </main>
    </>
  );
}
