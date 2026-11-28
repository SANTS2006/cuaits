/** Practice quizzes from the signed-in person's own lecture notes. Used by students and executives. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, FileText, Lightbulb, MinusCircle, PenLine, Trash2, Upload, XCircle } from "lucide-react";
import { api, apiForm, post } from "../lib/api";
import { useConfirm } from "../components/ConfirmDialog";
import { SelectMenu } from "../components/SelectMenu";
import { PageLoader } from "../components/Loaders";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Pagination, Textarea, useToast } from "../components/UI";

const TYPES = [["objective", "Objective questions"], ["essay", "Essay questions"]];
const LEVELS = [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]];
const COUNTS = { objective: [5, 10, 15, 20, 30], essay: [2, 3, 5, 8] };
const STATUS = { generating: ["Preparing", "pending"], ready: ["Ready to answer", "open"], marking: ["Being marked", "pending"], marked: ["Marked", "success"], failed: ["Not prepared", "default"] };
const labelOf = (pairs, value) => pairs.find(([v]) => v === value)?.[1] || "";
const valueOf = (pairs, label) => pairs.find(([, l]) => l === label)?.[0];
const useBase = () => (useLocation().pathname.startsWith("/admin") ? "/admin/quiz" : "/dashboard/quiz");
const PAGE_SIZE = 8;

function NewQuiz({ limits, ready, onCreated }) {
  const toast = useToast();
  const input = useRef(null);
  const [files, setFiles] = useState([]);
  const [type, setType] = useState("objective");
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState("medium");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const left = Math.max(0, limits.daily - limits.usedToday);

  const add = (chosen) => {
    const next = [...files];
    for (const file of chosen) {
      if (file.size > limits.fileMb * 1024 * 1024) toast.error(`“${file.name}” is larger than ${limits.fileMb} MB.`);
      else if (!/\.(pdf|docx|pptx|txt|md)$/i.test(file.name)) toast.error(`“${file.name}” is not a PDF, Word, PowerPoint or text file.`);
      else if (!next.some((f) => f.name === file.name && f.size === file.size)) next.push(file);
    }
    if (next.length > limits.files) toast.error(`Upload at most ${limits.files} files.`);
    setFiles(next.slice(0, limits.files));
    if (input.current) input.current.value = "";
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!files.length) { toast.error("Choose at least one lecture note."); return; }
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries({ type, count, difficulty, ...(title.trim() ? { title: title.trim() } : {}) }).forEach(([k, v]) => body.append(k, v));
      files.forEach((file) => body.append("files", file));
      const { data } = await apiForm("/quizzes", { body });
      onCreated(data);
    } catch (error) { toast.error("Quiz not created", error.message); }
    finally { setSaving(false); }
  };

  return (
    <Card className="quiz-card">
      <h2 className="section-title">Create a quiz</h2>
      <form onSubmit={submit}>
        <label className="quiz-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
          <Upload size={26} aria-hidden="true" />
          <strong>Upload your lecture notes</strong>
          <span className="text-muted">PDF, Word, PowerPoint or text · up to {limits.files} files, {limits.fileMb} MB each, about 60 pages in total</span>
          <input ref={input} type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md" onChange={(e) => add([...e.target.files])} />
        </label>
        {files.length > 0 && (
          <ul className="quiz-files">
            {files.map((file) => (
              <li key={`${file.name}-${file.size}`}>
                <FileText size={16} aria-hidden="true" /><span>{file.name}</span>
                <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((f) => f !== file))}><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="quiz-options">
          <SelectMenu label="Question type" required value={labelOf(TYPES, type)} options={TYPES.map(([, l]) => l)}
            onChange={(label) => { const next = valueOf(TYPES, label); setType(next); setCount(next === "essay" ? 3 : 10); }} />
          <SelectMenu label="Number of questions" required value={String(count)} options={COUNTS[type].filter((n) => n <= limits[type]).map(String)} onChange={(v) => setCount(Number(v))} />
          <SelectMenu label="Difficulty" required value={labelOf(LEVELS, difficulty)} options={LEVELS.map(([, l]) => l)} onChange={(label) => setDifficulty(valueOf(LEVELS, label))} />
        </div>
        <Input id="quiz-title" label="Title (optional)" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example, Database Systems revision" />
        <p className="quiz-note">The text of your files, and your essay answers, are sent to an AI service (currently Google’s free Gemini service, which may use them to improve its products). CUAITS does not save your files. Do not upload private or personal documents, or put personal details in answers. AI can make mistakes, so check answers against your notes.</p>
        {!ready && <p className="quiz-error">Quizzes are not switched on yet. An executive needs to finish setting them up.</p>}
        <Button type="submit" disabled={saving || !ready || !left}>{saving ? "Reading your notes…" : "Create quiz"}</Button>
        <span className="quiz-left">{left} of {limits.daily} left today</span>
      </form>
    </Card>
  );
}

export function QuizHome() {
  const base = useBase();
  const nav = useNavigate();
  const [page, setPage] = useState(1);
  const [state, setState] = useState(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let current = true;
    api(`/quizzes?page=${page}&pageSize=${PAGE_SIZE}`)
      .then((x) => { if (current) { setState(x); setFailed(""); } })
      .catch((error) => { if (current) setFailed(error.message); });
    return () => { current = false; };
  }, [page]);

  return (
    <div>
      <PageHeader eyebrow="LEARNING" title="Quiz" description="Turn your lecture notes into practice questions, answer them, and see where to improve. Only you can see your quizzes." />
      {failed && <p className="quiz-error">{failed}</p>}
      {!state ? !failed && <PageLoader label="Loading your quizzes…" /> : (
        <>
          <NewQuiz limits={state.limits} ready={state.ready} onCreated={(quiz) => nav(`${base}/${quiz._id}`)} />
          <h2 className="section-title">My quizzes</h2>
          {!state.data.length ? <EmptyState icon={<PenLine />} title="No quizzes yet" description="Upload your notes above to create your first quiz." /> : (
            <div className="quiz-list">
              {state.data.map((quiz) => (
                <Link key={quiz._id} to={`${base}/${quiz._id}`} className="quiz-row">
                  <div>
                    <strong>{quiz.title}</strong>
                    <span className="text-muted">{labelOf(TYPES, quiz.type)} · {quiz.count} · {labelOf(LEVELS, quiz.difficulty)} · {new Date(quiz.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div>
                    {quiz.percent !== null && quiz.percent !== undefined && <strong>{quiz.percent}%</strong>}
                    <Badge variant={STATUS[quiz.status]?.[1]}>{STATUS[quiz.status]?.[0]}</Badge>
                  </div>
                </Link>
              ))}
            </div>
          )}
          <Pagination page={page} pageSize={PAGE_SIZE} total={state.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}

const draftKey = (id) => `cuaits-quiz-${id}`;
const readDraft = (id) => { try { return JSON.parse(sessionStorage.getItem(draftKey(id))) || []; } catch { return []; } };
const writeDraft = (id, answers) => { try { if (answers) sessionStorage.setItem(draftKey(id), JSON.stringify(answers)); else sessionStorage.removeItem(draftKey(id)); } catch { /* storage is optional */ } };

