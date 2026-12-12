#!/usr/bin/env node
/**
 * mine-keywords.mjs — bank keyword alat uji teknik sipil (konteks bisnis Alat Lab).
 *
 * Sumber:
 *   1. katalog: nama produk (EN) + label Indonesia (copy-id.t) → seed
 *   2. metode uji populer per pilar
 *   3. intent: jual, harga, supplier, spesifikasi, standar, cara uji, kalibrasi, alat
 *   4. kota layanan: bandung, jakarta, surabaya, cianjur, malang
 *   5. Google Autocomplete (hl=id) untuk long-tail nyata
 *
 * Filter: hanya topik alat uji/lab, buang brand pihak ketiga & topik tak relevan.
 * Output: seo/queue.seed.json + seo/pillars.json (skema runner sbdental).
 *
 * Usage: node seo/mine-keywords.mjs [--no-suggest] [--max=400]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const ARGS = process.argv.slice(2);
const NO_SUGGEST = ARGS.includes('--no-suggest');
const MAX = Number((ARGS.find((a) => a.startsWith('--max=')) || '').split('=')[1]) || 1500;

const products = read('src/data/products.json');
const copy = read('src/data/copy-id.json');
const cats = read('src/data/categories.json');

const PILLAR = {
  tanah: ['tanah', 'soil', 'proctor', 'cbr', 'sand cone', 'triaxial', 'atterberg', 'sondir', 'konsolidasi', 'berat jenis', 'kadar air', 'unconfined', 'direct shear', 'geser langsung', 'hand bor', 'dutch cone', 'liquid limit'],
  aspal: ['aspal', 'marshall', 'bitumen', 'penetrasi', 'titik lembek', 'viskositas', 'ekstraktor', 'saybolt'],
  beton: ['beton', 'slump', 'kuat tekan', 'compression machine', 'silinder', 'curing', 'kadar udara', 'lentur'],
  semen: ['semen', 'vicat', 'mortar', 'waktu ikat', 'konsistensi'],
  agregat: ['agregat', 'saringan', 'ayakan', 'gradasi', 'sieve', 'bulk density', 'los angeles'],
  pertambangan: ['tambang', 'pertambangan', 'crusher', 'ball mill', 'pulverizer', 'sample divider', 'jaw'],
  umum: ['laboratorium', 'kalibrasi', 'setup lab', 'daftar alat'],
};

const MONEY = {
  tanah: '/kategori/tanah/', aspal: '/kategori/aspal/', beton: '/kategori/beton/',
  semen: '/kategori/semen/', agregat: '/kategori/agregat/',
  pertambangan: '/kategori/pertambangan/', umum: '/kontak/',
};

const CITY = ['bandung', 'jakarta', 'surabaya', 'cianjur', 'malang'];

const INTENTS = [
  ['jual', 'bisnis', 96],
  ['harga', 'harga', 97],
  ['supplier', 'bisnis', 94],
  ['spesifikasi', 'definisi', 82],
  ['standar', 'definisi', 80],
  ['cara uji', 'howto', 86],
  ['kalibrasi', 'howto', 78],
  ['alat', 'definisi', 88],
];

/* Peralatan inti (kurasi manual — nama yang benar-benar dicari orang) */
const EQUIP = {
  tanah: ['proctor', 'cbr', 'sand cone', 'triaxial', 'atterberg', 'sondir', 'konsolidasi', 'unconfined compression', 'direct shear', 'berat jenis tanah', 'kadar air tanah', 'hand bor', 'dutch cone', 'liquid limit'],
  aspal: ['marshall', 'ekstraktor aspal', 'penetrasi aspal', 'titik lembek aspal', 'viskositas aspal', 'saybolt', 'flash point aspal'],
  beton: ['compression machine', 'slump test', 'curing beton', 'kadar udara beton', 'uji lentur beton'],
  semen: ['vicat', 'mortar mixer', 'waktu ikat semen', 'konsistensi semen'],
  agregat: ['sieve shaker', 'ayakan agregat', 'los angeles', 'bulk density agregat', 'berat jenis agregat'],
  pertambangan: ['jaw crusher', 'ball mill', 'pulverizer', 'sample divider', 'rotary sample divider'],
  umum: ['kalibrasi alat laboratorium', 'setup laboratorium', 'oven laboratorium', 'timbangan analitik'],
};
const CAT_PHRASE = {
  tanah: 'alat uji tanah', aspal: 'alat uji aspal', beton: 'alat uji beton',
  semen: 'alat uji semen', agregat: 'alat uji agregat', pertambangan: 'alat uji pertambangan',
};

