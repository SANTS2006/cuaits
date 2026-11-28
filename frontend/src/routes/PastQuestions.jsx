import { useLiveRefresh } from "../lib/live";
/** Past questions: executives upload them; active members browse and download. */
import { useCallback, useEffect, useState } from "react";
import { Download, FileImage, FileText, Trash2, Upload } from "lucide-react";
import { api, apiForm, downloadFile } from "../lib/api";
import { getRole, getUser } from "../lib/session";
import { usePrograms } from "../lib/programs";
import { findName } from "../lib/names";
import { PageLoader } from "../components/Loaders";
import { FileDrop } from "../components/FileDrop";
import { MembersOnly } from "../components/MembersOnly";
import { useConfirm } from "../components/ConfirmDialog";
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Input, PageHeader, Select, useToast } from "../components/UI";

const SEMESTERS = ["First semester", "Second semester"];
const LEVELS = ["Year 1", "Year 2", "Year 3", "Year 4"];
const EXAM_TYPES = ["Test", "Exam"];
const NOT_REGISTERED = "__new__";
const options = (list) => list.map((v) => <option key={v} value={v}>{v}</option>);
const when = (value) => new Date(value).toLocaleDateString("en-GB", { dateStyle: "medium" });

const usePapers = () => {
  const toast = useToast();
  const [papers, setPapers] = useState(null);
  const load = useCallback(() => api("/past-papers").then((x) => setPapers(x.data)).catch((err) => { toast.error(err.message); setPapers([]); }), [toast]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  return { papers, load };
};

export function AdminPastQuestions() {
  const toast = useToast();
  const confirm = useConfirm();
  const programs = usePrograms();
  const { papers, load } = usePapers();
  const [courses, setCourses] = useState([]);
  const loadCourses = useCallback(() => api("/courses").then((x) => setCourses(x.data)).catch(() => {}), []);
  useEffect(() => { loadCourses(); }, [loadCourses]);
  const blank = { program: "", semester: "", level: "", examType: "", course: "", newCourse: "", year: "" };
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  // Changing what the course list depends on clears the chosen course.
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value, ...(["program", "semester", "level", "examType"].includes(key) ? { course: "", newCourse: "" } : {}) }));
  const ready = form.program && form.semester && form.level && form.examType;
  const matching = courses.filter((c) => c.program === form.program && c.semester === form.semester && c.level === form.level && c.examType === form.examType);
  const duplicate = form.course === NOT_REGISTERED ? findName(matching.map((c) => c.course), form.newCourse) : "";
  const courseProblem = duplicate ? `“${duplicate}” already exists in the system. Choose it from the course dropdown.` : "";
  useEffect(() => { document.getElementById("pq-new")?.setCustomValidity(courseProblem); });

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = new FormData();
      const { course, newCourse, ...rest } = form;
      Object.entries({ ...rest, course: course === NOT_REGISTERED ? newCourse.trim() : course }).forEach(([k, v]) => body.append(k, v));
      if (course === NOT_REGISTERED) body.append("newCourse", "true");
      body.append("file", file);
      await apiForm("/past-papers", { body });
      toast.success("Past question uploaded");
      setFile(null);
      setForm((f) => ({ ...f, course: "", newCourse: "", year: "" }));
      load();
      loadCourses();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (row) => {
    if (!(await confirm({ title: "Delete past question?", message: `${row.course} (${row.examType}) will be permanently deleted.` }))) return;
    await api(`/past-papers/${row._id}`, { method: "DELETE" }).catch((err) => toast.error(err.message));
    load();
  };

  return (
    <div>
      <PageHeader eyebrow="LEARNING" title="Past questions" description="Upload past questions. Active members can download them." />
      <Card className="mb-3">
        <CardHeader><h3>Upload a past question</h3></CardHeader>
        {!programs.length && <p className="form-alert">Add at least one program under Programs first.</p>}
        <form onSubmit={submit} className="row g-3">
          <div className="col-md-6"><Select id="pq-program" label="Program" required value={form.program} onChange={set("program")}><option value="">Choose a program</option>{options(programs)}</Select></div>
          <div className="col-md-6"><Select id="pq-semester" label="Semester" required value={form.semester} onChange={set("semester")}><option value="">Choose a semester</option>{options(SEMESTERS)}</Select></div>
          <div className="col-md-6"><Select id="pq-level" label="Level" required value={form.level} onChange={set("level")}><option value="">Choose a level</option>{options(LEVELS)}</Select></div>
          <div className="col-md-6"><Select id="pq-type" label="Exam type" required value={form.examType} onChange={set("examType")}><option value="">Choose the exam type</option>{options(EXAM_TYPES)}</Select></div>
          <div className="col-md-6">
            <Select id="pq-course" label="Course" required disabled={!ready} value={form.course} onChange={set("course")}>
              <option value="">{ready ? "Choose a course" : "Choose the four options first"}</option>
              {options(matching.map((c) => c.course))}
              <option value={NOT_REGISTERED}>Not registered (add a new course)</option>
            </Select>
          </div>
          {form.course === NOT_REGISTERED && <div className="col-md-6"><Input id="pq-new" label="New course name" required maxLength={150} value={form.newCourse} onChange={set("newCourse")} /></div>}
          <div className="col-md-6"><Input id="pq-year" label="Academic year of the paper (optional)" maxLength={9} placeholder="For example: 2025/2026" value={form.year} onChange={set("year")} /></div>
          <div className="col-12"><FileDrop label="Document or picture" file={file} onFile={setFile} required maxMb={25} accept="image/jpeg,image/png,image/webp,.pdf,.docx,.pptx,.xlsx" errorMessage="Choose a document or picture." hint="PDF, Word, PowerPoint, Excel or a picture, up to 25 MB" /></div>
          <div className="col-12"><Button type="submit" icon={<Upload size={16} />} loading={saving}>Upload</Button></div>
        </form>
      </Card>
      {!papers ? <PageLoader /> : (
        <DataTable name="past-questions" rows={papers}
          fields={[{ label: "Course", filter: true, get: (r) => r.course }, { label: "Program", filter: true, get: (r) => r.program }, { label: "Level", filter: true, get: (r) => r.level }, { label: "Semester", filter: true, get: (r) => r.semester }, { label: "Exam type", filter: true, get: (r) => r.examType }, { label: "Year", get: (r) => r.year }, { label: "Uploaded by", get: (r) => r.uploadedBy }]}
          columns={[
            { header: "Course", cell: (r) => <><strong>{r.course}</strong><div className="text-muted">{r.originalName}</div></> },
            { header: "Program", cell: (r) => r.program },
            { header: "Level", cell: (r) => `${r.level} · ${r.semester}` },
            { header: "Type", cell: (r) => <Badge variant="primary">{r.examType}</Badge> },
            { header: "", cell: (r) => <span className="row-actions"><Button size="sm" variant="outline" icon={<Download size={15} />} onClick={() => downloadFile(`/past-papers/${r._id}/file`, r.originalName).catch((err) => toast.error(err.message))}>Download</Button><button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label="Delete"><Trash2 size={17} /></button></span> },
          ]}
          empty={<EmptyState title="No past questions yet" description="Uploads appear here." />} />
      )}
    </div>
  );
}

