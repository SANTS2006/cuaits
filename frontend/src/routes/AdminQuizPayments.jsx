/** The quiz price, every quiz payment, refunds, withdrawals and a full record of what happened. */
import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, HandCoins, RefreshCw, Undo2, Users, Wallet } from "lucide-react";
import { api, post } from "../lib/api";
import { useLiveRefresh } from "../lib/live";
import { useConfirm } from "../components/ConfirmDialog";
import { PageLoader } from "../components/Loaders";
import { RefundDialog } from "../components/RefundDialog";
import { Badge, Button, Card, DataTable, EmptyState, Input, Modal, PageHeader, useToast } from "../components/UI";
import { WithdrawForm } from "./AdminPayments";

const money = (value) => `SLE ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const when = (value) => (value ? new Date(value).toLocaleString() : "—");
const TONE = { paid: "success", completed: "success", successful: "success", pending: "pending", processing: "pending", sending: "pending", unconfirmed: "in-review", failed: "open" };
const Status = ({ value }) => <Badge variant={TONE[value] || "default"}>{value}</Badge>;
const date = (label, key) => ({ label, filter: "date", raw: (r) => r[key], get: (r) => (r[key] ? new Date(r[key]).toLocaleString() : "") });

const PAYMENT_FIELDS = [
  { label: "Receipt", get: (r) => r.receipt }, { label: "Name", get: (r) => r.studentName }, { label: "Student ID", get: (r) => r.studentId }, { label: "Email", get: (r) => r.studentEmail },
  { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Status", filter: true, get: (r) => r.status }, { label: "Monime status", filter: true, get: (r) => r.monimeStatus },
  { label: "Monime reference", get: (r) => r.transactionRef }, { label: "Checkout session", get: (r) => r.checkoutSessionId }, { label: "Confirmed by", get: (r) => r.confirmedBy },
  date("Started", "createdAt"), date("Paid", "paidAt"), date("Cancelled", "cancelledAt"), date("Refunded", "refundedAt"), { label: "Refund note", get: (r) => r.refundNote },
];
const LEDGER_FIELDS = [date("Date", "date"), { label: "Entry", filter: true, get: (r) => r.type }, { label: "Detail", get: (r) => r.detail }, { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Status", filter: true, get: (r) => r.status }, { label: "Balance (SLE)", get: (r) => r.balance }];
const WITHDRAWAL_FIELDS = [date("Requested", "createdAt"), { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Account name", get: (r) => r.accountName }, { label: "Phone", get: (r) => r.phone }, { label: "Status", filter: true, get: (r) => r.status }, { label: "Requested by", filter: true, get: (r) => r.requestedBy }, { label: "Monime ID", get: (r) => r.monimeId }, { label: "Reason", get: (r) => r.failureReason }];
const EVENT_FIELDS = [date("When", "createdAt"), { label: "Activity", filter: true, get: (r) => r.type }, { label: "Detail", get: (r) => r.detail }, { label: "Amount (SLE)", get: (r) => r.amount ?? "" }, { label: "By", filter: true, get: (r) => r.by }];

function PriceCard({ data, onSaved }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [price, setPrice] = useState(data.price ? String(data.price) : "");
  const [busy, setBusy] = useState(false);

  const save = async (value) => {
    if (!value && !(await confirm({ title: "Close Quiz?", message: "Without a price, nobody can use Quiz, including people who already paid. Their access returns when you set a price.", confirmLabel: "Close Quiz" }))) return;
    setBusy(true);
    try {
      await api("/quiz-payments/price", { method: "PUT", body: JSON.stringify({ price: value }) });
      toast.success(value ? "Quiz price saved" : "Quiz closed");
      if (!value) setPrice("");
      await onSaved();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  };
  const submit = (event) => {
    event.preventDefault();
    if (!(Number(price) >= 1)) { toast.error("Enter a price of at least SLE 1."); return; }
    save(Number(price));
  };

  return (
    <Card className="quiz-card">
      <h2 className="section-title">One-time quiz price</h2>
      <p>{data.price ? <>Quiz is <strong>open</strong>. Active members pay <strong>{money(data.price)}</strong> once.</> : <><strong>No price is set.</strong> Students are told Quiz is not available right now.</>}
        {data.priceSetBy && <span className="text-muted"> Last changed by {data.priceSetBy}, {when(data.priceSetAt)}.</span>}</p>
      <form onSubmit={submit} className="quiz-price">
        <Input id="quiz-price" label="Price (SLE)" type="number" min="1" max="100000" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="For example, 25" />
        <Button type="submit" disabled={busy}>Save price</Button>
        {data.price > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => save(0)}>Close Quiz</Button>}
      </form>
      <p className="quiz-note">People who already paid are not charged again when the price changes.</p>
    </Card>
  );
}

export default function AdminQuizPayments() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [funds, setFunds] = useState(null);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState("payments");
  const [refunding, setRefunding] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => Promise.all([api("/quiz-payments"), api("/payments")])
    .then(([q, p]) => { setData(q); setFunds(p); setFailed(""); })
    .catch((error) => setFailed(error.message)), []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  if (!data) return failed ? <p className="quiz-error">{failed}</p> : <PageLoader label="Loading quiz payments…" />;
  const { totals } = data;
  const run = async (action) => { setBusy(true); try { await action(); await load(); } catch (error) { toast.error(error.message); } finally { setBusy(false); } };

  return (
    <div>
      <PageHeader eyebrow="FINANCE" title="Quiz payments" description="The quiz price, who has paid, refunds, withdrawals and everything that happened to quiz money."
        action={(
          <div className="d-flex gap-2 flex-wrap">
            <Button variant="outline" icon={<RefreshCw size={16} />} loading={busy} onClick={() => run(() => post("/payments/sync"))}>Check with Monime</Button>
            {data.canManage && <Button icon={<ArrowDownToLine size={16} />} disabled={!funds?.accounts?.length || !funds?.monimeReady || !(totals.available > 0)} onClick={() => setWithdrawing(true)}>Withdraw quiz money</Button>}
          </div>
        )} />
      {data.canManage && !funds?.accounts?.length && <p className="text-muted">To withdraw, first add a mobile money number under Payments and funds.</p>}
      {!data.serviceReady && <p className="quiz-error">Quiz stays unavailable, and nobody can pay, until an AI service key (GEMINI_API_KEY for the free Google service) is added on the server.</p>}
      <PriceCard data={data} onSaved={load} />
      <div className="fund-tiles">
        {[[Users, "People who paid", data.members], [Wallet, "Received", money(totals.received)], [Undo2, "Refunded", money(totals.refunded)], [HandCoins, "Withdrawn", money(totals.withdrawn)], [Wallet, "Available", money(totals.available)]].map(([Icon, label, value]) => (
          <div key={label}><span><Icon size={20} aria-hidden="true" /></span><small>{label}</small><strong>{value}</strong></div>
        ))}
      </div>
      <p className="text-muted">Payments by status: {Object.entries(data.counts).map(([status, n]) => `${status} ${n}`).join(" · ") || "none yet"}{totals.reserved > 0 && ` · ${money(totals.reserved)} held for refunds in progress`}</p>
      <div className="chip-row mb-3">
        {[["payments", `Payments (${data.data.length})`], ["ledger", "Account statement"], ["withdrawals", `Withdrawals (${data.withdrawals.length})`], ["activity", `Activity (${data.events.length})`]].map(([id, label]) => <button type="button" key={id} className={`chip ${tab === id ? "is-active" : ""}`} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === "payments" && (
        <DataTable name="quiz-payments" rows={data.data} fields={PAYMENT_FIELDS} pageSize={20}
          columns={[
            { header: "Student", cell: (r) => <><strong>{r.studentName}</strong><div className="text-muted">{r.studentId} · {r.studentEmail}</div></> },
            { header: "Amount", cell: (r) => <strong>{money(r.amount)}</strong> },
            { header: "Receipt", cell: (r) => <>{r.receipt}<div className="text-muted">{r.transactionRef}</div></> },
            { header: "Status", cell: (r) => <><Status value={r.status} />{r.duplicate && <div className="quiz-error">Paid twice: refund one</div>}{r.refundStatus === "pending" && <div className="text-muted">Refund in progress</div>}</> },
            { header: "Date", cell: (r) => when(r.paidAt || r.createdAt) },
            { header: "", cell: (r) => (r.status === "paid" && data.canManage ? <Button size="sm" variant="outline" icon={<Undo2 size={14} />} onClick={() => setRefunding({ source: "fee", id: r._id, amount: r.amount, name: r.studentName, phone: "" })}>Refund</Button> : null) },
          ]}
          empty={<EmptyState title="No quiz payments yet" description="Payments appear here as soon as a checkout starts." />} />
      )}
      {tab === "ledger" && (
        <DataTable name="quiz-statement" rows={data.ledger} fields={LEDGER_FIELDS} pageSize={20}
          columns={[
            { header: "Date", cell: (r) => when(r.date) }, { header: "Entry", cell: (r) => <><strong>{r.type}</strong><div className="text-muted">{r.detail}</div></> },
            { header: "Amount", cell: (r) => money(r.amount) }, { header: "Status", cell: (r) => <Status value={r.status} /> }, { header: "Balance", cell: (r) => <strong>{money(r.balance)}</strong> },
          ]}
          empty={<EmptyState title="Nothing recorded yet" description="Every payment, refund and withdrawal is listed here." />} />
      )}
      {tab === "withdrawals" && (
        <DataTable name="quiz-withdrawals" rows={data.withdrawals} fields={WITHDRAWAL_FIELDS}
          columns={[
            { header: "Requested", cell: (r) => <>{when(r.createdAt)}<div className="text-muted">{r.requestedBy}</div></> }, { header: "Amount", cell: (r) => money(r.amount) },
            { header: "Sent to", cell: (r) => <>{r.accountName}<div className="text-muted">{r.phone}</div></> }, { header: "Status", cell: (r) => <><Status value={r.status} />{r.failureReason && <div className="text-muted">{r.failureReason}</div>}</> },
            { header: "", cell: (r) => (data.canManage && !["completed", "failed"].includes(r.status) ? <Button size="sm" variant="outline" onClick={() => run(() => post(`/payouts/${r._id}/check`))}>Check again</Button> : null) },
          ]}
          empty={<EmptyState title="No withdrawals yet" description="Withdrawals of quiz money are listed here." />} />
      )}
      {tab === "activity" && (
        <DataTable name="quiz-money-activity" rows={data.events} fields={EVENT_FIELDS} pageSize={20}
          columns={[
            { header: "When", cell: (r) => when(r.createdAt) }, { header: "Activity", cell: (r) => <><strong>{r.type}</strong><div className="text-muted">{r.detail}</div></> },
            { header: "Amount", cell: (r) => (r.amount === null ? "—" : money(r.amount)) }, { header: "By", cell: (r) => r.by },
          ]}
          empty={<EmptyState title="No activity yet" description="Price changes, payments, refunds and withdrawals are recorded here." />} />
      )}

      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={load} />
      <Modal open={withdrawing} onClose={() => setWithdrawing(false)} title="Withdraw quiz money">
        {withdrawing && <WithdrawForm fund="quiz" accounts={funds.accounts} balance={funds.summary.balance === null ? totals.available : Math.min(totals.available, funds.summary.balance)} onDone={() => { setWithdrawing(false); setTab("withdrawals"); load(); }} />}
      </Modal>
    </div>
  );
}