function pillarOf(kw) {
  const k = kw.toLowerCase();
  for (const [p, words] of Object.entries(PILLAR)) if (words.some((w) => k.includes(w))) return p;
  return 'umum';
}

function relevant(kw) {
  const k = kw.toLowerCase();
  if (k.length < 12 || k.length > 75) return false;
  if (/(ele|humboldt|controls|forney|gilson|utest|aimil|matest|cooper|mccarthy|shimadzu|instron)\b/.test(k)) return false;
  if (/(sewa|rental|jual tanah|tanah dijual|alat musik|uji emisi|covid|swab|klinik|gigi|dokter|pertanian|sawah|ph tanah|dcp|puts|jinawi)/.test(k)) return false;
  const EQUIP_RE = /(proctor|cbr|sand cone|triaxial|atterberg|sondir|konsolidasi|unconfined|direct shear|berat jenis|kadar air|hand bor|dutch cone|liquid limit|marshall|ekstraktor|penetrasi aspal|titik lembek|viskositas|saybolt|flash point|compression|slump|curing|kadar udara|lentur|vicat|mortar|waktu ikat|konsistensi|sieve|ayakan|gradasi|los angeles|bulk density|jaw crusher|ball mill|pulverizer|divider|kalibrasi|oven|timbangan|alat uji)/.test(k);
  return EQUIP_RE;
}

const intentOf = (kw) => {
  const k = kw.toLowerCase();
  if (/(harga|biaya|berapa)/.test(k)) return ['harga', 97];
  if (/(jual|beli|supplier|distributor|agen)/.test(k)) return ['bisnis', 96];
  if (/(cara|langkah|prosedur|bagaimana)/.test(k)) return ['howto', 86];
  if (/(standar|astm|sni|aashto)/.test(k)) return ['definisi', 80];
  return ['definisi', 82];
};

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 70);

async function suggest(q) {
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&hl=id&gl=id&q=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json();
    return (j[1] || []).map((s) => String(s).toLowerCase());
  } catch {
    return [];
  }
}

const bank = new Map();
function add(kw, src, prioBoost = 0) {
  const k = kw.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!relevant(k)) return;
  const pillar = pillarOf(k);
  const [angle, base] = intentOf(k);
  const prev = bank.get(k);
  if (prev) {
    prev.priority = Math.max(prev.priority, base + prioBoost);
    return;
  }
  bank.set(k, {
    keyword: k, pillar, intent: angle === 'harga' ? 'harga' : angle === 'bisnis' ? 'beli' : 'info',
    priority: Math.min(99, base + prioBoost), angle, slug: slugify(k), subject: k,
    money: MONEY[pillar], locale: '', localeLabel: '', branches: [], added_by: src,
  });
}

