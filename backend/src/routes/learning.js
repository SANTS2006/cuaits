/** Past questions: private files, uploaded by executives and downloadable by active members. */
import { Router } from 'express';
import { z } from 'zod';
import { store } from '../store.js';
import { auth, activeMember, isActiveMember } from '../lib/session.js';
import { notify } from '../services/notifications.js';
import { handle, text, validate } from '../lib/validation.js';
import { readStoredFile, receiveFile, removeFile, saveFile } from '../services/storage.js';

export const SEMESTERS = ['First semester', 'Second semester'];
export const LEVELS = ['Year 1', 'Year 2', 'Year 3', 'Year 4'];
export const EXAM_TYPES = ['Test', 'Exam'];

const group = { program: text(150), semester: z.enum(SEMESTERS), level: z.enum(LEVELS), examType: z.enum(EXAM_TYPES) };
const paperShape = z.object({ ...group, course: text(150), year: z.string().trim().regex(/^$|^\d{4}(\/\d{4})?$/, 'Use a year such as 2025 or 2025/2026.').optional() });
const courseKey = (c) => [c.program, c.semester, c.level, c.examType, c.course.toLowerCase()].join('|');
const withoutPath = ({ path, ...paper }) => paper;

export default function learningRoutes() {
  const router = Router();

  router.get('/courses', auth, handle(async (req, res) => res.json({ data: (await store.all('courses')).sort((a, b) => a.course.localeCompare(b.course)) })));

  router.get('/past-papers', activeMember, handle(async (req, res) => {
    res.json({ data: (await store.all('pastPapers')).reverse().map(withoutPath) });
  }));

  router.post('/past-papers', auth, receiveFile('file', { kinds: ['image', 'document'], maxMb: 25 }), validate(paperShape), handle(async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Choose a document or picture to upload.' });
    // A course typed for the first time is added to the list for the same program, semester, level and exam type.
    const course = req.body.course.replace(/\s+/g, ' ').trim();
    const wanted = courseKey({ ...req.body, course });
    const existing = await store.find('courses', (c) => courseKey(c) === wanted);
    if (!existing) {
      const { year, ...details } = req.body;
      await store.insert('courses', { ...details, course });
    }
    const paper = await store.insert('pastPapers', {
      ...req.body, course: existing?.course || course, year: req.body.year || '', path: await saveFile('private', req.file.buffer, req.fileType),
      mimeType: req.fileType.mime, size: req.file.size, originalName: String(req.file.originalname).replace(/[^\w.\- ()]/g, '_').slice(0, 160), uploadedBy: req.admin.name,
    });
    // Only active members can open past questions, so only they are told.
    const members = (await store.all('students')).filter(isActiveMember).map((s) => s._id);
    const title = `New past question: ${paper.course}`;
    const body = `${paper.program} · ${paper.level} · ${paper.semester} · ${paper.examType}`;
    if (members.length) await notify({ audience: 'selected', recipients: members, type: 'past-paper', title, body, href: '/dashboard/past-questions', refId: paper._id });
    await notify({ audience: 'admins', exclude: [req.admin._id], type: 'past-paper', title, body, href: '/admin/past-questions', refId: paper._id });
    return res.status(201).json({ data: withoutPath(paper) });
  }));

  router.get('/past-papers/:id/file', activeMember, handle(async (req, res) => {
    const paper = await store.get('pastPapers', req.params.id);
    if (!paper) return res.status(404).json({ message: 'Not found.' });
    const contents = await readStoredFile(paper.path);
    res.attachment(paper.originalName);
    res.set({ 'Content-Type': paper.mimeType, 'X-Content-Type-Options': 'nosniff' });
    return res.send(contents);
  }));

  router.delete('/past-papers/:id', auth, handle(async (req, res) => {
    const paper = await store.remove('pastPapers', req.params.id);
    if (!paper) return res.status(404).json({ message: 'Not found.' });
    await removeFile(paper.path).catch((error) => console.error('Stored file was not deleted:', error.message));
    return res.status(204).end();
  }));

  return router;
}
