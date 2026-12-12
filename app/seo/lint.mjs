// seo/lint.mjs — gate mutu artikel blog (frontmatter, panjang, FAQ, duplikat).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'src/content/blog';
const GATES = { titleMax: 70, descMax: 170, wordsMin: 600, faqExact: 5 };
let fail = 0;
const seen = new Map();

const files = readdirSync(DIR).filter((f) => f.endsWith('.md'));
for (const f of files) {
  const raw = readFileSync(join(DIR, f), 'utf8');
  const fmRaw = (raw.match(/^---\n([\s\S]*?)\n---/) ?? [])[1] ?? '';
  const body = raw.replace(/^---[\s\S]*?---/, '');
  const get = (k) => (fmRaw.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) ?? [])[1] ?? '';
  const title = get('title').replace(/^"|"$/g, '');
  const desc = get('description').replace(/^"|"$/g, '');
  const draft = get('draft');
  const faqRaw = get('faq');
  let faqCount = 0;
  try { faqCount = JSON.parse(faqRaw).length; } catch { faqCount = 0; }
  const words = body.replace(/[#*_>`\-]/g, ' ').split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w)).length;

  const bad = [];
  if (!title) bad.push('title kosong');
  if (title.length > GATES.titleMax) bad.push(`title ${title.length}>${GATES.titleMax}`);
  if (!desc) bad.push('description kosong');
  if (desc.length > GATES.descMax) bad.push(`desc ${desc.length}>${GATES.descMax}`);
  if (words < GATES.wordsMin) bad.push(`kata ${words}<${GATES.wordsMin}`);
  if (faqCount !== GATES.faqExact) bad.push(`faq ${faqCount}≠${GATES.faqExact}`);
  if (!get('pubDate')) bad.push('pubDate kosong');
  if (seen.has(title)) bad.push(`judul duplikat dengan ${seen.get(title)}`);
  seen.set(title, f);
  if (bad.length) { fail++; console.log(`FAIL ${f}: ${bad.join('; ')}`); }
  else console.log(` ok  ${f} (${words} kata, ${faqCount} FAQ, draft=${draft || 'false'})`);
}
console.log(files.length ? `lint: ${files.length} artikel, ${fail} gagal` : 'lint: belum ada artikel');
if (fail) process.exit(1);
