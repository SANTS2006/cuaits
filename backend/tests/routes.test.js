import request from 'supertest';
import { jest } from '@jest/globals';

// Runs against a throwaway schema, never the real tables.
process.env.NODE_ENV = 'test';
process.env.DB_SCHEMA = 'cuaits_jest';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-that-is-long-enough-for-hs256';
jest.setTimeout(60000);

const { default: app } = await import('../src/app.js');
const { closeDatabase, ensureSchema, getPool } = await import('../src/db.js');

beforeAll(() => ensureSchema());
afterAll(async () => {
  await getPool().query('DROP SCHEMA IF EXISTS cuaits_jest CASCADE');
  await closeDatabase();
});

test('health check', async () => {
  expect((await request(app).get('/health')).status).toBe(200);
});

test.each(['/api/v1/orders', '/api/v1/form-fees', '/api/v1/records', '/api/v1/contributions', '/api/v1/verified-students', '/api/v1/registered-students', '/api/v1/notifications', '/api/v1/student/orders'])(
  '%s requires sign-in', async (path) => {
    expect((await request(app).get(path)).status).toBe(401);
  },
);

test('sign-in refuses an email outside the university domain', async () => {
  const response = await request(app).post('/api/v1/auth/signin').send({ email: 'a@gmail.com', password: 'Passw0rd1' });
  expect(response.status).toBe(400);
});

test('registration requires accepting the terms', async () => {
  const response = await request(app).post('/api/v1/auth/student/register')
    .send({ fullName: 'A', studentId: '1', email: 'a@central.edu.sl', password: 'Passw0rd1' });
  expect(response.status).toBe(400);
});

test('an unverified student cannot register', async () => {
  const response = await request(app).post('/api/v1/auth/student/register')
    .send({ fullName: 'A', studentId: '1', email: 'a@central.edu.sl', password: 'Passw0rd1', acceptTerms: true });
  expect(response.status).toBe(403);
});

test('malformed JSON is a client error', async () => {
  const response = await request(app).post('/api/v1/auth/signin').set('Content-Type', 'application/json').send('{bad');
  expect(response.status).toBe(400);
});

test('private uploads are never public', async () => {
  expect((await request(app).get('/uploads/private/file.pdf')).status).toBe(404);
});
