// indexnow.mjs — submit URL ke IndexNow (Bing, Yandex, Naver, Seznam) setelah deploy.
//
// Pakai:
//   node scripts/indexnow.mjs                  → ambil semua URL dari sitemap live
//   node scripts/indexnow.mjs https://.../x/   → submit URL tertentu saja
//
// Key: public/indexnow.txt (harus bisa diakses di /indexnow.txt — dipakai mesin
// pencari untuk memverifikasi kepemilikan). Bisa juga via env INDEXNOW_KEY.
// Batas API: 10.000 URL/hari, maks 10.000 per request — kita batch 100.

import fs from 'node:fs';

const SITE = 'https://alatlabtekniksipil.id';
const KEY = (process.env.INDEXNOW_KEY || fs.readFileSync('public/indexnow.txt', 'utf8')).trim();
const KEY_LOCATION = `${SITE}/indexnow.txt`;
const ENDPOINTS = [
  'https://api.indexnow.org/indexnow',
  'https://yandex.com/indexnow',
];
const BATCH = 100;

const args = process.argv.slice(2);

async function urlsFromSitemap() {
  const res = await fetch(`${SITE}/sitemap-0.xml`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`sitemap ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)]
    .map((m) => m[1].trim())
    .filter((u) => !u.endsWith('.webp') && !u.endsWith('.jpg') && !u.endsWith('.png'));
}

async function submit(endpoint, urlList) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: KEY_LOCATION, urlList }),
    signal: AbortSignal.timeout(20000),
  });
  return { endpoint, status: res.status, ok: res.ok };
}

(async () => {
  if (!KEY) {
    console.error('indexnow: key kosong (public/indexnow.txt / INDEXNOW_KEY)');
    process.exit(1);
  }

  let urls = args.length ? args : await urlsFromSitemap();
  /* hanya URL milik situs ini */
  urls = [...new Set(urls.filter((u) => u.startsWith(SITE)))];
  if (!urls.length) {
    console.log('indexnow: tidak ada URL untuk dikirim');
    return;
  }

  console.log(`indexnow: ${urls.length} URL, key ${KEY.slice(0, 6)}…`);

  let done = 0;
  for (let i = 0; i < urls.length; i += BATCH) {
    const batch = urls.slice(i, i + BATCH);
    for (const ep of ENDPOINTS) {
      try {
        const r = await submit(ep, batch);
        console.log(`  ${new URL(ep).host}: HTTP ${r.status}${r.ok ? ' ✓' : ''} (${batch.length} URL)`);
      } catch (e) {
        console.log(`  ${new URL(ep).host}: GAGAL ${String(e).slice(0, 90)}`);
      }
    }
    done += batch.length;
    if (i + BATCH < urls.length) await new Promise((r) => setTimeout(r, 1200));
  }
  console.log(`indexnow: selesai (${done} URL)`);
})();
