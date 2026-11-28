/** A visual editor: add blocks anywhere, move them up or down, and fill in each one. No code needed. */
import { useId, useState } from "react";
import {
  AlignLeft, ArrowDown, ArrowUp, BarChart3, ChevronDownSquare, Columns2, Copy, GalleryHorizontal, Heading, Image, Images, LayoutGrid, Link2, List, Megaphone, Plus, Quote, Trash2, Upload, Video, X,
} from "lucide-react";
import { apiForm, mediaUrl } from "../lib/api";
import { useConfirm } from "./ConfirmDialog";
import { Button, useToast } from "./UI";

const TYPES = [
  ["heading", "Heading", Heading], ["paragraph", "Text", AlignLeft], ["image", "Picture", Image], ["gallery", "Picture gallery", Images],
  ["video", "Video", Video], ["link", "Link or button", Link2], ["list", "Bullet list", List], ["quote", "Quote", Quote],
  ["cards", "Cards", LayoutGrid], ["accordion", "Accordion", ChevronDownSquare], ["carousel", "Carousel", GalleryHorizontal],
  ["split", "Picture and text", Columns2], ["banner", "Banner", Megaphone], ["stats", "Numbers", BarChart3],
];
const NAMES = Object.fromEntries(TYPES.map(([id, name]) => [id, name]));
const ITEMS = {
  gallery: [["image", "Picture", "media"], ["caption", "Caption"]],
  cards: [["image", "Picture (optional)", "media"], ["title", "Card title"], ["text", "Card text", "area"], ["linkLabel", "Button text (optional)"], ["linkUrl", "Button link (optional)"]],
  accordion: [["title", "Question or heading"], ["text", "Answer or details", "area"]],
  carousel: [["image", "Slide picture", "media"], ["title", "Slide title (optional)"], ["text", "Slide text (optional)", "area"]],
  stats: [["value", "Number, such as 120+"], ["label", "What it counts"]],
};

export const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blankItem = () => ({ title: "", text: "", image: "", caption: "", linkLabel: "", linkUrl: "", value: "", label: "" });
const blankBlock = (type) => ({
  id: newId(), type, title: "", text: "", author: "", caption: "", image: "", url: "", buttonLabel: "", buttonUrl: "",
  layout: type === "split" ? "left" : "full", columns: 3, level: 2, autoplay: true, items: ITEMS[type] ? [blankItem()] : [],
});

export function MediaInput({ label, value, onChange, video = false }) {
  const toast = useToast();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 40 * 1048576) { toast.error("The file must be 40 MB or smaller. For a longer video, paste a YouTube link."); return; }
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      onChange((await apiForm("/content-media", { body })).path);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  const isVideo = /\.(mp4|webm)$/i.test(value || "");
  return (
    <div className="media-input">
      <span className="ui-field-label">{label}</span>
      <div className="media-input-row">
        {value && !/youtu/.test(value) && (isVideo ? <video src={mediaUrl(value)} muted /> : <img src={mediaUrl(value)} alt="" />)}
        <label className="ui-btn ui-btn-outline ui-btn-sm" htmlFor={id}><Upload size={15} /> <span>{busy ? "Uploading…" : value ? "Replace" : "Upload"}</span></label>
        <input id={id} type="file" className="file-drop-input" accept={video ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp,image/gif"} onChange={upload} disabled={busy} />
        {value && <button type="button" className="icon-btn danger" onClick={() => onChange("")} aria-label={`Remove ${label}`}><X size={16} /></button>}
      </div>
    </div>
  );
}

