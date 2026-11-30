/** Executives choose registered students to receive the membership form, free of charge. */
import { useEffect, useState } from "react";
import { api, post } from "../lib/api";
import { PageLoader } from "./Loaders";
import { Button, Modal, useToast } from "./UI";

const LIMIT = 500;
const people = (count) => `${count} ${count === 1 ? "student" : "students"}`;

export function SendFormDialog({ onClose, onSent }) {
  const toast = useToast();
  const [students, setStudents] = useState(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Left out: anyone who was already sent the form, has paid for it or has completed registration.
    api("/registered-students")
      .then((x) => setStudents((x.data || []).filter((s) => !s.formInvite && !s.formPaid && !s.memberNumber && !s.registrationCompletedAt)))
      .catch((error) => { toast.error(error.message); onClose(); });
  }, [onClose, toast]);

  const search = query.trim().toLowerCase();
  const shown = (students || []).filter((s) => !search || [s.fullName, s.email, s.studentId, s.programme].some((v) => String(v || "").toLowerCase().includes(search)));
  const allShown = shown.length > 0 && shown.every((s) => chosen.has(s.id));
  const toggle = (ids, on) => setChosen((current) => {
    const next = new Set(current);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });

  const send = async () => {
    setBusy(true);
    try {
      const result = await post("/members/send-form", { studentIds: [...chosen] });
      toast.success(`Form sent to ${people(result.sent)}`, result.skipped ? `${result.skipped} skipped: already sent, paid, registered or not found.` : undefined);
      onSent();
      onClose();
    } catch (error) {
      toast.error(error.message, "Not sent");
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title="Send the membership form" size="lg"
      footer={(
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button loading={busy} disabled={!chosen.size || chosen.size > LIMIT} onClick={send}>{chosen.size ? `Send to ${people(chosen.size)}` : "Send form"}</Button>
        </>
      )}>
      {!students ? <PageLoader label="Loading students…" /> : (
        <>
          <p className="text-muted">The students you choose fill in the form on their membership page. They pay no form fee and no ID card fee. They become members when you approve the form and generate their ID card. Students who already have the form, have paid for it or have registered are not listed.</p>
          <input type="search" className="ui-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, email, student ID or program" aria-label="Search students" />
          <div className="send-form-tools">
            <label><input type="checkbox" checked={allShown} disabled={!shown.length} onChange={(e) => toggle(shown.map((s) => s.id), e.target.checked)} /> Select all shown ({shown.length})</label>
            <strong aria-live="polite">{chosen.size} selected</strong>
          </div>
          {chosen.size > LIMIT && <p className="ui-field-error">Send to at most {LIMIT} students at a time.</p>}
          <div className="audience-list">
            {shown.map((s) => (
              <label key={s.id}>
                <input type="checkbox" checked={chosen.has(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} />
                <span><strong>{s.fullName}</strong><small>{[s.email, s.studentId].filter(Boolean).join(" · ")}</small></span>
              </label>
            ))}
            {!shown.length && <p className="text-muted">{students.length ? "No matching students." : "Every registered student already has the form, has paid for it or has registered."}</p>}
          </div>
        </>
      )}
    </Modal>
  );
}
