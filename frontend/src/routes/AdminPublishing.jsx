import { useLiveRefresh } from "../lib/live";
/** Blog articles and the website page builder. */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, ExternalLink, Eye, Heart, MessageCircle, Plus, Share2, Save, Send, SquarePen, Trash2, Users } from "lucide-react";
import { ArticlePeople } from "../components/ArticlePeople";
import { api, mediaUrl } from "../lib/api";
import { BlockEditor, MediaInput, newId } from "../components/BlockEditor";
import { BlockList } from "../components/Blocks";
import { SectionList, refreshPageContent } from "../components/PageSections";
import { PageLoader } from "../components/Loaders";
import { useConfirm } from "../components/ConfirmDialog";
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Input, Modal, PageHeader, Select, Textarea, useToast } from "../components/UI";

const send = (path, method, body) => api(path, { method, body: JSON.stringify(body) });
const when = (value) => (value ? new Date(value).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "—");

export function AdminBlog() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [viewing, setViewing] = useState("");
  const closeViewing = useCallback(() => setViewing(""), []);
  const load = useCallback(() => api("/blogs").then((x) => setItems(x.data)).catch((err) => { toast.error(err.message); setItems([]); }), [toast]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  const remove = async (row) => {
    if (!(await confirm({ title: "Delete article?", message: `"${row.title}" will be permanently deleted.` }))) return;
    await api(`/blogs/${row._id}`, { method: "DELETE" }).catch((err) => toast.error(err.message));
    load();
  };
  return (
    <div>
      <PageHeader eyebrow="CONTENT" title="Blog and articles" description="Write articles with pictures, videos and links, in any order."
        action={<Button icon={<Plus size={16} />} onClick={() => navigate("/admin/blog/new")}>New article</Button>} />
      {!items ? <PageLoader /> : (
        <DataTable name="articles" rows={items}
          fields={[{ label: "Title", get: (r) => r.title }, { label: "Author", filter: true, get: (r) => r.author }, { label: "Status", filter: true, get: (r) => (r.status === "published" ? "Published" : "Draft") }, { label: "Published", filter: "date", raw: (r) => r.publishedAt, get: (r) => when(r.publishedAt) }, { label: "Likes", get: (r) => r.engagement?.likes ?? 0 }, { label: "Comments", get: (r) => r.engagement?.comments ?? 0 }, { label: "Shares", get: (r) => r.engagement?.shares ?? 0 }]}
          columns={[
            { header: "Title", cell: (r) => <strong>{r.title}</strong> },
            { header: "Author", cell: (r) => r.author },
            { header: "Status", cell: (r) => <Badge variant={r.status === "published" ? "success" : "default"}>{r.status}</Badge> },
            { header: "Published", cell: (r) => when(r.publishedAt) },
            { header: "Engagement", cell: (r) => (
              <button type="button" className="chip engagement-counts" onClick={() => setViewing(r._id)} aria-label={`See who liked, commented on and shared ${r.title}`}>
                <span title="Likes"><Heart size={14} aria-hidden="true" /> {r.engagement?.likes ?? 0}</span>
                <span title="Comments"><MessageCircle size={14} aria-hidden="true" /> {r.engagement?.comments ?? 0}</span>
                <span title="Shares"><Share2 size={14} aria-hidden="true" /> {r.engagement?.shares ?? 0}</span>
                <span><Users size={14} aria-hidden="true" /> View people</span>
              </button>
            ) },
            { header: "", cell: (r) => <span className="row-actions"><Link className="icon-btn edit" to={`/admin/blog/${r._id}`} aria-label={`Edit ${r.title}`}><SquarePen size={17} /></Link><button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label={`Delete ${r.title}`}><Trash2 size={17} /></button></span> },
          ]}
          empty={<EmptyState title="No articles yet" description="Write the first one." />} />
      )}
      {viewing && <ArticlePeople articleId={viewing} onClose={closeViewing} onChanged={load} />}
    </div>
  );
}

const blankArticle = { title: "", excerpt: "", cover: "", author: "", status: "draft", blocks: [] };

