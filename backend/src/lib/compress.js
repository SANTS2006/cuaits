/**
 * Smaller downloads for slow connections. The built app files are compressed once when the server
 * starts, and larger API replies are compressed as they are sent. Node's own zlib is used.
 */
import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

/** Serves compressed copies of the files in `folder` (mounted at /assets). */
export function compressedAssets(folder) {
  const files = new Map();
  (async () => {
    for (const name of await readdir(folder)) {
      if (!TYPES[extname(name)]) continue;
      const raw = await readFile(join(folder, name));
      if (raw.length < 1024) continue;
      files.set(`/${name}`, {
        type: TYPES[extname(name)],
        br: await br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }),
        gzip: await gz(raw, { level: 9 }),
      });
    }
  })().catch((error) => console.error('App files could not be compressed:', error.message));

  return (req, res, next) => {
    const file = (req.method === 'GET' || req.method === 'HEAD') && files.get(req.path);
    if (!file) return next();
    const accepted = String(req.headers['accept-encoding'] || '');
    const encoding = /\bbr\b/.test(accepted) ? 'br' : /\bgzip\b/.test(accepted) ? 'gzip' : '';
    res.set({ Vary: 'Accept-Encoding' });
    if (!encoding) return next();
    res.set({ 'Content-Type': file.type, 'Content-Encoding': encoding, 'Cache-Control': 'public, max-age=31536000, immutable' });
    return res.send(file[encoding]);
  };
}

/** Compresses API replies larger than a couple of kilobytes. */
export function compressedJson(req, res, next) {
  if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return next();
  const send = res.json.bind(res);
  res.json = (body) => {
    const text = JSON.stringify(body);
    if (text === undefined || text.length < 2048) return send(body);
    gzip(text, { level: 5 }, (error, packed) => {
      if (res.destroyed || res.writableEnded) return;
      if (error) { send(body); return; }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', packed.length);
      res.end(packed);
    });
    return res;
  };
  return next();
}
