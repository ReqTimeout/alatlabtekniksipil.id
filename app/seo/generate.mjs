// seo/generate.mjs — render MDX dari seed + gates mutu (zero-LLM, review-first).
//
// Alur: queue (pending) → composeSeed() → renderMdx() → gates → tulis draft
// ke seo/content/<slug>.mdx + status "draft". Tidak ada auto-publish.
//
// Pakai: node seo/generate.mjs [jumlah]   (default 3)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readQueue, writeQueue, pickPending, slugify } from './queue.mjs';
import { composeSeed, isDuplicateIntro } from './compose.mjs';

export const DRAFT_DIR = 'seo/content';

export const GATES = { titleMax: 70, descMax: 160, wordsMin: 850, wordsMax: 1600, faqExact: 5 };

const fmtDate = () => new Date().toISOString().slice(0, 10);

export const wordCount = (md) =>
  String(md)
    .replace(/^---[\s\S]*?---/, '')
    .replace(/[#*_>`\-]/g, ' ')
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;

export function renderMdx(seed) {
  const body = [
    `## ${seed.title.split(' — ')[0]}`,
    '',
    seed.lead,
    '',
    '## Ringkasan',
    '',
    `Panduan ini membahas ${seed.keyword} dari tiga sisi: metode dan standar yang dipakai, alur kerja di laboratorium, serta kelengkapan alat yang perlu disiapkan. Bagian akhir merangkum pertanyaan yang paling sering muncul saat pengadaan dan pemakaian alat.`,
    '',
    `Cocok dipakai sebagai bahan diskusi internal sebelum meminta penawaran, atau sebagai daftar periksa saat membandingkan beberapa penawaran alat. Semua istilah teknis mengikuti penamaan standar agar mudah dicocokkan dengan dokumen spesifikasi proyek.`,
    '',
    ...seed.sections.flatMap((s) => [`## ${s.h2}`, '', ...s.paras.flatMap((p) => [p, ''])]),
    '## Poin yang perlu dicek',
    '',
    ...seed.checklist.map((c) => `- ${c}`),
    '',
    ...(seed.standards?.length
      ? ['## Standar dan acuan yang dipakai', '',
         'Panduan ini merujuk pada standar dan prosedur berikut. Cocokkan dengan spesifikasi proyek Anda sebelum memilih alat.', '',
         ...seed.standards.map((x) => `- ${x}`), '']
      : []),
    ...(seed.mistakes?.length
      ? ['## Kesalahan yang sering terjadi', '',
         ...seed.mistakes.map((x) => `- ${x}`), '']
      : []),
    '## Yang perlu disiapkan sebelum membeli', '',
    'Sebelum memilih alat, tuliskan metode uji yang akan dijalankan beserta standar acuan yang dipakai proyek. Daftar ini menentukan jenis alat, kapasitas, dan aksesoris yang wajib ada — sehingga penawaran bisa dibandingkan secara adil antar penyedia.',
    '',
    'Siapkan juga prasyarat operasional: ruang uji dengan suhu yang terkendali, daya listrik yang memadai, meja kerja yang stabil, serta alat penunjang seperti oven, timbangan, dan wadah sampel. Ketiadaan penunjang sering membuat alat utama tidak bisa langsung dipakai meski sudah tiba.',
    '',
    'Rencanakan kalibrasi dan ketersediaan aksesoris pengganti sejak awal. Mintalah penawaran resmi yang mencantumkan nomor standar, daftar kelengkapan, dan estimasi waktu pengiriman agar tidak ada kejutan saat alat tiba di laboratorium.',
    '',
    '## Cara memakai panduan ini', '',
    'Pakai panduan ini sebagai kerangka: cocokkan tiap bagian dengan kondisi laboratorium Anda, tandai alat yang sudah tersedia, lalu susun daftar kebutuhan berdasarkan prioritas metode yang paling sering dipakai. Jika ada bagian yang belum jelas, diskusikan dengan tim teknis penyedia alat sebelum memutuskan pembelian.',
    '',
    '## Untuk siapa panduan ini', '',
    'Panduan ini ditujukan untuk pengelola laboratorium, quality control proyek, dan tim pengadaan yang sedang menyiapkan atau melengkapi alat uji. Istilah teknis dipertahankan agar mudah dicocokkan dengan dokumen spesifikasi dan standar yang dipakai di lapangan.', '',

    '## Pertanyaan umum',
    '',
    ...seed.faq.flatMap((f) => [`### ${f.q}`, '', f.a, '']),
    '## Langkah berikutnya',
    '',
    seed.closing,
    '',
    `Butuh alat atau ingin konsultasi konfigurasi? [Hubungi tim kami](${seed.money}) — kami bantu menyusun daftar alat sesuai metode uji yang Anda pakai.`,
  ].join('\n');

  const fm = [
    '---',
    `title: ${JSON.stringify(seed.title)}`,
    `description: ${JSON.stringify(seed.description)}`,
    `pubDate: ${fmtDate()}`,
    'draft: true',
    `keyword: ${JSON.stringify(seed.keyword)}`,
    `category: ${JSON.stringify(seed.category)}`,
    `faq: ${JSON.stringify(seed.faq)}`,
    '---',
    '',
  ].join('\n');

  return fm + body;
}

export function runGates(mdx, seed) {
  const problems = [];
  const w = wordCount(mdx);
  if (seed.title.length > GATES.titleMax) problems.push(`judul ${seed.title.length}>${GATES.titleMax}`);
  if (seed.description.length > GATES.descMax) problems.push(`deskripsi ${seed.description.length}>${GATES.descMax}`);
  if (w < GATES.wordsMin) problems.push(`kata ${w}<${GATES.wordsMin}`);
  if (w > GATES.wordsMax) problems.push(`kata ${w}>${GATES.wordsMax}`);
  if (seed.faq.length !== GATES.faqExact) problems.push(`faq ${seed.faq.length}≠${GATES.faqExact}`);
  if (!seed.description.toLowerCase().includes(seed.keyword.toLowerCase())) problems.push('keyword tidak ada di deskripsi');
  if (isDuplicateIntro(seed)) problems.push('intro duplikat dengan artikel lain');
  if (/\b(harga|rp)\s*\d/i.test(mdx)) problems.push('ada angka harga yang dikarang');
  return { ok: !problems.length, problems, words: w };
}

/* ------------------------------------------------------------------ main */
const limit = Math.max(1, Number(process.argv[2]) || 3);
mkdirSync(DRAFT_DIR, { recursive: true });

const queue = readQueue();
const picked = pickPending(limit, queue);

if (!picked.length) {
  console.log('generate: tidak ada item pending di queue');
  process.exit(0);
}

let made = 0;
for (const item of picked) {
  const seed = composeSeed(item);
  if (seed.error) {
    Object.assign(item, { status: 'outline', reason: seed.error });
    console.log(`  SKIP ${item.keyword} — ${seed.error}`);
    continue;
  }

  const mdx = renderMdx(seed);
  const gates = runGates(mdx, seed);
  const slug = item.slug ?? slugify(item.keyword);
  const file = join(DRAFT_DIR, `${slug}.md`);

  if (!gates.ok) {
    Object.assign(item, { status: 'outline', reason: gates.problems.join('; ') });
    console.log(`  OUTLINE ${item.keyword} — ${gates.problems.join('; ')}`);
    continue;
  }

  writeFileSync(file, mdx);
  Object.assign(item, {
    status: 'draft',
    slug,
    draft_file: file,
    words: gates.words,
    generated_at: new Date().toISOString(),
  });
  made++;
  console.log(`  DRAFT ${slug} — ${gates.words} kata, ${seed.faq.length} FAQ`);
}

writeQueue(queue);
console.log(`generate: ${made} draft dibuat, ${picked.length - made} gagal gate`);
