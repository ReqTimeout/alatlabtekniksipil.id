// seo/compose.mjs — rakit "seed" artikel per keyword dari pool fakta pilar.
// Zero-LLM: tidak ada klaim di luar pool fakta (seo/facts/*.json).
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const FACTS_DIR = 'seo/facts';
const CONTENT_DIR = 'src/content/blog';

export const hashN = (s, mod) => {
  const h = createHash('sha1').update(String(s)).digest();
  return h.readUInt32BE(0) % mod;
};

const rot = (arr, n) => arr.map((_, i) => arr[(i + n) % arr.length]);

const titleCase = (s) =>
  String(s)
    .split(/\s+/)
    .map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');

export function loadFacts(pillar) {
  const f = join(FACTS_DIR, `${pillar}.json`);
  if (!existsSync(f)) return null;
  return JSON.parse(readFileSync(f, 'utf8')).pool?.[pillar] ?? null;
}

function existingIntros() {
  const set = new Set();
  try {
    for (const f of readdirSync(CONTENT_DIR).filter((x) => x.endsWith('.md'))) {
      const body = readFileSync(join(CONTENT_DIR, f), 'utf8').replace(/^---[\s\S]*?---/, '');
      set.add(createHash('sha1').update(body.slice(0, 240)).digest('hex').slice(0, 12));
    }
  } catch {}
  return set;
}

export function composeSeed(item) {
  const facts = loadFacts(item.pillar);
  if (!facts) return { error: `fakta pilar "${item.pillar}" belum ada` };

  const n = hashN(item.keyword, 97);
  const kw = item.keyword;

  /* Judul: keyword di depan, maks 70 karakter. */
  let title = `${titleCase(kw)} — Panduan Alat Uji`;
  if (title.length > 70) title = titleCase(kw).slice(0, 67).trim() + '…';

  /* Deskripsi: definisi, keyword pasti ada, maks 160. */
  let description = String(facts.definition).replace(/\s+/g, ' ').trim();
  if (!description.toLowerCase().includes(kw.toLowerCase())) description = `${titleCase(kw)}: ${description}`;
  if (description.length > 160) {
    description = description.slice(0, 157);
    description = description.slice(0, description.lastIndexOf(' ')) + '…';
  }

  /* 3 bagian dirotasi sesuai keyword → urutan berbeda antar artikel. */
  const sections = rot(facts.sections, n % facts.sections.length).slice(0, 3);

  /* 5 FAQ dirotasi, tetap unik. */
  const faq = rot(facts.faq, n % facts.faq.length).slice(0, 5);

  return {
    title,
    description,
    keyword: kw,
    category: facts.category,
    lead: facts.definition,
    sections,
    checklist: facts.checklist,
    faq,
    closing: facts.closing,
    standards: facts.standards ?? [],
    mistakes: facts.mistakes ?? [],
    money: item.money ?? facts.money,
    tags: facts.tags,
    introHash: createHash('sha1').update(facts.definition).digest('hex').slice(0, 12),
  };
}

export function isDuplicateIntro(seed) {
  return existingIntros().has(seed.introHash);
}
