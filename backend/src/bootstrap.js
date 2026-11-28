/** Creates the first executive account from ADMIN_EMAIL and ADMIN_PASSWORD. */
import bcrypt from './lib/password.js';
import { store } from './store.js';
import { isUniversityEmail, strongPassword } from './lib/validation.js';

export async function saveAdmin() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!isUniversityEmail(email)) throw new Error('ADMIN_EMAIL must be a central.edu.sl address.');
  if (password.length < 12 || !strongPassword.safeParse(password).success || /changeme|change-this|password/i.test(password)) {
    throw new Error('ADMIN_PASSWORD must be a unique password of at least 12 characters with letters and numbers.');
  }
  const existing = await store.find('admins', (admin) => admin.email === email);
  const values = { name: process.env.ADMIN_NAME || 'CUAITS President', email, password: await bcrypt.hash(password, 12), role: 'super-admin' };
  if (existing) return store.update('admins', existing._id, { ...values, tokenVersion: (existing.tokenVersion || 0) + 1 });
  return store.insert('admins', values);
}
