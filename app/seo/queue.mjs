// seo/queue.mjs — antrean keyword (JSON). Dipakai generator + dashboard/CLI.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const QUEUE = 'seo/queue.json';
const SEED = 'seo/queue.seed.json';

export const slugify = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 70);

const normalize = (seed) =>
  (Array.isArray(seed) ? seed : seed.items).map((x) => ({
    status: 'pending',
    added_by: 'seed',
    added_at: new Date().toISOString().slice(0, 10),
    ...x,
    slug: x.slug ?? slugify(x.keyword),
  }));

export function readQueue() {
  if (!existsSync(QUEUE)) {
    const q = { items: normalize(JSON.parse(readFileSync(SEED, 'utf8'))) };
    writeQueue(q);
    return q;
  }
  const q = JSON.parse(readFileSync(QUEUE, 'utf8'));
  if (!q.items) return { items: normalize(q) };
  return q;
}

export function writeQueue(q) {
  mkdirSync(dirname(QUEUE), { recursive: true });
  writeFileSync(QUEUE, JSON.stringify(q, null, 1));
}

export function patchItems(predicate, patch) {
  const q = readQueue();
  let n = 0;
  for (const it of q.items) {
    if (predicate(it)) {
      Object.assign(it, typeof patch === 'function' ? patch(it) : patch);
      n++;
    }
  }
  writeQueue(q);
  return n;
}

export function pickPending(limit = 1, q = readQueue()) {
  return q.items
    .filter((it) => it.status === 'pending' && it.pillar)
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    .slice(0, limit);
}

export function stats() {
  const q = readQueue();
  const by = {};
  for (const it of q.items) by[it.status] = (by[it.status] ?? 0) + 1;
  return { total: q.items.length, ...by };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const cmd = process.argv[2] ?? 'stats';
  if (cmd === 'stats') console.log(JSON.stringify(stats(), null, 1));
  else if (cmd === 'list') {
    const q = readQueue();
    for (const it of q.items) console.log(`${(it.status ?? '?').padEnd(9)} ${String(it.priority ?? 0).padStart(3)}  ${it.pillar.padEnd(12)} ${it.keyword}`);
  } else if (cmd === 'approve' || cmd === 'reject') {
    const slug = process.argv[3];
    if (!slug) { console.log('pakai: node seo/queue.mjs approve|reject <slug>'); process.exit(1); }
    const q = readQueue();
    const it = q.items.find((x) => x.slug === slug);
    if (!it) { console.log('slug tidak ditemukan:', slug); process.exit(1); }
    it.status = cmd === 'approve' ? 'approved' : 'rejected';
    it.reviewed_at = new Date().toISOString();
    writeQueue(q);
    console.log(`${slug} → ${it.status}`);
  } else if (cmd === 'reset') {
    writeQueue({ items: normalize(JSON.parse(readFileSync(SEED, 'utf8'))) });
    console.log('queue di-reset dari seed');
  }
}
