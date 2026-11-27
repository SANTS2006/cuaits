/** Creates or resets the executive account. It adds no sample data. */
import 'dotenv/config';
import { saveAdmin } from './bootstrap.js';
import { closeDatabase } from './db.js';

try {
  const admin = await saveAdmin();
  console.log(`Executive account ready: ${admin.email}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
