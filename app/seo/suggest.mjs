#!/usr/bin/env node
/**
 * seo/suggest.mjs — miner long-tail dari Google Autocomplete (riset 2026-11-12).
 *
 * Endpoint (UNOFFICIAL, tidak didokumentasikan Google):
 *   GET https://suggestqueries.google.com/complete/search?client=firefox&hl=id&gl=id&q=...
 *   Respon: [ "query", [ "saran", ... ] ]
 *
 * Temuan riset:
 *   - `client=firefox` → JSON bersih; `chrome` → JSON bentuk lain; `toolbar` → XML
 *   - `hl` = bahasa, `gl` = kode negara (2 huruf). Google bisa menimpa pakai IP.
 *   - TIDAK ada rate limit resmi → throttle wajib, back-off di HTTP 429/503.
 *   - Endpoint bisa berubah/kapan saja → jangan jadikan satu-satunya sumber.
 *   - Teknik scale: RECURSIVE EXPANSION — tambah prefiks (kata tanya, a-z) ke seed.
 *
 * Strategi (permintaan owner: PRIORITAS local × layanan × long-tail):
 *   Tier 1  layanan × pengubah niat   → "harga pasang behel", "biaya scaling gigi"
 *   Tier 2  area × pengubah            → "klinik gigi terdekat di cimahi"
 *   Tier 3  layanan × area (kombinasi) → "pasang behel cimahi"   ← inti
 *   Tier 4  letter expansion a-z pada kombinasi berkinerja terbaik → ekor long-tail
 *
 * Usage:
 *   node seo/suggest.mjs                 # jalan semua tier (throttle sopan)
 *   node seo/suggest.mjs --budget 120    # batasi jumlah request
 *   node seo/suggest.mjs --dry-run       # hanya tampilkan rencana seed
 *   node seo/suggest.mjs --out seo/suggest.raw.json
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/* ------------------------------------------------------------- area & layanan */

/** Area yang BENAR-BENAR dilayani SB Dental (dari src/data/locations.json). */
function loadAreas() {
  const locs = JSON.parse(readFileSync(join(ROOT, "src/data/locations.json"), "utf8"));
  // kecamatan/kota yang muncul di alamat cabang
  const kecamatan = [
    "arcamanik", "sukajadi", "cimahi", "cimahi tengah", "beji", "depok",
    "margahayu", "bekasi", "bekasi timur", "karawang", "karawang barat",
    "cimekar", "cileunyi", "cinunuk", "bojongsoang", "kopo", "sayati",
  ];
  const kota = ["bandung", "cimahi", "bekasi", "depok", "karawang", "bandung barat", "kabupaten bandung"];
  // gabung + dari nama cabang
  const fromCabang = locs
    .map((l) => String(l.name || "").replace(/^SB Dental\s*/i, "").replace(/^SBDental\s*/i, "").toLowerCase().trim())
    .filter(Boolean);
  return {
    kota,
    kecamatan,
    all: [...new Set([...kota, ...kecamatan, ...fromCabang])],
    cabang: locs.map((l) => ({ slug: l.slug, name: l.name })),
  };
}

/** Frasa layanan (dipakai sebagai inti query). */
const SERVICES = [
  "pasang behel", "behel gigi", "scaling gigi", "bleaching gigi", "tambal gigi",
  "cabut gigi", "perawatan saluran akar", "gigi palsu", "veneer gigi", "dental spa",
  "konsultasi dokter gigi", "pemeriksaan gigi", "perawatan gigi anak", "sealant gigi",
  "klinik gigi", "dokter gigi",
];

/** Pengubah niat — inilah yang menghasilkan long-tail bermakna. */
const MODIFIERS = [
  "", "harga ", "biaya ", "cara ", "kapan ", "apa itu ", "kenapa ",
  "terdekat ", "murah ", "terbaik ", "buka malam ", "buka minggu ",
  "untuk anak ", "untuk ibu hamil ", "untuk lansia ", "darurat ",
  "yang bagus ", "review ", "tempat ", "di ",
];

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

/* ------------------------------------------------------------ HTTP + throttle */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

let stats = { ok: 0, fail: 0, rate: 0, empty: 0 };

/**
 * Ambil saran Google. Throttle + back-off sopan (endpoint unofficial).
 * @returns {Promise<string[]>}
 */
async function suggest(q, { delayMs = 160, retries = 3 } = {}) {
  await sleep(delayMs + Math.floor(Math.random() * 90));
  const url =
    "https://suggestqueries.google.com/complete/search?client=firefox&hl=id&gl=id&q=" +
    encodeURIComponent(q);
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, "accept-language": "id-ID,id;q=0.9" },
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 429 || res.status === 503) {
        stats.rate++;
        const back = 1200 * Math.pow(2, attempt);
        console.error(`  [429/503] back-off ${back}ms untuk "${q}"`);
        await sleep(back);
        continue;
      }
      if (!res.ok) {
        stats.fail++;
        return [];
      }
      const data = await res.json();
      const list = Array.isArray(data?.[1]) ? data[1] : [];
      stats.ok++;
      if (!list.length) stats.empty++;
      return list.map((s) => String(s).toLowerCase().trim());
    } catch (err) {
      stats.fail++;
      if (attempt === retries) return [];
      await sleep(700 * (attempt + 1));
    }
  }
  return [];
}

/* ------------------------------------------------------------------- filters */

/**
 * Nama pihak ketiga / fasilitas yang TIDAK boleh jadi bagian keyword kita.
 * (Uji60 request membocorkan: "…di puskesmas bekasi", "…di rsud bekasi",
 *  "…di dharma dental karawang" — itu pencarian tentang pihak lain, bukan SB Dental.)
 */
