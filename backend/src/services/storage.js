/**
 * Safe file uploads. A file's real type is detected from its first bytes; the name and
 * Content-Type sent by the browser are never trusted, and stored names are generated here.
 */
import multer from 'multer';
import { Router } from 'express';
import { Files } from 'files-sdk';
import { neon } from 'files-sdk/neon';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

export const uploadsDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads');

const starts = (buffer, bytes, offset = 0) => bytes.every((byte, index) => buffer[offset + index] === byte);
const ascii = (value) => [...Buffer.from(value)];

export function detectType(buffer) {
  if (starts(buffer, [0xff, 0xd8, 0xff])) return { ext: '.jpg', mime: 'image/jpeg', kind: 'image' };
  if (starts(buffer, [0x89, 0x50, 0x4e, 0x47])) return { ext: '.png', mime: 'image/png', kind: 'image' };
  if (starts(buffer, ascii('GIF8'))) return { ext: '.gif', mime: 'image/gif', kind: 'image' };
  if (starts(buffer, ascii('RIFF')) && starts(buffer, ascii('WEBP'), 8)) return { ext: '.webp', mime: 'image/webp', kind: 'image' };
  if (starts(buffer, ascii('%PDF-'))) return { ext: '.pdf', mime: 'application/pdf', kind: 'document' };
  if (starts(buffer, ascii('ftyp'), 4)) return { ext: '.mp4', mime: 'video/mp4', kind: 'video' };
  if (starts(buffer, [0x1a, 0x45, 0xdf, 0xa3])) return { ext: '.webm', mime: 'video/webm', kind: 'video' };
  if (starts(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    // Office files are zip archives; their folder names identify which kind.
    const listing = buffer.toString('latin1');
    if (listing.includes('word/')) return { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'document' };
    if (listing.includes('xl/')) return { ext: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'document' };
    if (listing.includes('ppt/')) return { ext: '.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'document' };
  }
  return null;
}

/*
 * Files live in Neon Object Storage (a private bucket). Without storage credentials they are kept
 * on local disk, which is only suitable for development. The database always stores paths of the
 * form /uploads/<folder>/<name>, whichever is in use.
 */
export const objectStorageReady = () => Boolean(process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);

let client;
const bucket = () => {
  client = client || new Files({ adapter: neon({ bucket: process.env.STORAGE_BUCKET || 'uploads' }) });
  return client;
};

/** Returns the object key for a stored path, or '' if the path is not one of ours. */
const keyFor = (path) => /^\/uploads\/([\w-]+\/[\w-]+\.[a-z0-9]+)$/.exec(String(path))?.[1] || '';

export async function saveFile(folder, buffer, type) {
  const name = `${Date.now()}-${randomUUID()}${type.ext}`;
  if (objectStorageReady()) {
    await bucket().upload(`${folder}/${name}`, buffer, { contentType: type.mime });
  } else {
    await mkdir(join(uploadsDir, folder), { recursive: true });
    await writeFile(join(uploadsDir, folder, name), buffer);
  }
  return `/uploads/${folder}/${name}`;
}

export async function readStoredFile(path) {
  const key = keyFor(path);
  if (!key) throw Object.assign(new Error('File not found.'), { status: 404 });
  if (!objectStorageReady()) return readFile(join(uploadsDir, key));
  const file = await bucket().download(key);
  return Buffer.from(await file.arrayBuffer());
}

export async function removeFile(path) {
  const key = keyFor(path);
  if (!key) return;
  if (objectStorageReady()) await bucket().delete(key);
  else await rm(join(uploadsDir, key), { force: true });
}

/** Public media: redirects to a short-lived signed link. The private folder is never served here. */
export function mediaRoutes() {
  const router = Router();
  router.get('/:folder/:name', async (req, res, next) => {
    try {
      const { folder, name } = req.params;
      const key = keyFor(`/uploads/${folder}/${name}`);
      if (!key || folder.toLowerCase() === 'private') return res.status(404).json({ message: 'Not found.' });
      if (!objectStorageReady()) return next(); // served from disk
      const url = await bucket().url(key, { expiresIn: 3600 });
      res.set('Cache-Control', 'public, max-age=300');
      return res.redirect(302, url);
    } catch (error) { return next(error); }
  });
  return router;
}

const reject = (res, message) => res.status(400).json({ message });

/*
 * Uploads are held in memory while they are checked. Capping how much can be in flight at once stops
 * many large uploads together from running the server out of memory.
 */
const BUDGET = (Number(process.env.UPLOAD_BUDGET_MB) || 160) * 1024 * 1024;
let inFlight = 0;
export function uploadBudget(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  const size = Number(req.headers['content-length']) || 5 * 1024 * 1024;
  if (inFlight > 0 && inFlight + size > BUDGET) {
    res.set('Retry-After', '15');
    return res.status(503).json({ message: 'Many files are being uploaded right now. Try again in a few seconds.' });
  }
  inFlight += size;
  res.once('close', () => { inFlight -= size; });
  return next();
}

/** Reads one file into memory, checking its real type. Nothing is written yet. */
export const receiveFile = (field, { kinds = ['image'], maxMb = 5 } = {}) => {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxMb * 1024 * 1024, files: 1, fields: 80 } }).single(field);
  return (req, res, next) => uploadBudget(req, res, () => upload(req, res, (error) => {
    if (error) return reject(res, error.code === 'LIMIT_FILE_SIZE' ? `The file must be ${maxMb} MB or smaller.` : 'File upload failed.');
    if (req.file) {
      req.fileType = detectType(req.file.buffer);
      if (!req.fileType || !kinds.includes(req.fileType.kind)) return reject(res, `Upload a supported ${kinds.join(' or ')} file.`);
    }
    next();
  }));
};

const safeExistingPath = (value) => {
  if (typeof value !== 'string') return '';
  const path = value.trim();
  if (/^\/uploads\/[\w-]+\/[\w.-]+$/.test(path) && !path.includes('..')) return path;
  return /^https:\/\//i.test(path) ? path : '';
};

/** Normalises a multipart or JSON body so `field` holds the stored file's path. */
export const acceptUpload = (folder, field, options) => {
  const receive = receiveFile(field, options);
  return (req, res, next) => receive(req, res, () => {
    req.body = req.body || {};
    const multipart = Boolean(req.is('multipart/form-data'));
    if (multipart) Object.keys(req.body).forEach((key) => { if (req.body[key] === '') delete req.body[key]; });
    // When editing, the app names the text fields that were emptied on purpose.
    const cleared = req.method === 'PUT' ? String(req.body.clearFields || '').split(',').filter((key) => /^[a-zA-Z]{1,40}$/.test(key) && key !== field) : [];
    delete req.body.clearFields;
    cleared.forEach((key) => { req.body[key] = ''; });
    const existing = safeExistingPath(req.body.existingImage ?? (multipart ? '' : req.body[field]));
    delete req.body.existingImage;
    if (existing) req.body[field] = existing;
    else delete req.body[field];
    if (req.file) req.body[field] = 'pending-upload';
    next();
  });
};

/** Runs after validation, so rejected requests never leave files behind. */
export const commitUpload = (folder, field) => async (req, res, next) => {
  try {
    if (req.file) req.body[field] = await saveFile(folder, req.file.buffer, req.fileType);
    next();
  } catch (error) { next(error); }
};