function PaperBrowser() {
  const toast = useToast();
  const { papers } = usePapers();
  const own = getRole() === "student" ? getUser("student")?.programme || "" : "";
  const [filters, setFilters] = useState({ program: own, level: "", semester: "", examType: "", course: "" });
  if (!papers) return <PageLoader label="Loading past questions…" />;
  const keys = [["program", "Program"], ["level", "Level"], ["semester", "Semester"], ["examType", "Exam type"], ["course", "Course"]];
  const matches = (paper, skip) => keys.every(([key]) => key === skip || !filters[key] || paper[key] === filters[key]);
  const shown = papers.filter((p) => matches(p));
  return (
    <>
      <div className="table-filters mb-3">
        {keys.map(([key, label]) => (
          <label key={key} className="table-filter"><span>{label}</span>
            <select value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}>
              <option value="">All</option>
              {options([...new Set([...papers.filter((p) => matches(p, key)).map((p) => p[key]), ...(filters[key] ? [filters[key]] : [])])].sort())}
            </select>
          </label>
        ))}
        <button type="button" className="table-clear" onClick={() => setFilters({ program: "", level: "", semester: "", examType: "", course: "" })}>Clear filters</button>
      </div>
      {!shown.length ? <EmptyState title="No past questions match" description="Try another program or clear the filters." /> : (
        <div className="paper-grid">
          {shown.map((p) => (
            <article key={p._id} className="paper-item">
              <span>{p.mimeType?.startsWith("image/") ? <FileImage size={26} /> : <FileText size={26} />}</span>
              <div>
                <h3>{p.course}</h3>
                <p>{p.program}</p>
                <p>{p.level} · {p.semester} · {p.examType}{p.year ? ` · ${p.year}` : ""}</p>
                <small>Added {when(p.createdAt)}</small>
              </div>
              <Button size="sm" icon={<Download size={15} />} onClick={() => downloadFile(`/past-papers/${p._id}/file`, p.originalName).catch((err) => toast.error(err.message))}>Download</Button>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

export function StudentPastQuestions() {
  return (
    <div>
      <PageHeader eyebrow="LEARNING" title="Past questions" description="Past tests and exams, by program, level, semester and course." />
      <MembersOnly feature="Past questions"><PaperBrowser /></MembersOnly>
    </div>
  );
}
