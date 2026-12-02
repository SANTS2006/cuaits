import { SignaturePad } from "../components/SignaturePad";
import { DownloadPanel } from "../components/DownloadPanel";
import { DEPARTMENT } from "../lib/constants";
import { SelectMenu } from "../components/SelectMenu";
import { FileDrop } from "../components/FileDrop";
import { usePrograms } from "../lib/programs";
import { getRole, getUser, updateSession } from "../lib/session";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FaPrint, FaUniversity } from "../lib/icons";
import { api, apiForm, mediaUrl } from "../lib/api";
import { MemberIdCard } from "../components/MemberIdCard";
import { PageLoader } from "../components/Loaders";
import { TemplateSheet } from "../components/TemplateSheet";
import { hasTemplate, sheetValues } from "../lib/sheet";
import { EMAIL_NOTE, EMAIL_PATTERN, PHONE_PATTERN } from "../lib/validate";
import { Button, PageHeader, Badge, Modal, useToast } from "../components/UI";
import logo from "../assets/cuaits logo.jpeg";

const INTERESTS = [
  "Software Development",
  "Networking",
  "Cybersecurity",
  "Data Science",
  "Artificial Intelligence",
  "Web Development",
  "Hardware/Repair",
  "UI/UX Design",
];

// For an executive the membership record comes from the server and is not stored as the signed-in user.
const isExecutive = () => getRole() === "admin";
const readStudent = () => {
  try { return isExecutive() ? null : getUser("student"); }
  catch { return null; }
};
const saveStudent = (student) => { if (!isExecutive()) updateSession("student", { user: student }); };

/** First, middle and surname; worked out from the full name when they were never stored. */
const splitName = (student) => {
  if (student?.firstName || student?.surname) return { firstName: student.firstName || "", middleName: student.middleName || "", surname: student.surname || "" };
  const words = String(student?.fullName || "").trim().split(/\s+/).filter(Boolean);
  return { firstName: words[0] || "", middleName: words.slice(1, -1).join(" "), surname: words.length > 1 ? words[words.length - 1] : "" };
};
const joinName = (form) => [form.firstName, form.middleName, form.surname].map((v) => String(v || "").trim()).filter(Boolean).join(" ") || form.fullName || "";

const emptyForm = (student) => ({
  firstName: "",
  middleName: "",
  surname: "",
  yearOfAdmission: "",
  sex: "",
  maritalStatus: "",
  dateOfBirth: "",
  nationality: "",
  religion: "",
  studentId: "",
  programme: "",
  universityEmail: student?.universityEmail || student?.email || "",
  level: "",
  modeOfStudy: "",
  phone: "",
  alternativePhone: "",
  address: "",
  nextOfKinName: "",
  nextOfKinRelationship: "",
  nextOfKinPhone: "",
  interests: [],
  interestOther: "",
  skills: "",
  motivation: "",
  signature: "",
  declarationDate: "",
});

export function formFromStudent(student) {
  return {
    ...splitName(student),
    fullName: student?.fullName || "",
    yearOfAdmission: student?.yearOfAdmission || "",
    sex: student?.sex || "",
    maritalStatus: student?.maritalStatus || "",
    dateOfBirth: student?.dateOfBirth || "",
    nationality: student?.nationality || "",
    religion: student?.religion || "",
    studentId: student?.studentId || "",
    programme: student?.programme || "",
    universityEmail: student?.universityEmail || student?.email || "",
    level: String(student?.level || ""),
    modeOfStudy: student?.modeOfStudy || "",
    phone: student?.phone || "",
    alternativePhone: student?.alternativePhone || "",
    address: student?.address || "",
    nextOfKinName: student?.nextOfKinName || "",
    nextOfKinRelationship: student?.nextOfKinRelationship || "",
    nextOfKinPhone: student?.nextOfKinPhone || "",
    interests: Array.isArray(student?.interests) ? student.interests : [],
    interestOther: student?.interestOther || "",
    skills: student?.skills || "",
    motivation: student?.motivation || "",
    signature: student?.signature || "",
    declarationDate: student?.declarationDate || "",
  };
}

const BUILTIN = Object.keys(emptyForm(null));

const emptyOfficial = {
  memberNumber: "",
  approvedBy: "",
  position: "",
  signature: "",
  date: "",
};

