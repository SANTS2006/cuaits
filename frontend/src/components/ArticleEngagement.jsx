/** Likes, sharing and threaded comments under a blog article. */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CornerDownRight, Heart, Link2, Mail, MessageCircle, MoreHorizontal, Reply, Share2, Trash2 } from "lucide-react";
import { FaFacebook, FaWhatsapp } from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { api, post } from "../lib/api";
import { anyToken } from "../lib/session";
import { relativeTime, useLiveRefresh } from "../lib/live";
import { useConfirm } from "./ConfirmDialog";
import { Badge, Button, useToast } from "./UI";

const PAGE = 10;
const INDENT_LIMIT = 3; // Deeper replies stay in line, so they still fit on a phone.

function CommentForm({ label, submitLabel, onSend, onCancel, autoFocus = false }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    if (await onSend(value.trim())) setValue("");
    setBusy(false);
  };
  return (
    <form className="comment-form" onSubmit={submit}>
      <textarea className="ui-textarea" rows={3} maxLength={2000} required autoFocus={autoFocus} value={value} onChange={(e) => setValue(e.target.value)} aria-label={label} placeholder={label} />
      <div className="comment-form-actions">
        <Button type="submit" size="sm" loading={busy} disabled={!value.trim()}>{submitLabel}</Button>
        {onCancel && <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>
    </form>
  );
}

function Comment({ comment, depth, parentName, thread }) {
  const replies = thread.children.get(comment.id) || [];
  const replying = thread.replyTo === comment.id;
  return (
    <li className="comment">
      <div className={`comment-body ${comment.deleted ? "is-removed" : ""}`}>
        {comment.deleted ? <p>This comment was removed.</p> : (
          <>
            <div className="comment-head">
              <strong>{comment.name}</strong>
              {comment.mine && <small>(you)</small>}
              {comment.executive && <Badge variant="primary">Executive</Badge>}
              <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>{relativeTime(comment.createdAt)}</time>
            </div>
            {parentName && <small className="comment-to"><CornerDownRight size={13} aria-hidden="true" /> Replying to {parentName}</small>}
            <p>{comment.text}</p>
            <div className="comment-actions">
              {thread.signedIn && <button type="button" onClick={() => thread.setReplyTo(replying ? "" : comment.id)} aria-expanded={replying}><Reply size={14} aria-hidden="true" /> Reply</button>}
              {comment.canRemove && <button type="button" className="danger" onClick={() => thread.remove(comment)}><Trash2 size={14} aria-hidden="true" /> Remove</button>}
            </div>
          </>
        )}
      </div>
      {replying && !comment.deleted && <CommentForm autoFocus label={`Write your reply to ${comment.name}`} submitLabel="Post reply" onSend={(text) => thread.send(text, comment.id)} onCancel={() => thread.setReplyTo("")} />}
      {replies.length > 0 && (
        <ul className={`comment-replies ${depth < INDENT_LIMIT ? "is-indented" : ""}`}>
          {replies.map((reply) => <Comment key={reply.id} comment={reply} depth={depth + 1} parentName={comment.deleted ? "a removed comment" : comment.name} thread={thread} />)}
        </ul>
      )}
    </li>
  );
}

function SharePanel({ title, url, onShared }) {
  const toast = useToast();
  const link = encodeURIComponent(url);
  const heading = encodeURIComponent(title);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); }
    catch { toast.error("Select the link in the box and copy it."); return; }
    toast.success("Link copied");
    onShared("copy");
  };
  const device = async () => {
    try { await navigator.share({ title, url }); onShared("device"); }
    catch { /* the reader closed the share sheet */ }
  };
  const targets = [
    ["whatsapp", "WhatsApp", FaWhatsapp, `https://wa.me/?text=${heading}%20${link}`],
    ["facebook", "Facebook", FaFacebook, `https://www.facebook.com/sharer/sharer.php?u=${link}`],
    ["x", "X", FaXTwitter, `https://twitter.com/intent/tweet?text=${heading}&url=${link}`],
    ["email", "Email", Mail, `mailto:?subject=${heading}&body=${link}`],
  ];
  return (
    <div className="share-panel">
      <div className="share-link">
        <input className="ui-input" readOnly value={url} aria-label="Link to this article" onFocus={(e) => e.target.select()} />
        <Button size="sm" icon={<Link2 size={14} />} onClick={copy}>Copy link</Button>
      </div>
      <div className="share-targets">
        {targets.map(([method, name, Icon, href]) => (
          <a key={method} className="chip" href={href} target={method === "email" ? undefined : "_blank"} rel="noopener noreferrer" onClick={() => onShared(method)}><Icon size={15} aria-hidden="true" /> {name}</a>
        ))}
        {typeof navigator.share === "function" && <button type="button" className="chip" onClick={device}><MoreHorizontal size={15} aria-hidden="true" /> More</button>}
      </div>
    </div>
  );
}

