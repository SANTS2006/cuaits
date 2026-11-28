import { useLiveRefresh } from "../lib/live";
/** Every donation, who gave it, refunds, withdrawals and a running account of donation funds. */
import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, Eye, EyeOff, HandCoins, Heart, RefreshCw, Undo2, Wallet } from "lucide-react";
import { api, mediaUrl, post } from "../lib/api";
import { PageLoader } from "../components/Loaders";
import { RefundDialog } from "../components/RefundDialog";
import { Badge, Button, DataTable, EmptyState, Modal, PageHeader, useToast } from "../components/UI";
import { WithdrawForm } from "./AdminPayments";

const money = (value) => `SLE ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const when = (value) => (value ? new Date(value).toLocaleString() : "—");
const FREQUENCY = { once: "One time", monthly: "Every month", yearly: "Every year" };
const TONE = { paid: "success", completed: "success", successful: "success", pending: "pending", processing: "pending", sending: "pending", unconfirmed: "in-review", failed: "open" };
const Status = ({ value }) => <Badge variant={TONE[value] || "default"}>{value}</Badge>;
const date = (label, key) => ({ label, filter: "date", raw: (r) => r[key], get: (r) => (r[key] ? new Date(r[key]).toLocaleString() : "") });

const DONATION_FIELDS = [
  { label: "Receipt", get: (r) => r.receipt }, { label: "Name", get: (r) => r.customerName }, { label: "Email", get: (r) => r.customerEmail }, { label: "Phone", get: (r) => r.customerPhone },
  { label: "Amount (SLE)", get: (r) => r.amount }, { label: "How often", filter: true, get: (r) => FREQUENCY[r.frequency] }, { label: "Status", filter: true, get: (r) => r.status },
  { label: "Picture", filter: true, get: (r) => (r.photo ? (r.hidden ? "Hidden" : "Shown") : "None") }, { label: "Monime reference", get: (r) => r.transactionRef }, date("Created", "createdAt"), date("Paid", "paidAt"),
];
const LEDGER_FIELDS = [date("Date", "date"), { label: "Entry", filter: true, get: (r) => r.type }, { label: "Detail", get: (r) => r.detail }, { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Status", filter: true, get: (r) => r.status }, { label: "Balance (SLE)", get: (r) => r.balance }];

export default function AdminDonations() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [funds, setFunds] = useState(null);
  const [tab, setTab] = useState("donations");
  const [selected, setSelected] = useState(null);
  const [refunding, setRefunding] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => Promise.all([api("/donations"), api("/payments")])
    .then(([d, p]) => { setData(d); setFunds(p); })
    .catch((err) => { toast.error(err.message); setData((x) => x || { data: [], ledger: [], withdrawals: [], totals: {} }); }), [toast]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  if (!data) return <PageLoader label="Loading donations…" />;
  const { totals } = data;

  const run = async (action) => { setBusy(true); try { await action(); await load(); } catch (err) { toast.error(err.message); } finally { setBusy(false); } };
  const toggle = (patch) => run(async () => { await api(`/donations/${selected._id}`, { method: "PATCH", body: JSON.stringify(patch) }); setSelected((s) => ({ ...s, ...patch })); });
  const details = selected ? [
    ["Name", selected.customerName], ["Email", selected.customerEmail], ["Phone", selected.customerPhone], ["Amount", money(selected.amount)], ["How often", FREQUENCY[selected.frequency]],
    ["Status", selected.status], ["Receipt", selected.receipt], ["Monime reference", selected.transactionRef], ["Checkout session", selected.checkoutSessionId],
    ["Started", when(selected.createdAt)], ["Paid", selected.paidAt && when(selected.paidAt)], ["Refunded", selected.refundedAt && when(selected.refundedAt)],
    ["Refund note", selected.refundNote], ["Refund progress", selected.refundStatus], ["Reminders sent", selected.remindersSent], ["Reminders", selected.frequency === "once" ? "" : selected.recurringStopped ? "Stopped" : "On"],
  ] : [];

  return (
    <div>
      <PageHeader eyebrow="FINANCE" title="Donations" description="Donors, donations, refunds and withdrawals of donation funds."
        action={(
          <div className="d-flex gap-2 flex-wrap">
            <Button variant="outline" icon={<RefreshCw size={16} />} loading={busy} onClick={() => run(() => post("/payments/sync"))}>Check with Monime</Button>
            {data.canManage && <Button icon={<ArrowDownToLine size={16} />} disabled={!funds?.accounts?.length || !funds?.monimeReady || !(totals.available > 0)} onClick={() => setWithdrawing(true)}>Withdraw donations</Button>}
          </div>
        )} />
      {data.canManage && !funds?.accounts?.length && <p className="text-muted">To withdraw, first add a mobile money number under Payments and funds.</p>}
      <div className="fund-tiles">
        {[[Heart, "Received", totals.received], [Undo2, "Refunded", totals.refunded], [HandCoins, "Withdrawn", totals.withdrawn], [Wallet, "Available donations", totals.available]].map(([Icon, label, value]) => (
          <div key={label}><span><Icon size={20} aria-hidden="true" /></span><small>{label}</small><strong>{money(value)}</strong></div>
        ))}
      </div>
      <div className="chip-row mb-3">
        {[["donations", `Donations (${data.data.length})`], ["ledger", "Account statement"], ["withdrawals", `Withdrawals (${data.withdrawals.length})`]].map(([id, label]) => <button type="button" key={id} className={`chip ${tab === id ? "is-active" : ""}`} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {tab === "donations" && (
        <DataTable name="donations" rows={data.data} fields={DONATION_FIELDS} onRowClick={setSelected}
          columns={[
            { header: "Donor", cell: (r) => <><strong>{r.customerName}</strong><div className="text-muted">{r.customerEmail}</div></> },
            { header: "Amount", cell: (r) => <strong>{money(r.amount)}</strong> },
            { header: "How often", cell: (r) => FREQUENCY[r.frequency] },
            { header: "Status", cell: (r) => <Status value={r.status} /> },
            { header: "Date", cell: (r) => when(r.paidAt || r.createdAt) },
            { header: "", cell: (r) => <Button size="sm" variant="outline" onClick={() => setSelected(r)}>Details</Button> },
          ]}
          empty={<EmptyState title="No donations yet" description="Donations appear here as soon as a checkout starts." />} />
      )}
      {tab === "ledger" && (
        <DataTable name="donation-statement" rows={data.ledger} fields={LEDGER_FIELDS} pageSize={20}
          columns={[
            { header: "Date", cell: (r) => when(r.date) }, { header: "Entry", cell: (r) => <><strong>{r.type}</strong><div className="text-muted">{r.detail}</div></> },
            { header: "Amount", cell: (r) => money(r.amount) }, { header: "Status", cell: (r) => <Status value={r.status} /> }, { header: "Balance", cell: (r) => <strong>{money(r.balance)}</strong> },
          ]}
          empty={<EmptyState title="Nothing recorded yet" description="Every donation, refund and withdrawal is listed here." />} />
      )}
      {tab === "withdrawals" && (
        <DataTable name="donation-withdrawals" rows={data.withdrawals}
          fields={[date("Requested", "createdAt"), { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Account name", get: (r) => r.accountName }, { label: "Phone", get: (r) => r.phone }, { label: "Status", filter: true, get: (r) => r.status }, { label: "Requested by", filter: true, get: (r) => r.requestedBy }, { label: "Monime ID", get: (r) => r.monimeId }, { label: "Reason", get: (r) => r.failureReason }]}
          columns={[
            { header: "Requested", cell: (r) => <>{when(r.createdAt)}<div className="text-muted">{r.requestedBy}</div></> }, { header: "Amount", cell: (r) => money(r.amount) },
            { header: "Sent to", cell: (r) => <>{r.accountName}<div className="text-muted">{r.phone}</div></> }, { header: "Status", cell: (r) => <><Status value={r.status} />{r.failureReason && <div className="text-muted">{r.failureReason}</div>}</> },
            { header: "", cell: (r) => (data.canManage && !["completed", "failed"].includes(r.status) ? <Button size="sm" variant="outline" onClick={() => run(() => post(`/payouts/${r._id}/check`))}>Check again</Button> : null) },
          ]}
          empty={<EmptyState title="No withdrawals yet" description="Withdrawals of donation funds are listed here." />} />
      )}
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Donation details" size="lg">
        {selected && (
          <div className="student-details">
            {selected.photo && <img className="donor-detail-photo" src={mediaUrl(selected.photo)} alt={selected.customerName} />}
            <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value ? "" : "is-empty"}>{value || "—"}</dd></div>)}</dl>
            <div className="d-flex gap-2 flex-wrap">
              {selected.photo && <Button variant="outline" icon={selected.hidden ? <Eye size={16} /> : <EyeOff size={16} />} loading={busy} onClick={() => toggle({ hidden: !selected.hidden })}>{selected.hidden ? "Show on website" : "Hide from website"}</Button>}
              {selected.frequency !== "once" && !selected.recurringStopped && <Button variant="outline" onClick={() => toggle({ recurringStopped: true })}>Stop reminders</Button>}
              {selected.status === "paid" && data.canManage && <Button variant="danger" icon={<Undo2 size={16} />} onClick={() => { setRefunding({ source: "donation", id: selected._id, amount: selected.amount, name: selected.customerName, phone: selected.customerPhone }); setSelected(null); }}>Refund</Button>}
            </div>
          </div>
        )}
      </Modal>
      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={load} />
      <Modal open={withdrawing} onClose={() => setWithdrawing(false)} title="Withdraw donation funds">
        {withdrawing && <WithdrawForm fund="donations" accounts={funds.accounts} balance={funds.summary.balance === null ? totals.available : Math.min(totals.available, funds.summary.balance)} onDone={() => { setWithdrawing(false); setTab("withdrawals"); load(); }} />}
      </Modal>
    </div>
  );
}
