/** For executives: who liked, commented on and shared an article. */
import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useLiveRefresh } from "../lib/live";
import { useConfirm } from "./ConfirmDialog";
import { PageLoader } from "./Loaders";
import { Badge, DataTable, EmptyState, Modal, useToast } from "./UI";

const when = (value) => new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
const METHODS = { copy: "Copied the link", whatsapp: "WhatsApp", facebook: "Facebook", x: "X", email: "Email", device: "Phone share menu" };
const nameOf = (r) => r.name || "Visitor (not signed in)";
const kindOf = (r) => ({ admin: "Executive", student: "Student" }[r.userType] || "Visitor");

const PEOPLE = [
  { header: "Name", label: "Name", get: nameOf },
  { header: "Account", label: "Account", get: kindOf, filter: true },
  { header: "Email", label: "Email", get: (r) => r.email },
  { header: "Student ID", label: "Student ID", get: (r) => r.studentId },
];
const DATE = { header: "When", label: "When", get: (r) => when(r.at), raw: (r) => r.at, filter: "date" };
const EXTRA = {
  likes: [],
  comments: [
    { header: "Comment", label: "Comment", get: (r) => r.text },
    { header: "Reply to", label: "Reply to", get: (r) => r.replyTo },
    { header: "Status", label: "Status", get: (r) => (r.deleted ? `Removed by ${r.deletedBy}` : "Visible"), filter: true },
  ],
  shares: [{ header: "Shared by", label: "Shared by", get: (r) => METHODS[r.method] || r.method, filter: true }],
};
const TABS = [["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"]];

export function ArticlePeople({ articleId, onClose, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("likes");
  const load = useCallback(() => api(`/blogs/${articleId}/engagement/people`).then((x) => setData(x.data)).catch((error) => { toast.error(error.message); onClose(); }), [articleId, onClose, toast]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);

  const remove = async (row) => {
    if (!(await confirm({ title: "Remove this comment?", message: `Readers will no longer see the comment by ${row.name}. It stays in this list.`, confirmLabel: "Remove" }))) return;
    try {
      await api(`/blogs/${articleId}/comments/${row.id}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (error) { toast.error(error.message); }
  };

  const fields = [...PEOPLE, ...EXTRA[tab], DATE];
  // On screen each person's details share one column, so the table fits; downloads keep them separate.
  const columns = [{ header: "Person", cell: (r) => (
    <span className="engagement-person">
      <strong>{nameOf(r)}</strong>
      <Badge variant="default">{kindOf(r)}</Badge>
      {r.email && <small>{[r.email, r.studentId].filter(Boolean).join(" · ")}</small>}
    </span>
  ) }];
  if (tab === "comments") {
    columns.push({ header: "Comment", cell: (r) => (
      <span className="engagement-comment">
        {r.replyTo && <small>Replying to {r.replyTo}</small>}
        <span>{r.text}</span>
        {r.deleted && <small>Removed by {r.deletedBy}</small>}
      </span>
    ) });
  }
  if (tab === "shares") columns.push({ header: "Shared by", cell: (r) => METHODS[r.method] || r.method });
  columns.push({ header: "When", cell: (r) => when(r.at) });
  if (tab === "comments") {
    columns.push({ header: "", cell: (r) => (r.deleted ? null : <button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label={`Remove the comment by ${r.name}`}><Trash2 size={16} /></button>) });
  }

  return (
    <Modal open onClose={onClose} title={data ? `Engagement: ${data.title}` : "Engagement"} size="xl">
      {!data ? <PageLoader label="Loading…" /> : (
        <>
          <div className="d-flex flex-wrap gap-2 mb-3" role="tablist">
            {TABS.map(([key, name]) => <button type="button" role="tab" aria-selected={tab === key} key={key} className={`chip ${tab === key ? "is-active" : ""}`} onClick={() => setTab(key)}>{name} ({data[key].length})</button>)}
          </div>
          <DataTable key={tab} name={`article-${tab}`} title={`${data.title}: ${tab}`} rows={data[tab]} columns={columns}
            fields={fields}
            empty={<EmptyState title={`No ${tab} yet`} description="They appear here as readers respond." />} />
        </>
      )}
    </Modal>
  );
}
