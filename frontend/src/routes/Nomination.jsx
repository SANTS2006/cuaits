/** An aspirant buys the Presidential Nomination form, fills it in, previews it and follows its progress. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarCheck, CheckCircle2, Clock, CreditCard, Eye, Hourglass, Lock, RefreshCw, Send, XCircle } from "lucide-react";
import { api, apiForm, post } from "../lib/api";
import { useLiveRefresh } from "../lib/live";
import { getRole } from "../lib/session";
import { hasTemplate } from "../lib/sheet";
import { usePrograms } from "../lib/programs";
import { EMAIL_NOTE, EMAIL_PATTERN, PHONE_PATTERN } from "../lib/validate";
import { useConfirm } from "../components/ConfirmDialog";
import { FileDrop } from "../components/FileDrop";
import { SelectMenu } from "../components/SelectMenu";
import { SignaturePad } from "../components/SignaturePad";
import { TemplateSheet } from "../components/TemplateSheet";
import { PageLoader } from "../components/Loaders";
import { InterviewDetails, NominationDocument, StatusBadge, nominationValues } from "../components/NominationParts";
import { Button, Card, Input, PageHeader, Textarea, useToast } from "../components/UI";

const today = () => new Date().toISOString().slice(0, 10);
const draftKey = (id) => `cuaits-nomination-${id}`;
const readDraft = (id) => { try { return JSON.parse(sessionStorage.getItem(draftKey(id))) || {}; } catch { return {}; } };
const writeDraft = (id, value) => { try { if (value) sessionStorage.setItem(draftKey(id), JSON.stringify(value)); else sessionStorage.removeItem(draftKey(id)); } catch { /* storage is optional */ } };

/** Starts from what the system already knows about the student. */
function startingValues(definition, student) {
  const known = {
    fullName: student.fullName, studentId: student.studentId, programme: student.programme, level: String(student.level || ""),
    sex: student.sex, dateOfBirth: student.dateOfBirth, universityEmail: student.universityEmail || student.email, phone: student.phone, declarationDate: today(),
  };
  const values = {};
  for (const f of definition.fields.filter((x) => x.enabled !== false)) values[f.id] = known[f.id] || (f.type === "multiselect" ? [] : "");
  const start = { ...values, ...readDraft(student._id), photo: "", signature: "" };
  // Signatures are always drawn fresh and never kept on the device.
  for (const f of definition.fields) if (f.type === "signature") start[f.id] = "";
  return start;
}

function Field({ field, value, onChange, programs }) {
  const id = `nom-${field.id}`;
  const label = field.label;
  const required = Boolean(field.required);
  if (field.id === "programme" && programs.length) {
    return <SelectMenu label={label} required={required} value={value} options={programs} placeholder="Choose your program" onChange={onChange} />;
  }
  if (field.type === "select" && field.options?.length) {
    return <SelectMenu label={label} required={required} value={value} options={field.options} placeholder={`Choose ${label.toLowerCase()}`} onChange={onChange} />;
  }
  if (field.type === "multiselect" && field.options?.length) {
    return (
      <fieldset className="nomination-ticks">
        <legend>{label}</legend>
        {field.options.map((option) => (
          <label key={option}><input type="checkbox" checked={value.includes(option)} onChange={(e) => onChange(e.target.checked ? [...value, option] : value.filter((v) => v !== option))} /> {option}</label>
        ))}
      </fieldset>
    );
  }
  if (field.type === "textarea") return <Textarea id={id} label={label} required={required} rows={5} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} />;
  const type = { date: "date", number: "number", email: "email", phone: "tel" }[field.type] || "text";
  const rules = type === "email" ? { pattern: EMAIL_PATTERN, title: EMAIL_NOTE } : type === "tel" ? { pattern: PHONE_PATTERN } : {};
  return <Input id={id} label={label} type={type} required={required} maxLength={300} value={Array.isArray(value) ? value.join(", ") : value} onChange={(e) => onChange(e.target.value)} {...rules} />;
}

