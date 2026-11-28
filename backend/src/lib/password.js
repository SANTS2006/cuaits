/**
 * Password hashing off the main thread. Hashing is deliberately slow; done on the main thread, many
 * people signing in together would freeze the site for everyone else.
 */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

const SIZE = Math.max(2, Math.min(4, availableParallelism() - 1));
const workers = [];
const jobs = new Map();
let nextId = 0;

function startWorker() {
  const worker = new Worker(new URL('./passwordWorker.js', import.meta.url), { execArgv: [] });
  const entry = { worker, pending: new Set() };
  worker.on('message', ({ id, result, error }) => {
    const job = jobs.get(id);
    jobs.delete(id);
    entry.pending.delete(id);
    // An idle thread must not keep the process running.
    if (!entry.pending.size) worker.unref();
    if (job) (error ? job.reject(new Error(error)) : job.resolve(result));
  });
  const failed = (error) => {
    const at = workers.indexOf(entry);
    if (at >= 0) workers.splice(at, 1);
    for (const id of entry.pending) { jobs.get(id)?.reject(error || new Error('Password check failed.')); jobs.delete(id); }
    entry.pending.clear();
  };
  worker.on('error', failed);
  worker.on('exit', () => failed());
  worker.unref();
  workers.push(entry);
  return entry;
}

const run = (op, args) => new Promise((resolve, reject) => {
  const idle = workers.find((w) => !w.pending.size);
  const entry = idle || (workers.length < SIZE ? startWorker() : workers.reduce((a, b) => (b.pending.size < a.pending.size ? b : a)));
  const id = ++nextId;
  jobs.set(id, { resolve, reject });
  entry.pending.add(id);
  entry.worker.ref();
  entry.worker.postMessage({ id, op, args });
});

export default {
  hash: (password, rounds) => run('hash', [password, rounds]),
  compare: (password, hash) => run('compare', [password, hash]),
};
