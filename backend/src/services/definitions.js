/**
 * Admin-editable settings: the membership form, the ID card and the public website details.
 * Defaults apply until an executive saves a change.
 */
import { store } from '../store.js';

const field = (id, label, type, extra = {}) => ({ id, label, type, required: true, enabled: true, builtin: true, options: [], ...extra });
/** `locked` fields cannot be removed because the ID card and verification depend on them. */
const core = (id, label, type, extra) => field(id, label, type, { locked: true, ...extra });

export const DEFAULT_FORMS = {
  membership: {
    key: 'membership',
    title: 'CUAITS Membership Registration Form',
    price: 80,
    fields: [
      core('firstName', 'First name', 'text'),
      core('middleName', 'Middle name', 'text', { required: false }),
      core('surname', 'Surname', 'text'),
      core('sex', 'Sex', 'select', { options: ['Male', 'Female'] }),
      field('maritalStatus', 'Marital status', 'select', { options: ['Single', 'Married'] }),
      field('dateOfBirth', 'Date of birth', 'date'),
      field('nationality', 'Nationality', 'text'),
      field('religion', 'Religion', 'text'),
      core('studentId', 'Student ID number', 'text'),
      core('programme', 'Program', 'text'),
      field('yearOfAdmission', 'Year of admission', 'number'),
      core('universityEmail', 'University email', 'email'),
      core('level', 'Level', 'select', { options: ['1', '2', '3', '4'] }),
      field('modeOfStudy', 'Mode of study', 'select', { options: ['Full-time', 'Part-time'] }),
      field('phone', 'Phone number', 'phone'),
      field('alternativePhone', 'Alternative phone number', 'phone', { required: false }),
      field('address', 'Residential address', 'textarea'),
      field('nextOfKinName', 'Emergency contact name', 'text'),
      field('nextOfKinRelationship', 'Relationship to emergency contact', 'text'),
      field('nextOfKinPhone', 'Emergency contact phone number', 'phone'),
      field('interests', 'Areas of interest', 'multiselect', { options: [] }),
      field('skills', 'Skills', 'textarea'),
      field('motivation', 'Why do you want to join CUAITS?', 'textarea'),
      core('signature', 'Signature (type your full name)', 'text'),
      core('declarationDate', 'Declaration date', 'date'),
      core('photo', 'Passport photograph', 'photo'),
    ],
  },
  nomination: {
    key: 'nomination',
    title: 'CUAITS Presidential Nomination Form',
    price: 0,
    fields: [
      core('fullName', 'Full name', 'text'),
      core('studentId', 'Student ID number', 'text'),
      core('programme', 'Program', 'text'),
      core('level', 'Level', 'select', { options: ['1', '2', '3', '4'] }),
      field('sex', 'Sex', 'select', { options: ['Male', 'Female'] }),
      field('dateOfBirth', 'Date of birth', 'date'),
      core('universityEmail', 'University email', 'email'),
      field('phone', 'Phone number', 'phone'),
      field('cgpa', 'Current CGPA', 'text', { required: false }),
      field('positionsHeld', 'Leadership positions held', 'textarea', { required: false }),
      field('vision', 'Your vision for CUAITS', 'textarea'),
      field('manifesto', 'Your manifesto', 'textarea'),
      core('photo', 'Passport photograph', 'photo'),
      core('signature', 'Signature', 'text'),
      core('declarationDate', 'Declaration date', 'date'),
    ],
  },
  idCard: {
    key: 'idCard',
    title: 'CUAITS Member ID Card',
    price: 0,
    fields: [
      core('photo', 'Photograph', 'photo'),
      core('fullName', 'Full name', 'text'),
      core('studentId', 'Student ID', 'text'),
      field('programme', 'Program', 'text'),
      field('level', 'Level', 'text'),
      field('sex', 'Sex', 'text'),
      field('position', 'Position', 'text'),
      field('academicYear', 'Academic year', 'text'),
    ],
  },
};

/** Names students may choose from. An empty list means executives have not added any yet. */
export const activePrograms = async () => (await store.all('programs')).filter((p) => p.active !== false).map((p) => p.name);
export const PROGRAM_MESSAGE = 'Choose your program from the list.';

