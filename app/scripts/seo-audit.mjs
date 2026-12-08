// seo-audit.mjs — gate mutu: cek semua HTML di dist/ (mode strict = warning jadi error)
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const strict = process.argv.includes('--strict');
const problems = [];
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name.endsWith('.html')) files.push(f);
  }
})(DIST);

const exists = (rel) => {
  if (!rel.startsWith('/')) return true;
  const clean = rel.split('#')[0].split('?')[0];
  if (clean === '' || clean === '/') return true;
  const bare = path.join(DIST, clean.replace(/^\//, ''));
  return fs.existsSync(bare) || fs.existsSync(path.join(bare, 'index.html')) || fs.existsSync(bare + '.html');
};

for (const f of files) {
  const html = fs.readFileSync(f, 'utf8');
  const rel = '/' + path.relative(DIST, f).split(path.sep).join('/').replace(/index\.html$/, '');
  const add = (msg) => problems.push(`${rel}: ${msg}`);

  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  if (!title) add('tanpa title');
  if ([...title].length > 65) add(`title ${[...title].length} char (>65)`);
  const desc = /name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  if (!desc) add('tanpa meta description');
  if (desc && (desc.length < 100 || desc.length > 160)) add(`desc ${desc.length} char`);
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) add(`h1=${h1s} (harus 1)`);
  const canon = /rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? '';
  if (!canon.includes('https://alatlabtekniksipil.id')) add('canonical salah/hilang');
  if (!/property="og:title"/.test(html)) add('tanpa og:title');
  if (!/property="og:image"/.test(html)) add('tanpa og:image');
  // alt="" (dekoratif) valid — hanya tandai img yang benar-benar tanpa atribut alt
  const noAlt = [...html.matchAll(/<img(?![^>]*\balt=)[^>]*>/g)].length;
  if (noAlt) add(`${noAlt} img tanpa atribut alt`);
  const jsonld = /application\/ld\+json/.test(html);
  if (!jsonld) add('tanpa JSON-LD');
  for (const m of html.matchAll(/href="(\/[^"#]*?)\/?"/g)) {
    const href = m[1];
    if (/^\/(wp-|cgi)/.test(href)) continue;
    if (!exists(href)) { add(`broken link ${href}`); break; }
  }
}

console.log(`audit ${files.length} halaman — ${problems.length} temuan`);
problems.slice(0, 40).forEach((p) => console.log(' •', p));
if (problems.length && strict) process.exit(1);
