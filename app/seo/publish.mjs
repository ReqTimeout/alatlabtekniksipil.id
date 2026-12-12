// seo/publish.mjs — pindahkan draft yang di-approve ke src/content/blog/.
// Review-first: hanya item berstatus "approved" yang dipublikasikan.
// Pakai: node seo/publish.mjs [slug ...]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { readQueue, writeQueue } from './queue.mjs';

const BLOG_DIR = 'src/content/blog';
const DRAFT_DIR = 'seo/content';
mkdirSync(BLOG_DIR, { recursive: true });

const args = process.argv.slice(2);
const queue = readQueue();
const items = queue.items.filter((it) =>
  args.length ? args.includes(it.slug) : it.status === 'approved',
);

if (!items.length) {
  console.log('publish: tidak ada item approved (approve dulu: node seo/queue.mjs approve <slug>)');
  process.exit(0);
}

let n = 0;
for (const it of items) {
  const src = it.draft_file ?? join(DRAFT_DIR, `${it.slug}.mdx`);
  if (!existsSync(src)) {
    console.log(`  SKIP ${it.slug} — draft tidak ditemukan (${src})`);
    continue;
  }
  let mdx = readFileSync(src, 'utf8');
  /* Publikasi: draft: true → false, dan isi updated. */
  mdx = mdx
    .replace(/^draft: true$/m, 'draft: false')
    .replace(/^(pubDate: .+)$/m, `$1\nupdated: ${new Date().toISOString().slice(0, 10)}`);

  const dest = join(BLOG_DIR, basename(src));
  writeFileSync(dest, mdx);
  Object.assign(it, { status: 'published', published_at: new Date().toISOString(), blog_file: dest });
  n++;
  console.log(`  PUBLISHED ${it.slug} → ${dest}`);
}

writeQueue(queue);
console.log(`publish: ${n} artikel dipindahkan ke ${BLOG_DIR}/`);
