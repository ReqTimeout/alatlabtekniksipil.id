// generate-sitemaps.mjs — pascabuild: sitemap-index + sitemap-0 dari dist/
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const SITE = 'https://alatlabtekniksipil.id';
const skip = (p) => /\/404\/|\/pesan-x/.test(p) || p.includes('.html') || p === '/agen/malang/';

const urls = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name === 'index.html') {
      const rel = '/' + path.relative(DIST, path.dirname(f)).split(path.sep).join('/').replace(/^\//, '');
      if (!skip(rel)) urls.push({ loc: SITE + (rel === '/./' || rel === '/' ? '/' : rel.replace(/^\//, '/') + '/'), lastmod: fs.statSync(f).mtime.toISOString() });
    }
  }
})(DIST);

urls.sort((a, b) => a.loc.localeCompare(b.loc));
const now = new Date().toISOString();
fs.writeFileSync(`${DIST}/sitemap-0.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('')}</urlset>`);
fs.writeFileSync(`${DIST}/sitemap-index.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${SITE}/sitemap-0.xml</loc><lastmod>${now}</lastmod></sitemap></sitemapindex>`);
console.log('sitemap-0.xml:', urls.length, 'URL');
