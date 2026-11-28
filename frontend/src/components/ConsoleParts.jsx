import { disablePush } from "../lib/push";
import { Globe } from "lucide-react";
/** Pieces shared by the student and executive areas. */
import { useCallback, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { post, mediaUrl } from "../lib/api";
import { clearSession, updateSession, getRole } from "../lib/session";
import { PASSWORD_NOTE, PASSWORD_PATTERN, isStrongPassword } from "../lib/validate";
import { Button, Card, CardHeader, Input, useToast } from "./UI";
import logo from "../assets/cuaits logo.jpeg";

const initials = (name) => String(name || "C").split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

export function Avatar({ name, photo, size = 40 }) {
  return (
    <span className="user-avatar" style={{ "--size": `${size}px` }}>
      {photo ? <img src={mediaUrl(photo)} alt="" referrerPolicy="no-referrer" /> : initials(name)}
    </span>
  );
}

export function SidebarBrand({ to }) {
  return (
    <Link to={to} className="console-brand">
      <img src={logo} alt="" width={40} height={40} />
      <strong>CUAITS</strong>
    </Link>
  );
}

export const WebsiteLink = () => (
  <Link to="/" className="website-link" title="Back to the website"><Globe size={17} aria-hidden="true" /><span>Website</span></Link>
);

/** Logo shown beside the menu button on small screens. */
export const TopbarLogo = ({ to }) => (
  <>
    <Link to={to} className="console-topbar-logo" aria-label="CUAITS dashboard"><img src={logo} alt="" width={34} height={34} /></Link>
    <span className="console-fullname">Central University Association Of IT Students</span>
  </>
);

export function SidebarProfile({ name, email, studentId, programme, role, photo, to }) {
  return (
    <Link to={to} className="sidebar-profile">
      <Avatar name={name} photo={photo} />
      <span>
        <strong>{name}</strong>
        <small>{email}</small>
        {studentId && <small>ID: {studentId}</small>}
        {programme && <small title={programme}>{programme}</small>}
        <em>{role}</em>
      </span>
    </Link>
  );
}

/** Shows the sign-out animation briefly, then clears the session. */
export function useLogout() {
  const navigate = useNavigate();
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);
  const logout = useCallback(() => {
    setSigningOut(true);
    // Stops this device receiving this account's notifications, while the session still exists.
    disablePush().catch(() => {});
    setTimeout(() => {
      // Sent just before the session is forgotten here, so the server ends it too.
      post("/auth/signout").catch(() => {});
      navigate("/", { replace: true });
      clearSession();
      toast.info("Signed out", "See you soon");
    }, 1200);
  }, [navigate, toast]);
  return { signingOut, logout };
}

export function PasswordCard() {
  const toast = useToast();
  const empty = { currentPassword: "", newPassword: "", confirm: "" };
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    if (!isStrongPassword(form.newPassword)) return toast.error(PASSWORD_NOTE);
    if (form.newPassword !== form.confirm) return toast.error("The new passwords do not match.");
    setSaving(true);
    try {
      const data = await post("/auth/password/change", { currentPassword: form.currentPassword, newPassword: form.newPassword });
      updateSession(getRole(), { token: data.token });
      setForm(empty);
      toast.success("Password changed", "Other devices have been signed out.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };
  return (
    <Card>
      <CardHeader><h3>Password</h3></CardHeader>
      <form onSubmit={submit} className="stack-form">
        <Input id="pw-current" label="Current password" type="password" required autoComplete="current-password" value={form.currentPassword} onChange={set("currentPassword")} />
        <Input id="pw-new" label="New password" type="password" required pattern={PASSWORD_PATTERN} hint={PASSWORD_NOTE} autoComplete="new-password" value={form.newPassword} onChange={set("newPassword")} />
        <Input id="pw-confirm" label="Confirm new password" type="password" required data-match="pw-new" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} />
        <div><Button type="submit" loading={saving}>Change password</Button></div>
      </form>
    </Card>
  );
}
