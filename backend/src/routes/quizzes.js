/**
 * Practice quizzes from a person's own lecture notes. Every quiz belongs to the account that made it,
 * and every read and write is limited to that account: nobody else, executives included, can open it.
 * Uploaded notes are read in memory to write the questions and are never stored.
 */
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { store } from '../store.js';
import { readSession } from '../lib/session.js';
import { handle, validate } from '../lib/validation.js';
import { perPerson } from '../lib/limits.js';
import { createQueue } from '../lib/jobs.js';
import { detectType, uploadBudget } from '../services/storage.js';
import { textFromFile } from '../services/emailImport.js';
import { markEssays, quizReady, writeQuestions } from '../services/quizAI.js';
import { ACCESS_MESSAGES, quizAccess } from '../services/quizMoney.js';

const number = (name, fallback) => Number(process.env[name]) || fallback;
const MAX_FILES = 5;
const MAX_FILE_MB = 10;
const MAX_NOTE_CHARS = 200000; // roughly 60 to 80 pages
const MIN_NOTE_CHARS = 300;
const MAX_ATTEMPTS = 3;
const STUCK_AFTER = 15 * 60 * 1000;
export const QUESTION_LIMITS = { objective: 30, essay: 8 };
const dailyLimit = () => number('QUIZ_DAILY_LIMIT', 5);
const dailyTotal = () => number('QUIZ_DAILY_TOTAL', 2000); // a ceiling on what the AI service can cost in a day

// Reading documents is processor work on the main thread, so only a couple are read at a time.
const reading = createQueue({ concurrency: 2, maxWaiting: 100 });
const ai = createQueue({ concurrency: number('QUIZ_CONCURRENCY', process.env.GEMINI_API_KEY ? 2 : 8), maxWaiting: number('QUIZ_QUEUE_LIMIT', 300) });
const creating = new Set();

const busy = (res, message = 'Many quizzes are being prepared right now. Try again in a few minutes.') => {
  res.set('Retry-After', '120');
  return res.status(503).json({ message });
};

const receiveNotes = (() => {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: MAX_FILES, fields: 10 } }).array('files', MAX_FILES);
  return (req, res, next) => uploadBudget(req, res, () => upload(req, res, (error) => {
    if (!error) return next();
    const message = error.code === 'LIMIT_FILE_SIZE' ? `Each file must be ${MAX_FILE_MB} MB or smaller.`
      : ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code) ? `Upload at most ${MAX_FILES} files.` : 'File upload failed.';
    return res.status(400).json({ message });
  }));
})();

const refuse = (message) => Object.assign(new Error(message), { status: 400 });

/** PDF, Word (.docx), PowerPoint (.pptx) and plain text. The real type is read from the file itself. */
async function noteText(file) {
  let type = detectType(file.buffer);
  const name = String(file.originalname).replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  if (!type && /\.(txt|md)$/i.test(name) && !file.buffer.includes(0)) type = { ext: '.txt' };
  if (!type || !['.pdf', '.docx', '.pptx', '.txt'].includes(type.ext)) throw refuse(`“${name}” is not supported. Upload PDF, Word (.docx), PowerPoint (.pptx) or text files.`);
  let text;
  try { text = await textFromFile(file, type); }
  catch (error) { throw refuse(error.status === 400 ? error.message : `“${name}” could not be read. It may be damaged or password protected.`); }
  const clean = String(text || '').replace(/[ \t\r]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length < 40) throw refuse(`No text was found in “${name}”. Scanned pages and pictures of notes cannot be read.`);
  return { name, text: clean };
}

/** What the owner may see. Answers and marking guides are withheld until the quiz is marked. */
const view = (q) => {
  const marked = q.status === 'marked';
  return {
    _id: q._id, title: q.title, type: q.type, difficulty: q.difficulty, status: q.status, count: q.count, files: q.files,
    error: q.error || '', attempts: q.attempts || 0, attemptsLeft: Math.max(0, MAX_ATTEMPTS - (q.attempts || 0)), createdAt: q.createdAt,
    answers: q.answers || [], result: marked ? q.result : null, answerGuide: q.answerGuide || [],
    questions: (q.questions || []).map((item) => (marked ? item : {
      question: item.question, ...(item.options ? { options: item.options } : { marks: item.marks }),
    })),
  };
};

