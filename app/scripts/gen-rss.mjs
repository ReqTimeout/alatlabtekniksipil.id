// gen-rss.mjs — feed RSS 2.0 untuk /blog/ (post-build).
// Membaca frontmatter artikel di src/content/blog/*.md(x). Kalau belum ada
// artikel, script berhenti tanpa menulis apa pun (tidak membuat feed kosong).
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://alatlabtekniksipil.id';
const DIR = 'src/content/blog';
const OUT = 'dist/rss.xml';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w[\w-]*):\s*(.+)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

if (!fs.existsSync(DIR)) {
  console.log('rss: belum ada folder src/content/blog — feed dilewati');
  process.exit(0);
}

const posts = fs
  .readdirSync(DIR)
  .filter((f) => /\.(md|mdx)$/.test(f))
  .map((f) => {
    const fm = parseFrontmatter(fs.readFileSync(path.join(DIR, f), 'utf8'));
    return {
      slug: f.replace(/\.(md|mdx)$/, ''),
      title: fm.title ?? f,
      description: fm.description ?? '',
      pubDate: fm.pubDate ?? fm.date ?? '',
      updated: fm.updated ?? '',
      draft: String(fm.draft).toLowerCase() === 'true',
    };
  })
  .filter((p) => !p.draft && p.pubDate)
  .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

if (!posts.length) {
  console.log('rss: belum ada artikel publish — feed dilewati');
  process.exit(0);
}

const items = posts
  .map(
    (p) => `<item>
  <title>${esc(p.title)}</title>
  <link>${SITE}/blog/${p.slug}/</link>
  <guid isPermaLink="true">${SITE}/blog/${p.slug}/</guid>
  <description>${esc(p.description)}</description>
  <pubDate>${new Date(p.pubDate).toUTCString()}</pubDate>${p.updated ? `\n  <lastBuildDate>${new Date(p.updated).toUTCString()}</lastBuildDate>` : ''}
</item>`,
  )
  .join('\n');

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>Alat Lab Teknik Sipil — Artikel &amp; Panduan</title>
  <link>${SITE}/blog/</link>
  <description>Panduan alat uji laboratorium teknik sipil: metode uji, standar ASTM/AASHTO/SNI, dan tips memilih alat.</description>
  <language>id-ID</language>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
  <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml" />
${items}
</channel>
</rss>`;

fs.writeFileSync(OUT, rss);
console.log(`rss.xml: ${posts.length} artikel`);
