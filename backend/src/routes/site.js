/** Search-engine files generated from live content. */
import { Router } from 'express';
import { store } from '../store.js';
import { handle } from '../lib/validation.js';
import { escapeHtml } from '../lib/mailer.js';

const PAGES = ['/', '/about', '/announcements', '/events', '/leadership', '/shop', '/contact', '/complaint-box', '/terms', '/privacy'];

export default function siteRoutes({ appUrl }) {
  const router = Router();
  router.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /api\nDisallow: /reset-password\nSitemap: ${appUrl()}/sitemap.xml\n`);
  });
  router.get('/sitemap.xml', handle(async (req, res) => {
    const urls = [...PAGES];
    for (const [collection, page] of [['announcements', '/announcements'], ['events', '/events']]) {
      for (const item of await store.all(collection)) if (item.audience !== 'selected') urls.push(`${page}/${item._id}`);
    }
    const body = urls.map((url) => `<url><loc>${escapeHtml(appUrl() + url)}</loc></url>`).join('');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
  }));
  return router;
}
