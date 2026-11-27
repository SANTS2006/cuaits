import { EmailCard } from "../components/AccountCards";
/** Executive profile: picture, name, student ID, phone and password. */
import { useEffect, useMemo, useRef, useState } from "react";
import { FaCamera, FaTrash } from "../lib/icons";
import { api, apiForm } from "../lib/api";
import { getUser, updateSession } from "../lib/session";
import { Avatar, PasswordCard } from "../components/ConsoleParts";
import { PageLoader } from "../components/Loaders";
import { Button, Card, CardHeader, Input, PageHeader, useToast } from "../components/UI";

export default function AdminSettings() {
  const toast = useToast();
  const fileRef = useRef(null);
  const [admin, setAdmin] = useState(() => getUser("admin") || {});
  const [form, setForm] = useState(null);
  const [file, setFile] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const fill = (data) => {
    setAdmin(data);
    setForm({ name: data.name || "", studentId: data.studentId || "", phone: data.phone || "" });
  };
  useEffect(() => {
    api("/auth/admin/me").then((x) => fill(x.admin)).catch(() => fill(getUser("admin") || {}));
  }, []);

  if (!form) return <PageLoader label="Loading your profile…" />;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const photo = removePhoto ? "" : preview || admin.photo;

  const choose = (event) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(chosen.type)) return toast.error("Choose a JPG, PNG or WebP picture.");
    if (chosen.size > 5 * 1024 * 1024) return toast.error("The picture must be 5 MB or smaller.");
    setFile(chosen);
    setRemovePhoto(false);
    return undefined;
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, value.trim()));
      if (file) body.append("photo", file);
      else if (removePhoto) body.append("removePhoto", "true");
      const data = await apiForm("/auth/admin/me", { method: "PATCH", body });
      updateSession("admin", { user: data.admin });
      fill(data.admin);
      setFile(null);
      setRemovePhoto(false);
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="SYSTEM" title="Settings" description="Your profile picture, details and password." />
      <div className="row g-3">
        <div className="col-lg-6">
          <Card>
            <CardHeader><h3>Profile</h3></CardHeader>
            <form onSubmit={submit} className="stack-form">
              <div className="settings-profile-card">
                <Avatar name={form.name} photo={photo} size={84} />
                <div className="d-flex gap-2 flex-wrap">
                  <Button variant="outline" size="sm" icon={<FaCamera />} onClick={() => fileRef.current?.click()}>{photo ? "Replace picture" : "Add picture"}</Button>
                  {photo && <Button variant="ghost" size="sm" icon={<FaTrash />} onClick={() => { setFile(null); setRemovePhoto(Boolean(admin.photo)); }}>Remove picture</Button>}
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} hidden />
                </div>
              </div>
              <p className="ui-field-hint">Select &quot;Save profile&quot; to apply your changes.</p>
              <Input id="me-name" label="Full name" required maxLength={100} value={form.name} onChange={set("name")} />
              <Input id="me-student" label="Student ID" maxLength={100} value={form.studentId} onChange={set("studentId")} />
              <Input id="me-phone" label="Phone number" type="tel" value={form.phone} onChange={set("phone")} />
              <Input id="me-email" label="Email" disabled value={getUser("admin")?.email || admin.email || ""} hint="Use “Change email” to update it." />
              <div><Button type="submit" loading={saving}>Save profile</Button></div>
            </form>
          </Card>
        </div>
        <div className="col-lg-6 d-grid gap-3 align-content-start"><EmailCard /><PasswordCard /></div>
      </div>
    </>
  );
}