function Application({ data, onSubmitted }) {
  const toast = useToast();
  const confirm = useConfirm();
  const programs = usePrograms();
  const { form: definition, student } = data;
  const fields = definition.fields.filter((f) => f.enabled !== false);
  const [values, setValues] = useState(() => startingValues(definition, student));
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [declared, setDeclared] = useState(false);
  const [step, setStep] = useState("fill");
  const [busy, setBusy] = useState(false);
  const top = useRef(null);

  useEffect(() => {
    if (!photo) { setPhotoUrl(""); return undefined; }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const set = (id) => (value) => setValues((current) => {
    const next = { ...current, [id]: value };
    const secret = new Set(["signature", "photo", ...definition.fields.filter((f) => f.type === "signature").map((f) => f.id)]);
    const draft = Object.fromEntries(Object.entries(next).filter(([key]) => !secret.has(key)));
    writeDraft(student._id, draft);
    return next;
  });
  const needsPhoto = fields.some((f) => f.id === "photo" && f.required);
  const go = (next) => { setStep(next); setTimeout(() => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  const preview = (event) => {
    event.preventDefault();
    const missing = fields.find((f) => f.required && !["photo", "declarationDate"].includes(f.id) && !String(values[f.id] ?? "").trim());
    if (missing) { toast.error(missing.id === "signature" || missing.type === "signature" ? `Sign in the “${missing.label}” box.` : `Complete “${missing.label}”.`); return; }
    if (needsPhoto && !photo) { toast.error("Add your passport photograph."); return; }
    if (!declared) { toast.error("Accept the declaration to continue."); return; }
    go("preview");
  };

  const submit = async () => {
    const ok = await confirm({ title: "Submit your nomination form?", message: "You cannot change it after submitting.", confirmLabel: "Submit", danger: false });
    if (!ok) return;
    setBusy(true);
    try {
      const body = new FormData();
      for (const f of fields) {
        if (f.id === "photo") continue;
        const value = values[f.id];
        body.append(f.id, Array.isArray(value) ? JSON.stringify(value) : value ?? "");
      }
      body.append("declaration", "true");
      if (photo) body.append("photo", photo);
      await apiForm("/nomination/submit", { body });
      writeDraft(student._id, null);
      toast.success("Nomination form submitted", "Wait for approval and an invitation for interview.");
      await onSubmitted();
    } catch (error) { toast.error("Not submitted", error.message); }
    finally { setBusy(false); }
  };

  if (step === "preview") {
    return (
      <div ref={top}>
        <Card className="quiz-card">
          <h2 className="section-title">Check your form before you submit</h2>
          <NominationDocument definition={definition} answers={values} photoUrl={photoUrl} extra={{ academicYear: data.academicYear }} />
          <div className="quiz-actions">
            <Button variant="outline" icon={<ArrowLeft size={15} />} onClick={() => go("fill")} disabled={busy}>Edit</Button>
            <Button icon={<Send size={15} />} onClick={submit} disabled={busy}>{busy ? "Submitting…" : "Submit nomination form"}</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div ref={top}>
      <Card className="quiz-card">
        <h2 className="section-title">{definition.title}</h2>
        <p className="text-muted">Academic year {data.academicYear}. Your typing is kept on this device until you submit; add your photograph and signature last.</p>
        <form onSubmit={preview} className="nomination-form" noValidate={false}>
          {fields.map((f) => {
            if (f.id === "photo") {
              return (
                <div key={f.id} className="is-wide">
                  <FileDrop label={f.label} required={Boolean(f.required) && !photo} file={photo} onFile={setPhoto} accept="image/jpeg,image/png,image/webp" maxMb={5} hint="A clear, recent passport photograph." />
                </div>
              );
            }
            if (f.id === "signature" || f.type === "signature") {
              return <div key={f.id} className="is-wide"><SignaturePad label={f.label} required={Boolean(f.required)} value={values[f.id] || ""} onChange={set(f.id)} /></div>;
            }
            return <div key={f.id} className={f.type === "textarea" || f.type === "multiselect" ? "is-wide" : ""}><Field field={f} value={values[f.id]} onChange={set(f.id)} programs={programs} /></div>;
          })}
          <label className="nomination-declare is-wide">
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
            <span>I declare that the information I have given is true, and I agree that the CUAITS executives may use it to assess my nomination.</span>
          </label>
          <div className="is-wide"><Button type="submit" icon={<Eye size={15} />}>Preview my form</Button></div>
        </form>
      </Card>
      {hasTemplate(definition) && (
        <Card className="quiz-card">
          <h2 className="section-title">Your form (fills in as you type)</h2>
          <TemplateSheet template={definition.template} values={nominationValues(definition, values, { photo: photoUrl, academicYear: data.academicYear })} />
        </Card>
      )}
    </div>
  );
}

const Notice = ({ icon: Icon, title, children }) => (
  <div className="members-lock">
    <span><Icon size={34} aria-hidden="true" /></span>
    <h2>{title}</h2>
    {children}
  </div>
);

const STEPS = ["Form submitted", "Invitation for interview", "Decision"];

function Progress({ data }) {
  const { application, form: definition } = data;
  const { status, interview, decision } = application;
  const reached = status === "submitted" ? 1 : status === "invited" ? 2 : 3;
  return (
    <>
      <Card className="quiz-card">
        <div className="nomination-head">
          <div><small className="text-muted">Reference {application.reference}</small><h2>Academic year {application.academicYear}</h2></div>
          <StatusBadge status={status} />
        </div>
        <ol className="nomination-steps">
          {STEPS.map((label, i) => <li key={label} className={i < reached ? "is-done" : ""}>{label}</li>)}
        </ol>
      </Card>
      {status === "submitted" && <Notice icon={Hourglass} title="Awaiting approval"><p>Your form has been received. Wait for approval and an invitation for interview. You will be told here and by email.</p></Notice>}
      {status === "invited" && (
        <Card className="quiz-card">
          <h2 className="section-title"><CalendarCheck size={18} aria-hidden="true" /> Your interview</h2>
          <InterviewDetails interview={interview} />
          <p className="text-muted">After the interview, wait here for approval or rejection.</p>
        </Card>
      )}
      {(status === "approved" || status === "rejected") && (
        <Notice icon={status === "approved" ? CheckCircle2 : XCircle} title={status === "approved" ? "Congratulations, you are approved" : "Your nomination was not approved"}>
          <p>{status === "approved" ? "Your nomination for CUAITS president has been approved." : "Thank you for applying."}</p>
          {decision?.note && <p className="nomination-note"><strong>Note from the executives:</strong> {decision.note}</p>}
        </Notice>
      )}
      <details className="quiz-guide">
        <summary>View the form I submitted</summary>
        <NominationDocument definition={definition} answers={application.answers} labels={application.labels} actions extra={{ academicYear: application.academicYear, formNumber: application.reference }} filename={`cuaits-nomination-${application.reference}`} />
      </details>
    </>
  );
}

export default function NominationPage() {
  const toast = useToast();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const membership = getRole() === "admin" ? "/admin/membership" : "/dashboard/membership";

  const load = useCallback(() => api("/nomination")
    .then((x) => { setData(x); setFailed(""); })
    .catch((error) => setFailed(error.message)), []);
  useEffect(() => {
    const cancelled = params.get("checkout") === "cancelled" && params.get("feeId");
    const first = cancelled ? api(`/student/form-fees/${encodeURIComponent(cancelled)}/cancel`, { method: "POST" }).catch(() => {}) : Promise.resolve();
    first.then(load).then(() => { if (cancelled) setParams({}, { replace: true }); });
  }, [load, pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  // News such as an invitation appears without reloading. A half-filled form is left alone.
  useLiveRefresh(() => { if (data && data.state !== "form") load(); });

  const pay = async () => {
    setBusy(true);
    try {
      const result = await post("/nomination/pay");
      if (result.redirectUrl) { window.location.assign(result.redirectUrl); return; }
      await load();
    } catch (error) { toast.error(error.message); await load(); }
    setBusy(false);
  };
  const check = async () => {
    setBusy(true);
    try { await api(`/student/form-fees/${data.payment._id}/verify`, { method: "POST" }); await load(); }
    catch (error) { toast.error(error.message); }
    setBusy(false);
  };

  let body;
  if (!data) body = failed ? <p className="quiz-error">{failed}</p> : <PageLoader label="Loading…" />;
  else if (data.application) body = <Progress data={data} />;
  else if (data.state === "closed") {
    body = (
      <Notice icon={Clock} title="The nomination form is not open">
        <p>{data.paid ? "You have paid, but nominations are closed. If they reopen this year, you can fill the form without paying again. Contact the executives if you need help." : "You will be able to buy and fill it when the executives open nominations."}</p>
      </Notice>
    );
  } else if (data.state === "membership") {
    body = (
      <Notice icon={Lock} title="Only active members can apply">
        <p>Get your CUAITS membership first, then come back while nominations are open.</p>
        <Link className="ui-btn ui-btn-primary ui-btn-lg" to={membership}><span>Get my membership</span> <ArrowRight size={18} /></Link>
      </Notice>
    );
  } else if (data.state === "payment") {
    const waiting = data.payment?.status === "pending";
    body = (
      <Notice icon={CreditCard} title="Buy the nomination form">
        <p>{data.form.title}, academic year {data.academicYear}. The form opens as soon as Monime confirms your payment.</p>
        <div className="quiz-fee">SLE {Number(data.price).toLocaleString()}</div>
        {!data.checkoutEnabled && <p className="quiz-error">Online payment is not available right now.</p>}
        <div className="quiz-actions" style={{ justifyContent: "center" }}>
          <Button onClick={pay} disabled={busy || !data.checkoutEnabled}>{waiting ? "Continue payment" : "Pay with Monime"}</Button>
          {waiting && <Button variant="outline" icon={<RefreshCw size={15} />} onClick={check} disabled={busy}>I have paid, check again</Button>}
        </div>
        {waiting && <p className="text-muted">If you already paid, do not pay again. Check again in a moment.</p>}
      </Notice>
    );
  } else body = <Application data={data} onSubmitted={load} />;

  return (
    <div>
      <PageHeader eyebrow="LEADERSHIP" title="Presidential Nomination" description="Apply to be president of CUAITS: buy the form, fill it in, preview and submit it, then follow your interview and result." />
      {data && !data.application && data.open && (data.instructions || data.closesAt) && (
        <Card className="quiz-card">
          {data.closesAt && <p><strong>Closes:</strong> {new Date(data.closesAt).toLocaleString()}</p>}
          {data.instructions && <p className="nomination-instructions">{data.instructions}</p>}
        </Card>
      )}
      {body}
    </div>
  );
}