function Answering({ quiz, onSubmitted }) {
  const toast = useToast();
  const confirm = useConfirm();
  const essay = quiz.type === "essay";
  const [answers, setAnswers] = useState(() => {
    const saved = quiz.answers.length ? quiz.answers : readDraft(quiz._id);
    return quiz.questions.map((_, i) => saved[i] ?? (essay ? "" : null));
  });
  const [saving, setSaving] = useState(false);
  const answered = answers.filter((a) => a !== null && String(a).trim() !== "").length;
  const set = (index, value) => setAnswers((current) => {
    const next = current.map((a, i) => (i === index ? value : a));
    writeDraft(quiz._id, next);
    return next;
  });

  const submit = async () => {
    if (!answered) { toast.error("Answer at least one question first."); return; }
    const missing = quiz.questions.length - answered;
    const ok = await confirm({ title: "Submit your answers?", message: missing ? `${missing} question(s) are not answered.` : "Your answers will be marked.", confirmLabel: "Submit", danger: false });
    if (!ok) return;
    setSaving(true);
    try {
      const { data } = await post(`/quizzes/${quiz._id}/submit`, { answers });
      writeDraft(quiz._id, null);
      onSubmitted(data);
    } catch (error) { toast.error("Not submitted", error.message); }
    finally { setSaving(false); }
  };

  return (
    <>
      {quiz.error && <p className="quiz-error">{quiz.error}</p>}
      {quiz.answerGuide.length > 0 && (
        <details className="quiz-guide">
          <summary><Lightbulb size={16} aria-hidden="true" /> How to answer these questions</summary>
          <ul>{quiz.answerGuide.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </details>
      )}
      {quiz.questions.map((item, i) => (
        <Card key={`${i}-${item.question}`} className="quiz-card">
          <fieldset className="quiz-question">
            <legend>{i + 1}. {item.question} {essay && <span className="text-muted">({item.marks} marks)</span>}</legend>
            {essay ? (
              <>
                <Textarea id={`quiz-answer-${i}`} rows={8} maxLength={6000} aria-label={`Answer to question ${i + 1}`} value={answers[i]} onChange={(e) => set(i, e.target.value)} placeholder="Write your answer here" />
                <small className="text-muted">{String(answers[i]).trim().split(/\s+/).filter(Boolean).length} words</small>
              </>
            ) : item.options.map((option, n) => (
              <label key={option} className={`quiz-option ${answers[i] === n ? "is-chosen" : ""}`}>
                <input type="radio" name={`quiz-${i}`} checked={answers[i] === n} onChange={() => set(i, n)} />
                <span>{String.fromCharCode(65 + n)}. {option}</span>
              </label>
            ))}
          </fieldset>
        </Card>
      ))}
      <div className="quiz-submit">
        <span>{answered} of {quiz.questions.length} answered</span>
        <Button onClick={submit} disabled={saving}>{saving ? "Submitting…" : "Submit for marking"}</Button>
      </div>
    </>
  );
}

const OUTCOMES = { right: ["Correct", CheckCircle2], partly: ["Partly correct", MinusCircle], wrong: ["Wrong", XCircle], unanswered: ["Not answered", MinusCircle] };
const List = ({ title, items }) => (items?.length ? <div><strong>{title}</strong><ul>{items.map((x) => <li key={x}>{x}</li>)}</ul></div> : null);

function Results({ quiz }) {
  const result = quiz.result;
  const essay = quiz.type === "essay";
  return (
    <>
      <Card className="quiz-card quiz-score">
        <div className="quiz-percent">{result.percent}%</div>
        <div>
          <h2>{result.verdict}</h2>
          <p>You scored <strong>{result.score}</strong> out of <strong>{result.total}</strong>. {result.summary}</p>
          <p className="quiz-counts">
            <span className="is-right">{result.right} correct</span>
            {essay && <span className="is-partly">{result.partly} partly correct</span>}
            <span className="is-wrong">{result.wrong} wrong</span>
            <span>{result.unanswered} not answered</span>
          </p>
          {essay && <small className="text-muted">Essay marks are a practice estimate by AI, not an official grade.</small>}
        </div>
      </Card>
      <Card className="quiz-card">
        <h2 className="section-title">Performance by topic</h2>
        {result.topics.map((t) => (
          <div key={t.topic} className="quiz-topic">
            <div><span>{t.topic}</span><span>{t.score}/{t.total} · {t.percent}%</span></div>
            <progress max="100" value={t.percent} aria-label={t.topic} />
          </div>
        ))}
      </Card>
      <h2 className="section-title">Question by question</h2>
      {quiz.questions.map((item, i) => {
        const row = result.items[i];
        const [label, Icon] = OUTCOMES[row.outcome];
        const given = quiz.answers[i];
        return (
          <Card key={`${i}-${item.question}`} className={`quiz-card quiz-marked is-${row.outcome}`}>
            <p className="quiz-verdict"><Icon size={17} aria-hidden="true" /> {label} · {row.score}/{row.total}</p>
            <h3>{i + 1}. {item.question}</h3>
            {essay ? (
              <>
                <p className="quiz-answer"><strong>Your answer:</strong> {given || "No answer"}</p>
                {row.feedback && <p>{row.feedback}</p>}
                <List title="What you did well" items={row.strengths} />
                <List title="What was missing" items={row.missing} />
                {row.howToImprove && <p><strong>How to improve:</strong> {row.howToImprove}</p>}
                <details><summary>Model answer</summary><p className="quiz-answer">{item.modelAnswer}</p><List title="Key points" items={item.keyPoints} /></details>
              </>
            ) : (
              <>
                <ul className="quiz-choices">
                  {item.options.map((option, n) => (
                    <li key={option} className={n === item.answerIndex ? "is-answer" : n === given ? "is-mistake" : ""}>
                      {String.fromCharCode(65 + n)}. {option}
                      {n === item.answerIndex && <em> — correct answer</em>}
                      {n === given && <em> — your answer</em>}
                    </li>
                  ))}
                </ul>
                <p><strong>Why:</strong> {item.explanation}</p>
              </>
            )}
          </Card>
        );
      })}
      <Card className="quiz-card">
        <h2 className="section-title"><Lightbulb size={18} aria-hidden="true" /> Study tips for you</h2>
        <ul>{result.studyTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        <h2 className="section-title"><PenLine size={18} aria-hidden="true" /> Answering to university standard</h2>
        <ul>{result.answeringGuide.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      </Card>
    </>
  );
}

export function QuizDetail() {
  const { id } = useParams();
  const base = useBase();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [quiz, setQuiz] = useState(null);
  const [failed, setFailed] = useState("");

  const load = useCallback(() => api(`/quizzes/${id}`).then((x) => { setQuiz(x.data); setFailed(""); }), [id]);
  useEffect(() => { setQuiz(null); load().catch((error) => setFailed(error.message)); }, [load]);

  // While the questions or marks are being prepared, check again, a little less often each time.
  const waiting = quiz?.status === "generating" || quiz?.status === "marking";
  useEffect(() => {
    if (!waiting) return undefined;
    let timer;
    let delay = 3000;
    let stopped = false;
    const check = () => {
      load().catch(() => {}).finally(() => {
        if (stopped) return;
        delay = Math.min(delay + 1000, 10000);
        timer = setTimeout(check, delay + Math.random() * 1000);
      });
    };
    timer = setTimeout(check, delay);
    return () => { stopped = true; clearTimeout(timer); };
  }, [waiting, load]);

  const retake = async () => {
    const ok = await confirm({ title: "Try this quiz again?", message: "Your current result will be cleared.", confirmLabel: "Try again", danger: false });
    if (!ok) return;
    try { setQuiz((await post(`/quizzes/${id}/retake`)).data); } catch (error) { toast.error(error.message); }
  };
  const remove = async () => {
    const ok = await confirm({ title: "Delete this quiz?", message: "Its questions, answers and result will be removed.", confirmLabel: "Delete" });
    if (!ok) return;
    try { await api(`/quizzes/${id}`, { method: "DELETE" }); writeDraft(id, null); nav(base); } catch (error) { toast.error(error.message); }
  };

  const back = <Link to={base} className="quiz-back"><ArrowLeft size={15} aria-hidden="true" /> All quizzes</Link>;
  if (!quiz) return <div>{back}{failed ? <p className="quiz-error">{failed}</p> : <PageLoader label="Loading quiz…" />}</div>;

  return (
    <div>
      {back}
      <PageHeader eyebrow={labelOf(TYPES, quiz.type).toUpperCase()} title={quiz.title} description={`From: ${quiz.files.join(", ")}`}
        action={(
          <div className="quiz-actions">
            {quiz.status === "marked" && quiz.attemptsLeft > 0 && <Button variant="outline" onClick={retake}>Try again</Button>}
            {!waiting && <Button variant="outline" icon={<Trash2 size={15} />} onClick={remove}>Delete</Button>}
          </div>
        )} />
      {waiting && (
        <Card className="quiz-card quiz-wait" >
          <PageLoader label={quiz.status === "generating" ? "Writing your questions…" : "Marking your answers…"} />
          <p className="text-muted">This can take a few minutes when many students are using it. You can leave this page and come back.</p>
        </Card>
      )}
      {quiz.status === "failed" && <Card className="quiz-card"><p className="quiz-error">{quiz.error}</p><Link to={base}>Create a new quiz</Link></Card>}
      {quiz.status === "ready" && <Answering key={`${quiz._id}-${quiz.attempts}`} quiz={quiz} onSubmitted={setQuiz} />}
      {quiz.status === "marked" && <Results quiz={quiz} />}
    </div>
  );
}
