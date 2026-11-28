/** Returns a payment to the payer, or records that it was returned outside the system. */
import { useState } from "react";
import { post } from "../lib/api";
import { getUser } from "../lib/session";
import { Button, Input, Modal, Select, useToast } from "./UI";

function RefundForm({ target, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ method: "mobile-money", provider: "m17", phone: target.phone || "", note: "", password: "" });
  const [requestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const mobile = form.method === "mobile-money";

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await post("/refunds", { source: target.source, id: target.id, requestId, method: form.method, password: form.password, note: form.note, ...(mobile ? { provider: form.provider, phone: form.phone } : {}) });
      if (result.status === "completed") toast.success("Refund completed");
      else if (result.status === "failed" || result.status === "unconfirmed") toast.error(result.message || "The refund did not complete.");
      else toast.success("Refund sent to Monime", "It shows as refunded once Monime completes it. Check it under Payments and funds.");
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack-form">
      <p>Refund <strong>SLE {Number(target.amount).toLocaleString()}</strong> to <strong>{target.name}</strong>. The full amount is refunded.</p>
      <Select id="rf-method" label="How" value={form.method} onChange={set("method")}>
        <option value="mobile-money">Send it now to mobile money through Monime</option>
        <option value="manual">I already returned it another way (record only)</option>
      </Select>
      {mobile ? (
        <>
          <Select id="rf-provider" label="Provider" value={form.provider} onChange={set("provider")}><option value="m17">Orange Money</option><option value="m18">Afrimoney (Africell)</option></Select>
          <Input id="rf-phone" label="Payer's mobile money number" type="tel" required value={form.phone} onChange={set("phone")} hint="Confirm this number with the payer. Sent money cannot be taken back here." />
          <Input id="rf-note" label="Reason (optional)" maxLength={300} value={form.note} onChange={set("note")} />
        </>
      ) : <Input id="rf-note" label="How was the money returned?" required maxLength={300} value={form.note} onChange={set("note")} placeholder="For example: cash, receipt number 12" />}
      <Input id="rf-password" label="Your password" type="password" required autoComplete="current-password" value={form.password} onChange={set("password")} />
      <div><Button type="submit" variant="danger" loading={busy}>{mobile ? "Send refund" : "Record refund"}</Button></div>
    </form>
  );
}

export function RefundDialog({ target, onClose, onDone }) {
  const president = getUser("admin")?.role === "super-admin";
  return (
    <Modal open={Boolean(target)} onClose={onClose} title="Refund payment">
      {target && (president
        ? <RefundForm key={target.id} target={target} onDone={() => { onClose(); onDone?.(); }} />
        : <p>Only the president account can refund payments.</p>)}
    </Modal>
  );
}
