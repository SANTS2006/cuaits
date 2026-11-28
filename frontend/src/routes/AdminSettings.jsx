import { LevelField, ProgramField } from "../components/StudyFields";
import { StudentInfo } from "../components/StudentDetails";
import { DEPARTMENT } from "../lib/constants";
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
    setForm((current) => ({ programme: current?.programme || "", level: current?.level || "", name: data.name || "", studentId: data.studentId || "", phone: data.phone || "" }));
  };
  // Executives are students too: their study and membership details come from their member record.
  const [member, setMember] = useState(null);
  const [newProgram, setNewProgram] = useState(false);
  const loadMember = () => api("/auth/admin/member").then(({ student }) => {
    setMember(student);
    setNewProgram(false);
    setForm((f) => (f ? { ...f, programme: student.programme || "", level: String(student.level || "") } : f));
  }).catch((err) => toast.error(err.message));
  const loaded = Boolean(form);
  useEffect(() => { if (loaded) loadMember(); }, [loaded]);
  const registered = Boolean(member?.registrationCompletedAt || member?.memberNumber);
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
      // Program and level are sent only when set.
      Object.entries(form).forEach(([key, value]) => { if (value.trim() || !["programme", "level"].includes(key)) body.append(key, value.trim()); });
      if (newProgram && form.programme.trim()) body.append("newProgram", "true");
      if (file) body.append("photo", file);
      else if (removePhoto) body.append("removePhoto", "true");
      const data = await apiForm("/auth/admin/me", { method: "PATCH", body });
      updateSession("admin", { user: data.admin });
      fill(data.admin);
      setFile(null);
      setRemovePhoto(false);
      toast.success("Profile updated");
      loadMember();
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
              <Input id="me-department" label="Department" disabled value={DEPARTMENT} />
              {registered
                ? <Input id="me-program" label="Program" disabled value={member?.programme || ""} hint="Taken from your membership record." />
                : member && <ProgramField required={false} value={form.programme} onChange={(value, isNew) => { setNewProgram(Boolean(isNew)); setForm((f) => ({ ...f, programme: value })); }} />}
              {member && <LevelField required={false} disabled={registered} value={form.level} onChange={(value) => setForm((f) => ({ ...f, level: value }))} />}
              <Input id="me-phone" label="Phone number" type="tel" value={form.phone} onChange={set("phone")} />
              <Input id="me-email" label="Email" disabled value={getUser("admin")?.email || admin.email || ""} hint="Use “Change email” to update it." />
              <div><Button type="submit" loading={saving}>Save profile</Button></div>
            </form>
          </Card>
        </div>
        <div className="col-lg-6 d-grid gap-3 align-content-start"><EmailCard /><PasswordCard /></div>
        {member && (
          <div className="col-12">
            <h2 className="section-title">My student information</h2>
            <Card><StudentInfo student={member} own /></Card>
          </div>
        )}
      </div>
    </>
  );
}