export function ArticleEngagement({ article }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [liking, setLiking] = useState(false);
  const [replyTo, setReplyTo] = useState("");
  const [shown, setShown] = useState(PAGE);
  const base = `/blogs/${article._id}`;
  const signedIn = Boolean(anyToken());
  const signInPath = `/login?next=${encodeURIComponent(`/blog/${article._id}`)}`;

  const load = useCallback(() => api(`${base}/engagement`).then((x) => { setData(x.data); setFailed(false); }).catch(() => setFailed(true)), [base]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);

  if (!data) return failed ? <p className="text-muted">Comments could not be loaded. <button type="button" className="link-button" onClick={load}>Try again</button></p> : null;

  const like = async () => {
    if (!signedIn) return;
    setLiking(true);
    try {
      const { data: result } = await api(`${base}/like`, { method: "PUT", body: JSON.stringify({ liked: !data.liked }) });
      setData((current) => ({ ...current, ...result }));
    } catch (error) { toast.error(error.message, "Not saved"); }
    finally { setLiking(false); }
  };
  const send = async (text, parentId) => {
    try {
      await post(`${base}/comments`, { text, ...(parentId ? { parentId } : {}) });
      setReplyTo("");
      await load();
      return true;
    } catch (error) { toast.error(error.message, "Not posted"); return false; }
  };
  const remove = async (comment) => {
    if (!(await confirm({ title: "Remove this comment?", message: "Readers will no longer see it. Replies to it stay.", confirmLabel: "Remove" }))) return;
    try { await api(`${base}/comments/${comment.id}`, { method: "DELETE" }); await load(); }
    catch (error) { toast.error(error.message, "Not removed"); }
  };
  // Sharing never waits on, or fails because of, the count.
  const shared = (method) => { post(`${base}/shares`, { method }).then((x) => setData((current) => ({ ...current, shares: x.data.shares }))).catch(() => {}); };

  const children = new Map();
  for (const c of data.comments) children.set(c.parentId, [...(children.get(c.parentId) || []), c]);
  const threads = [...(children.get("") || [])].reverse();
  const thread = { children, replyTo, setReplyTo, send, remove, signedIn };

  return (
    <section className="engagement" aria-label="Likes, comments and sharing">
      <div className="engagement-bar">
        {signedIn
          ? <button type="button" className={`engagement-btn ${data.liked ? "is-liked" : ""}`} onClick={like} disabled={liking} aria-pressed={data.liked}><Heart size={18} aria-hidden="true" fill={data.liked ? "currentColor" : "none"} /> {data.liked ? "Liked" : "Like"} <b>{data.likes}</b></button>
          : <Link className="engagement-btn" to={signInPath}><Heart size={18} aria-hidden="true" /> Like <b>{data.likes}</b></Link>}
        <a className="engagement-btn" href="#comments" onClick={(e) => { e.preventDefault(); document.getElementById("comments")?.scrollIntoView({ behavior: "smooth" }); }}><MessageCircle size={18} aria-hidden="true" /> Comments <b>{data.commentCount}</b></a>
        <button type="button" className="engagement-btn" onClick={() => setSharing((open) => !open)} aria-expanded={sharing}><Share2 size={18} aria-hidden="true" /> Share <b>{data.shares}</b></button>
      </div>
      {sharing && <SharePanel title={article.title} url={`${window.location.origin}/blog/${article._id}`} onShared={shared} />}

      <h2 id="comments">Comments</h2>
      {signedIn
        ? <CommentForm label="Write a comment" submitLabel="Post comment" onSend={(text) => send(text)} />
        : <p className="engagement-signin"><Link to={signInPath}>Sign in</Link> to like, comment or reply. Your name is shown with your comments.</p>}
      {threads.length ? (
        <ul className="comment-list">{threads.slice(0, shown).map((c) => <Comment key={c.id} comment={c} depth={0} parentName="" thread={thread} />)}</ul>
      ) : <p className="text-muted">No comments yet.</p>}
      {threads.length > shown && <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>Show more comments</Button>}
    </section>
  );
}
