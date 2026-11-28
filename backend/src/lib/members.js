import { store } from '../store.js';

/** Shared helpers that shape member records for responses. */
export const academicYearFor = (date = new Date()) => {
  const year = date.getFullYear();
  return date.getMonth() >= 8 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
};
/** Google sign-ups once received a made-up ID; it does not count as a student ID. */
export const realStudentId = (student) => (/^G-\d+$/.test(student.studentId || '') ? '' : student.studentId || '');
/** New accounts must add their student ID, phone number, program and level before doing anything else. */
export const needsProfile = (student) => !(student.registrationCompletedAt || student.memberNumber)
  && !(realStudentId(student) && student.phone && (student.programme || student.idCard?.programme) && (student.level || student.idCard?.level));

export const DEPARTMENT = 'Technology and Engineering';
export const FACULTY = 'Science and Technology';

/** First, middle and surname. Older records are worked out from the full name, surname last. */
export const nameParts = (student, fullName) => {
  if (student.nameParts) return { firstName: student.firstName || '', middleName: student.middleName || '', surname: student.surname || '' };
  const words = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  return { firstName: words[0] || '', middleName: words.slice(1, -1).join(' '), surname: words.length > 1 ? words[words.length - 1] : '' };
};

/** The picture shown on the profile icon. An empty string means the student removed it. */
export const profilePicture = (student) => (student.profilePhoto ?? (student.avatar || student.idCard?.photo || student.photo || ''));

export const registrationCard = (student) => {
  const fullName = String(student.fullName || [student.surname, student.firstName, student.otherNames].filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
  return {
    fullName,
    studentId: student.studentId || '',
    programme: student.programme || student.department || '',
    level: student.level || '',
    sex: student.sex || '',
    position: student.position || 'Member',
    photo: student.photo || '',
    academicYear: student.academicYear || academicYearFor(),
  };
};
export const studentView = (student) => {
  const idCard = student.idCard && student.idCard.fullName ? student.idCard : registrationCard(student);
  return {
  id: student._id,
  fullName: idCard.fullName || student.fullName,
  avatar: student.avatar || '',
  ...nameParts(student, idCard.fullName || student.fullName),
  profileImage: profilePicture(student),
  department: DEPARTMENT,
  formNumber: student.formNumber || '',
  otherNames: student.otherNames || '',
  studentId: realStudentId({ studentId: idCard.studentId || student.studentId }),
  needsProfile: needsProfile(student),
  email: student.email,
  phone: student.phone || '',
  sex: idCard.sex || student.sex || '',
  dateOfBirth: student.dateOfBirth || '',
  placeOfBirth: student.placeOfBirth || '',
  nationality: student.nationality || '',
  address: student.address || '',
  faculty: student.faculty || FACULTY,
  programme: idCard.programme || student.programme || student.department || '',
  level: idCard.level || student.level || '',
  yearOfAdmission: student.yearOfAdmission || '',
  departmentLevel: [DEPARTMENT, idCard.level || student.level ? `Year ${idCard.level || student.level}` : ''].filter(Boolean).join(' · '),
  photo: idCard.photo || student.photo || '',
  position: idCard.position || student.position || 'Member',
  nextOfKinName: student.nextOfKinName || '',
  nextOfKinRelationship: student.nextOfKinRelationship || '',
  nextOfKinPhone: student.nextOfKinPhone || '',
  maritalStatus: student.maritalStatus || '',
  religion: student.religion || '',
  universityEmail: student.universityEmail || student.email || '',
  otherEmail: student.otherEmail || '',
  alternativePhone: student.alternativePhone || '',
  modeOfStudy: student.modeOfStudy || '',
  interests: student.interests || [],
  interestOther: student.interestOther || '',
  skills: student.skills || '',
  motivation: student.motivation || '',
  customFields: student.customFields || {},
  signature: student.signature || '',
  declarationDate: student.declarationDate || '',
  officialUse: {
    memberNumber: student.memberNumber || student.formNumber || '',
    approvedBy: student.officialApprovedBy || '',
    position: student.officialPosition || '',
    signature: student.officialSignature || '',
    date: student.officialDate || '',
  },
  membershipStatus: student.membershipStatus || 'none',
  membershipAppliedAt: student.membershipAppliedAt || null,
  membershipNotes: student.membershipNotes || '',
  memberNumber: student.memberNumber || '',
  cardIssuedAt: student.cardIssuedAt || null,
  cardSentAt: student.cardSentAt || null,
  cardIssuedBy: student.cardIssuedBy || '',
  registrationCompletedAt: student.registrationCompletedAt || null,
  academicYear: idCard.academicYear || student.academicYear || '',
  idCard,
  };
};
export const publicMemberView = (student) => {
  const view = studentView(student);
  return {
    memberNumber: view.memberNumber,
    fullName: view.fullName,
    studentId: view.studentId,
    programme: view.programme,
    level: view.level,
    sex: view.sex,
    position: view.position,
    photo: view.photo,
    academicYear: view.academicYear,
    membershipStatus: view.membershipStatus,
    cardIssuedAt: view.cardIssuedAt || null,
    idCard: view.idCard,
  };
};
export const withPayerProfile = async (records) => {
  const students = await store.all('students');
  const byId = Object.fromEntries(students.map((item) => [item._id, item]));
  return records.map((record) => {
    const student = byId[record.studentRef];
    if (!student) return record;
    return {
      ...record,
      studentName: student.fullName || record.studentName,
      studentId: student.studentId || record.studentId,
      studentEmail: student.email || record.studentEmail,
      memberNumber: student.memberNumber || record.memberNumber || '',
      registrationCompletedAt: student.registrationCompletedAt || null,
      cardIssuedAt: student.cardIssuedAt || record.cardSentAt || null,
    };
  });
};
export const latestFormFee = async (studentId, purpose = 'membership') => {
  const fees = (await store.all('formFees')).filter((item) => item.studentRef === studentId && (item.purpose || 'membership') === purpose);
  return fees.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;
};
/** CUAITS-<year>-001, 002 and so on, in the order registration forms are submitted. */
export const nextMemberNumber = async () => {
  const prefix = `CUAITS-${new Date().getFullYear()}-`;
  const highest = (await store.all('students'))
    .flatMap((item) => [String(item.memberNumber || ''), String(item.formNumber || '')])
    .filter((number) => number.startsWith(prefix))
    .reduce((max, number) => Math.max(max, Number(number.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(highest + 1).padStart(3, '0')}`;
};
