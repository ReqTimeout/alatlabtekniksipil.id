#!/usr/bin/env node
/**
 * seo/merge-suggest.mjs — gabung hasil Google Suggest ke bank keyword, LOCAL FIRST.
 *
 * Alur (permintaan owner 2026-11-13):
 *   1. baca seo/suggest.raw.json (hasil seo/suggest.mjs)
 *   2. bersihkan: nama pihak ketiga, query generik "dokter gigi [area]" tanpa layanan
 *   3. nilai: local × layanan × niat long-tail → prioritas TERTINGGI
 *   4. petakan area → cabang (wajib, supaya artikel lokal bawa fakta asli)
 *   5. merge ke seo/queue.seed.json — local di urutan teratas
 *
 * Usage:
 *   node seo/merge-suggest.mjs            # tulis queue.seed.json
 *   node seo/merge-suggest.mjs --dry-run  # laporan saja
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");

/* ------------------------------------------------------- pihak ketiga & generik */

const THIRD_PARTY =
  /\b(rsud|rskgm|puskesmas|hermina|primaya|mitra keluarga|rsia|dharma|ortho|afd|fdc|rsgm|unpad|audy|edental|senyum|gigiku|molars|dentalogy|helios|silvia|naracare|klinik utama|rumah sakit|lumiere|reviews?)\b|\brs\s+[a-z]/;

/** Kata sampah hasil autocomplete (bukan niat pencarian yang bisa jadi artikel). */
const JUNK = /\b(foto|foto profil|galeri|videos?|youtube|tiktok|instagram|alamat lengkap|nomor telepon|jadwal dokter)\b/;

/**
 * Area di LUAR cakupan SB Dental. Query yang menyebut ini TOLAK — `findArea()`
 * bisa salah-cocok karena kata luas (mis. "...cikampek karawang" → karawang
 * cocok padahal Cikampek bukan wilayah layanannya).
 */
const OUT_OF_AREA = /\b(cikampek|purwakarta|subang|sumedang|cirebon|garut|bogor|cianjur|tasikmalaya|indramayu|majalengka|kuningan|pateng|lembang|ciwidey|padalarang|ngamprah)\b/;

/** Query yang isinya cuma "cari dokter gigi di X" → itu tugas /cabang/*, bukan blog. */
const GENERIC_DISCOVERY = /^(dokter gigi|klinik gigi|dokter gigi anak|klinik gigi terdekat)\s+(di\s+)?[a-z\s]+$/;

/* --------------------------------------------------------- layanan & area */

const AREA_MAP = {
  // kota / kabupaten → cabang utama
  bandung: ["arcamanik", "sukajadi"],
  "bandung barat": ["kopo"],
  "kabupaten bandung": ["cinunuk", "bojongsoang", "kopo"],
  cimahi: ["cimahi"],
  bekasi: ["bekasi"],
  depok: ["depok"],
  karawang: ["karawang"],
  // kecamatan → cabang
  arcamanik: ["arcamanik"],
  sukajadi: ["sukajadi"],
  "cimahi tengah": ["cimahi"],
  beji: ["depok"],
  margahayu: ["bekasi"],
  "bekasi timur": ["bekasi"],
  "karawang barat": ["karawang"],
  cimekar: ["cinunuk"],
  cileunyi: ["cinunuk"],
  cinunuk: ["cinunuk"],
  bojongsoang: ["bojongsoang"],
  kopo: ["kopo"],
  sayati: ["kopo"],
};

const AREA_LABEL = {
  bandung: "Bandung", cimahi: "Cimahi", bekasi: "Bekasi", depok: "Depok",
  karawang: "Karawang", "bandung barat": "Bandung Barat", "kabupaten bandung": "Kabupaten Bandung",
  arcamanik: "Arcamanik", sukajadi: "Sukajadi", "cimahi tengah": "Cimahi Tengah",
  beji: "Beji", margahayu: "Margahayu", "bekasi timur": "Bekasi Timur",
  "karawang barat": "Karawang Barat", cimekar: "Cimekar", cileunyi: "Cileunyi",
  cinunuk: "Cinunuk", bojongsoang: "Bojongsoang", kopo: "Kopo", sayati: "Sayati",
};

