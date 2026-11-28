/**
 * Executives are members too. Their membership details (payments, registration form and ID card)
 * live on a student record with the same email; it is created the first time they open Membership.
 * Signing in still opens the executive account.
 */
import bcrypt from './password.js';
import { randomBytes } from 'node:crypto';
import { store } from '../store.js';

const byEmail = (email) => store.find('students', (s) => String(s.email).toLowerCase() === String(email).toLowerCase());

export async function memberRecordFor(admin) {
  let record = await byEmail(admin.email);
  if (!record) {
    const wanted = String(admin.studentId || '').toLowerCase();
    const idFree = wanted && !(await store.find('students', (s) => String(s.studentId || '').toLowerCase() === wanted));
    try {
      record = await store.insert('students', {
        fullName: admin.name, email: admin.email, studentId: idFree ? admin.studentId : '', phone: admin.phone || '', programme: '',
        departmentLevel: '', membershipStatus: 'none', executiveMember: true,
        // Never used to sign in: the executive account takes precedence for this email.
        password: await bcrypt.hash(randomBytes(32).toString('hex'), 12),
      });
    } catch (error) {
      // Two requests at once: the other one created it first.
      record = error.status === 409 ? await byEmail(admin.email) : null;
      if (!record) throw error;
    }
  }
  // Lets the executive receive the notifications addressed to their membership record.
  if (admin.memberId !== record._id) await store.update('admins', admin._id, { memberId: record._id });
  return record;
}