const percent = (score, total) => (total ? Math.round((score / total) * 100) : 0);
const verdict = (value) => (value >= 70 ? 'Excellent' : value >= 60 ? 'Good' : value >= 50 ? 'Fair' : value >= 40 ? 'Pass' : 'Needs more work');

function topicBreakdown(rows) {
  const topics = new Map();
  for (const row of rows) {
    const entry = topics.get(row.topic) || { topic: row.topic, score: 0, total: 0 };
    topics.set(row.topic, { ...entry, score: entry.score + row.score, total: entry.total + row.total });
  }
  return [...topics.values()].map((t) => ({ ...t, percent: percent(t.score, t.total) })).sort((a, b) => a.percent - b.percent);
}

const summarise = (rows, extra) => {
  const score = Math.round(rows.reduce((sum, r) => sum + r.score, 0) * 10) / 10;
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  const value = percent(score, total);
  return {
    score, total, percent: value, verdict: verdict(value),
    right: rows.filter((r) => r.outcome === 'right').length, partly: rows.filter((r) => r.outcome === 'partly').length,
    wrong: rows.filter((r) => r.outcome === 'wrong').length, unanswered: rows.filter((r) => r.outcome === 'unanswered').length,
    items: rows, topics: topicBreakdown(rows), markedAt: new Date().toISOString(), ...extra,
  };
};

/** Objective answers are marked here, instantly, from the key saved with the questions. */
function markObjective(quiz, answers) {
  const rows = quiz.questions.map((q, i) => {
    const given = answers[i];
    const answered = Number.isInteger(given);
    const right = answered && given === q.answerIndex;
    return { topic: q.topic, score: right ? 1 : 0, total: 1, outcome: !answered ? 'unanswered' : right ? 'right' : 'wrong' };
  });
  const weak = [...new Set(quiz.questions.filter((q, i) => rows[i].outcome !== 'right').map((q) => `${q.topic}: ${q.studyTip}`))].slice(0, 8);
  return summarise(rows, {
    summary: weak.length ? 'Review the topics below, then try the quiz again.' : 'You answered every question correctly.',
    studyTips: weak.length ? weak : ['Come back to these topics in a few days to check you still remember them.', 'Try essay questions on the same notes to practise explaining your answers.'],
    answeringGuide: quiz.answerGuide || [],
  });
}

async function markEssayQuiz(quiz, answers) {
  const marking = await markEssays(quiz.questions, answers);
  const rows = quiz.questions.map((q, i) => {
    const found = marking.marked.find((m) => m.index === i);
    const answered = Boolean(String(answers[i] || '').trim());
    const score = answered && found ? Math.min(q.marks, Math.max(0, Math.round(found.score * 2) / 2)) : 0;
    const share = score / q.marks;
    return {
      topic: q.topic, score, total: q.marks, outcome: !answered ? 'unanswered' : share >= 0.7 ? 'right' : share >= 0.4 ? 'partly' : 'wrong',
      feedback: found?.feedback || (answered ? '' : 'You did not answer this question.'),
      strengths: found?.strengths || [], missing: found?.missing || [], howToImprove: found?.howToImprove || '',
    };
  });
  return summarise(rows, { summary: marking.summary, studyTips: marking.studyTips, answeringGuide: marking.answeringGuide });
}

/** Work lives in memory, so after a restart anything left unfinished is released for the person to retry. */
async function releaseStuck(quiz) {
  if (!['generating', 'marking'].includes(quiz.status) || Date.now() - new Date(quiz.updatedAt) < STUCK_AFTER) return quiz;
  const next = quiz.status === 'marking'
    ? { status: 'ready', error: 'Marking was interrupted. Submit your answers again.' }
    : { status: 'failed', error: 'Preparing this quiz was interrupted. Create it again.' };
  return (await store.transition('quizzes', quiz._id, quiz.status, next)) || quiz;
}

