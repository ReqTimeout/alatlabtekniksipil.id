// generate-sitemaps.mjs — sitemap SEO-friendly (post-build).
// Isi: lastmod dari file sumber (bukan waktu build), changefreq + priority per tipe,
// IMAGE sitemap untuk halaman produk & kategori, skip halaman redirect/noindex.
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const SITE = 'https://alatlabtekniksipil.id';
const PUBLIC = 'public';

const skip = (p) =>
  /\/404\/|\/pesan-x/.test(p) || p.includes('.html') || p === '/agen/malang/';

/* ---------- lastmod: tanggal modifikasi file SUMBER ---------- */
const iso = (f) => {
  try {
    return fs.statSync(f).mtime.toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};
const srcDate = {
  products: iso('src/data/products.json'),
  copy: iso('src/data/copy-id.json'),
  cats: iso('src/data/categories.json'),
  site: iso('src/data/site.ts'),
};
const newest = (...ds) => ds.sort().at(-1);

/* ---------- aturan per tipe halaman ---------- */
function rule(rel) {
  /* normalkan TANPA trailing slash agar perbandingan konsisten */
  const p = rel.replace(/\/+$/, '') || '/';

  if (p === '/') return { freq: 'daily', prio: '1.0', lastmod: newest(srcDate.products, srcDate.site) };
  if (p === '/katalog') return { freq: 'weekly', prio: '0.9', lastmod: newest(srcDate.products, srcDate.copy) };
  if (p.startsWith('/kategori/')) return { freq: 'weekly', prio: '0.9', lastmod: newest(srcDate.cats, srcDate.products) };
  if (p.startsWith('/produk/')) return { freq: 'weekly', prio: '0.8', lastmod: newest(srcDate.copy, srcDate.products) };
  if (p === '/agen') return { freq: 'monthly', prio: '0.7', lastmod: srcDate.site };
  if (p.startsWith('/agen/')) return { freq: 'monthly', prio: '0.7', lastmod: srcDate.site };
  if (p === '/kontak') return { freq: 'monthly', prio: '0.8', lastmod: srcDate.site };
  if (p === '/profil') return { freq: 'monthly', prio: '0.7', lastmod: srcDate.site };
  if (p === '/blog') return { freq: 'weekly', prio: '0.6', lastmod: new Date().toISOString().slice(0, 10) };
  if (/^\/(kebijakan-privasi|syarat-ketentuan)$/.test(p)) return { freq: 'yearly', prio: '0.3', lastmod: srcDate.site };
  return { freq: 'monthly', prio: '0.5', lastmod: new Date().toISOString().slice(0, 10) };
}

/* ---------- image sitemap (produk & kategori) ---------- */
const imgExists = (f) => fs.existsSync(path.join(PUBLIC, f));
function images(rel) {
  const p = rel.replace(/\/$/, '');
  const out = [];

  const prod = p.match(/^\/produk\/([a-z0-9-]+)$/);
  if (prod) {
    const f = `images/produk/${prod[1]}.webp`;
    if (imgExists(f)) out.push({ loc: `${SITE}/${f}`, title: `${prod[1].replace(/-/g, ' ')} — alat uji teknik sipil` });
    return out;
  }

  const cat = p.match(/^\/kategori\/([a-z0-9-]+)$/);
  if (cat) {
    const cands = [`images/kategori/${cat[1]}.webp`, `images/kategori/k-${cat[1]}.webp`];
    for (const f of cands) {
      if (imgExists(f)) {
        out.push({ loc: `${SITE}/${f}`, title: `Alat uji ${cat[1]} — katalog Alat Lab Teknik Sipil` });
        break;
      }
    }
    // kategori galeri (pertambangan) → lampirkan 4 foto katalog
    for (let i = 1; i <= 4; i++) {
      const f = `images/pertambangan/pertambangan-${i}.webp`;
      if (imgExists(f)) out.push({ loc: `${SITE}/${f}`, title: `Katalog alat uji pertambangan (lembar ${i})` });
    }
    return out;
  }
  return out;
}

/* ---------- walk dist ---------- */
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const urls = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name === 'index.html') {
      const rel = '/' + path.relative(DIST, path.dirname(f)).split(path.sep).join('/').replace(/^\/?/, '').replace(/^\.$/, '');
      const clean = rel === '/' ? '/' : rel.replace(/\/*$/, '/');
      if (!skip(clean)) {
        const r = rule(clean);
        urls.push({ loc: SITE + clean, ...r, images: images(clean) });
      }
    }
  }
})(DIST);

urls.sort((a, b) => a.loc.localeCompare(b.loc));

const body = urls
  .map((u) => {
    const imgs = u.images.length
      ? `<image:image>${u.images
          .map((i) => `<image:loc>${esc(i.loc)}</image:loc>${i.title ? `<image:title>${esc(i.title)}</image:title>` : ''}`)
          .join('')}</image:image>`
      : '';
    return `<url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.prio}</priority>${imgs}</url>`;
  })
  .join('');

fs.writeFileSync(
  `${DIST}/sitemap-0.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${body}</urlset>`,
);

const now = new Date().toISOString();
fs.writeFileSync(
  `${DIST}/sitemap-index.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${SITE}/sitemap-0.xml</loc><lastmod>${now}</lastmod></sitemap></sitemapindex>`,
);

const imgCount = urls.reduce((n, u) => n + u.images.length, 0);
console.log(`sitemap-0.xml: ${urls.length} URL · ${imgCount} gambar · sitemap-index.xml ditulis`);
