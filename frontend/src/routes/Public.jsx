import { PageSections, usePage } from "../components/PageSections";
import { mediaUrl } from "../lib/api";
import { Link } from "react-router-dom";
import { FaAngleRight } from "../lib/icons";

export function PageHero({ title, eyebrow = "CUAITS", children }) {
  const hero = usePage()?.hero;
  const style = hero?.image ? { backgroundImage: `url("${encodeURI(mediaUrl(hero.image))}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined;
  return (
    <>
      <section className="page-hero d-flex align-items-center" style={style}><div className="hero-overlay" /><div className="container position-relative text-white"><div className="small mb-3 opacity-75">Home <FaAngleRight className="mx-1" /> <span className="text-warning">{title}</span></div><div className="eyebrow">{eyebrow}</div><h1 className="display-4 fw-bold mt-3">{hero?.title || title}</h1>{hero?.subtitle ? <p>{hero.subtitle}</p> : children}</div></section>
      <PageSections position="top" />
    </>
  );
}

export function EmptyState({ children }) { return <div className="empty-state">{children}</div>; }
export function ErrorState({ error }) { return <div className="alert alert-warning">{error}</div>; }
export function LoadingState() { return <div className="text-center py-5"><div className="spinner-border" role="status" /><p className="mt-3">Loading…</p></div>; }
export function CTA() { return <section className="cta"><div><h2 className="fw-bold">Your voice matters.</h2><p className="mb-0">Reach out to CUAITS or submit a formal complaint securely.</p></div><div className="d-flex gap-2 flex-wrap"><Link className="btn btn-light fw-bold" to="/contact">Contact us</Link><Link className="btn btn-warning fw-bold" to="/complaint-box">Complaint box</Link></div></section>; }