/* 1) peralatan × intent */
for (const [pillar, list] of Object.entries(EQUIP)) {
  for (const eq of list) {
    if (pillar === 'umum') {
      add(eq, 'katalog');
      add(`jual ${eq}`, 'katalog', 2);
      add(`harga ${eq}`, 'katalog', 3);
      add(`supplier ${eq}`, 'katalog', 1);
      continue;
    }
    add(`alat uji ${eq}`, 'katalog');
    add(`jual alat uji ${eq}`, 'katalog', 2);
    add(`harga alat uji ${eq}`, 'katalog', 3);
    add(`supplier alat uji ${eq}`, 'katalog', 1);
    add(`alat ${eq} laboratorium`, 'katalog', 1);
    add(`cara uji ${eq}`, 'katalog', 1);
    add(`standar uji ${eq}`, 'katalog');
    add(`jual ${eq}`, 'katalog', 2);
    add(`jual alat ${eq}`, 'katalog', 1);
    /* varian semua kota */
    for (const c of CITY) {
      add(`alat uji ${eq} ${c}`, 'kota', -6);
      add(`jual alat uji ${eq} ${c}`, 'kota', -5);
      add(`harga alat uji ${eq} ${c}`, 'kota', -4);
      add(`supplier alat uji ${eq} ${c}`, 'kota', -5);
    }
  }
}
/* 2) kategori × intent */
for (const [pillar, phrase] of Object.entries(CAT_PHRASE)) {
  add(phrase, 'kategori');
  add(`jual ${phrase}`, 'kategori', 2);
  add(`harga ${phrase}`, 'kategori', 3);
  add(`supplier ${phrase}`, 'kategori', 1);
  add(`${phrase} laboratorium`, 'kategori');
  add(`paket ${phrase}`, 'kategori');
  for (const c of CITY) {
    add(`${phrase} ${c}`, 'kota', -6);
    add(`jual ${phrase} ${c}`, 'kota', -5);
    add(`supplier ${phrase} ${c}`, 'kota', -5);
    add(`harga ${phrase} ${c}`, 'kota', -4);
  }
}
add('alat laboratorium teknik sipil', 'kategori', 2);
add('supplier alat uji teknik sipil', 'kategori', 3);
add('daftar alat laboratorium teknik sipil', 'kategori', 1);
add('jual alat uji teknik sipil', 'kategori', 2);
add('kalibrasi alat uji teknik sipil', 'kategori', 1);
/* 3) kota (terbatas, hanya kategori utama) */
for (const c of CITY) {
  add(`alat uji tanah ${c}`, 'kota', -6);
  add(`alat uji beton ${c}`, 'kota', -6);
  add(`supplier alat uji ${c}`, 'kota', -4);
}

/* 4) autocomplete */
if (!NO_SUGGEST) {
  const qs = [
    'alat uji tanah', 'alat uji aspal', 'alat uji beton', 'alat uji semen', 'alat uji agregat',
    'alat laboratorium teknik sipil', 'jual alat uji', 'harga alat uji', 'marshall test', 'uji proctor',
    'uji cbr', 'sand cone', 'uji kuat tekan beton', 'slump test', 'uji vicat', 'sieve shaker',
    'kalibrasi alat laboratorium', 'alat uji pertambangan', 'jaw crusher laboratorium', 'ball mill laboratorium',
    'supplier alat uji', 'alat uji teknik sipil', 'laboratorium tanah', 'uji triaxial',
  ];
  for (const q of qs) {
    const sug = await suggest(q);
    for (const s of sug) add(s, 'google-suggest', -2);
  }
}

/* Kota → locale + branches (biar compose menyisipkan fakta agen lokal) */
const AGENT = { jakarta: ['jakarta'], cianjur: ['cianjur'], surabaya: ['surabaya'], bandung: [], malang: [] };
const CITY_RE = new RegExp(`\\b(${CITY.join('|')})\\b`);
for (const it of bank.values()) {
  const m = it.keyword.match(CITY_RE);
  if (!m) continue;
  it.locale = m[1];
  it.localeLabel = m[1].charAt(0).toUpperCase() + m[1].slice(1);
  it.branches = AGENT[m[1]] || [];
}

const items = [...bank.values()].sort((a, b) => b.priority - a.priority).slice(0, MAX);
writeFileSync(join(ROOT, 'seo/queue.seed.json'), JSON.stringify({ _meta: { version: 2, note: `Hasil mine-keywords (${items.length} keyword).` }, items }, null, 1));

const pillars = { _meta: { version: 2, note: 'Bank kurasi hasil mining.' }, pillars: {} };
for (const it of items) (pillars.pillars[it.pillar] ||= []).push([it.keyword, it.intent, it.priority, it.angle]);
writeFileSync(join(ROOT, 'seo/pillars.json'), JSON.stringify(pillars, null, 1));

const byPillar = {};
for (const it of items) byPillar[it.pillar] = (byPillar[it.pillar] || 0) + 1;
console.log(`[mine] ${items.length} keyword`);
for (const [p, n] of Object.entries(byPillar)) console.log(`  ${p.padEnd(13)} ${n}`);
console.log('[mine] sample:', items.slice(0, 8).map((i) => i.keyword).join(' · '));
