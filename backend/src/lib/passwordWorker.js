/** Runs the slow password maths on a background thread. See password.js. */
import { parentPort } from 'node:worker_threads';
import bcrypt from 'bcryptjs';

parentPort.on('message', ({ id, op, args }) => {
  try { parentPort.postMessage({ id, result: op === 'hash' ? bcrypt.hashSync(...args) : bcrypt.compareSync(...args) }); }
  catch (error) { parentPort.postMessage({ id, error: error.message }); }
});
