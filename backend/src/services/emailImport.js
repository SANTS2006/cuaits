/** Pulls email addresses out of typed text and uploaded PDF, Excel, Word or CSV files. */
import { unzipSync, strFromU8 } from 'fflate';
import { extractText, getDocumentProxy } from 'unpdf';
import { isUniversityEmail } from '../lib/validation.js';

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const MAX_UNZIPPED = 30 * 1024 * 1024;

export function splitEmails(text) {
  const found = [...new Set((String(text || '').match(EMAIL_PATTERN) || []).map((email) => email.toLowerCase().replace(/\.+$/, '')))];
  return { valid: found.filter(isUniversityEmail), invalid: found.filter((email) => !isUniversityEmail(email)) };
}

const officeText = (buffer) => {
  let total = 0;
  const parts = unzipSync(new Uint8Array(buffer), {
    filter: (file) => {
      const wanted = /^(word\/(document|header\d*|footer\d*)\.xml|xl\/(sharedStrings|worksheets\/sheet\d+)\.xml|ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml)$/.test(file.name);
      if (wanted) total += file.originalSize;
      if (total > MAX_UNZIPPED) throw Object.assign(new Error('This file is too large to read.'), { status: 400 });
      return wanted;
    },
  });
  // Slides are put in order (slide2 before slide10).
  const ordered = Object.keys(parts).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((name) => parts[name]);
  return ordered.map((bytes) => strFromU8(bytes)
    // Paragraphs, rows and cells separate values; formatting runs inside a word do not.
    .replace(/<\/(w:p|w:tc|a:p|si|c|row)>|<w:(tab|br)\/>/g, ' ')
    .replace(/<[^>]+>/g, '')).join(' ');
};

export async function textFromFile(file, type) {
  if (type?.ext === '.pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  }
  if (['.docx', '.xlsx', '.pptx'].includes(type?.ext)) return officeText(file.buffer);
  return file.buffer.toString('utf8'); // CSV or plain text
}