/** kata kunci layanan → { pillar, money, label } */
const SERVICE_RULES = [
  { re: /behel|orthodontic/, pillar: "behel", money: "/layanan/orthodontics" },
  { re: /scaling|karang gigi/, pillar: "scaling", money: "/layanan/scalling" },
  { re: /bleaching|pemutih|veneer/, pillar: "estetika", money: "/layanan/bleaching" },
  { re: /saluran akar|\bpsa\b/, pillar: "akar", money: "/layanan/perawatan-saluran-akar" },
  { re: /gigi palsu|protesis|crown|implan/, pillar: "protesis", money: "/layanan/konsultasi-dokter-gigi-profesional" },
  { re: /anak|bayi|balita/, pillar: "anak", money: "/layanan/konsultasi-dokter-gigi-profesional" },
  { re: /cabut|darurat|sakit|bengkak|berdarah/, pillar: "darurat", money: "/layanan/konsultasi-dokter-gigi-profesional" },
  { re: /tambal|lubang|plombir/, pillar: "umum", money: "/layanan/konsultasi-dokter-gigi-profesional" },
  { re: /dental spa|facial|pembersihan/, pillar: "estetika", money: "/layanan/dental-spa" },
  { re: /klinik gigi|dokter gigi|konsultasi|periksa|pemeriksaan/, pillar: "cabang", money: "/cabang" },
  { re: /biaya|harga|tarif|promo/, pillar: "harga", money: "/layanan/konsultasi-dokter-gigi-profesional" },
];

const INTENT_RULES = [
  { re: /\b(harga|biaya|tarif|rp)\b/, intent: "harga", angle: "harga", w: 18 },
  { re: /terdekat/, intent: "lokal", angle: "lokal", w: 16 },
  { re: /\b(murah|terbaik|bagus|review|rekomendasi)\b/, intent: "bisnis", angle: "bisnis", w: 12 },
  { re: /\b(buka|jadwal|darurat|mendadak)\b/, intent: "bisnis", angle: "bisnis", w: 10 },
  { re: /\b(anak|ibu hamil|hamil|lansia|dewasa|remaja)\b/, intent: "untuk-siapa", angle: "untuk-siapa", w: 12 },
  { re: /^(cara|bagaimana)/, intent: "howto", angle: "howto", w: 14 },
  { re: /^(apa|kenapa|mengapa|kapan|berapa)/, intent: "definisi", angle: "definisi", w: 12 },
  { re: /\b(setelah|pasca|pemulihan)\b/, intent: "pasca", angle: "pasca", w: 10 },
  { re: /\b(perbedaan|vs|atau|bandingkan)\b/, intent: "bandingan", angle: "bandingan", w: 10 },
];

function findArea(kw) {
  // urutkan: kecamatan dulu (lebih spesifik), lalu kota
  const kec = Object.keys(AREA_MAP).filter((a) => a.includes(" ") === false || true);
  const ordered = [
    ...Object.keys(AREA_MAP).filter((a) => !["bandung", "cimahi", "bekasi", "depok", "karawang", "bandung barat", "kabupaten bandung"].includes(a)),
    ...["kabupaten bandung", "bandung barat", "bandung", "cimahi", "bekasi", "depok", "karawang"],
  ];
  for (const a of ordered) {
    if (kw.includes(a)) return a;
  }
  // fallback: cocokkan nama cabang
  for (const a of Object.keys(AREA_MAP)) if (kw.includes(a)) return a;
  return null;
}

function findService(kw) {
  for (const r of SERVICE_RULES) if (r.re.test(kw)) return r;
  return null;
}

function findIntent(kw) {
  for (const r of INTENT_RULES) if (r.re.test(kw)) return r;
  return { intent: "lokal", angle: "lokal", w: 6 };
}

function slugify(s) {
  return String(s).toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, "-").replace(/^-|-$/g, "");
}

/* -------------------------------------------------------------------- main */

const suggPath = join(HERE, "suggest.raw.json");
if (!existsSync(suggPath)) {
  console.error("[merge] jalankan seo/suggest.mjs dulu —", suggPath, "tidak ada");
  process.exit(1);
}
const sugg = JSON.parse(readFileSync(suggPath, "utf8"));
const seedPath = join(HERE, "queue.seed.json");
const seed = JSON.parse(readFileSync(seedPath, "utf8"));
const existing = Array.isArray(seed.items) ? seed.items : seed;
const existingSet = new Set(existing.map((i) => i.keyword));

const rejected = [];
const added = [];

/** Normalisasi supaya "X di Y" dan "X Y" dianggap sama. */
const normKw = (s) => s.replace(/\bdi\b/g, " ").replace(/\byang\b/g, " ").replace(/\s+/g, " ").trim();

