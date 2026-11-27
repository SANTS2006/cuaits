/** Branded loading and sign-out indicators built around the CUAITS logo. */
import logo from "../assets/cuaits logo.jpeg";

export function LogoSpinner({ size = 56, label = "Loading" }) {
  return (
    <span className="logo-spinner" style={{ "--size": `${size}px` }} role="status" aria-label={label}>
      <span className="logo-spinner-ring" />
      <img src={logo} alt="" />
    </span>
  );
}

export function PageLoader({ label = "Loading…", full = false }) {
  return (
    <div className={`page-loader ${full ? "is-full" : ""}`}>
      <LogoSpinner size={64} label={label} />
      <p>{label}</p>
      <span className="page-loader-bar" />
    </div>
  );
}

export function LogoutOverlay() {
  return (
    <div className="logout-overlay" role="alertdialog" aria-label="Signing you out">
      <div className="logout-card">
        <LogoSpinner size={76} label="Signing out" />
        <strong>Signing you out</strong>
        <p>Securing your session…</p>
        <span className="logout-progress" />
      </div>
    </div>
  );
}