export function AdminBlogEditor() {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [article, setArticle] = useState(id === "new" ? blankArticle : null);
  const [busy, setBusy] = useState("");
  const [preview, setPreview] = useState(false);
  useEffect(() => { if (id !== "new") api(`/blogs/${id}`).then((x) => setArticle(x.data)).catch((err) => toast.error(err.message)); }, [id, toast]);
  if (!article) return <PageLoader label="Loading article…" />;
  const set = (key) => (value) => setArticle((a) => ({ ...a, [key]: value }));

  const save = async (status) => {
    if (!article.title.trim()) { toast.error("Give the article a title."); return; }
    if (status === "published" && !article.blocks.length) { toast.error("Add some content before publishing."); return; }
    setBusy(status);
    try {
      const { title, excerpt, cover, author, blocks } = article;
      const { data } = await send(id === "new" ? "/blogs" : `/blogs/${id}`, id === "new" ? "POST" : "PUT", { title, excerpt, cover, author, blocks, status });
      setArticle(data);
      toast.success(status === "published" ? "Article published" : "Draft saved");
      if (id === "new") navigate(`/admin/blog/${data._id}`, { replace: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div>
      <Link to="/admin/blog" className="detail-back"><ArrowLeft size={16} /> All articles</Link>
      <PageHeader eyebrow="CONTENT" title={id === "new" ? "New article" : "Edit article"} description="Use “Insert here” to place pictures, videos or links exactly where you want them."
        action={(
          <div className="d-flex gap-2 flex-wrap">
            <Button variant="outline" icon={<Eye size={16} />} onClick={() => setPreview(true)}>Preview</Button>
            <Button variant="outline" icon={<Save size={16} />} loading={busy === "draft"} onClick={() => save("draft")}>Save as draft</Button>
            <Button icon={<Send size={16} />} loading={busy === "published"} onClick={() => save("published")}>{article.status === "published" ? "Update" : "Publish"}</Button>
          </div>
        )} />
      <Card className="mb-3">
        <div className="stack-form">
          <Input id="bl-title" label="Title" maxLength={200} value={article.title} onChange={(e) => set("title")(e.target.value)} />
          <Textarea id="bl-excerpt" label="Short summary (shown in lists)" rows={2} maxLength={400} value={article.excerpt} onChange={(e) => set("excerpt")(e.target.value)} />
          <Input id="bl-author" label="Author (optional)" maxLength={120} value={article.author} onChange={(e) => set("author")(e.target.value)} />
          <MediaInput label="Cover picture" value={article.cover} onChange={set("cover")} />
        </div>
      </Card>
      <BlockEditor blocks={article.blocks} onChange={set("blocks")} />
      <Modal open={preview} onClose={() => setPreview(false)} title="Preview" size="xl">
        <article className="article-body">
          <h1>{article.title || "Untitled"}</h1>
          {article.cover && <img className="article-cover" src={mediaUrl(article.cover)} alt="" />}
          <BlockList blocks={article.blocks} />
        </article>
      </Modal>
    </div>
  );
}

const PAGES = [
  ["home", "Home", "/"], ["about", "About", "/about"], ["leadership", "Leadership", "/leadership"], ["announcements", "Announcements", "/announcements"],
  ["events", "Events", "/events"], ["blog", "Blog", "/blog"], ["shop", "Shop", "/shop"], ["donate", "Donations", "/donate"], ["contact", "Contact", "/contact"],
  ["complaint-box", "Complaint Box", "/complaint-box"], ["terms", "Terms of Use", "/terms"], ["privacy", "Privacy Policy", "/privacy"],
];
const emptyPage = () => ({ hero: { title: "", subtitle: "", image: "" }, sections: [] });

export function AdminPageBuilder() {
  const toast = useToast();
  const confirm = useConfirm();
  const [all, setAll] = useState(null);
  const [key, setKey] = useState("home");
  const [page, setPage] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    api("/page-content").then((x) => { setAll(x.data); setPage({ ...emptyPage(), ...x.data.home }); }).catch((err) => toast.error(err.message));
  }, [toast]);
  if (!all || !page) return <PageLoader label="Loading pages…" />;

  const change = (next) => { setPage(next); setDirty(true); };
  const open = async (next) => {
    if (dirty && !(await confirm({ title: "Leave without saving?", message: "Your changes to this page will be lost.", confirmLabel: "Leave" }))) return;
    setKey(next);
    setPage({ ...emptyPage(), ...all[next] });
    setDirty(false);
  };
  const section = (id, patch) => change({ ...page, sections: page.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const move = (from, to) => { const next = [...page.sections]; const [item] = next.splice(from, 1); next.splice(to, 0, item); change({ ...page, sections: next }); };
  const removeSection = async (s) => {
    if (!(await confirm({ title: "Delete section?", message: "The section and everything in it will be removed when you save." }))) return;
    change({ ...page, sections: page.sections.filter((x) => x.id !== s.id) });
  };
  const save = async () => {
    setSaving(true);
    try {
      const { data } = await send(`/page-content/${key}`, "PUT", { hero: page.hero, sections: page.sections });
      setAll((a) => ({ ...a, [key]: { hero: data.hero, sections: data.sections } }));
      setDirty(false);
      refreshPageContent();
      toast.success("Page published");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const path = PAGES.find((p) => p[0] === key)[2];

  return (
    <div>
      <PageHeader eyebrow="CONTENT" title="Website builder" description="Add sections to any page, then select “Save and publish”."
        action={(
          <div className="d-flex gap-2 flex-wrap">
            <a className="ui-btn ui-btn-outline ui-btn-md" href={path} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> <span>Open page</span></a>
            <Button variant="outline" icon={<Eye size={16} />} onClick={() => setPreview(true)}>Preview</Button>
            <Button icon={<Save size={16} />} loading={saving} disabled={!dirty} onClick={save}>Save and publish</Button>
          </div>
        )} />
      <div className="chip-row mb-3">
        {PAGES.map(([id, name]) => <button type="button" key={id} className={`chip ${key === id ? "is-active" : ""}`} onClick={() => open(id)}>{name}{all[id]?.sections?.length ? ` (${all[id].sections.length})` : ""}</button>)}
      </div>
      {!["home", "shop", "terms", "privacy"].includes(key) && (
        <Card className="mb-3">
          <CardHeader><h3>Top banner of this page</h3></CardHeader>
          <p className="text-muted">Leave a field empty to keep what the page shows now.</p>
          <div className="stack-form">
            <Input id="hero-title" label="Heading" maxLength={200} value={page.hero.title} onChange={(e) => change({ ...page, hero: { ...page.hero, title: e.target.value } })} />
            <Textarea id="hero-subtitle" label="Text under the heading" rows={2} maxLength={400} value={page.hero.subtitle} onChange={(e) => change({ ...page, hero: { ...page.hero, subtitle: e.target.value } })} />
            <MediaInput label="Background picture" value={page.hero.image} onChange={(image) => change({ ...page, hero: { ...page.hero, image } })} />
          </div>
        </Card>
      )}
      {page.sections.map((s, index) => (
        <Card key={s.id} className="mb-3">
          <CardHeader action={(
            <span className="row-actions">
              <button type="button" className="icon-btn" disabled={!index} onClick={() => move(index, index - 1)} aria-label="Move section up"><ArrowUp size={16} /></button>
              <button type="button" className="icon-btn" disabled={index === page.sections.length - 1} onClick={() => move(index, index + 1)} aria-label="Move section down"><ArrowDown size={16} /></button>
              <button type="button" className="icon-btn danger" onClick={() => removeSection(s)} aria-label="Delete section"><Trash2 size={16} /></button>
            </span>
          )}><h3>Section {index + 1}</h3></CardHeader>
          <div className="editor-pair">
            <Select id={`pos-${s.id}`} label="Where on the page" value={s.position} onChange={(e) => section(s.id, { position: e.target.value })}><option value="top">Near the top (after the banner)</option><option value="bottom">Near the bottom (before the footer)</option></Select>
            <Select id={`bg-${s.id}`} label="Background" value={s.background} onChange={(e) => section(s.id, { background: e.target.value })}><option value="plain">Plain</option><option value="muted">Soft shade</option><option value="brand">CUAITS purple</option></Select>
            <Select id={`an-${s.id}`} label="Animation" value={s.animation} onChange={(e) => section(s.id, { animation: e.target.value })}><option value="rise">Slide up</option><option value="fade">Fade in</option><option value="zoom">Zoom in</option><option value="none">None</option></Select>
          </div>
          <label className="switch-row"><input type="checkbox" checked={s.hidden} onChange={(e) => section(s.id, { hidden: e.target.checked })} /> Hide this section from visitors</label>
          <BlockEditor blocks={s.blocks} onChange={(blocks) => section(s.id, { blocks })} />
        </Card>
      ))}
      <Button variant="outline" icon={<Plus size={16} />} onClick={() => change({ ...page, sections: [...page.sections, { id: newId(), position: "bottom", hidden: false, background: "plain", animation: "rise", blocks: [] }] })}>Add a section</Button>
      <Modal open={preview} onClose={() => setPreview(false)} title="Preview of your sections" size="xl">
        {page.sections.length ? <SectionList sections={page.sections.map((s) => ({ ...s, animation: "none" }))} /> : <p className="text-muted">No sections yet.</p>}
      </Modal>
    </div>
  );
}
