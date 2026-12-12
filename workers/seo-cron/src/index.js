/**
 * SEO Cron Worker — otomasi SEO penuh tanpa laptop & tanpa GitHub Actions.
 *
 * Cron:
 *   "0 2 * * *"  → health check + IndexNow submit (harian)
 *   "0 3 * * 1"  → generate 1 artikel → commit ke GitHub → trigger deploy Pages (Senin)
 *
 * Manual:
 *   GET /health
 *   GET /?token=SECRET&run=seo
 *   GET /?token=SECRET&run=publish&n=1
 */
import DATA from '../data.json';

const SITE = 'https://alatlabtekniksipil.id';
const INDEXNOW_ENDPOINTS = ['https://api.indexnow.org/indexnow', 'https://yandex.com/indexnow'];
const BATCH = 100;
const REPO = { owner: 'ReqTimeout', repo: 'alatlabtekniksipil.id' };
const BLOG_DIR = 'app/src/content/blog';

const hashN = (s, mod) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % mod;
};
const rot = (arr, n) => arr.map((_, i) => arr[(i + n) % arr.length]);
const titleCase = (s) =>
  String(s).split(/\s+/).map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 70);

async function fetchText(url) {
  try {
    const r = await fetch(url, { cf: { cacheTtl: 0 } });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: '', error: String(e) };
  }
}

/* ---------------- health + indexnow ---------------- */
async function health() {
  const lines = [];
  const add = (n, ok, d) => lines.push(`${ok ? 'ok  ' : 'FAIL'} ${n} ${d ?? ''}`);
  const idx = await fetchText(`${SITE}/sitemap-index.xml`);
  add('sitemap-index', idx.status === 200 && idx.text.includes('<sitemapindex'), `HTTP ${idx.status}`);
  const sm = await fetchText(`${SITE}/sitemap-0.xml`);
  const urls = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  add('sitemap-0', sm.status === 200 && urls.length > 50, `${urls.length} URL`);
  const robots = await fetchText(`${SITE}/robots.txt`);
  add('robots', robots.status === 200 && robots.text.includes('Sitemap:'));
  const llms = await fetchText(`${SITE}/llms.txt`);
  add('llms.txt', llms.status === 200 && llms.text.includes('## Produk'), `HTTP ${llms.status}`);
  for (const p of ['/', '/katalog/', '/kategori/tanah/', '/agen/jakarta/', '/blog/']) {
    const r = await fetchText(SITE + p);
    add(`page ${p}`, r.status === 200, `HTTP ${r.status}`);
  }
  return { lines, urls: urls.filter((u) => !/\.(webp|jpe?g|png)$/.test(u)) };
}

