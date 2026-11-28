/** Limits how many live connections one account may hold open; the oldest is closed first. */
const open = new Map();

export function holdStream(key, res, max = 6) {
  const mine = open.get(key) || [];
  mine.push(res);
  while (mine.length > max) mine.shift().end();
  open.set(key, mine);
  res.on('close', () => {
    const rest = (open.get(key) || []).filter((other) => other !== res);
    if (rest.length) open.set(key, rest);
    else open.delete(key);
  });
}
