/**
 * Protection against cross-site request forgery. Sessions travel in the Authorization header, never in
 * cookies, so another website cannot act as a signed-in person. This also stops other websites from
 * sending forms here at all (contact, donations, orders and the like).
 */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export const originGuard = (allowed) => (req, res, next) => {
  // Monime calls the webhook from its own servers.
  if (SAFE.has(req.method) || req.path.startsWith('/v1/webhooks/')) return next();
  const origin = req.get('origin');
  let ours = false;
  if (origin) {
    if (allowed.includes(origin)) ours = true;
    else { try { ours = new URL(origin).host === req.get('host'); } catch { ours = false; } }
  } else ours = req.get('sec-fetch-site') !== 'cross-site';
  return ours ? next() : res.status(403).json({ message: 'This request came from another website and was blocked.' });
};
