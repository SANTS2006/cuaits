import { useConfirm } from "./ConfirmDialog";
/** Executives upload a picture of the form or ID card and drag each detail into place. */
import { useRef, useState } from "react";
import { FaEye, FaFileUpload, FaPlus, FaSave, FaTrash } from "../lib/icons";
import { api, apiForm, mediaUrl } from "../lib/api";
import { SAMPLE_STUDENT, hasTemplate, placeableFields, sheetValues } from "../lib/sheet";
import { PlacementContent, TemplateSheet, boxStyle } from "./TemplateSheet";
import { MemberIdCard } from "./MemberIdCard";
import { CuaitsPaperForm, formFromStudent } from "../routes/Membership";
import { Button, Card, CardHeader, Modal, useToast } from "./UI";

const EMPTY = { pages: [], placements: [] };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value) => Math.round(value * 100) / 100;
const SAMPLE_PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="360"><rect width="300" height="360" fill="#cbd5e1"/><circle cx="150" cy="135" r="70" fill="#64748b"/><rect x="55" y="225" width="190" height="135" rx="70" fill="#64748b"/></svg>')}`;

const imageSize = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => { resolve({ width: image.naturalWidth, height: image.naturalHeight }); URL.revokeObjectURL(url); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable picture.")); };
  image.src = url;
});

