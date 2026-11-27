import { usePrograms } from "../lib/programs";
import { FaGraduationCap } from "../lib/icons";
/** Sign in, registration with email confirmation, and password recovery. */
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FaArrowRight, FaBullhorn, FaEnvelope, FaExclamationTriangle, FaEye, FaEyeSlash, FaIdCard, FaLock, FaPhone, FaUsers, FaCheckCircle, FaKey } from "../lib/icons";
import { post } from "../lib/api";
import { setSession } from "../lib/session";
import { EMAIL_NOTE, PASSWORD_NOTE, isStrongPassword, isUniversityEmail, rulesFor, PASSWORD_PATTERN } from "../lib/validate";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { LogoSpinner } from "../components/Loaders";
import { ThemeToggle } from "../lib/theme";
import { useToast } from "../components/UI";
import { useSeo } from "../lib/seo";
import logo from "../assets/cuaits logo.jpeg";

const safeNext = (next) => (next && next.startsWith("/") && !next.startsWith("//") ? next : "");
const withNext = (path, next) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

function AuthShell({ title, subtitle, error, notice, children }) {
  useSeo({ title, noindex: true });
  const features = [
    { icon: <FaIdCard />, title: "Membership", desc: "Register and carry your CUAITS ID card" },
    { icon: <FaLock />, title: "Secure access", desc: "One sign-in for students and executives" },
    { icon: <FaBullhorn />, title: "Stay connected", desc: "Announcements, events and support updates" },
  ];
  return (
    <main className="login-page">
      <div className="login-theme"><ThemeToggle /></div>
      <div className="login-frame">
        <section className="login-page-brand">
          <div className="login-blob login-blob-a" />
          <div className="login-blob login-blob-b" />
          <Link to="/" className="login-page-logo">
            <span className="login-brand-mark"><img src={logo} alt="" /></span>
            <span><strong>CUAITS</strong><small>Central University Association of IT Students</small></span>
          </Link>
          <div className="login-page-copy">
            <h2>Building a stronger<br />student <em>community</em></h2>
            <ul>
              {features.map((f) => (
                <li key={f.title}>
                  <span className="login-feature-icon">{f.icon}</span>
                  <span><strong>{f.title}</strong><small>{f.desc}</small></span>
                </li>
              ))}
            </ul>
          </div>
          <Link to="/" className="login-page-back">← Back to website</Link>
        </section>
        <section className="login-page-panel">
          <div className="login-card-head">
            <span className="login-card-badge"><img src={logo} alt="CUAITS" /></span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          {error && <div className="login-alert" role="alert"><FaExclamationTriangle /><span>{error}</span></div>}
          {notice && <div className="login-notice" role="status"><FaCheckCircle /><span>{notice}</span></div>}
          {children}
          <Link to="/" className="login-mobile-back">← Back to website</Link>
        </section>
      </div>
    </main>
  );
}

function Field({ label, icon, note, type = "text", ...rest }) {
  const [show, setShow] = useState(false);
  const isPassword = type === "password";
  return (
    <label className="login-field">
      <span>{label}</span>
      <span className="login-input">
        {icon}
        <input type={isPassword && show ? "text" : type} {...rulesFor(type)} {...rest} />
        {isPassword && (
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}>
            {show ? <FaEyeSlash /> : <FaEye />}
          </button>
        )}
      </span>
      {note && <small className="login-note">{note}</small>}
    </label>
  );
}

const Submit = ({ busy, children }) => (
  <button type="submit" className="login-submit" disabled={busy}>
    {busy ? <><LogoSpinner size={20} /> Please wait…</> : <>{children} <FaArrowRight /></>}
  </button>
);