const Field = ({ label, value, onChange, area, placeholder }) => {
  const id = useId();
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={id}>{label}</label>
      {area ? <textarea id={id} className="ui-textarea" rows={4} value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        : <input id={id} className="ui-input" value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
};

const Choice = ({ label, value, onChange, options }) => (
  <label className="ui-field"><span className="ui-field-label">{label}</span>
    <select className="ui-select" value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
  </label>
);

function Fields({ block, set }) {
  const field = (key, label, extra = {}) => <Field label={label} value={block[key]} onChange={(v) => set({ [key]: v })} {...extra} />;
  const button = <div className="editor-pair">{field("buttonLabel", "Button text (optional)")}{field("buttonUrl", "Button link", { placeholder: "https://… or /donate" })}</div>;
  const linkHint = "To add a link inside text, write [the words](https://the-link.com).";
  switch (block.type) {
    case "heading": return <>{field("title", "Heading")}<Choice label="Size" value={block.level} onChange={(v) => set({ level: Number(v) })} options={[[2, "Large"], [3, "Smaller"]]} /></>;
    case "paragraph": return <>{field("text", "Text (leave an empty line between paragraphs)", { area: true })}<small className="ui-field-hint">{linkHint}</small></>;
    case "list": return <>{field("title", "List title (optional)")}{field("text", "One point on each line", { area: true })}</>;
    case "quote": return <>{field("text", "Quote", { area: true })}{field("author", "Who said it (optional)")}</>;
    case "image": return <><MediaInput label="Picture" value={block.image} onChange={(image) => set({ image })} />{field("caption", "Caption (optional)")}<Choice label="Position" value={block.layout} onChange={(layout) => set({ layout })} options={[["full", "Full width"], ["center", "Centred, medium"], ["left", "Left, with text around it"], ["right", "Right, with text around it"]]} /></>;
    case "video": return <>{field("url", "YouTube link (or upload a video below)", { placeholder: "https://www.youtube.com/watch?v=…" })}<MediaInput video label="Upload a video (MP4 or WebM)" value={/^\/uploads/.test(block.url) ? block.url : ""} onChange={(url) => set({ url })} />{field("caption", "Caption (optional)")}</>;
    case "link": return <>{field("buttonLabel", "Link text")}{field("url", "Link address", { placeholder: "https://…" })}<Choice label="Style" value={block.layout} onChange={(layout) => set({ layout })} options={[["full", "Text link"], ["center", "Button"]]} /></>;
    case "banner": return <>{field("title", "Banner title")}{field("text", "Banner text", { area: true })}<MediaInput label="Background picture (optional)" value={block.image} onChange={(image) => set({ image })} />{button}</>;
    case "split": return <>{field("title", "Title")}{field("text", "Text", { area: true })}<MediaInput label="Picture" value={block.image} onChange={(image) => set({ image })} /><Choice label="Picture side" value={block.layout} onChange={(layout) => set({ layout })} options={[["left", "Picture on the left"], ["right", "Picture on the right"]]} />{button}</>;
    default: return (
      <>
        {field("title", "Section title (optional)")}
        {block.type === "cards" && <Choice label="Cards in a row" value={block.columns} onChange={(v) => set({ columns: Number(v) })} options={[[2, "2"], [3, "3"], [4, "4"]]} />}
        {block.type === "carousel" && <label className="switch-row"><input type="checkbox" checked={block.autoplay} onChange={(e) => set({ autoplay: e.target.checked })} /> Move to the next slide automatically</label>}
        {block.items.map((item, index) => {
          const change = (patch) => set({ items: block.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) });
          return (
            <fieldset key={index} className="editor-item">
              <legend>Item {index + 1}</legend>
              {ITEMS[block.type].map(([key, label, kind]) => (kind === "media"
                ? <MediaInput key={key} label={label} value={item[key]} onChange={(v) => change({ [key]: v })} />
                : <Field key={key} label={label} area={kind === "area"} value={item[key]} onChange={(v) => change({ [key]: v })} />))}
              <button type="button" className="editor-link-button" onClick={() => set({ items: block.items.filter((_, i) => i !== index) })}><Trash2 size={14} /> Remove item</button>
            </fieldset>
          );
        })}
        <Button variant="outline" size="sm" icon={<Plus size={15} />} onClick={() => set({ items: [...block.items, blankItem()] })}>Add item</Button>
      </>
    );
  }
}

function Inserter({ onAdd, first }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="editor-inserter">
      <button type="button" className="editor-add" aria-expanded={open} onClick={() => setOpen((v) => !v)}><Plus size={15} /> {first ? "Add content" : "Insert here"}</button>
      {open && (
        <div className="editor-types">
          {TYPES.map(([type, name, Icon]) => <button type="button" key={type} onClick={() => { onAdd(blankBlock(type)); setOpen(false); }}><Icon size={20} aria-hidden="true" /><span>{name}</span></button>)}
        </div>
      )}
    </div>
  );
}

export function BlockEditor({ blocks, onChange }) {
  const confirm = useConfirm();
  const insert = (at, block) => onChange([...blocks.slice(0, at), block, ...blocks.slice(at)]);
  const move = (from, to) => { const next = [...blocks]; const [item] = next.splice(from, 1); next.splice(to, 0, item); onChange(next); };
  const remove = async (block) => {
    if (!(await confirm({ title: "Delete this block?", message: `The ${NAMES[block.type].toLowerCase()} block will be removed.` }))) return;
    onChange(blocks.filter((b) => b.id !== block.id));
  };
  return (
    <div className="block-editor">
      <Inserter first={!blocks.length} onAdd={(b) => insert(0, b)} />
      {blocks.map((block, index) => (
        <div key={block.id}>
          <section className="editor-block">
            <div className="editor-head">
              <strong>{index + 1}. {NAMES[block.type]}</strong>
              <span>
                <button type="button" className="icon-btn" disabled={!index} onClick={() => move(index, index - 1)} aria-label="Move up"><ArrowUp size={16} /></button>
                <button type="button" className="icon-btn" disabled={index === blocks.length - 1} onClick={() => move(index, index + 1)} aria-label="Move down"><ArrowDown size={16} /></button>
                <button type="button" className="icon-btn" onClick={() => insert(index + 1, { ...structuredClone(block), id: newId() })} aria-label="Duplicate"><Copy size={16} /></button>
                <button type="button" className="icon-btn danger" onClick={() => remove(block)} aria-label="Delete block"><Trash2 size={16} /></button>
              </span>
            </div>
            <div className="editor-fields"><Fields block={block} set={(patch) => onChange(blocks.map((b) => (b.id === block.id ? { ...b, ...patch } : b)))} /></div>
          </section>
          <Inserter onAdd={(b) => insert(index + 1, b)} />
        </div>
      ))}
    </div>
  );
}
