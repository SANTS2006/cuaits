import { useLiveRefresh } from "../lib/live";
import { DEPARTMENT } from "../lib/constants";
import { useConfirm } from "../components/ConfirmDialog";
/** Executives keep the list of study programs that students choose from. */
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { FaEdit, FaGraduationCap, FaPlus, FaTrash } from "../lib/icons";
import { PageLoader } from "../components/Loaders";
import { Badge, Button, DataTable, EmptyState, Input, Modal, PageHeader, Select, useToast } from "../components/UI";

const blank = { name: "", code: "", department: DEPARTMENT, active: true };

export default function AdminPrograms() {
  const confirm = useConfirm();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => api("/programs").then((x) => setItems(x.data)).catch((err) => { toast.error(err.message); setItems([]); }), [toast]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { _id, name, code, department, active } = form;
      await api(_id ? `/programs/${_id}` : "/programs", { method: _id ? "PUT" : "POST", body: JSON.stringify({ name, code: code || "", department: department || "", active }) });
      toast.success(_id ? "Program updated" : "Program added");
      setForm(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (row) => {
    if (!(await confirm({ title: "Delete program?", message: `"${row.name}" will be deleted. Students who already chose it keep it on their records.` }))) return;
    try { await api(`/programs/${row._id}`, { method: "DELETE" }); load(); }
    catch (err) { toast.error(err.message); }
  };
  const status = (r) => (r.active ? "Active" : "Hidden");

  return (
    <div>
      <PageHeader eyebrow="STUDENTS" title="Programs" description="Students choose from the active programs when they register."
        action={<Button icon={<FaPlus />} onClick={() => setForm(blank)}>Add program</Button>} />
      {!items ? <PageLoader label="Loading programs…" /> : (
        <DataTable
          name="programs"
          rows={items}
          fields={[
            { label: "Program", get: (r) => r.name }, { label: "Code", get: (r) => r.code },
            { label: "Department", filter: true, get: (r) => r.department || DEPARTMENT }, { label: "Status", filter: true, get: status },
          ]}
          columns={[
            { header: "Program", cell: (r) => <strong>{r.name}</strong> },
            { header: "Code", cell: (r) => r.code || "—" },
            { header: "Department", cell: (r) => r.department || DEPARTMENT },
            { header: "Status", cell: (r) => <Badge variant={r.active ? "success" : "default"}>{status(r)}</Badge> },
            { header: "", cell: (r) => <span className="row-actions"><Button size="sm" variant="outline" icon={<FaEdit />} onClick={() => setForm({ ...blank, ...r })}>Edit</Button><button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label={`Delete ${r.name}`}><FaTrash /></button></span> },
          ]}
          empty={<EmptyState icon={<FaGraduationCap />} title="No programs yet" description="Add the programs your students study." />}
        />
      )}
      <Modal open={Boolean(form)} onClose={() => !saving && setForm(null)} title={form?._id ? "Edit program" : "Add program"}>
        {form && (
          <form onSubmit={save} className="stack-form">
            <Input id="pg-name" label="Program name" required maxLength={150} value={form.name} onChange={set("name")} placeholder="For example: BSc Information Technology" />
            <Input id="pg-code" label="Code (optional)" maxLength={30} value={form.code} onChange={set("code")} />
            <Input id="pg-department" label="Department (optional)" maxLength={120} value={form.department} onChange={set("department")} />
            <Select id="pg-active" label="Status" value={form.active ? "yes" : "no"} onChange={(e) => setForm((f) => ({ ...f, active: e.target.value === "yes" }))}>
              <option value="yes">Active: students can choose it</option>
              <option value="no">Hidden from students</option>
            </Select>
            <div><Button type="submit" loading={saving}>{form._id ? "Save changes" : "Add program"}</Button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
