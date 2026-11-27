import { Link } from "react-router-dom";
import { FaHome, FaArrowLeft } from "react-icons/fa";

export default function NotFound() {
  return (
    <main className="not-found-main d-flex align-items-center" style={{ marginTop: "128px", minHeight: "70vh" }}>
      <div className="container text-center py-5">
        <div className="not-found-card mx-auto" style={{ maxWidth: "560px" }}>
          <div className="display-1 fw-bold mb-2" style={{
            background: "linear-gradient(135deg, var(--primary-color), var(--yelloButtons-color))",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
            fontSize: "8rem",
            lineHeight: "1",
          }}>
            404
          </div>
          <div className="eyebrow mx-auto mb-3 d-inline-block">PAGE NOT FOUND</div>
          <h1 className="fw-bold mb-3" style={{ color: "var(--primary-color)" }}>
            Oops! We can't find that page.
          </h1>
          <p className="text-muted mb-5 lead" style={{ maxWidth: "460px", margin: "0 auto" }}>
            The page you're looking for may have been moved, renamed, or never existed. Let's get you back on track.
          </p>
          <div className="d-flex flex-wrap gap-3 justify-content-center">
            <Link
              to="/"
              className="btn text-white fw-bold px-5 py-3 d-inline-flex align-items-center gap-2"
              style={{
                background: "linear-gradient(135deg, #281C59 0%, #43348B 100%)",
                borderRadius: "10px",
                boxShadow: "0 4px 14px rgba(40, 28, 89, 0.25)",
              }}
            >
              <FaHome size={16} /> Back to Home
            </Link>
            <Link
              to="/contact"
              className="btn fw-bold px-5 py-3 d-inline-flex align-items-center gap-2"
              style={{
                backgroundColor: "var(--yelloButtons-color)",
                color: "var(--primary-color)",
                borderRadius: "10px",
                boxShadow: "0 4px 14px rgba(194, 180, 55, 0.25)",
              }}
            >
              <FaArrowLeft size={16} /> Contact Us
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
