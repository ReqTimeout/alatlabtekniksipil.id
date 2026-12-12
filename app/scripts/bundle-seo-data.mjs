// Gabungkan facts + queue seed jadi satu JSON untuk Cloudflare Worker.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACTS = 'seo/facts';
const facts = {};
for (const f of readdirSync(FACTS).filter((x) => x.endsWith('.json'))) {
  const d = JSON.parse(readFileSync(join(FACTS, f), 'utf8'));
  const pillar = f.replace(/\.json$/, '');
  facts[pillar] = d.pool[pillar];
}
const queue = JSON.parse(readFileSync('seo/queue.seed.json', 'utf8')).items;
const out = { facts, queue };
writeFileSync('../workers/seo-cron/data.json', JSON.stringify(out, null, 1));
console.log('workers/seo-cron/data.json:', Object.keys(facts).length, 'pilar,', queue.length, 'keyword');
