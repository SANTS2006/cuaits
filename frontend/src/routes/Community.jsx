/** The members' community: an encrypted group chat with pictures, video, voice messages and emojis. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, Flag, Lock, Mic, Paperclip, Send, ShieldCheck, Smile, Square, Trash2, X } from "lucide-react";
import { API_URL, api, apiForm, post } from "../lib/api";
import { anyToken } from "../lib/session";
import { createIdentity, decryptFile, decryptMessage, encryptFile, encryptMessage, newRoomKey, unlockIdentity, unwrapRoomKey, wrapRoomKey } from "../lib/e2ee";
import { Avatar } from "../components/ConsoleParts";
import { MembersOnly } from "../components/MembersOnly";
import { PageLoader } from "../components/Loaders";
import { useConfirm } from "../components/ConfirmDialog";
import { Button, Card, Input, PageHeader, useToast } from "../components/UI";

const MAX_MB = 15;
const EMOJIS = "😀 😃 😄 😁 😂 🤣 😊 🙂 😉 😍 😘 😎 🤓 🤔 😐 😴 😢 😭 😅 😇 🥳 😤 😡 😱 🙏 👍 👎 👏 🙌 💪 🤝 👋 ✌️ 👌 🔥 ✨ 🎉 💯 ❤️ 💙 💜 💛 💚 ⭐ ✅ ❌ ❓ ❗ 💡 📚 📝 💻 🖥️ ⌨️ 🧠 🎓 🚀 ⏰ 📅 🎯".split(" ");
const time = (value) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Picks the first recording format this browser supports. */
const voiceType = () => ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => window.MediaRecorder?.isTypeSupported(t)) || "";

function Attachment({ roomKey, message, file }) {
  const [url, setUrl] = useState("");
  const [state, setState] = useState("");
  const load = useCallback(async () => {
    setState("loading");
    try {
      const response = await fetch(`${API_URL}/community/files/${message.fileId}`, { headers: { Authorization: `Bearer ${anyToken()}` } });
      if (!response.ok) throw new Error("failed");
      setUrl(URL.createObjectURL(await decryptFile(roomKey, await response.arrayBuffer(), file.mime)));
      setState("");
    } catch { setState("failed"); }
  }, [roomKey, message.fileId, file.mime]);
  useEffect(() => { if (file.kind !== "video") load(); }, [load, file.kind]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (state === "failed") return <button type="button" className="chat-load" onClick={load}>The attachment could not be opened. Try again</button>;
  if (!url) return <button type="button" className="chat-load" onClick={load} disabled={state === "loading"}>{state === "loading" ? "Decrypting…" : "Play video"}</button>;
  if (file.kind === "image") return <a href={url} download={file.name} title="Download picture"><img className="chat-image" src={url} alt={file.name} /></a>;
  if (file.kind === "video") return <video className="chat-video" controls src={url} />;
  return <audio className="chat-audio" controls src={url} />;
}

const safeName = (value) => String(value || "attachment").slice(0, 120);

/** Message text; https links become clickable. Nothing is ever treated as HTML. */
const Linked = ({ text }) => String(text).split(/(https:\/\/[^\s<>()]+)/g).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part));