export default function TemplateDesigner({ formKey, definition, onSaved }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [template, setTemplate] = useState(() => ({ ...EMPTY, ...definition.template }));
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState("");
  const [fieldId, setFieldId] = useState("");
  const [busy, setBusy] = useState("");
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const pageRef = useRef(null);
  const fields = placeableFields(definition, formKey);
  const sample = sheetValues(SAMPLE_STUDENT, definition, { photo: SAMPLE_PHOTO });
  const noun = formKey === "idCard" ? "ID card" : formKey === "nomination" ? "nomination form" : "registration form";
  const current = template.pages[page];
  const active = template.placements.find((p) => p.id === selected);
  const activeField = fields.find((f) => f.id === active?.field);

  const change = (next) => { setTemplate(next); setDirty(true); };
  const patch = (id, values) => {
    setTemplate((t) => ({ ...t, placements: t.placements.map((p) => (p.id === id ? { ...p, ...values } : p)) }));
    setDirty(true);
  };

  const upload = (replaceIndex) => async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { toast.error("Upload a JPG, PNG or WebP picture. For a PDF, save each page as a picture first."); return; }
    if (file.size > 8 * 1024 * 1024) { toast.error("The picture must be 8 MB or smaller."); return; }
    setBusy("upload");
    try {
      const size = await imageSize(file);
      const body = new FormData();
      body.append("image", file);
      const { path } = await apiForm(`/forms/${formKey}/template-image`, { body });
      const entry = { image: path, ...size };
      const pages = replaceIndex === undefined ? [...template.pages, entry] : template.pages.map((p, i) => (i === replaceIndex ? entry : p));
      change({ ...template, pages });
      if (replaceIndex === undefined) setPage(pages.length - 1);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };

  const removePage = async () => {
    if (!(await confirm({ title: "Remove this page?", message: "The page and the details placed on it will be removed from the design.", confirmLabel: "Remove" }))) return;
    change({
      pages: template.pages.filter((_, i) => i !== page),
      placements: template.placements.filter((p) => p.page !== page).map((p) => (p.page > page ? { ...p, page: p.page - 1 } : p)),
    });
    setPage(0);
    setSelected("");
  };

  const add = () => {
    const field = fields.find((f) => f.id === fieldId);
    if (!field) { toast.error("Choose a detail to place first."); return; }
    const picture = field.id === "photo" || field.id === "qr";
    const item = {
      id: `p${Date.now().toString(36)}`, field: field.id, page, x: 35, y: 5 + ((template.placements.filter((p) => p.page === page).length * 9) % 75), w: picture ? 22 : 30,
      h: field.id === "photo" ? 18 : field.id === "qr" ? 14 : 4, size: formKey === "idCard" ? 4 : 1.8,
      color: "#111111", bold: false, align: "left", match: "",
    };
    change({ ...template, placements: [...template.placements, item] });
    setSelected(item.id);
  };

  /** Drag moves a box; dragging its corner handle resizes it. Positions are percentages of the page. */
  const drag = (item, resize) => (event) => {
    event.preventDefault();
    event.stopPropagation();
    setSelected(item.id);
    const bounds = pageRef.current.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    const move = (e) => {
      const dx = ((e.clientX - start.x) / bounds.width) * 100;
      const dy = ((e.clientY - start.y) / bounds.height) * 100;
      patch(item.id, resize
        ? { w: round(clamp(item.w + dx, 2, 100 - item.x)), h: round(clamp(item.h + dy, 1, 100 - item.y)) }
        : { x: round(clamp(item.x + dx, 0, 100 - item.w)), y: round(clamp(item.y + dy, 0, 100 - item.h)) });
    };
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  const nudge = (item) => (event) => {
    const step = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] }[event.key];
    if (!step) return;
    event.preventDefault();
    patch(item.id, { x: round(clamp(item.x + step[0], 0, 100 - item.w)), y: round(clamp(item.y + step[1], 0, 100 - item.h)) });
  };

  const save = async () => {
    setBusy("save");
    try {
      const result = await api(`/forms/${formKey}/template`, { method: "PUT", body: JSON.stringify({ pages: template.pages, placements: template.placements }) });
      setDirty(false);
      onSaved(result.data);
      toast.success(template.pages.length ? `Students now see your ${noun} picture` : `Using the built-in ${noun} design`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };

  const uploaded = hasTemplate({ template });
  const picker = (label, replaceIndex, variant = "outline") => (
    <label className={`ui-btn ui-btn-${variant} ui-btn-sm file-button`}>
      <FaFileUpload /> <span>{busy === "upload" ? "Uploading…" : label}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload(replaceIndex)} disabled={Boolean(busy)} hidden />
    </label>
  );

  return (
    <Card className="mb-3">
      <CardHeader><h3>Picture of your {noun}</h3></CardHeader>
      <p className="text-muted">
        Upload a clear picture of your {noun}{formKey === "idCard" ? " (add the front first, then the back)" : " (one picture for each page)"}.
        Choose a detail, add it, then drag it to where it should print. Drag the corner to resize. Select &quot;Save design&quot; when you finish.
      </p>
      <div className="designer-toolbar">
        {template.pages.map((p, i) => (
          <Button key={p.image} size="sm" variant={i === page ? "primary" : "ghost"} onClick={() => { setPage(i); setSelected(""); }}>Page {i + 1}</Button>
        ))}
        {template.pages.length < 4 && picker(uploaded ? "Add page" : "Upload picture", undefined, uploaded ? "outline" : "primary")}
        {current && picker("Replace picture", page)}
        {current && <Button size="sm" variant="ghost" icon={<FaTrash />} onClick={removePage}>Remove page</Button>}
        <Button size="sm" variant="outline" icon={<FaEye />} onClick={() => setPreview(true)}>Preview</Button>
        <Button size="sm" icon={<FaSave />} loading={busy === "save"} disabled={!dirty} onClick={save}>Save design</Button>
      </div>
      {current && (
        <div className="designer">
          <div className="designer-canvas">
            <div ref={pageRef} className={`sheet-page sheet-design sheet-${formKey}`} onPointerDown={() => setSelected("")}>
              <img className="sheet-background" src={mediaUrl(current.image)} alt="" draggable={false} />
              {template.placements.filter((p) => p.page === page).map((item) => (
                <div key={item.id} role="button" tabIndex={0} className={`sheet-box ${selected === item.id ? "is-selected" : ""}`} style={boxStyle(item)}
                  title={fields.find((f) => f.id === item.field)?.label || item.field} onPointerDown={drag(item, false)} onKeyDown={nudge(item)} onFocus={() => setSelected(item.id)}>
                  <PlacementContent item={item} values={item.match ? { ...sample, [item.field]: item.match } : sample} />
                  <i className="sheet-handle" onPointerDown={drag(item, true)} />
                </div>
              ))}
            </div>
          </div>
          <aside className="designer-panel">
            <label className="ui-field-label" htmlFor="designer-field">Detail to place</label>
            <select id="designer-field" className="ui-select" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
              <option value="">Choose a detail</option>
              {fields.map((f) => <option key={f.id} value={f.id}>{f.label}{template.placements.some((p) => p.field === f.id) ? " ✓" : ""}</option>)}
            </select>
            <Button size="sm" icon={<FaPlus />} onClick={add}>Add to page {page + 1}</Button>
            {active && (
              <div className="designer-props">
                <strong>{activeField?.label || active.field}</strong>
                {!["photo", "qr"].includes(active.field) && (
                  <>
                    <label>Text size
                      <input type="range" min="0.8" max="12" step="0.1" value={active.size} onChange={(e) => patch(active.id, { size: Number(e.target.value) })} />
                    </label>
                    <label>Alignment
                      <select className="ui-select" value={active.align} onChange={(e) => patch(active.id, { align: e.target.value })}>
                        <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
                      </select>
                    </label>
                    <label>Text colour<input type="color" value={active.color} onChange={(e) => patch(active.id, { color: e.target.value })} /></label>
                    <label className="designer-check"><input type="checkbox" checked={active.bold} onChange={(e) => patch(active.id, { bold: e.target.checked })} /> Bold</label>
                    {activeField?.options?.length > 0 && (
                      <label>For tick boxes: print ✓ only when the answer is
                        <select className="ui-select" value={active.match} onChange={(e) => patch(active.id, { match: e.target.value })}>
                          <option value="">(print the answer as text)</option>
                          {activeField.options.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </label>
                    )}
                  </>
                )}
                <Button size="sm" variant="ghost" icon={<FaTrash />} onClick={() => { change({ ...template, placements: template.placements.filter((p) => p.id !== active.id) }); setSelected(""); }}>Remove detail</Button>
              </div>
            )}
          </aside>
        </div>
      )}
      <Modal open={preview} title={`Preview: ${noun} (sample details)`} onClose={() => setPreview(false)} size="xl">
        {uploaded
          ? <TemplateSheet template={template} values={sample} kind={formKey} />
          : formKey === "idCard"
            ? <MemberIdCard student={SAMPLE_STUDENT} definition={{ ...definition, template: undefined }} />
            : <CuaitsPaperForm fields={definition.fields} form={formFromStudent(SAMPLE_STUDENT)} set={() => () => {}} toggleInterest={() => {}} photoUrl="" studentPhoto={SAMPLE_PHOTO} onSubmit={(e) => e.preventDefault()} studentLocked official={{ ...SAMPLE_STUDENT.officialUse, memberNumber: SAMPLE_STUDENT.memberNumber }} showActions={false} />}
      </Modal>
    </Card>
  );
}
