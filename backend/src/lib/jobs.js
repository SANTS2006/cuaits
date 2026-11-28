/**
 * A waiting line for slow work. Only `concurrency` jobs run at once and at most `maxWaiting` wait, so a
 * rush of students slows the queue down instead of exhausting the server or the outside service.
 */
export function createQueue({ concurrency, maxWaiting }) {
  const waiting = [];
  let running = 0;

  const next = () => {
    if (running >= concurrency || !waiting.length) return;
    const job = waiting.shift();
    running += 1;
    job.work().then(job.resolve, job.reject).finally(() => { running -= 1; next(); });
  };

  return {
    full: () => waiting.length >= maxWaiting,
    size: () => ({ running, waiting: waiting.length }),
    add: (work) => new Promise((resolve, reject) => {
      waiting.push({ work, resolve, reject });
      next();
    }),
  };
}
