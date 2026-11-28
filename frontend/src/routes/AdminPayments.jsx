import { useLiveRefresh } from "../lib/live";
import { RefundDialog } from "../components/RefundDialog";
/** Payments and funds: every transaction through Monime, and withdrawals to mobile money. */
import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, Banknote, Clock, Plus, RefreshCw, Trash2, Wallet } from "lucide-react";
import { api, post } from "../lib/api";
import { PageLoader } from "../components/Loaders";
import { useConfirm } from "../components/ConfirmDialog";
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Input, Modal, PageHeader, Select, useToast } from "../components/UI";

const money = (value) => `SLE ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const when = (value) => (value ? new Date(value).toLocaleString() : "—");
const title = (value) => String(value || "").replace(/^./, (c) => c.toUpperCase());
const TONE = { successful: "success", completed: "success", pending: "pending", processing: "pending", sending: "pending", hanging: "in-review", unconfirmed: "in-review", failed: "open", cancelled: "default", expired: "default", refunded: "default" };
const Status = ({ value }) => <Badge variant={TONE[value] || "default"}>{value}</Badge>;
const dateField = (label, key) => ({ label, filter: "date", raw: (r) => r[key], get: (r) => (r[key] ? new Date(r[key]).toLocaleString() : "") });

const PAYMENT_FIELDS = [
  { label: "Receipt", get: (r) => r.receipt }, { label: "Payer", get: (r) => r.payer }, { label: "Email", get: (r) => r.email },
  { label: "Student ID", get: (r) => r.studentId }, { label: "Phone", get: (r) => r.phone },
  { label: "Type", filter: true, get: (r) => r.type }, { label: "Purpose", get: (r) => r.purpose }, { label: "Amount (SLE)", get: (r) => r.amount },
  { label: "Status", filter: true, get: (r) => title(r.outcome) }, { label: "Method", filter: true, get: (r) => r.method },
  { label: "Monime status", get: (r) => r.monimeStatus }, { label: "Monime reference", get: (r) => r.transactionRef },
  { label: "Checkout session", get: (r) => r.checkoutSessionId }, dateField("Created", "createdAt"), dateField("Paid", "paidAt"),
  { label: "Confirmed by", get: (r) => r.confirmedBy },
];
const PAYOUT_FIELDS = [
  dateField("Requested", "createdAt"), { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Account name", get: (r) => r.accountName },
  { label: "Phone", get: (r) => r.phone }, { label: "Provider", filter: true, get: (r) => r.providerName },
  { label: "Status", filter: true, get: (r) => title(r.status) }, { label: "Requested by", filter: true, get: (r) => r.requestedBy },
  { label: "Monime ID", get: (r) => r.monimeId }, { label: "Reason", get: (r) => r.failureReason },
];

export function WithdrawForm({ accounts, balance, onDone, fund = "general" }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState({ accountId: accounts[0]?._id || "", amount: "", password: "" });
  // One ID per withdrawal: sending the same request twice cannot pay twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    const account = accounts.find((a) => a._id === form.accountId);
    if (!(await confirm({ title: "Send this withdrawal?", message: `${money(form.amount)} will be sent to ${account.name} (${account.phone}). Check the number carefully: sent money cannot be taken back here.`, confirmLabel: "Withdraw", danger: false }))) return;
    setBusy(true);
    try {
      const { data } = await post("/payouts", { ...form, amount: Number(form.amount), requestId, fund });
      if (data.status === "failed") toast.error(data.failureReason || "Monime refused the withdrawal.");
      else if (data.status === "unconfirmed") toast.error(data.failureReason);
      else toast.success("Withdrawal sent to Monime", `Status: ${data.status}`);
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="stack-form">
      <Select id="wd-account" label="Send to" required value={form.accountId} onChange={set("accountId")}>
        {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} · {a.phone}</option>)}
      </Select>
      <Input id="wd-amount" label="Amount (SLE)" type="number" min="1" step="0.01" max={balance ?? undefined} required value={form.amount} onChange={set("amount")} hint={balance === null ? "" : `Available: ${money(balance)}`} />
      <Input id="wd-password" label="Your password" type="password" required autoComplete="current-password" value={form.password} onChange={set("password")} />
      <div><Button type="submit" loading={busy} icon={<ArrowDownToLine size={16} />}>Withdraw</Button></div>
    </form>
  );
}

export default function AdminPayments() {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("payments");
  const [outcome, setOutcome] = useState("all");
  const [selected, setSelected] = useState(null);
  const [refunding, setRefunding] = useState(null);
  const [modal, setModal] = useState("");
  const [number, setNumber] = useState({ name: "", provider: "m17", phone: "" });
  const [busy, setBusy] = useState("");

  const load = useCallback(() => api("/payments").then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);

  if (error && !data) return <EmptyState title="Payments could not be loaded" description={error} />;
  if (!data) return <PageLoader label="Loading payments…" />;
  const { summary, accounts, payouts, providers, canWithdraw, counts } = data;

  const run = async (name, action) => {
    setBusy(name);
    try { await action(); await load(); }
    catch (err) { toast.error(err.message); }
    finally { setBusy(""); }
  };
  const sync = () => run("sync", async () => { toast.success((await post("/payments/sync")).message); });
  const addNumber = (event) => {
    event.preventDefault();
    run("number", async () => {
      await post("/payout-accounts", number);
      setNumber({ name: "", provider: "m17", phone: "" });
      setModal("");
      toast.success("Mobile money number saved");
    });
  };
  const removeNumber = async (account) => {
    if (!(await confirm({ title: "Remove this number?", message: `${account.name} (${account.phone}) will be removed. Past withdrawals stay in the history.`, confirmLabel: "Remove" }))) return;
    run("number", () => api(`/payout-accounts/${account._id}`, { method: "DELETE" }));
  };

  const tiles = [
    [Wallet, "Monime balance", summary.balance === null ? "Unavailable" : money(summary.balance)],
    [Banknote, "Collected through Monime", money(summary.collected)],
    [Clock, "Awaiting payment", money(summary.waiting)],
    [ArrowDownToLine, "Withdrawn", money(summary.withdrawn)],
  ];
  const shown = outcome === "all" ? data.data : data.data.filter((r) => r.outcome === outcome);
  const details = selected ? [
    ["Purpose", selected.purpose], ["Type", selected.type], ["Amount", money(selected.amount)], ["Status", title(selected.outcome)], ["Record status", selected.status],
    ["Monime status", selected.monimeStatus], ["Payer", selected.payer], ["Email", selected.email], ["Student ID", selected.studentId], ["Phone", selected.phone],
    ["Method", selected.method], ["Receipt", selected.receipt], ["Monime reference", selected.transactionRef], ["Checkout session", selected.checkoutSessionId],
    ["Created", when(selected.createdAt)], ["Paid", selected.paidAt && when(selected.paidAt)], ["Cancelled", selected.cancelledAt && when(selected.cancelledAt)],
    ["Confirmed by", selected.confirmedBy], ["Notes", selected.notes],
  ] : [];

  return (
    <div>
      <PageHeader eyebrow="FINANCE" title="Payments and funds" description="Every payment made through the system, and withdrawals to mobile money."
        action={<Button variant="outline" icon={<RefreshCw size={16} />} loading={busy === "sync"} onClick={sync}>Check with Monime</Button>} />
      {!data.monimeReady && <p className="form-alert">Monime is not configured on this server, so the balance and withdrawals are unavailable.</p>}
      <div className="fund-tiles">
        {tiles.map(([Icon, label, value]) => <div key={label}><span><Icon size={20} aria-hidden="true" /></span><small>{label}</small><strong>{value}</strong></div>)}
      </div>

      <Card className="mb-3">
        <CardHeader action={canWithdraw && (
          <div className="d-flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" icon={<Plus size={15} />} onClick={() => setModal("number")}>Add number</Button>
            <Button size="sm" icon={<ArrowDownToLine size={15} />} disabled={!accounts.length || !data.monimeReady} onClick={() => setModal("withdraw")}>Withdraw funds</Button>
          </div>
        )}><h3>Mobile money numbers</h3></CardHeader>
        {!canWithdraw && <p className="text-muted">Only the president account can add numbers or withdraw funds.</p>}
        {accounts.length === 0 ? <p className="text-muted">No mobile money number has been added yet.</p> : (
          <ul className="number-list">
            {accounts.map((a) => (
              <li key={a._id}>
                <span><strong>{a.name}</strong><small>{providers[a.provider]} · {a.phone}</small></span>
                {canWithdraw && <button type="button" className="icon-btn danger" onClick={() => removeNumber(a)} aria-label={`Remove ${a.name}`}><Trash2 size={17} /></button>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="chip-row mb-3">
        <button type="button" className={`chip ${tab === "payments" ? "is-active" : ""}`} onClick={() => setTab("payments")}>Payments ({data.data.length})</button>
        <button type="button" className={`chip ${tab === "withdrawals" ? "is-active" : ""}`} onClick={() => setTab("withdrawals")}>Withdrawals ({payouts.length})</button>
      </div>

      {tab === "payments" ? (
        <>
          <div className="inbox-filters mb-3">
            {["all", "successful", "pending", "hanging", "cancelled", "failed", "expired", "refunded"].map((key) => (
              <button type="button" key={key} className={`inbox-filter-btn ${outcome === key ? "active" : ""}`} onClick={() => setOutcome(key)}>
                {title(key)} ({key === "all" ? data.data.length : counts[key] || 0})
              </button>
            ))}
          </div>
          <DataTable name="payments" rows={shown} allRows={data.data} fields={PAYMENT_FIELDS} onRowClick={setSelected}
            columns={[
              { header: "Date", cell: (r) => when(r.createdAt) },
              { header: "Payer", cell: (r) => <><strong>{r.payer || "—"}</strong><div className="text-muted">{r.email}</div></> },
              { header: "Purpose", cell: (r) => <>{r.purpose}<div className="text-muted">{r.type}</div></> },
              { header: "Amount", cell: (r) => <strong>{money(r.amount)}</strong> },
              { header: "Status", cell: (r) => <Status value={r.outcome} /> },
              { header: "", cell: (r) => <Button size="sm" variant="outline" onClick={() => setSelected(r)}>Details</Button> },
            ]}
            empty={<EmptyState title="No payments here" description="Payments appear as soon as a checkout starts." />} />
        </>
      ) : (
        <DataTable name="withdrawals" rows={payouts} fields={PAYOUT_FIELDS}
          columns={[
            { header: "Requested", cell: (r) => <>{when(r.createdAt)}<div className="text-muted">{r.requestedBy}</div></> },
            { header: "Amount", cell: (r) => <strong>{money(r.amount)}</strong> },
            { header: "Sent to", cell: (r) => <>{r.accountName}<div className="text-muted">{r.providerName} · {r.phone}</div></> },
            { header: "Status", cell: (r) => <><Status value={r.status} />{r.failureReason && <div className="text-muted">{r.failureReason}</div>}</> },
            { header: "Monime ID", cell: (r) => <span className="mono">{r.monimeId || "—"}</span> },
            { header: "", cell: (r) => (canWithdraw && !["completed", "failed"].includes(r.status)
              ? <Button size="sm" variant="outline" loading={busy === r._id} onClick={() => run(r._id, () => post(`/payouts/${r._id}/check`))}>Check again</Button> : null) },
          ]}
          empty={<EmptyState title="No withdrawals yet" description="Withdrawals you make are listed here." />} />
      )}

      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={load} />
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Payment details" size="lg">
        {selected && (
          <div className="student-details">
            <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value ? "" : "is-empty"}>{value || "Not provided"}</dd></div>)}</dl>
            {selected.outcome === "successful" && canWithdraw && (
              <div><Button variant="danger" disabled={selected.refundStatus === "pending"} onClick={() => {
                const source = selected.type === "Shop" ? "shop" : selected.type === "Donation" ? "donation" : "fee";
                setRefunding({ source, id: selected.id, amount: selected.amount, name: selected.payer, phone: selected.phone });
                setSelected(null);
              }}>{selected.refundStatus === "pending" ? "Refund pending" : "Refund"}</Button></div>
            )}
          </div>
        )}
      </Modal>
      <Modal open={modal === "number"} onClose={() => setModal("")} title="Add a mobile money number">
        <form onSubmit={addNumber} className="stack-form">
          <Input id="mm-name" label="Account holder name" required maxLength={100} value={number.name} onChange={(e) => setNumber((n) => ({ ...n, name: e.target.value }))} />
          <Select id="mm-provider" label="Provider" value={number.provider} onChange={(e) => setNumber((n) => ({ ...n, provider: e.target.value }))}>
            {Object.entries(providers).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Input id="mm-phone" label="Mobile money number" type="tel" required value={number.phone} onChange={(e) => setNumber((n) => ({ ...n, phone: e.target.value }))} placeholder="For example: 076 123456" />
          <div><Button type="submit" loading={busy === "number"}>Save number</Button></div>
        </form>
      </Modal>
      <Modal open={modal === "withdraw"} onClose={() => setModal("")} title="Withdraw funds">
        {modal === "withdraw" && <WithdrawForm accounts={accounts} balance={summary.balance} onDone={() => { setModal(""); setTab("withdrawals"); load(); }} />}
      </Modal>
    </div>
  );
}