/** Brings a form saved by an earlier version up to the current built-in fields. */
function upgrade(form) {
  if (form.key !== 'membership') return form;
  const defaults = DEFAULT_FORMS.membership.fields;
  const pick = (id) => defaults.find((f) => f.id === id);
  let fields = form.fields.filter((f) => f.id !== 'otherEmail');
  if (!fields.some((f) => f.id === 'firstName')) {
    const at = Math.max(0, fields.findIndex((f) => f.id === 'fullName'));
    fields = fields.filter((f) => f.id !== 'fullName');
    fields.splice(at, 0, pick('firstName'), pick('middleName'), pick('surname'));
  }
  if (!fields.some((f) => f.id === 'yearOfAdmission')) {
    const at = fields.findIndex((f) => f.id === 'universityEmail');
    fields.splice(at < 0 ? fields.length : at, 0, pick('yearOfAdmission'));
  }
  return { ...form, fields: fields.map((f) => (/next of kin/i.test(f.label) && pick(f.id) ? { ...f, label: pick(f.id).label } : f)) };
}

/** Names that differ only in capitals, spacing or punctuation count as the same ("B.Sc. IT" and "BSc IT"). */
export const nameKey = (value) => String(value || '').toLowerCase().replace(/&/g, 'and').replace(/[\s.,'’_()\-]+/g, '');
export const tidyName = (value) => String(value || '').replace(/\s+/g, ' ').trim();
export const findProgram = async (value) => (await store.all('programs')).find((p) => nameKey(p.name) === nameKey(value));

const taken = (program) => Object.assign(new Error(program.active === false
  ? `“${program.name}” already exists in the system but is not open for selection. Contact an executive.`
  : `“${program.name}” already exists in the system. Choose it from the dropdown.`), { status: 409 });

/** Adds a program that someone typed. An existing one is refused, so the list never holds it twice. */
export async function createProgram(typed, addedBy) {
  const name = tidyName(typed);
  const existing = await findProgram(name);
  if (existing) throw taken(existing);
  try {
    await store.insert('programs', { name, key: nameKey(name), code: '', department: 'Technology and Engineering', active: true, addedBy });
  } catch (error) {
    // Someone else added the same name at the same moment; the database allows only one.
    if (error.status !== 409) throw error;
    throw taken((await findProgram(name)) || { name });
  }
  return name;
}

export async function getForm(key) {
  const saved = await store.find('formDefinitions', (item) => item.key === key);
  return upgrade(saved || DEFAULT_FORMS[key]);
}

/** The expiry date printed on ID cards unless a member has their own. */
export async function saveCardExpiry(expiryDate) {
  const saved = await store.find('formDefinitions', (item) => item.key === 'idCard');
  if (saved) return store.update('formDefinitions', saved._id, { expiryDate });
  return store.insert('formDefinitions', { ...DEFAULT_FORMS.idCard, expiryDate });
}

export async function saveForm(key, values) {
  const saved = await store.find('formDefinitions', (item) => item.key === key);
  // Locked fields are always restored, whatever was submitted.
  const locked = DEFAULT_FORMS[key].fields.filter((f) => f.locked);
  const submitted = values.fields.filter((f) => !locked.some((l) => l.id === f.id));
  const kept = locked.map((l) => ({ ...l, label: values.fields.find((f) => f.id === l.id)?.label || l.label }));
  const order = values.fields.map((f) => f.id);
  const position = (f) => (order.includes(f.id) ? order.indexOf(f.id) : order.length);
  const fields = [...kept, ...submitted.map((f) => ({
    ...f, locked: false, builtin: DEFAULT_FORMS[key].fields.some((d) => d.id === f.id),
  }))].sort((a, b) => position(a) - position(b));
  const record = { key, title: values.title, price: values.price, fields };
  return saved ? store.update('formDefinitions', saved._id, record) : store.insert('formDefinitions', record);
}

/** The uploaded picture design for a form; an empty page list restores the built-in design. */
export async function saveTemplate(key, template) {
  const saved = await store.find('formDefinitions', (item) => item.key === key);
  if (saved) return store.update('formDefinitions', saved._id, { template });
  return store.insert('formDefinitions', { ...DEFAULT_FORMS[key], template });
}

export const DEFAULT_SITE = {
  // The association's published details; executives can change them under Website content.
  emails: ['cuassociationofitstudents@gmail.com'], phones: ['+232 99 943 646', '+232 73 353 190'],
  address: 'New Building, Central University', officeHours: '', mapUrl: '',
  about: 'The Central University Association of Information Technology Students (CUAITS) is dedicated to fostering a dynamic and inclusive community where students are empowered to learn, innovate, and grow within the field of technology.',
  social: { facebook: '', instagram: '', x: '', linkedin: '', youtube: '', tiktok: '', whatsapp: '' },
};

export async function getSite() {
  const saved = (await store.all('siteSettings'))[0];
  return { ...DEFAULT_SITE, ...saved, social: { ...DEFAULT_SITE.social, ...saved?.social } };
}

export async function saveSite(values) {
  const saved = (await store.all('siteSettings'))[0];
  return saved ? store.update('siteSettings', saved._id, values) : store.insert('siteSettings', values);
}