export default function quizRoutes() {
  const router = Router();

  // Students and executives alike; an executive is also a student.
  const signedIn = handle(async (req, res, next) => {
    const session = await readSession(req);
    if (!session) return res.status(401).json({ message: 'Sign in to use quizzes.' });
    req.session = session;
    req.account = session.account;
    return next();
  });
  router.use('/quizzes', signedIn, handle(async (req, res, next) => {
    const { state } = await quizAccess(req.session);
    return state === 'open' ? next() : res.status(403).json({ code: `quiz-${state}`, message: ACCESS_MESSAGES[state] });
  }));

  /** Another person's quiz is reported as missing, so its existence is not revealed. */
  const own = handle(async (req, res, next) => {
    const quiz = await store.get('quizzes', req.params.id);
    if (!quiz || quiz.ownerId !== req.account._id || quiz.deleted) return res.status(404).json({ message: 'Quiz not found.' });
    req.quiz = await releaseStuck(quiz);
    return next();
  });

  router.get('/quizzes', handle(async (req, res) => {
    const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
    const pageSize = Math.max(1, Math.min(50, Number.parseInt(req.query.pageSize, 10) || 10));
    const list = await store.ownedPage('quizzes', req.account._id, {
      page, pageSize, omit: ['questions', 'answers', 'answerGuide', 'result', 'ownerId'], since: new Date(Date.now() - 86400000),
    });
    const usedToday = list.recent;
    const data = list.data.map((q) => ({ ...q, percent: q.status === 'marked' ? q.percent : null }));
    res.json({
      data, page, pageSize, total: list.total, ready: quizReady(),
      limits: { daily: dailyLimit(), usedToday, files: MAX_FILES, fileMb: MAX_FILE_MB, objective: QUESTION_LIMITS.objective, essay: QUESTION_LIMITS.essay },
    });
  }));

  const shape = z.object({
    type: z.enum(['objective', 'essay']), count: z.coerce.number().int().min(1).max(30),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'), title: z.string().trim().max(150).optional(),
  });

  router.post('/quizzes', perPerson(10, 'You are creating quizzes too quickly. Wait a few minutes.'), handle(async (req, res, next) => {
    if (!quizReady()) return res.status(503).json({ message: 'Quizzes are not switched on yet. An executive needs to finish setting them up.' });
    if (ai.full() || reading.full()) return busy(res);
    return next();
  }), receiveNotes, validate(shape), handle(async (req, res) => {
    const { type, count, difficulty, title } = req.body;
    if (count > QUESTION_LIMITS[type]) return res.status(400).json({ message: `Choose at most ${QUESTION_LIMITS[type]} ${type} questions.` });
    if (!req.files?.length) return res.status(400).json({ message: 'Upload at least one lecture note.' });
    const owner = req.account._id;
    // One at a time for each person, so quick repeated requests cannot slip past the daily limit.
    if (creating.has(owner)) return res.status(409).json({ message: 'Your last quiz is still being prepared.' });
    creating.add(owner);
    let queued = false;
    try {
      const yesterday = new Date(Date.now() - 86400000);
      const [mine, everyone, recent] = await Promise.all([
        store.countSince('quizzes', owner, yesterday),
        store.countSince('quizzes', null, yesterday),
        store.ownedPage('quizzes', owner, { page: 1, pageSize: 3, omit: ['questions', 'answers', 'result', 'answerGuide'] }),
      ]);
      if (mine >= dailyLimit()) return res.status(429).json({ message: `You can create ${dailyLimit()} quizzes a day. Try again tomorrow.` });
      if (everyone >= dailyTotal()) return busy(res, 'Today’s quiz limit for the whole association has been reached. Try again tomorrow.');
      if (recent.data.some((q) => q.status === 'generating' && Date.now() - new Date(q.updatedAt) < STUCK_AFTER)) {
        return res.status(409).json({ message: 'Your last quiz is still being prepared.' });
      }

      const notes = await reading.add(async () => {
        const read = [];
        for (const file of req.files) read.push(await noteText(file));
        return read;
      });
      const combined = notes.map((n) => `# ${n.name}\n${n.text}`).join('\n\n');
      if (combined.length < MIN_NOTE_CHARS) return res.status(400).json({ message: 'There is too little text to write questions from.' });
      if (combined.length > MAX_NOTE_CHARS) return res.status(400).json({ message: 'These notes are too long for one quiz. Upload fewer files, or split them (about 60 pages at a time).' });

      const quiz = await store.insert('quizzes', {
        ownerId: owner, type, difficulty, count, title: title || notes[0].name.replace(/\.\w+$/, ''),
        files: notes.map((n) => n.name), status: 'generating', attempts: 0, questions: [], answers: [], result: null, error: '',
      });
      queued = true;
      ai.add(() => writeQuestions({ notes: combined, type, count, difficulty }))
        .then((made) => store.transition('quizzes', quiz._id, 'generating', {
          status: 'ready', title: title || made.title, questions: made.questions, answerGuide: made.answerGuide, count: made.questions.length,
        }))
        .catch((error) => {
          console.error('Quiz generation failed:', error.cause?.message || error.message);
          return store.transition('quizzes', quiz._id, 'generating', { status: 'failed', error: error.friendly ? error.message : 'The quiz could not be prepared. Try again.' });
        })
        .catch((error) => console.error('Quiz could not be saved:', error.message))
        .finally(() => creating.delete(owner));
      return res.status(202).json({ data: view(quiz) });
    } finally {
      if (!queued) creating.delete(owner);
    }
  }));

  router.get('/quizzes/:id', own, (req, res) => res.json({ data: view(req.quiz) }));

  const answerShape = z.object({ answers: z.array(z.union([z.number().int().min(0).max(3), z.string().max(6000), z.null()])).max(30) });

  router.post('/quizzes/:id/submit', perPerson(30), own, validate(answerShape), handle(async (req, res) => {
    const quiz = req.quiz;
    // Sending the same submission again returns the same result instead of marking twice.
    if (['marked', 'marking'].includes(quiz.status)) return res.status(quiz.status === 'marked' ? 200 : 202).json({ data: view(quiz) });
    if (quiz.status !== 'ready') return res.status(409).json({ message: 'This quiz is not ready to be answered.' });
    const essay = quiz.type === 'essay';
    const answers = quiz.questions.map((q, i) => {
      const given = req.body.answers[i];
      if (essay) return typeof given === 'string' ? given.trim() : '';
      return Number.isInteger(given) ? given : null;
    });
    if (answers.every((a) => a === null || a === '')) return res.status(400).json({ message: 'Answer at least one question before submitting.' });
    if (essay && ai.full()) return busy(res, 'Many answers are being marked right now. Try again in a few minutes.');
    const claimed = await store.transition('quizzes', quiz._id, 'ready', { status: 'marking', answers, error: '' });
    if (!claimed) return res.status(202).json({ data: view(await store.get('quizzes', quiz._id)) });
    const finish = (result) => store.transition('quizzes', quiz._id, 'marking', { status: 'marked', result, attempts: (quiz.attempts || 0) + 1 });
    if (!essay) return res.json({ data: view(await finish(markObjective(quiz, answers))) });
    ai.add(() => markEssayQuiz(quiz, answers))
      .then(finish)
      .catch((error) => {
        console.error('Quiz marking failed:', error.cause?.message || error.message);
        // The answers are kept, so nothing has to be typed again.
        return store.transition('quizzes', quiz._id, 'marking', { status: 'ready', error: error.friendly ? error.message : 'Marking failed. Submit again.' });
      })
      .catch((error) => console.error('Quiz result could not be saved:', error.message));
    return res.status(202).json({ data: view(claimed) });
  }));

  router.post('/quizzes/:id/retake', perPerson(20), own, handle(async (req, res) => {
    if (req.quiz.status === 'ready') return res.json({ data: view(req.quiz) });
    if ((req.quiz.attempts || 0) >= MAX_ATTEMPTS) return res.status(409).json({ message: `Each quiz can be attempted ${MAX_ATTEMPTS} times. Create a new quiz to keep practising.` });
    const data = await store.transition('quizzes', req.quiz._id, 'marked', { status: 'ready', answers: [], result: null });
    return data ? res.json({ data: view(data) }) : res.status(409).json({ message: 'This quiz cannot be retaken right now.' });
  }));

  router.delete('/quizzes/:id', own, handle(async (req, res) => {
    // The content is erased; an empty marker stays so deleting does not reset the daily limit.
    await store.update('quizzes', req.quiz._id, { deleted: true, title: '', files: [], questions: [], answers: [], answerGuide: [], result: null });
    res.json({ message: 'Quiz deleted.' });
  }));

  return router;
}
