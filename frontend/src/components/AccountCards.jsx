/** Cards for changing the sign-in email and the student profile picture. */
import { useState } from "react";
import { apiForm, post } from "../lib/api";
import { getRole, getUser, updateSession } from "../lib/session";
import { EMAIL_PATTERN } from "../lib/validate";
import { Avatar } from "./ConsoleParts";
import { FileDrop } from "./FileDrop";
import { useConfirm } from "./ConfirmDialog";
import { Button, Card, CardHeader, Input, useToast } from "./UI";

export function EmailCard() {
  const toast = useToast();
  const user = getUser(getRole()) || {};
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);
  const google = user.authProvider === "google";

  const run = async (action) => {
    setBusy(true);
    try { await action(); }
    catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };
  const request = (event) => {
    event.preventDefault();
    run(async () => {
      const data = await post("/auth/email-change/request", { email: email.trim(), password });
      setSent(data.message);
    });
  };
  const confirm = (event) => {
    event.preventDefault();
    run(async () => {
      const data = await post("/auth/email-change/confirm", { code });
      updateSession(getRole(), { user: { ...user, email: data.email } });
      setSent(""); setEmail(""); setPassword(""); setCode("");
      toast.success("Email changed", `Sign in with ${data.email} from now on.`);
    });
  };

  return (
    <Card>
      <CardHeader><h3>Change email</h3></CardHeader>
      <p className="text-muted">Current email: <strong>{user.email}</strong>. The new one must end in central.edu.sl.</p>
      {!sent ? (
        <form onSubmit={request} className="stack-form" key="request">
          <Input id="em-new" label="New university email" type="email" pattern={EMAIL_PATTERN} required value={email} onChange={(e) => setEmail(e.target.value)} />
          {!google && <Input id="em-password" label="Current password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          <div><Button type="submit" loading={busy}>Send confirmation code</Button></div>
        </form>
      ) : (
        <form onSubmit={confirm} className="stack-form" key="confirm">
          <p role="status">{sent}</p>
          <Input id="em-code" label="Confirmation code" required maxLength={6} minLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <div className="d-flex gap-2 flex-wrap">
            <Button type="submit" loading={busy}>Change my email</Button>
            <Button variant="ghost" onClick={() => { setSent(""); setCode(""); }}>Start again</Button>
          </div>
        </form>
      )}
    </Card>
  );
}

export function ProfilePictureCard({ student }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const picture = student?.profileImage || "";

  const send = async (body, message) => {
    setBusy(true);
    try {
      const data = await apiForm("/auth/student/me/photo", { method: "PATCH", body });
      updateSession("student", { user: { ...getUser("student"), ...data.student } });
      setFile(null);
      toast.success(message);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  const save = (event) => {
    event.preventDefault();
    const body = new FormData();
    body.append("photo", file);
    send(body, "Profile picture updated");
  };
  const remove = async () => {
    if (!(await confirm({ title: "Remove profile picture?", message: "Your initials will show instead. Your ID card photo does not change.", confirmLabel: "Remove" }))) return;
    const body = new FormData();
    body.append("removePhoto", "true");
    send(body, "Profile picture removed");
  };

  return (
    <Card>
      <CardHeader><h3>Profile picture</h3></CardHeader>
      <div className="settings-profile-card">
        <Avatar name={student?.fullName} photo={picture} size={84} />
        <p className="text-muted">Shown in the sidebar and the top bar. It does not change the photo on your ID card.</p>
      </div>
      <form onSubmit={save} className="stack-form">
        <FileDrop label={picture ? "Replace picture" : "Add picture"} dataLabel="Picture" errorMessage="Choose a picture." file={file} onFile={setFile} accept="image/jpeg,image/png,image/webp" maxMb={5} required hint="JPG, PNG or WebP, up to 5 MB" />
        <div className="d-flex gap-2 flex-wrap">
          <Button type="submit" loading={busy}>Save picture</Button>
          {picture && <Button variant="ghost" onClick={remove} disabled={busy}>Remove picture</Button>}
        </div>
      </form>
    </Card>
  );
}