function Chat({ me, roomKey, banned, reload }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [messages, setMessages] = useState(null);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState(null);
  const [emojis, setEmojis] = useState(false);
  const [recording, setRecording] = useState(null);
  const [sending, setSending] = useState(false);
  const cache = useRef(new Map());
  const listRef = useRef(null);
  const stick = useRef(true);
  const picker = useRef(null);

  const decrypt = useCallback(async (list) => Promise.all(list.map(async (m) => {
    if (!cache.current.has(m._id)) {
      cache.current.set(m._id, await decryptMessage(roomKey, m).catch(() => null));
    }
    return { ...m, body: cache.current.get(m._id) };
  })), [roomKey]);

  const newest = useRef("");
  /** Adds or refreshes messages, keeping them in time order without repeats. */
  const merge = useCallback((list) => {
    setMessages((current) => {
      const byId = new Map([...(current || []), ...list].map((m) => [m._id, m]));
      const next = [...byId.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      newest.current = next.at(-1)?.createdAt || "";
      return next;
    });
  }, []);

  /** The latest page. Anything in its time range that is no longer there has been deleted. */
  const load = useCallback(async () => {
    try {
      const page = await api("/community/messages");
      const latest = await decrypt(page.data);
      setMessages((current) => {
        if (!current) setMore(page.more);
        const earlier = (current || []).filter((m) => latest[0] && m.createdAt < latest[0].createdAt);
        const next = [...earlier, ...latest];
        newest.current = next.at(-1)?.createdAt || "";
        return next;
      });
    } catch (err) { toast.error(err.message); setMessages((m) => m || []); }
  }, [decrypt, toast]);

  /** Only the messages that arrived since the last one on screen. */
  const loadNew = useCallback(async () => {
    if (!newest.current) return load();
    try {
      const page = await api(`/community/messages?after=${encodeURIComponent(newest.current)}`);
      if (page.more) return load();
      if (page.data.length) merge(await decrypt(page.data));
    } catch (err) { toast.error(err.message); }
    return undefined;
  }, [decrypt, load, merge, toast]);

  const loadOlder = async () => {
    const page = await api(`/community/messages?before=${encodeURIComponent(messages[0].createdAt)}`);
    const list = await decrypt(page.data);
    stick.current = false;
    merge(list);
    setMore(page.more);
  };

  // Live updates: the server only says that something changed.
  useEffect(() => {
    load();
    const controller = new AbortController();
    (async () => {
      while (!controller.signal.aborted) {
        try {
          const response = await fetch(`${API_URL}/community/stream`, { headers: { Authorization: `Bearer ${anyToken()}` }, signal: controller.signal, cache: "no-store" });
          if ([401, 403].includes(response.status)) return;
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          loadNew(); // Anything sent while disconnected.
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            for (const [, event, id] of decoder.decode(value, { stream: true }).matchAll(/data: (message|keys|deleted)(?::([\w-]+))?/g)) {
              if (event === "message") loadNew();
              else if (event === "deleted") setMessages((list) => (list || []).filter((m) => m._id !== id));
              else reload();
            }
          }
        } catch { if (controller.signal.aborted) return; }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    })();
    const poll = setInterval(() => { if (document.visibilityState === "visible") { load(); reload(); } }, 60000);
    return () => { controller.abort(); clearInterval(poll); };
  }, [load, loadNew, reload]);

  useEffect(() => { if (stick.current && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages]);

  const sendMessage = async (text, attachment) => {
    setSending(true);
    try {
      let fileId;
      let info;
      if (attachment) {
        if (attachment.size > MAX_MB * 1048576) throw new Error(`Attachments must be ${MAX_MB} MB or smaller.`);
        const body = new FormData();
        body.append("file", await encryptFile(roomKey, await attachment.arrayBuffer()), "encrypted.bin");
        fileId = (await apiForm("/community/files", { body })).id;
        const mime = attachment.type.split(";")[0];
        info = { name: safeName(attachment.name), mime, kind: mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "audio" };
      }
      const sealed = await encryptMessage(roomKey, me.id, { text, file: info });
      await post("/community/messages", { ...sealed, ...(fileId ? { fileId } : {}) });
      stick.current = true;
      setDraft("");
      setFile(null);
      loadNew();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };
  const submit = (event) => {
    event?.preventDefault();
    if (sending || (!draft.trim() && !file)) return;
    sendMessage(draft.trim(), file);
  };

  const choose = (event) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    if (!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(chosen.type)) { toast.error("Choose a picture or a video."); return; }
    if (chosen.size > MAX_MB * 1048576) { toast.error(`Attachments must be ${MAX_MB} MB or smaller.`); return; }
    setFile(chosen);
  };

  const record = async () => {
    if (recording) { recording.stop(); return; }
    const type = voiceType();
    if (!type) { toast.error("This browser cannot record voice messages."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: type });
      const chunks = [];
      const limit = setTimeout(() => recorder.state === "recording" && recorder.stop(), 3 * 60 * 1000);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        setRecording(null);
        const mime = type.split(";")[0];
        setFile(new File(chunks, `voice-message.${mime === "audio/mp4" ? "m4a" : mime.split("/")[1]}`, { type: mime }));
      };
      recorder.start();
      setRecording(recorder);
    } catch { toast.error("Allow microphone access to record a voice message."); }
  };
  useEffect(() => () => { if (recording?.state === "recording") recording.stop(); }, [recording]);

  const act = async (action, message) => { try { await action(); if (message) toast.success(message); load(); } catch (err) { toast.error(err.message); } };
  const remove = async (m) => { if (await confirm({ title: "Delete message?", message: "It will be removed for everyone." })) act(() => api(`/community/messages/${m._id}`, { method: "DELETE" })); };
  const report = async (m) => { if (await confirm({ title: "Report message?", message: "The executives will be asked to review it.", confirmLabel: "Report", danger: false })) act(() => post(`/community/messages/${m._id}/report`), "Reported to the executives"); };
  const pause = async (m) => { if (await confirm({ title: `Pause ${m.name}?`, message: "They will not be able to read or send community messages until you restore them.", confirmLabel: "Pause" })) act(async () => { await post(`/community/bans/${m.userId}`); reload(); }, "Member paused"); };

  if (!messages) return <PageLoader label="Decrypting messages…" />;
  return (
    <div className="chat">
      <p className="chat-secure"><ShieldCheck size={15} /> End-to-end encrypted. Be kind: executives can remove messages that break community standards.</p>
      <div className="chat-list" ref={listRef} role="log" aria-live="polite" onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {more && <button type="button" className="chat-load" onClick={() => loadOlder().catch((err) => toast.error(err.message))}>Show earlier messages</button>}
        {!messages.length && <p className="chat-empty">No messages yet. Say hello or ask a question.</p>}
        {messages.map((m) => (
          <div key={m._id} className={`chat-row ${m.userId === me.id ? "is-mine" : ""}`}>
            <Avatar name={m.name} photo={m.photo} size={36} />
            <div className="chat-bubble">
              <div className="chat-head"><strong>{m.name}</strong>{m.role === "Executive" && <em>Executive</em>}<time>{time(m.createdAt)}</time></div>
              {!m.body ? <p className="chat-unreadable"><Lock size={13} /> This message was sent with an earlier community key and cannot be opened.</p> : (
                <>
                  {m.body.text && <p><Linked text={m.body.text} /></p>}
                  {m.body.file && m.fileId && <Attachment roomKey={roomKey} message={m} file={m.body.file} />}
                </>
              )}
              <div className="chat-actions">
                {(m.userId === me.id || me.isExecutive) && <button type="button" onClick={() => remove(m)} aria-label="Delete message"><Trash2 size={13} /></button>}
                {m.userId !== me.id && <button type="button" onClick={() => report(m)} aria-label="Report message"><Flag size={13} /></button>}
                {me.isExecutive && m.userId !== me.id && m.role !== "Executive" && <button type="button" onClick={() => pause(m)} aria-label={`Pause ${m.name}`}><Ban size={13} /></button>}
                {m.reportCount > 0 && <span>Reported {m.reportCount}×</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
      {me.isExecutive && banned.length > 0 && (
        <p className="chat-banned">Paused: {banned.map((b) => <button type="button" key={b.userId} onClick={() => act(async () => { await api(`/community/bans/${b.userId}`, { method: "DELETE" }); reload(); }, "Member restored")}>{b.name} (restore)</button>)}</p>
      )}
      {file && <p className="chat-attached"><Paperclip size={14} /> {file.name} <button type="button" onClick={() => setFile(null)} aria-label="Remove attachment"><X size={15} /></button></p>}
      {emojis && <div className="chat-emojis">{EMOJIS.map((e) => <button type="button" key={e} onClick={() => setDraft((d) => d + e)}>{e}</button>)}</div>}
      <form className="chat-composer" onSubmit={submit} data-skip-validation="true">
        <button type="button" onClick={() => setEmojis((v) => !v)} aria-label="Emojis" aria-expanded={emojis}><Smile size={20} /></button>
        <button type="button" onClick={() => picker.current.click()} aria-label="Attach a picture or video"><Paperclip size={20} /></button>
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" onChange={choose} hidden />
        <textarea rows={1} maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={recording ? "Recording… press stop when done" : "Write a message"} aria-label="Message"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }} />
        <button type="button" className={recording ? "is-recording" : ""} onClick={record} aria-label={recording ? "Stop recording" : "Record a voice message"}>{recording ? <Square size={18} /> : <Mic size={20} />}</button>
        <button type="submit" className="chat-send" disabled={sending || (!draft.trim() && !file)} aria-label="Send"><Send size={19} /></button>
      </form>
    </div>
  );
}

function CommunityRoom() {
  const toast = useToast();
  const confirm = useConfirm();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  // Keys live only in memory: closing or reloading the page locks the community again.
  const [identity, setIdentity] = useState(null);
  const [roomKey, setRoomKey] = useState(null);
  const [passcode, setPasscode] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const granting = useRef(new Set());

  const reload = useCallback(() => api("/community/state").then((x) => { setState(x); setError(""); }).catch((err) => setError(err.message)), []);
  useEffect(() => { reload(); }, [reload]);

  // Opens the room key once someone has shared it.
  useEffect(() => {
    if (!identity || roomKey || !state?.keys?.wrappedKey || state.keys.publicKey !== identity.publicKey) return;
    unwrapRoomKey(state.keys.wrappedKey, identity.privateKey).then(setRoomKey).catch(() => setError("The community key could not be opened. Reset your passcode to request it again."));
  }, [identity, roomKey, state]);
  // Waiting members are checked for periodically.
  useEffect(() => {
    if (!identity || roomKey) return undefined;
    const timer = setInterval(reload, 8000);
    return () => clearInterval(timer);
  }, [identity, roomKey, reload]);
  // Anyone who has the key shares it with members who are waiting.
  useEffect(() => {
    if (!roomKey || !identity) return;
    for (const member of state?.pending || []) {
      const mark = `${member.userId}:${member.publicKey}`;
      if (granting.current.has(mark)) continue;
      granting.current.add(mark);
      wrapRoomKey(roomKey, identity.privateKey, identity.publicKey, member.publicKey)
        .then((wrapped) => post(`/community/keys/${member.userId}/grant`, wrapped))
        .catch(() => granting.current.delete(mark));
    }
  }, [state, roomKey, identity]);

  if (error && !state) return <p className="form-alert">{error}</p>;
  if (!state) return <PageLoader label="Opening the community…" />;

  const run = async (action) => {
    setBusy(true);
    try { await action(); }
    catch (err) { toast.error(err.message || "Something went wrong."); }
    finally { setBusy(false); }
  };
  const create = (event) => {
    event.preventDefault();
    if (passcode.length < 8) { toast.error("Use at least 8 characters."); return; }
    if (passcode !== again) { toast.error("The passcodes do not match."); return; }
    run(async () => {
      const made = await createIdentity(passcode);
      await api("/community/keys", { method: "PUT", body: JSON.stringify({ publicKey: made.publicKey, backup: made.backup }) });
      setRoomKey(null);
      setIdentity(made);
      setPasscode(""); setAgain(""); setResetting(false);
      await reload();
    });
  };
  const unlock = (event) => {
    event.preventDefault();
    run(async () => {
      const privateKey = await unlockIdentity(passcode, state.keys.backup).catch(() => { throw new Error("That passcode is not correct."); });
      setIdentity({ privateKey, publicKey: state.keys.publicKey });
      setPasscode("");
    });
  };
  const start = () => run(async () => {
    if (state.roomExists && !(await confirm({ title: "Start a new community key?", message: "No other member can share the old key. Earlier messages will no longer open for anyone who does not already have them.", confirmLabel: "Start new key", danger: false }))) return;
    const key = newRoomKey();
    await post("/community/room", await wrapRoomKey(key, identity.privateKey, identity.publicKey, identity.publicKey));
    setRoomKey(key);
    await reload();
  });

  if (roomKey) return <Chat me={state.me} roomKey={roomKey} banned={state.banned} reload={reload} />;

  const setup = !state.keys || resetting;
  return (
    <Card className="chat-gate">
      <span className="chat-gate-icon"><Lock size={30} /></span>
      {setup ? (
        <form onSubmit={create} className="stack-form">
          <h2>{resetting ? "Set a new passcode" : "Create your community passcode"}</h2>
          <p>Messages are end-to-end encrypted. This passcode locks your key. CUAITS never receives it and <strong>cannot recover it</strong>, so keep it safe.</p>
          <Input id="cm-pass" label="New passcode" type="password" required minLength={8} autoComplete="new-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} hint="At least 8 characters. Do not use your sign-in password." />
          <Input id="cm-again" label="Repeat the passcode" type="password" required data-match="cm-pass" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          <Button type="submit" loading={busy}>Create and continue</Button>
          {resetting && <Button variant="ghost" onClick={() => setResetting(false)}>Cancel</Button>}
        </form>
      ) : !identity ? (
        <form onSubmit={unlock} className="stack-form">
          <h2>Unlock the community</h2>
          <p>Enter your community passcode to read and send messages.</p>
          <Input id="cm-unlock" label="Community passcode" type="password" required autoComplete="current-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
          <Button type="submit" loading={busy}>Unlock</Button>
          <button type="button" className="chat-load" onClick={() => { setResetting(true); setPasscode(""); }}>I forgot my passcode</button>
        </form>
      ) : state.canRestart ? (
        <div className="stack-form">
          <h2>{state.roomExists ? "A new community key is needed" : "Start the community"}</h2>
          <p>You will create the encryption key that other members receive.</p>
          <Button loading={busy} onClick={start}>Start the community</Button>
        </div>
      ) : (
        <div className="stack-form" role="status">
          <h2>Waiting for secure access</h2>
          <p>Another member who has the community key will share it with you automatically the next time they unlock the community. Keep this page open, or come back later.</p>
        </div>
      )}
      {error && <p className="form-alert">{error}</p>}
    </Card>
  );
}

export default function Community() {
  return (
    <div>
      <PageHeader eyebrow="COMMUNITY" title="CUAITS community" description="A safe space for members to ask for help, share and learn." />
      <MembersOnly feature="The community"><CommunityRoom /></MembersOnly>
    </div>
  );
}