const THIRD_PARTY =
  /\b(rsud|puskesmas|dharma|ortho|afd|fdc|rsgm|unpad|audy|kli\b|senyum|gigiku|molars|dentalogy|helios|silvia|naracare|klinik utama|rumah sakit)\b|\brs\s+[a-z]/;

function relevant(s, areas) {
  if (!s || s.length < 6 || s.length > 90) return false;
  if (THIRD_PARTY.test(s)) return false;
  // wajib menyebut salah satu area kita (menjaga fokus LOCAL)
  return areas.all.some((a) => s.includes(a));
}

function score(s, areas) {
  let v = 0;
  if (areas.kota.some((k) => s.includes(k))) v += 30;
  if (areas.kecamatan.some((k) => s.includes(k))) v += 45; // kecamatan > kota (lebih spesifik)
  if (/\b(biaya|harga|rp)\b/.test(s)) v += 18;            // niat komersial
  if (/\b(terdekat|murah|buka|darurat|anak|hamil|lansia)\b/.test(s)) v += 12;
  if (s.split(" ").length >= 4) v += 10;                   // panjang = long-tail
  if (s.split(" ").length > 8) v -= 8;                     // terlalu panjang = sampah
  if (THIRD_PARTY.test(s)) v -= 999;                       // pihak ketiga — coret total
  if (/\b(bandung|cimahi|bekasi|depok|karawang)\b/.test(s)) v += 6; // kota besar
  return v;
}

/* ---------------------------------------------------------------------- main */

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const areas = loadAreas();
const BUDGET = Number(val("--budget", 700));
const OUT = val("--out", join(HERE, "suggest.raw.json"));

/**
 * SEMUA seed berbasis area. (Uji awal membuktikan seed tanpa area membuang
 * request: saran Google untuk "harga pasang behel" bersifat generik → difilter
 * `relevant()` karena tidak menyebut area kita.)
 *
 *   combos  = layanan × area          → "pasang behel cimahi"
 *   mods    = combo × pengubah niat   → "harga pasang behel cimahi"
 *   generic = area × pertanyaan umum  → "klinik gigi terdekat di cimahi"
 *   letters = ekspansi a-z pada hasil terbaik
 */
const TOP_SERVICES = [
  "pasang behel", "scaling gigi", "bleaching gigi", "tambal gigi",
  "klinik gigi", "dokter gigi", "perawatan gigi anak", "cabut gigi",
];
const AREAS = [...new Set([...areas.kota, ...areas.kecamatan])].slice(0, 14);
const KEY_MODS = ["", "harga ", "terdekat "];
const GENERIC_MODS = ["klinik gigi terdekat ", "klinik gigi buka minggu ", "biaya perawatan gigi di ", "dokter gigi anak di "];

const combos = TOP_SERVICES.flatMap((s) => AREAS.map((a) => `${s} ${a}`));
const seedsMods = combos.flatMap((c) => KEY_MODS.map((m) => m + c));
const seedsGeneric = AREAS.flatMap((a) => GENERIC_MODS.map((m) => m + a));

const plan = [...new Set([...seedsMods, ...seedsGeneric])];

if (has("--dry-run")) {
  console.log("[suggest] RENCANA");
  console.log("  layanan      :", TOP_SERVICES.length, "->", TOP_SERVICES.join(", "));
  console.log("  area         :", AREAS.length, "->", AREAS.join(", "));
  console.log("  combo        :", combos.length);
  console.log("  combo×niat   :", seedsMods.length);
  console.log("  area generik :", seedsGeneric.length);
  console.log("  total seed   :", plan.length, "| budget request:", BUDGET);
  process.exit(0);
}

console.log(`[suggest] mulai — ${plan.length} seed, budget ${BUDGET} request, throttle sopan`);

const found = new Map(); // keyword → { score, sources }
let used = 0;

async function collect(q, tag) {
  if (used >= BUDGET) return;
  used++;
  const list = await suggest(q);
  for (const s of list) {
    if (!relevant(s, areas)) continue;
    const sc = score(s, areas);
    if (sc < 25) continue; // ambang: wajib relevan area + bernilai
    const prev = found.get(s);
    if (!prev || sc > prev.score) found.set(s, { score: sc, source: tag, seed: q });
  }
}

// combo×niat dulu (paling bernilai), baru area generik
const nGeneric = seedsGeneric.length;
const nMods = seedsMods.length;
for (let i = 0; i < plan.length && used < BUDGET; i++) {
  const q = plan[i];
  const tag = i < nMods ? "combo" : "generic";
  await collect(q, tag);
  if (i % 40 === 0) console.log(`  … ${i}/${plan.length} seed (request ${used}, kandidat ${found.size})`);
}

// tier 4: letter expansion pada kombinasi terbaik
const topSeeds = [...found.entries()]
  .sort((a, b) => b[1].score - a[1].score)
  .slice(0, 8)
  .map(([k]) => k);

console.log(`[suggest] letter-expansion a-z pada ${topSeeds.length} seed terbaik`);
for (const seed of topSeeds) {
  for (const ch of LETTERS) {
    if (used >= BUDGET) break;
    await collect(seed + " " + ch, "letters");
  }
}

const out = [...found.entries()]
  .map(([keyword, meta]) => ({ keyword, ...meta }))
  .sort((a, b) => b.score - a.score);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ _meta: { generatedAt: new Date().toISOString(), stats, areas: areas.all }, items: out }, null, 2));

console.log(`[suggest] selesai — request=${used} ok=${stats.ok} fail=${stats.fail} rate=${stats.rate}`);
console.log(`[suggest] kandidat unik relevan: ${out.length}`);
console.log(`[suggest] ditulis → ${OUT}`);
console.log("\nTOP 20:");
for (const x of out.slice(0, 20)) console.log(`  ${String(x.score).padStart(3)}  ${x.keyword}`);