function PaperLine({ label, required, className = "", ...rest }) {
  return (
    <label className={`paper-line ${className}`}>
      {label ? <span>{label}:</span> : null}
      <input required={required} {...rest} />
    </label>
  );
}

function PaperTicks({ label, name, value, options, onChange, required, disabled }) {
  return (
    <div className="paper-ticks">
      {label ? <span>{label}:</span> : null}
      {options.map((option) => (
        <label key={option} className="paper-tick">
          <input type="radio" name={name} value={option} checked={value === option} onChange={onChange} required={required && !value} disabled={disabled} />
          {option}
        </label>
      ))}
    </div>
  );
}

const MEMBER_POSITIONS = ["Member", "President", "Vice President", "Secretary General", "Assistant Secretary General", "Financial Secretary", "Treasurer", "Public Relations Officer", "Organising Secretary", "Class Representative"];
const OTHER_POSITION = "Other (type it)";

/** The member's position, printed on their ID card: chosen from the list or typed. */
function MemberPosition({ value, onChange }) {
  const typed = !MEMBER_POSITIONS.includes(value);
  return (
    <div className="member-position">
      <SelectMenu label="Member’s position (printed on the ID card)" required value={typed ? OTHER_POSITION : value} options={[...MEMBER_POSITIONS, OTHER_POSITION]} onChange={(next) => onChange(next === OTHER_POSITION ? "" : next)} />
      {typed && <PaperLine label="Type the member’s position" required maxLength={80} value={value} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

export function StudentMembership() {
  const toast = useToast();
  const [params] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState({ fee: 0, idCardFee: 0, academicYear: "", checkoutEnabled: false });
  const [definition, setDefinition] = useState(null);
  const [unlockedByServer, setUnlockedByServer] = useState(false);
  const [cardPayment, setCardPayment] = useState(null);
  const [payment, setPayment] = useState(null);
  const [registered, setRegistered] = useState(false);
  const [invite, setInvite] = useState(null);
  const [cardIssued, setCardIssued] = useState(false);
  const [student, setStudent] = useState(readStudent());
  const [form, setForm] = useState(() => emptyForm(readStudent()));
  const [photo, setPhoto] = useState(null);
  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : ""), [photo]);

  const [cardTemplated, setCardTemplated] = useState(false);
  useEffect(() => { api("/forms/idCard").then((x) => setCardTemplated(hasTemplate(x.data))).catch(() => {}); }, []);

  const load = async (feeId) => {
    const [cfg, state] = await Promise.all([
      api("/membership/config").catch(() => ({})),
      api("/student/membership"),
    ]);
    // The fees for this student, which are nothing when the executives sent them the form.
    setConfig((prev) => ({ ...prev, ...cfg, fee: state.fee, idCardFee: state.idCardFee }));
    setInvite(state.invite || null);
    setDefinition(state.form || null);
    setUnlockedByServer(Boolean(state.formUnlocked));
    setCardPayment(state.idCardPayment || null);
    setPayment(state.payment || null);
    setRegistered(Boolean(state.registered));
    setCardIssued(Boolean(state.cardIssued));
    if (state.student) {
      setStudent(state.student);
      saveStudent(state.student);
      if (!state.registered) setForm({ ...emptyForm(state.student), ...splitName(state.student), programme: state.student.programme || "", level: String(state.student.level || ""), studentId: state.student.studentId || "", phone: state.student.phone || "" });
    }
    const open = [state.payment, state.idCardPayment].find((p) => p?._id === feeId && p.status === "pending");
    if (open) {
      const verified = await api(`/student/form-fees/${feeId}/verify`, { method: "POST" }).catch(() => null);
      if (verified?.data?.status === "paid") await load();
    }
  };

  useEffect(() => {
    let active = true;
    const checkout = params.get("checkout");
    const feeId = params.get("feeId");
    setLoading(true);
    const boot = async () => {
      let latest = null;
      if (checkout === "cancelled" && feeId) {
        const cancelledPay = await api(`/student/form-fees/${feeId}/cancel`, { method: "POST" }).catch(() => null);
        latest = cancelledPay?.data || null;
        if (latest) setPayment(latest);
      }
      await load(checkout === "success" ? feeId : null);
      return latest;
    };
    boot()
      .then((latest) => {
        if (!active) return;
        if (latest?.status === "paid") toast.success("Payment confirmed");
        else if (checkout === "cancelled") toast.info("Payment cancelled", "You can try again when you are ready.");
        else if (checkout === "success") toast.info("Returned from Monime", "Your payment shows as confirmed once Monime verifies it.");
      })
      .catch((err) => toast.error(err.message))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const set = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }));
  const toggleInterest = (label) => {
    setForm((prev) => ({
      ...prev,
      interests: prev.interests.includes(label) ? prev.interests.filter((item) => item !== label) : [...prev.interests, label],
    }));
  };

  const pay = async (path = "/student/form-fees") => {
    setPaying(true);
    try {
      const data = await api(typeof path === "string" ? path : "/student/form-fees", { method: "POST", body: JSON.stringify({}) });
      if (data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const [previewing, setPreviewing] = useState(false);
  // The validator has already passed, so this opens the preview; nothing is sent yet.
  const submitForm = (e) => {
    e.preventDefault();
    setPreviewing(true);
  };
  const sendForm = async () => {
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries({ ...form, fullName: joinName(form) }).forEach(([key, value]) => {
        if (key === "interests") body.append(key, JSON.stringify(value));
        else body.append(key, value ?? "");
      });
      body.append("declaration", "true");
      if (photo) body.append("photo", photo);
      else if (student?.photo) body.append("existingImage", student.photo);
      const data = await apiForm("/student/membership/register", { method: "POST", body });
      setStudent(data.student);
      saveStudent(data.student);
      setRegistered(true);
      setCardIssued(Boolean(data.student?.memberNumber));
      setPreviewing(false);
      toast.success("Registration submitted", "The executive team will generate your CUAITS ID card and send it here.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const unlocked = unlockedByServer || payment?.status === "paid";
  const cardFeeDue = Number(config.idCardFee) > 0 && cardPayment?.status !== "paid";
  const cancelled = payment?.status === "cancelled" && payment?.monimeStatus !== "completed";
  const waiting = payment?.status === "pending" && !cancelled;

  const templated = hasTemplate(definition);
  const myDocument = () => (
    <section className="mt-3">
      <h3 className="sheet-heading no-print">Your registration form</h3>
      {templated
        ? <TemplateSheet template={definition.template} values={sheetValues(student, definition)} actions filename={`cuaits-registration-${student?.studentId || "form"}`} />
        : null}
      <RegistrationDocument student={student} definition={definition} />
    </section>
  );
  const filledSheet = (values, actions, heading) => (
    <section className="mt-3">
      <h3 className="sheet-heading no-print">{heading}</h3>
      <TemplateSheet template={definition.template} values={values} actions={actions} filename={`cuaits-registration-${student?.studentId || "form"}`} />
    </section>
  );

  return (
    <div>
      <PageHeader
        eyebrow="MEMBERSHIP"
        title="Registration form"
        description="Pay the form fee if one applies, complete the form, and the executive team will issue your QR ID card here."
        action={cardIssued && !cardTemplated ? (
          <Button variant="primary" icon={<FaPrint />} onClick={() => window.print()}>Print ID card</Button>
        ) : null}
      />

      {loading ? <PageLoader label="Loading registration status…" /> : cardIssued ? (
        <div className="id-card-stage">
          <p className="no-print text-muted">Your official CUAITS ID card is ready. Print it or show the QR code for verification.</p>
          <MemberIdCard student={student} actions />
          {myDocument()}
        </div>
      ) : registered ? (
        <>
        <div className="paper-form paper-form-wait">
          <div className="paper-form-head">
            <img src={logo} alt="" />
            <div>
              <h2>Registration received</h2>
              <p>Your membership form is on file with the executive team.</p>
            </div>
            <Badge variant="pending">Awaiting ID card</Badge>
          </div>
          <p>An executive will generate your CUAITS ID card with a QR code and send it to this page. You will get a notification.</p>
          {cardFeeDue && (
            <div className="paper-form-pay">
              <p>The ID card fee is <strong>SLE {Number(config.idCardFee).toLocaleString()}</strong>.</p>
              <Button variant="primary" loading={paying} onClick={() => pay("/student/id-card-fees")}>Pay ID card fee with Monime</Button>
            </div>
          )}
          <Button variant="outline" onClick={() => load()}>Refresh status</Button>
        </div>
        {myDocument()}
        </>
      ) : !unlocked ? (
        <div className="paper-form">
          <div className="paper-form-head">
            <img src={logo} alt="" />
            <div>
              <h2>CUAITS Membership Registration Form</h2>
              <p>Form fee: <strong>SLE {Number(config.fee).toLocaleString()}.00</strong> · Academic year {config.academicYear}</p>
            </div>
          </div>
          <p>The form opens as soon as Monime confirms your payment.</p>
          {cancelled ? (
            <div className="paper-form-wait">
              <Badge variant="open">Payment cancelled</Badge>
              <p>You cancelled the SLE {config.fee} checkout. Nothing was charged. Pay again when you are ready to unlock the registration form.</p>
              <div className="paper-form-pay">
                <Button variant="primary" loading={paying} onClick={pay}>{paying ? "Starting payment…" : `Pay SLE ${config.fee} for the form`}</Button>
              </div>
            </div>
          ) : waiting ? (
            <div className="paper-form-wait">
              <Badge variant="pending">Waiting for payment</Badge>
              <p>Monime has not confirmed receipt <strong>{payment.receipt}</strong> yet.</p>
              <div className="paper-form-pay">
                {payment.checkoutUrl && <a className="ui-btn ui-btn-primary ui-btn-md" href={payment.checkoutUrl}>Continue to payment</a>}
                <Button variant="outline" onClick={() => load(payment._id)}>Check payment status</Button>
              </div>
            </div>
          ) : (
            <div className="paper-form-pay">
              <Button variant="primary" loading={paying} onClick={pay}>{paying ? "Starting payment…" : `Pay SLE ${config.fee} for the form`}</Button>
            </div>
          )}
        </div>
      ) : (
        <>
        {invite && <div className="membership-invite no-print" role="status"><strong>CUAITS sent you this form.</strong> No payment is needed. Fill it in, preview it, then submit it for approval.</div>}
        {templated && filledSheet(sheetValues({ ...form }, definition, { photo: photoUrl || student?.photo || "" }), false, "Your registration form (fills in as you type below)")}
        <CuaitsPaperForm
          fields={definition?.fields}
          form={form}
          set={set}
          toggleInterest={toggleInterest}
          photoUrl={photoUrl}
          photoFile={photo}
          studentPhoto={student?.photo ? mediaUrl(student.photo) : ""}
          onPhoto={(e) => setPhoto(e.target.files?.[0] || null)}
          onSubmit={submitForm}
          saving={saving}
          actionLabel="Preview my form"
        />
        </>
      )}
      <Modal open={previewing} onClose={() => !saving && setPreviewing(false)} title="Check your form before submitting" size="xl"
        footer={(
          <>
            <Button variant="outline" disabled={saving} onClick={() => setPreviewing(false)}>Back to edit</Button>
            <Button loading={saving} onClick={sendForm}>Confirm and submit</Button>
          </>
        )}>
        {previewing && (
          <>
            {templated && <div className="mb-3"><TemplateSheet template={definition.template} values={sheetValues({ ...form, fullName: joinName(form) }, definition, { photo: photoUrl || student?.photo || "" })} /></div>}
            <CuaitsPaperForm fields={definition?.fields} form={form} set={() => () => {}} toggleInterest={() => {}} photoUrl={photoUrl}
              studentPhoto={student?.photo ? mediaUrl(student.photo) : ""} onSubmit={(e) => e.preventDefault()} studentLocked showActions={false} showAnswers />
          </>
        )}
      </Modal>
    </div>
  );
}

function CuaitsPaperForm({
  form,
  set,
  toggleInterest,
  photoUrl,
  photoFile = null,
  studentPhoto,
  onPhoto,
  onSubmit,
  saving,
  showActions = true,
  studentLocked = false,
  official = emptyOfficial,
  onOfficial,
  officialEditable = false,
  actionLabel,
  fields,
  showAnswers = false,
}) {
  const programs = usePrograms();
  const studentReq = !studentLocked;
  const definition = (id) => fields?.find((f) => f.id === id);
  const on = (id) => !fields || definition(id)?.enabled !== false && Boolean(definition(id));
  const need = (id) => studentReq && (!fields || definition(id)?.required !== false);
  const options = (id, fallback) => (definition(id)?.options?.length ? definition(id).options : fallback);
  const interests = options("interests", INTERESTS);
  const custom = (fields || []).filter((f) => f.enabled && !f.builtin && !BUILTIN.includes(f.id));
  const setOfficial = (name) => (e) => onOfficial?.(name, e.target.value);
  return (
    <form className={`paper-form cuaits-paper ${studentLocked ? "cuaits-paper-review" : ""}`} onSubmit={onSubmit}>
      <div className="paper-rules" aria-hidden="true" />
      <header className="cuaits-paper-head">
        <img src={logo} alt="" className="cuaits-paper-logo" />
        <div className="cuaits-paper-org">
          <p>ASSOCIATION OF I.T.</p>
          <p>STUDENTS</p>
        </div>
        {studentLocked ? (
          <div className="cuaits-paper-photo">{(photoUrl || studentPhoto) ? <img src={photoUrl || studentPhoto} alt="" /> : <span>Photo</span>}</div>
        ) : (
          <FileDrop compact className="paper-photo-drop" file={photoFile} preview={studentPhoto} accept="image/jpeg,image/png,image/webp" maxMb={5} required={!photoUrl && !studentPhoto}
            dataLabel="Passport photograph" errorMessage="Upload a passport photograph for your ID card." onFile={(chosen) => onPhoto({ target: { files: chosen ? [chosen] : [] } })} />
        )}
      </header>
      <h2 className="cuaits-paper-title">MEMBERSHIP REGISTRATION<br />FORM</h2>
      <img src={logo} alt="" className="cuaits-paper-mark" />

      <h3>Personal Information</h3>
      {on("firstName") ? (
        <>
          <PaperLine placeholder="Enter your first name" label="First Name" required={studentReq} readOnly={studentLocked} value={form.firstName} onChange={set("firstName")} />
          <PaperLine placeholder="Enter your middle name (optional)" label="Middle Name" readOnly={studentLocked} value={form.middleName} onChange={set("middleName")} />
          <PaperLine placeholder="Enter your surname" label="Surname" required={studentReq} readOnly={studentLocked} value={form.surname} onChange={set("surname")} />
        </>
      ) : <PaperLine label="Full Name" readOnly value={joinName(form)} onChange={set("fullName")} />}
      <div className="paper-inline">
        {on("sex") && <PaperTicks label="Gender" name="sex" value={form.sex} options={options("sex", ["Male", "Female"])} onChange={set("sex")} required={need("sex")} disabled={studentLocked} />}
        {on("maritalStatus") && <PaperTicks label="Marital Status" name="maritalStatus" value={form.maritalStatus} options={options("maritalStatus", ["Single", "Married"])} onChange={set("maritalStatus")} required={need("maritalStatus")} disabled={studentLocked} />}
      </div>
      <div className="paper-inline">
        {on("dateOfBirth") && <PaperLine label="Date of Birth" type="date" required={need("dateOfBirth")} readOnly={studentLocked} value={form.dateOfBirth} onChange={set("dateOfBirth")} />}
        {on("nationality") && <PaperLine placeholder="Enter your nationality" label="Nationality" required={need("nationality")} readOnly={studentLocked} value={form.nationality} onChange={set("nationality")} />}
      </div>
      {on("religion") && <PaperLine placeholder="Enter your religion" label="Religion" required={need("religion")} readOnly={studentLocked} value={form.religion} onChange={set("religion")} />}

      <h3>Academic Information</h3>
      <PaperLine label="Department" readOnly value={DEPARTMENT} onChange={() => {}} />
      <PaperLine label="Faculty" readOnly value="Science and Technology" onChange={() => {}} />
      {on("studentId") && <PaperLine placeholder="Enter your student id number" label="Student ID Number" required={need("studentId")} readOnly={studentLocked} value={form.studentId} onChange={set("studentId")} />}
      {on("programme") && (!studentLocked && programs.length > 0
        ? <SelectMenu className="paper-select" label="Program" required={need("programme")} value={form.programme} options={programs} placeholder="Choose your program" onChange={(value) => set("programme")({ target: { value } })} />
        : <PaperLine placeholder="Enter your program" label="Program" required={need("programme")} readOnly={studentLocked} value={form.programme} onChange={set("programme")} />)}
      {on("yearOfAdmission") && <PaperLine label="Year of Admission" type="number" min="1990" max={new Date().getFullYear()} step="1" placeholder="For example: 2025" required={need("yearOfAdmission")} readOnly={studentLocked} value={form.yearOfAdmission} onChange={set("yearOfAdmission")} />}
      {on("universityEmail") && <PaperLine pattern={EMAIL_PATTERN} title={EMAIL_NOTE} placeholder="Enter a central.edu.sl email" label="University Email Address" type="email" required={need("universityEmail")} readOnly={studentLocked} value={form.universityEmail} onChange={set("universityEmail")} />}
      {on("level") && <PaperTicks label="Year" name="level" value={form.level} options={options("level", ["1", "2", "3", "4"])} onChange={set("level")} required={need("level")} disabled={studentLocked} />}
      {on("modeOfStudy") && <PaperTicks label="Mode of Study" name="modeOfStudy" value={form.modeOfStudy} options={options("modeOfStudy", ["Full-time", "Part-time"])} onChange={set("modeOfStudy")} required={need("modeOfStudy")} disabled={studentLocked} />}

      <h3>Contact Information</h3>
      {on("phone") && <PaperLine type="tel" pattern={PHONE_PATTERN} placeholder="Enter the phone number" label="Phone Number" required={need("phone")} readOnly={studentLocked} value={form.phone} onChange={set("phone")} />}
      {on("alternativePhone") && <PaperLine type="tel" pattern={PHONE_PATTERN} placeholder="Enter the phone number" label="Alternative Phone" required={need("alternativePhone")} readOnly={studentLocked} value={form.alternativePhone} onChange={set("alternativePhone")} />}
      {on("address") && <PaperLine placeholder="Enter your residential address" label="Residential Address" required={need("address")} readOnly={studentLocked} value={form.address} onChange={set("address")} />}

      <h3>Emergency Contact</h3>
      {on("nextOfKinName") && <PaperLine placeholder="Enter your name" label="Name" required={need("nextOfKinName")} readOnly={studentLocked} value={form.nextOfKinName} onChange={set("nextOfKinName")} />}
      {on("nextOfKinRelationship") && <PaperLine placeholder="Enter your relationship" label="Relationship" required={need("nextOfKinRelationship")} readOnly={studentLocked} value={form.nextOfKinRelationship} onChange={set("nextOfKinRelationship")} />}
      {on("nextOfKinPhone") && <PaperLine type="tel" pattern={PHONE_PATTERN} placeholder="Enter the phone number" label="Phone Number" required={need("nextOfKinPhone")} readOnly={studentLocked} value={form.nextOfKinPhone} onChange={set("nextOfKinPhone")} />}

      <h3>Interest and Skills</h3>
      <p className="paper-prompt">Areas of Interest (tick all that apply):</p>
      <div className="paper-interest" data-required-group={String(!studentLocked && Boolean(definition("interests")?.enabled && definition("interests")?.required))}>
        {interests.map((item) => (
          <label key={item} className="paper-tick">
            <input type="checkbox" checked={form.interests.includes(item)} onChange={() => toggleInterest(item)} disabled={studentLocked} />
            {item}
          </label>
        ))}
        <PaperLine placeholder="Enter your others" label="Others" value={form.interestOther} onChange={set("interestOther")} readOnly={studentLocked} />
      </div>
      <label className="paper-area">
        <span>Skills/Experience:</span>
        <textarea placeholder="Enter your skills" data-label="Skills or experience" maxLength={2000} required={need("skills")} readOnly={studentLocked} rows={6} value={form.skills} onChange={set("skills")} />
      </label>

      <h3>Motivation</h3>
      <label className="paper-area">
        <span>In a few sentences write what motivated you to be a member of CUAITS.</span>
        <textarea placeholder="Enter your motivation" data-label="Motivation" maxLength={2000} required={need("motivation")} readOnly={studentLocked} rows={7} value={form.motivation} onChange={set("motivation")} />
      </label>

      {custom.length > 0 && (!studentLocked || showAnswers) && <h3>Additional Information</h3>}
      {studentLocked && showAnswers && custom.map((f) => (f.type === "signature"
        ? <SignaturePad key={f.id} label={f.label} readOnly value={form[f.id] || ""} onChange={() => {}} />
        : <PaperLine key={f.id} label={f.label} readOnly value={[].concat(form[f.id] || []).join(", ")} onChange={() => {}} />))}
      {!studentLocked && custom.map((f) => {
        const shared = { required: f.required, value: form[f.id] || "", onChange: set(f.id) };
        if (f.type === "signature") return <SignaturePad key={f.id} label={f.label} required={f.required} value={form[f.id] || ""} onChange={(value) => set(f.id)({ target: { value } })} />;
        if (f.type === "select") return <PaperTicks key={f.id} label={f.label} name={f.id} options={f.options || []} {...shared} />;
        if (f.type === "textarea") return <label key={f.id} className="paper-area"><span>{f.label}</span><textarea rows={4} maxLength={2000} placeholder={`Enter your ${f.label.toLowerCase()}`} {...shared} /></label>;
        return <PaperLine key={f.id} label={f.label} type={f.type === "phone" ? "tel" : f.type} placeholder={`Enter your ${f.label.toLowerCase()}`} {...(f.type === "email" ? { pattern: EMAIL_PATTERN, title: EMAIL_NOTE } : {})} {...shared} />;
      })}

      <h3>Declaration</h3>
      <p className="paper-declare-copy">
        I <em>{joinName(form) || "________________"}</em> hereby apply to be a member of the Central University Association of IT Students (CUAITS). I agree to abide by the constitution, rules, and regulations governing the association and to actively contribute to its goals and activities.
      </p>
      {on("signature") && <SignaturePad label="Applicant’s Signature" required={need("signature")} readOnly={studentLocked} value={form.signature} onChange={(value) => set("signature")({ target: { value } })} />}
      {on("declarationDate") && <PaperLine label="Date" type="date" required={need("declarationDate")} readOnly={studentLocked} value={form.declarationDate} onChange={set("declarationDate")} />}

      <div className="paper-official">
        <h3>FOR OFFICIAL USE ONLY</h3>
        {officialEditable && <MemberPosition value={official.memberPosition || ""} onChange={(value) => onOfficial?.("memberPosition", value)} />}
        <PaperLine label="Membership Number" readOnly={!officialEditable} value={official.memberNumber} onChange={setOfficial("memberNumber")} />
        <PaperLine label="Approved By" readOnly={!officialEditable} required={officialEditable} value={official.approvedBy} onChange={setOfficial("approvedBy")} />
        <PaperLine label="Approver’s Position" readOnly={!officialEditable} required={officialEditable} value={official.position} onChange={setOfficial("position")} />
        <SignaturePad label="Signature" required={officialEditable} readOnly={!officialEditable} value={official.signature} onChange={(value) => onOfficial?.("signature", value)} />
        <PaperLine label="Date" type="date" readOnly={!officialEditable} required={officialEditable} value={official.date} onChange={setOfficial("date")} />
      </div>

      <p className="cuaits-paper-foot">1 SILICON HILL MILE 91 SIERRA LEONE</p>

      {showActions ? (
        <div className="paper-form-actions no-print">
          <Button type="submit" variant="primary" icon={<FaUniversity />} loading={saving}>
            {saving ? "Saving…" : (actionLabel || "Submit registration")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** The submitted form in the built-in design, with a PDF download. */
export function RegistrationDocument({ student, definition, official }) {
  const answers = Object.fromEntries(Object.entries(student?.customFields || {}).map(([id, f]) => [id, f.value]));
  return (
    <DownloadPanel filename={`cuaits-registration-${student?.studentId || "form"}`} label="Download form (PDF)">
      <CuaitsPaperForm fields={definition?.fields} form={{ ...formFromStudent(student), ...answers }} set={() => () => {}} toggleInterest={() => {}} photoUrl=""
        studentPhoto={student?.photo ? mediaUrl(student.photo) : ""} onSubmit={(e) => e.preventDefault()} studentLocked showActions={false} showAnswers
        official={official || { ...emptyOfficial, ...student?.officialUse }} />
    </DownloadPanel>
  );
}

export { CuaitsPaperForm };