/** Shared busy and error handling for a form action. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action) => {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}

function useFinishSignIn() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  return (data, remember, message = "Welcome back!") => {
    const isAdmin = data.role === "admin";
    setSession(data.role, data.token, isAdmin ? data.admin : data.student, remember);
    toast.success(message, "Signed in successfully");
    navigate(isAdmin ? "/admin" : safeNext(params.get("next")) || "/dashboard");
  };
}

export function Login() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const { busy, error, setError, run } = useAction();
  const finish = useFinishSignIn();

  const submit = (event) => {
    event.preventDefault();
    if (!isUniversityEmail(email)) return setError(EMAIL_NOTE);
    return run(async () => finish(await post("/auth/signin", { email, password, remember }), remember));
  };

  return (
    <AuthShell title="Welcome Back" subtitle="Sign in to your CUAITS account" error={error}>
      <form onSubmit={submit}>
        <Field label="Email" type="email" icon={<FaEnvelope />} note={EMAIL_NOTE} required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your university email" />
        <Field label="Password" type="password" icon={<FaLock />} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" />
        <div className="login-meta">
          <label className="login-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <Link to="/forgot-password" className="login-forgot">Forgot password?</Link>
        </div>
        <Submit busy={busy}>Sign in</Submit>
      </form>
      <GoogleSignIn onCredential={(credential) => run(async () => finish(await post("/auth/google", { credential, remember }), remember))} disabled={busy} />
      <p className="login-switch">New student? <Link to={withNext("/register", next)}>Create an account</Link></p>
    </AuthShell>
  );
}

export function Register() {
  const programs = usePrograms();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [form, setForm] = useState({ fullName: "", studentId: "", email: "", phone: "", password: "", confirm: "" });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const { busy, error, setError, run } = useAction();
  const finish = useFinishSignIn();
  const set = (name) => (e) => setForm((current) => ({ ...current, [name]: e.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const { confirm, ...details } = form;
    if (!isUniversityEmail(details.email)) return setError(EMAIL_NOTE);
    if (!isStrongPassword(details.password)) return setError(PASSWORD_NOTE);
    if (details.password !== confirm) return setError("The passwords do not match.");
    if (!acceptTerms) return setError("You must agree to the Terms of Use and Privacy Policy.");
    return run(async () => {
      const data = await post("/auth/student/register", { ...details, acceptTerms });
      setPendingEmail(data.email);
      setNotice(data.message);
    });
  };

  const confirmCode = (event) => {
    event.preventDefault();
    run(async () => finish(await post("/auth/student/register/confirm", { email: pendingEmail, code }), false, "Account created"));
  };

  if (pendingEmail) {
    return (
      <AuthShell title="Confirm your email" subtitle={`Enter the 6-character code sent to ${pendingEmail}`} error={error} notice={notice}>
        <form onSubmit={confirmCode}>
          <Field label="Confirmation code" icon={<FaKey />} required autoFocus autoComplete="one-time-code" maxLength={6} minLength={6} pattern="[A-Za-z0-9]{6}" className="login-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Enter your 6-character code" />
          <Submit busy={busy}>Confirm and create account</Submit>
        </form>
        <p className="login-switch">
          No code?{" "}
          <button type="button" className="login-link-button" disabled={busy} onClick={() => run(async () => setNotice((await post("/auth/student/register/resend", { email: pendingEmail })).message))}>Send a new one</button>
          {" · "}
          <button type="button" className="login-link-button" onClick={() => { setPendingEmail(""); setNotice(""); setCode(""); setError(""); }}>Change details</button>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create account" subtitle="Only verified students can register" error={error}>
      <form onSubmit={submit}>
        <Field label="Full name" icon={<FaUsers />} required maxLength={100} autoComplete="name" value={form.fullName} onChange={set("fullName")} placeholder="Enter your full name" />
        <Field label="Student ID" icon={<FaIdCard />} required maxLength={100} value={form.studentId} onChange={set("studentId")} placeholder="Enter your student ID" />
        {programs.length > 0 && (
          <label className="login-field">
            <span>Program</span>
            <span className="login-input">
              <FaGraduationCap />
              <select required value={form.programme || ""} onChange={set("programme")}>
                <option value="">Choose your program</option>
                {programs.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </span>
          </label>
        )}
        <Field label="University email" type="email" icon={<FaEnvelope />} note={EMAIL_NOTE} required autoComplete="email" value={form.email} onChange={set("email")} placeholder="Enter your university email" />
        <Field label="Phone number (optional)" type="tel" icon={<FaPhone />} autoComplete="tel" value={form.phone} onChange={set("phone")} placeholder="Enter your phone number" />
        <Field label="Password" type="password" icon={<FaLock />} note={PASSWORD_NOTE} required pattern={PASSWORD_PATTERN} id="register-password" autoComplete="new-password" value={form.password} onChange={set("password")} placeholder="Enter your password" />
        <Field label="Confirm password" type="password" icon={<FaLock />} required data-match="register-password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} placeholder="Enter your password again" />
        <label className="login-terms">
          <input type="checkbox" required data-error="You must agree to the Terms of Use and Privacy Policy." checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
          <span>I have read and agree to the <Link to="/terms" target="_blank">Terms of Use</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link>.</span>
        </label>
        <Submit busy={busy}>Create account</Submit>
      </form>
      <GoogleSignIn onCredential={(credential) => run(async () => finish(await post("/auth/google", { credential }), false))} disabled={busy} />
      <p className="login-fineprint">By continuing with Google, you agree to the <Link to="/terms" target="_blank">Terms of Use</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link>.</p>
      <p className="login-switch">Already registered? <Link to={withNext("/login", next)}>Sign in</Link></p>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const { busy, error, setError, run } = useAction();
  const submit = (event) => {
    event.preventDefault();
    if (!isUniversityEmail(email)) return setError(EMAIL_NOTE);
    return run(async () => setNotice((await post("/auth/password/forgot", { email })).message));
  };
  return (
    <AuthShell title="Forgot password" subtitle="We will email you a link to choose a new one" error={error} notice={notice}>
      <form onSubmit={submit}>
        <Field label="Email" type="email" icon={<FaEnvelope />} note={EMAIL_NOTE} required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your university email" />
        <Submit busy={busy}>Send reset link</Submit>
      </form>
      <p className="login-switch"><Link to="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}

export function ResetPassword() {
  // The token arrives in the URL fragment, which is never sent to the server in page requests.
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState("");
  const { busy, error, setError, run } = useAction();
  const submit = (event) => {
    event.preventDefault();
    if (!isStrongPassword(password)) return setError(PASSWORD_NOTE);
    if (password !== confirm) return setError("The passwords do not match.");
    return run(async () => {
      const data = await post("/auth/password/reset", { token, password });
      window.history.replaceState(null, "", window.location.pathname);
      setDone(data.message);
    });
  };
  return (
    <AuthShell title="Choose a new password" subtitle="Your old sessions will be signed out" error={error || (!token ? "This reset link is not valid. Request a new one." : "")} notice={done}>
      {!done && token && (
        <form onSubmit={submit}>
          <Field label="New password" type="password" icon={<FaLock />} note={PASSWORD_NOTE} required pattern={PASSWORD_PATTERN} id="reset-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your new password" />
          <Field label="Confirm new password" type="password" icon={<FaLock />} required data-match="reset-password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Enter your new password again" />
          <Submit busy={busy}>Change password</Submit>
        </form>
      )}
      <p className="login-switch"><Link to={done || token ? "/login" : "/forgot-password"}>{done || token ? "Go to sign in" : "Request a new link"}</Link></p>
    </AuthShell>
  );
}
