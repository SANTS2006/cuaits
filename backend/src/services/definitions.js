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
      core('fullName', 'Full name', 'text'),
      core('sex', 'Sex', 'select', { options: ['Male', 'Female'] }),
      field('maritalStatus', 'Marital status', 'select', { options: ['Single', 'Married'] }),
      field('dateOfBirth', 'Date of birth', 'date'),
      field('nationality', 'Nationality', 'text'),
      field('religion', 'Religion', 'text'),
      core('studentId', 'Student ID number', 'text'),
      core('programme', 'Program', 'text'),
      core('universityEmail', 'University email', 'email'),
      core('level', 'Level', 'select', { options: ['1', '2', '3', '4'] }),
      field('modeOfStudy', 'Mode of study', 'select', { options: ['Full-time', 'Part-time'] }),
      field('phone', 'Phone number', 'phone'),
      field('alternativePhone', 'Alternative phone number', 'phone', { required: false }),
      field('otherEmail', 'Other university email', 'email', { required: false }),
      field('address', 'Residential address', 'textarea'),
      field('nextOfKinName', 'Next of kin name', 'text'),
      field('nextOfKinRelationship', 'Relationship to next of kin', 'text'),
      field('nextOfKinPhone', 'Next of kin phone number', 'phone'),
      field('interests', 'Areas of interest', 'multiselect', { options: [] }),
      field('skills', 'Skills', 'textarea'),
      field('motivation', 'Why do you want to join CUAITS?', 'textarea'),
      core('signature', 'Signature (type your full name)', 'text'),
      core('declarationDate', 'Declaration date', 'date'),
      core('photo', 'Passport photograph', 'photo'),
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

export async function getForm(key) {
  const saved = await store.find('formDefinitions', (item) => item.key === key);
  return saved || DEFAULT_FORMS[key];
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