async function submitIndexNow(urls, key) {
  const list = urls.filter((u) => u.startsWith(SITE));
  const out = [];
  for (let i = 0; i < list.length; i += BATCH) {
    const batch = list.slice(i, i + BATCH);
    for (const ep of INDEXNOW_ENDPOINTS) {
      try {
        const r = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/indexnow.txt`, urlList: batch }),
        });
        out.push(`${new URL(ep).host}:${r.status}`);
      } catch {
        out.push(`${new URL(ep).host}:ERR`);
      }
    }
  }
  return out.join(' ');
}

/* ---------------- generate + commit + deploy ---------------- */
async function ghApi(path, init, token) {
  const r = await fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'seo-cron-worker',
      ...(init?.headers ?? {}),
    },
  });
  return r;
}

async function publishedSlugs(token) {
  const r = await ghApi(`contents/${BLOG_DIR}`, {}, token);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`list blog: HTTP ${r.status}`);
  const files = await r.json();
  return files.filter((f) => f.name.endsWith('.md')).map((f) => f.name.replace(/\.md$/, ''));
}

function composeSeed(item) {
  const facts = DATA.facts[item.pillar];
  if (!facts) return { error: `pilar ${item.pillar} tanpa fakta` };
  const n = hashN(item.keyword, 97);
  const kw = item.keyword;
  let title = `${titleCase(kw)} — Panduan Alat Uji`;
  if (title.length > 70) title = titleCase(kw).slice(0, 67).trim() + '…';
  let description = String(facts.definition).replace(/\s+/g, ' ').trim();
  if (!description.toLowerCase().includes(kw.toLowerCase())) description = `${titleCase(kw)}: ${description}`;
  if (description.length > 160) description = description.slice(0, description.lastIndexOf(' ', 157)) + '…';
  const sections = rot(facts.sections, n % facts.sections.length).slice(0, 3);
  const faq = rot(facts.faq, n % facts.faq.length).slice(0, 5);
  return {
    title, description, keyword: kw, category: facts.category,
    lead: facts.definition, sections,
    checklist: facts.checklist, standards: facts.standards ?? [], mistakes: facts.mistakes ?? [],
    faq, closing: facts.closing, money: item.money ?? facts.money,
  };
}

function renderMdx(seed) {
  const body = [
    `## ${seed.title.split(' — ')[0]}`, '', seed.lead, '',
    '## Ringkasan', '',
    `Panduan ini membahas ${seed.keyword} dari tiga sisi: metode dan standar yang dipakai, alur kerja di laboratorium, serta kelengkapan alat yang perlu disiapkan. Bagian akhir merangkum pertanyaan yang paling sering muncul saat pengadaan dan pemakaian alat.`, '',
    `Cocok dipakai sebagai bahan diskusi internal sebelum meminta penawaran, atau sebagai daftar periksa saat membandingkan beberapa penawaran alat. Semua istilah teknis mengikuti penamaan standar agar mudah dicocokkan dengan dokumen spesifikasi proyek.`, '',
    ...seed.sections.flatMap((s) => [`## ${s.h2}`, '', ...s.paras.flatMap((p) => [p, ''])]),
    '## Poin yang perlu dicek', '', ...seed.checklist.map((c) => `- ${c}`), '',
    ...(seed.standards.length
      ? ['## Standar dan acuan yang dipakai', '',
         'Panduan ini merujuk pada standar dan prosedur berikut. Cocokkan dengan spesifikasi proyek Anda sebelum memilih alat.', '',
         ...seed.standards.map((x) => `- ${x}`), '']
      : []),
    ...(seed.mistakes.length ? ['## Kesalahan yang sering terjadi', '', ...seed.mistakes.map((x) => `- ${x}`), ''] : []),
    '## Yang perlu disiapkan sebelum membeli', '',
    'Sebelum memilih alat, tuliskan metode uji yang akan dijalankan beserta standar acuan yang dipakai proyek. Daftar ini menentukan jenis alat, kapasitas, dan aksesoris yang wajib ada — sehingga penawaran bisa dibandingkan secara adil antar penyedia.', '',
    'Siapkan juga prasyarat operasional: ruang uji dengan suhu yang terkendali, daya listrik yang memadai, meja kerja yang stabil, serta alat penunjang seperti oven, timbangan, dan wadah sampel. Ketiadaan penunjang sering membuat alat utama tidak bisa langsung dipakai meski sudah tiba.', '',
    'Rencanakan kalibrasi dan ketersediaan aksesoris pengganti sejak awal. Mintalah penawaran resmi yang mencantumkan nomor standar, daftar kelengkapan, dan estimasi waktu pengiriman agar tidak ada kejutan saat alat tiba di laboratorium.', '',
    '## Cara memakai panduan ini', '',
    'Pakai panduan ini sebagai kerangka: cocokkan tiap bagian dengan kondisi laboratorium Anda, tandai alat yang sudah tersedia, lalu susun daftar kebutuhan berdasarkan prioritas metode yang paling sering dipakai. Jika ada bagian yang belum jelas, diskusikan dengan tim teknis penyedia alat sebelum memutuskan pembelian.', '',
    '## Untuk siapa panduan ini', '',
    'Panduan ini ditujukan untuk pengelola laboratorium, quality control proyek, dan tim pengadaan yang sedang menyiapkan atau melengkapi alat uji. Istilah teknis dipertahankan agar mudah dicocokkan dengan dokumen spesifikasi dan standar yang dipakai di lapangan.', '',
    '## Pertanyaan umum', '', ...seed.faq.flatMap((f) => [`### ${f.q}`, '', f.a, '']),
    '## Langkah berikutnya', '', seed.closing, '',
    `Butuh alat atau ingin konsultasi konfigurasi? [Hubungi tim kami](${seed.money}) — kami bantu menyusun daftar alat sesuai metode uji yang Anda pakai.`,
  ].join('\n');

  const fm = [
    '---',
    `title: ${JSON.stringify(seed.title)}`,
    `description: ${JSON.stringify(seed.description)}`,
    `pubDate: ${new Date().toISOString().slice(0, 10)}`,
    'draft: false',
    `keyword: ${JSON.stringify(seed.keyword)}`,
    `category: ${JSON.stringify(seed.category)}`,
    `faq: ${JSON.stringify(seed.faq)}`,
    '---', '',
  ].join('\n');
  return fm + body;
}

const wordCount = (md) =>
  md.replace(/^---[\s\S]*?---/, '').replace(/[#*_>`\-]/g, ' ').split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w)).length;

async function publishArticles(env, n = 1) {
  const token = env.GITHUB_TOKEN;
  if (!token) return { ok: false, error: 'GITHUB_TOKEN belum di-set' };

  let existing;
  try {
    existing = await publishedSlugs(token);
  } catch (e) {
    return { ok: false, error: String(e) };
  }

  const pending = DATA.queue
    .filter((it) => it.pillar && DATA.facts[it.pillar])
    .filter((it) => !existing.includes(it.slug ?? slugify(it.keyword)))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  const made = [];
  for (const item of pending.slice(0, n)) {
    const seed = composeSeed(item);
    if (seed.error) continue;
    const slug = item.slug ?? slugify(item.keyword);
    const mdx = renderMdx(seed);
    const words = wordCount(mdx);
    if (words < 850 || seed.faq.length !== 5) continue;

    const body = btoa(unescape(encodeURIComponent(mdx)));
    const r = await ghApi(`contents/${BLOG_DIR}/${slug}.md`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: `content(seo): ${seed.keyword}`, content: body, branch: 'main' }),
    }, token);
    if (!r.ok) {
      made.push({ slug, error: `commit HTTP ${r.status}` });
      continue;
    }
    made.push({ slug, words, keyword: seed.keyword });
  }

  /* Deploy TIDAK ditrigger dari Worker: build Pages berbagi 1 slot per akun
     dan bisa mengganggu project lain. Artikel di-commit ke GitHub; deploy
     dilakukan manual (direct upload) saat diperlukan. */
  const deploy = 'disabled (manual deploy)';
  return { ok: made.length > 0, made, deploy };
}

/* ---------------- handler ---------------- */
async function runSeo(env) {
  const h = await health();
  const indexnow = env.INDEXNOW_KEY ? await submitIndexNow(h.urls, env.INDEXNOW_KEY) : 'skipped';
  return { checked: h.lines.length, urls: h.urls.length, indexnow, lines: h.lines };
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === '0 3 * * 1') {
      ctx.waitUntil(publishArticles(env, 1).then((r) => console.log('[seo-cron] publish ' + JSON.stringify(r))));
    } else {
      ctx.waitUntil(runSeo(env).then((r) => console.log('[seo-cron] seo ' + JSON.stringify(r))));
    }
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ ok: true });
    if (url.searchParams.get('token') !== env.CRON_SECRET) return new Response('forbidden', { status: 403 });

    const run = url.searchParams.get('run') ?? 'seo';
    if (run === 'publish') {
      const n = Math.max(1, Number(url.searchParams.get('n')) || 1);
      return Response.json(await publishArticles(env, n));
    }
    return Response.json(await runSeo(env));
  },
};