/** Trigram jaccard — tolak yang terlalu mirip (anti near-duplikat). */
function trigrams(str) {
  const t = " " + normKw(str) + " ";
  const set = new Set();
  for (let i = 0; i < t.length - 2; i++) set.add(t.slice(i, i + 3));
  return set;
}
function sim(a, b) {
  const A = trigrams(a), B = trigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
const kept = []; // untuk cek kemiripan

for (const raw of sugg.items || []) {
  const kw = String(raw.keyword || "").toLowerCase().trim();
  if (!kw || existingSet.has(kw)) continue;
  if (THIRD_PARTY.test(kw)) { rejected.push([kw, "pihak ketiga"]); continue; }
  if (JUNK.test(kw)) { rejected.push([kw, "kata sampah"]); continue; }
  // near-duplikat: "dokter gigi anak bekasi timur" vs "dokter gigi anak di bekasi timur"
  let dupOf = null;
  for (const k of kept) { if (sim(k, kw) > 0.62) { dupOf = k; break; } }
  if (dupOf) { rejected.push([kw, "near-duplikat"]); continue; }

  if (OUT_OF_AREA.test(kw)) { rejected.push([kw, "area di luar cakupan"]); continue; }
  const area = findArea(kw);
  if (!area || !AREA_MAP[area]) { rejected.push([kw, "area tidak dikenal"]); continue; }

  const svc = findService(kw);
  if (!svc) { rejected.push([kw, "tanpa layanan"]); continue; }

  // query generik "dokter gigi di X" tanpa layanan spesifik → biarkan /cabang/* yang menangani,
  // KECUALI ada niat long-tail (harga/cara/anak/dll) atau level kecamatan.
  const it = findIntent(kw);
  const isKecamatan = Object.keys(AREA_MAP).includes(area) && area.includes(" ")
    ? true
    : !["bandung", "cimahi", "bekasi", "depok", "karawang"].includes(area);
  const hasIntent = it.w >= 10;
  if (GENERIC_DISCOVERY.test(kw) && !hasIntent && !isKecamatan) {
    rejected.push([kw, "query generik (tugas /cabang/*)"]);
    continue;
  }
  // kecamatan-level: selalu layak (user minta level kecamatan)
  const branches = AREA_MAP[area];
  if (!branches || !branches.length) { rejected.push([kw, "tanpa cabang selaras"]); continue; }

  // PRIORITAS: local × layanan × long-tail → tertinggi
  const words = kw.split(/\s+/).length;
  let priority = 58;
  priority += Math.min(16, Math.max(0, (words - 3) * 3)); // long-tail (kuota biar tak semua mentok)
  priority += it.w;
  priority += isKecamatan ? 12 : 6;                       // kecamatan > kota
  if (svc.pillar !== "cabang") priority += 5;             // layanan spesifik > "dokter gigi"
  priority += Math.round((raw.score || 0) / 25);          // bobot Google (skor miner)
  priority = Math.max(52, Math.min(96, Math.round(priority)));

  kept.push(kw);
  added.push({
    keyword: kw,
    pillar: svc.pillar,
    intent: it.intent,
    priority,
    angle: it.angle,
    slug: slugify(kw),
    subject: kw,
    money: svc.money,
    locale: area,
    localeLabel: AREA_LABEL[area] || area,
    branches,
    added_by: "google-suggest",
  });
}

// urutkan: priority desc lalu keyword — LOCAL FIRST sudah terjamin karena prioritas lokal ≥ 85
added.sort((a, b) => b.priority - a.priority || a.keyword.localeCompare(b.keyword));

const merged = [...added, ...existing];

const byP = {}, byLoc = {}, byAdded = {};
for (const i of merged) {
  byP[i.pillar] = (byP[i.pillar] || 0) + 1;
  if (i.added_by === "google-suggest") byAdded[i.added_by] = (byAdded[i.added_by] || 0) + 1;
  if (i.locale && i.locale !== "id") byLoc[i.locale] = (byLoc[i.locale] || 0) + 1;
}

console.log(`[merge] suggest masuk   : ${added.length}`);
console.log(`[merge] ditolak         : ${rejected.length}`);
console.log(`[merge] total bank      : ${merged.length}  (sebelumnya ${existing.length})`);
console.log(`[merge] per pilar       :`, JSON.stringify(byP));
console.log(`[merge] per area        :`, JSON.stringify(byLoc));
console.log(`[merge] top 12 prioritas:`);
for (const i of added.slice(0, 12)) console.log(`   ${String(i.priority).padStart(2)}  ${i.keyword}  [${i.pillar}/${i.angle}] ${i.localeLabel}`);

const rejWhy = {};
for (const [, w] of rejected) rejWhy[w] = (rejWhy[w] || 0) + 1;
console.log(`[merge] alasan tolak    :`, JSON.stringify(rejWhy));

if (!DRY) {
  writeFileSync(
    seedPath,
    JSON.stringify(
      { _meta: { version: 3, updatedAt: new Date().toISOString(), source: "mine-keywords + google-suggest", localFirst: true }, items: merged },
      null,
      2
    )
  );
  console.log(`[merge] ditulis → ${seedPath}`);
}
