import 'dotenv/config';
import pg from 'pg';

/**
 * Shared PostgreSQL (Neon) connection pool and schema setup.
 * Each collection is its own table: a text primary key plus a JSONB document,
 * with database-level unique indexes where duplicates must never happen.
 */
export const collections = [
  'admins', 'students', 'announcements', 'events', 'leadership', 'complaints', 'contactMessages',
  'memberships', 'subscribers', 'galleryImages', 'eventRsvps', 'products', 'orders', 'formFees',
  'verifiedStudents', 'emailCodes', 'passwordResets', 'notifications', 'contributions', 'records',
  'formDefinitions', 'siteSettings', 'auditLogs', 'elections', 'votes', 'programs', 'emailChanges', 'payouts', 'payoutAccounts', 'blogs', 'pageContent', 'courses', 'pastPapers', 'communityRoom', 'communityKeys', 'communityMessages', 'communityFiles', 'communityBans', 'donations', 'pushSubscriptions', 'pushKeys', 'quizzes', 'idempotency', 'quizSettings', 'moneyEvents', 'revokedSessions', 'nominations', 'nominationSettings', 'articleLikes', 'articleComments', 'articleShares',
];

/** Unique JSON fields per collection (case-insensitive; blank values are ignored). */
const uniqueFields = {
  admins: ['email'],
  students: ['email', 'studentId', 'memberNumber', 'formNumber'],
  payouts: ['requestId'],
  communityRoom: ['name'],
  pushKeys: ['name'],
  pushSubscriptions: ['endpointHash'],
  communityKeys: ['userId'],
  pageContent: ['page'],
  verifiedStudents: ['email'],
  subscribers: ['email'],
  programs: ['name', 'key'],
  idempotency: ['key'],
  quizSettings: ['key'],
  nominationSettings: ['key'],
  nominations: ['key'], // one form for each student in an academic year
  revokedSessions: ['jti'],
  articleLikes: ['key'], // one like for each person on an article
  courses: ['key'], // one course name for each program, semester, level and exam type
  votes: ['voterKey', 'accountKey'], // one vote per email, and per account, in each election
};

// Tests point DB_SCHEMA at a throwaway schema so they never touch real records.
const schema = /^[a-z_][a-z0-9_]*$/.test(process.env.DB_SCHEMA || '') ? process.env.DB_SCHEMA : 'public';

export const tableName = (collection) => {
  if (!collections.includes(collection)) throw new Error(`Unknown collection: ${collection}`);
  return `"${schema}"."cuaits_${collection.toLowerCase()}"`;
};

let pool;
export const getPool = () => {
  if (pool) return pool;
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const url = new URL(process.env.DATABASE_URL);
  // Always verify the server certificate on hosted databases.
  if (url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'verify-full');
  pool = new pg.Pool({ connectionString: url.toString(), max: Number(process.env.DB_POOL_MAX) || 20, idleTimeoutMillis: 30000, connectionTimeoutMillis: Number(process.env.DB_WAIT_MS) || 45000 });
  pool.on('error', (error) => console.error('Idle database connection error:', error.message));
  return pool;
};

let ready;
/** Creates any missing tables and indexes. Safe to call repeatedly. */
export const ensureSchema = () => {
  ready = ready || (async () => {
    const statements = [`CREATE SCHEMA IF NOT EXISTS "${schema}"`];
    for (const name of collections) {
      statements.push(`CREATE TABLE IF NOT EXISTS ${tableName(name)} (
        id text PRIMARY KEY,
        data jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      for (const field of uniqueFields[name] || []) {
        statements.push(`CREATE UNIQUE INDEX IF NOT EXISTS "cuaits_${name.toLowerCase()}_${field.toLowerCase()}_uq"
          ON ${tableName(name)} (lower(data->>'${field}')) WHERE coalesce(data->>'${field}', '') <> ''`);
      }
    }
    // Each person's quizzes are listed and counted without reading anyone else's.
    statements.push(`CREATE INDEX IF NOT EXISTS "cuaits_quizzes_owner_idx" ON ${tableName('quizzes')} ((data->>'ownerId'), created_at DESC)`);
    statements.push(`CREATE INDEX IF NOT EXISTS "cuaits_quizzes_created_idx" ON ${tableName('quizzes')} (created_at DESC)`);
    statements.push(`CREATE INDEX IF NOT EXISTS "cuaits_auditlogs_created_idx" ON ${tableName('auditLogs')} (created_at DESC)`);
    // Paged lists are read newest first, so they need an index on the creation time.
    for (const name of ['communityMessages', 'notifications']) {
      statements.push(`CREATE INDEX IF NOT EXISTS "cuaits_${name.toLowerCase()}_createdat_idx" ON ${tableName(name)} ((data->>'createdAt'))`);
    }
    // The database itself refuses any account email outside the university domain.
    for (const name of ['admins', 'students', 'verifiedStudents', 'emailCodes', 'subscribers']) {
      const constraint = `"cuaits_${name.toLowerCase()}_email_domain"`;
      statements.push(`ALTER TABLE ${tableName(name)} DROP CONSTRAINT IF EXISTS ${constraint}`);
      statements.push(`ALTER TABLE ${tableName(name)} ADD CONSTRAINT ${constraint}
        CHECK (coalesce(data->>'email', '') ~* '^[a-z0-9._%+-]+@([a-z0-9-]+\\.)*central\\.edu\\.sl$')`);
    }
    await getPool().query(statements.join(';\n'));
  })().catch((error) => { ready = undefined; throw error; });
  return ready;
};

export const closeDatabase = async () => {
  if (pool) await pool.end();
  pool = undefined;
  ready = undefined;
};
