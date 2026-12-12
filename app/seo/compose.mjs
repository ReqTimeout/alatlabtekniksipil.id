/**
 * seo/compose.mjs — sintesis `seed` untuk buildMdx() dari pool fakta.
 *
 * Kenapa file ini ada (Fase 2 — hemat token):
 *   - seo/content-seed.json berisi seed PER KEYWORD → tidak bisa ratusan (mahal).
 *   - seo/facts.json berisi POOL fakta PER PILAR → sekali tulis, dipakai banyak keyword.
 *   - compose menyusun seed per keyword: lead unik + 3-4 H2 dari pool (diputar per
 *     hash keyword) + 5 FAQ yang dipilih sesuai angle → artikel beda meski fakta sama.
 *
 * Alur:
 *   item (dari queue, punya angle/subject/locale/branches)
 *     → composeSeed(item)          : pilih H2 + FAQ + framing sesuai angle
 *     → buildMdx(item, seed)       : render MDX (generate.mjs)
 *     → runGates(mdx, ...)         : gate 900-1600 kata, H2 3-6, FAQ 5, intro unik
 *
 * Anti-thin di sini:
 *   1. lead membuka dengan keyword → hash 240 char pertama unik antar artikel
 *   2. framing berganti per angle (bukan paragraf identik semua artikel)
 *   3. rotasi pemilihan H2 berdasar hash keyword → subset berbeda per artikel
 *   4. wajib ≥3 H2 pool berbeda, dan gagal bila pool tidak cukup
 *   5. artikel lokal menyisipkan fakta cabang asli (locations.json)
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CFG } from "../runner/lib/config.mjs";
import { buildMdx, runGates, wordCount, GATES } from "./generate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

export const FACTS_DIR = process.env.SEO_FACTS_DIR || join(HERE, "facts");

/* ------------------------------------------------------------------- load */

/**
 * Muat seluruh pool fakta dari `seo/facts/*.json`.
 * Per-file = per pilar → bisa ditambah bertahap tanpa menyentuh file lain.
 * Format tiap file: { "pool": { "<pilar>": { definition, sections, faqPool, ... } } }
 * atau langsung objek pilar: { "<pilar>": {...} }
 */
export function loadFacts() {
  const pool = {};
  let meta = {};
  try {
    if (!existsSync(FACTS_DIR)) {
      // fallback: file tunggal lama
      const single = join(HERE, "facts.json");
      if (existsSync(single)) {
        const d = JSON.parse(readFileSync(single, "utf8"));
        return { meta: d._meta || {}, pool: d.pool || {} };
      }
      return { meta, pool };
    }
    const files = readdirSync(FACTS_DIR).filter((f) => f.endsWith(".json"));
    for (const f of files) {
      try {
        const d = JSON.parse(readFileSync(join(FACTS_DIR, f), "utf8"));
        if (d._meta) meta = { ...meta, ...d._meta };
        const p = d.pool || d;
        for (const [k, v] of Object.entries(p)) {
          if (k.startsWith("_")) continue;
          pool[k] = v;
        }
      } catch (err) {
        console.error("[compose] %s gagal dibaca: %s", f, err?.message || err);
      }
    }
  } catch (err) {
    console.error("[compose] facts gagal dibaca:", err?.message || err);
  }
  return { meta, pool };
}

function loadLocations() {
  try {
    const p = join(ROOT, "src/data/locations.json");
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
  } catch {
    return [];
  }
}

/* ---------------------------------------------------------------- helpers */

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const hashNum = (s, mod) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return Math.abs(h) % mod;
};

/**
 * Lead pembuka per angle — MEMBAWA KEYWORD sehingga 240 char pertama unik.
 * SEMUA keyword selalu dikutip ("…") supaya tidak pernah bentrok dengan kata
 * yang sudah ada di kalimat. (Bug lama: `Soal biaya biaya scaling gigi` karena
 * keyword sudah mengandung "biaya"; `Frekuensi seberapa sering…`; dst.)
 */
const LEAD = {
  definisi: (k) => `Banyak yang mencari "${k}" tetapi menemukan penjelasan yang saling bertentangan. `,
  howto: (k) => `Kalau Anda sedang mencari panduan tentang "${k}", halaman ini merangkumnya langkah demi langkah. `,
  mitos: (k) => `Anggapan yang beredar soal "${k}" berbeda-beda — sebagian ada dasarnya, sebagian tidak. `,
  harga: (k) => `Pertanyaan tentang "${k}" hampir selalu muncul sebelum tim pengadaan meminta penawaran resmi. `,
  bandingan: (k) => `Perbandingan "${k}" sering membingungkan karena tiap pilihan punya tempatnya sendiri. `,
  lokal: (k) => `Mencari "${k}"? Halaman ini menjawabnya dengan konteks wilayah dan pengiriman. `,
  bisnis: (k) => `Halaman ini merangkum informasi praktis seputar "${k}" agar pengadaan alat tidak salah beli. `,
  "untuk-siapa": (k) => `Kecocokan "${k}" berbeda untuk tiap laboratorium — metode uji dan volume pengujian ikut menentukan. `,
};

/** Framing per angle — menggantikan paragraf generik yang sama di semua artikel. */
const FRAMING = {
  definisi: (k) =>
    `Halaman ini merangkum "${k}" berdasarkan standar dan praktik laboratorium: apa pengertiannya, bagaimana pengujiannya dijalankan, dan apa yang perlu disiapkan sebelum membeli alat. Tidak ada klaim berlebihan — hanya penjelasan yang bisa dicocokkan dengan dokumen spesifikasi proyek.`,
  howto: (k) =>
    `Panduan "${k}" di halaman ini disusun dari alur kerja laboratorium yang lazim, bukan dari daftar tips yang beredar. Bacanya berurutan: apa yang disiapkan, bagaimana pengujian dijalankan, dan apa yang wajib diperiksa setelah alat diterima.`,
  mitos: (k) =>
    `Soal "${k}", anggapan yang beredar sering terdengar meyakinkan tetapi tidak selalu sesuai standar. Halaman ini memisahkan mana yang benar-benar berdasarkan metode uji dan mana yang hanya kebiasaan.`,
  harga: (k) =>
    `Pertanyaan soal "${k}" hampir selalu soal angka, padahal harga alat ditentukan oleh tipe, kapasitas, dan kelengkapan set. Halaman ini menjelaskan faktor yang memengaruhi penawaran dan cara membandingkan penawaran secara adil.`,
  bandingan: (k) =>
    `Perbandingan di halaman ini berdiri di atas kebutuhan metode uji, bukan atas harga atau promosi. Setiap pilihan punya tempatnya, dan pilihan yang tepat bergantung pada standar dan volume pengujian laboratorium Anda.`,
  lokal: (k) =>
    `Halaman ini menjawab "${k}" dengan konteks wilayah: agen yang tersedia, cakupan pengiriman, dan hal yang perlu disiapkan sebelum memesan.`,
  bisnis: (k) =>
    `Halaman ini berisi informasi praktis seputar "${k}" — apa yang bisa disiapkan dari kantor, apa yang perlu dikonfirmasi ke tim teknis, dan bagaimana pengadaan disusun agar tidak buang waktu.`,
  "untuk-siapa": (k) =>
    `Pertanyaan soal "${k}" sering dijawab "tergantung" — dan memang begitu. Halaman ini merinci apa yang menentukan kecocokan alat dengan laboratorium Anda.`,
};

const DEFAULT_FRAMING =
  (k) => `Halaman ini merangkum "${k}" berdasarkan standar dan praktik laboratorium — definisi, penjelasan, dan langkah yang bisa dilakukan sebelum membeli alat.`;

/* --------------------------------------------------- gerbang reuse paragraf */

/**
 * Maksimum jumlah artikel yang boleh memuat paragraf (section) yang sama.
 * Diukur dari heading `## <h2>` pada file MDX yang sudah ada (volume draft +
 * repo landing) — jadi tidak perlu registry state terpisah.
 *
 * 55 paragraf untuk 536 keyword terukur memakai ulang 23–48× (2026-11-13).
 * Ambang 4 menjaga tiap paragraf hanya muncul di ≤4 artikel.
 */
export const MAX_SECTION_REUSE = Number(process.env.SEO_MAX_SECTION_REUSE || 4);
/** Section minimum per artikel (dipakai juga generate.mjs untuk cek kapasitas pilar). */
export const NEED_SECTIONS = Number(process.env.SEO_NEED_SECTIONS || 4);

/** Hitung pemakaian tiap `## H2` di semua MDX yang ada.
 * Slug yang sama di volume DAN salinan image dihitung SEKALI — artikel published
 * tetap tinggal di volume (publish menulis balik draft:false), jadi tanpa dedupe
 * artikel lama terhitung 2× dan gerbang reuse terlihat lebih penuh dari nyata. */
export function sectionUsage() {
  const map = new Map();
  const dirs = [];
  try {
    if (CFG.contentPath && existsSync(CFG.contentPath)) dirs.push(CFG.contentPath);
  } catch { /* ignore */ }
  try {
    const repo = join(HERE, "..", "src", "content", "blog");
    if (existsSync(repo)) dirs.push(repo);
  } catch { /* ignore */ }
  const seen = new Set();
  for (const dir of dirs) {
    let files = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".mdx"));
    } catch {
      continue;
    }
    for (const f of files) {
      const slug = f.replace(/\.mdx$/, "");
      if (seen.has(slug)) continue;
      seen.add(slug);
      try {
        const raw = readFileSync(join(dir, f), "utf8");
        const body = raw.replace(/^---[\s\S]*?---\s*/, "");
        for (const m of body.matchAll(/^##\s+(.+)$/gm)) {
          const h = m[1].trim();
          map.set(h, (map.get(h) || 0) + 1);
        }
      } catch { /* ignore */ }
    }
  }
  return map;
}

/* --------------------------------------------------- indeks artikel published */

/**
 * Daftar artikel yang SUDAH published (live di landing) → untuk related dinamis.
 *
 * Kenapa perlu (2026-11-13): `relatedPool` di tiap pool fakta itu STATIS —
 * semua artikel menunjuk 4 slug yang sama, sehingga artikel baru **tidak pernah
 * mendapat tautan masuk** dari artikel lain. Google hanya menemukan artikel baru
 * lewat sitemap, bukan lewat internal link (sinyal authority terkuat).
 *
 * Sumber: UNION volume `/app/data/content` (MDX published ditulis balik ke sini
 * dengan draft:false) + salinan image `src/content/blog` — dedupe per slug.
 * Bug lama (23 Nov): hanya baca salinan image yang BEKU sejak deploy terakhir;
 * tick publish via Contents API tanpa redeploy runner → 62 artikel baru tidak
 * pernah masuk index → related artikel baru hanya menunjuk artikel lama →
 * 64 dari 90 artikel live yatim (0 tautan masuk). Skip `draft: true`.
 */
export function publishedIndex() {
  const dirs = [];
  try {
    if (CFG.contentPath && existsSync(CFG.contentPath)) dirs.push(CFG.contentPath);
  } catch { /* ignore */ }
  dirs.push(join(HERE, "..", "src", "content", "blog"));
  const bySlug = new Map();
  for (const dir of dirs) {
    let files = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".mdx"));
    } catch {
      continue;
    }
    for (const f of files) {
      try {
        const slug = f.replace(/\.mdx$/, "");
        if (bySlug.has(slug)) continue;
        const raw = readFileSync(join(dir, f), "utf8");
        const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || "";
        if (/^draft:\s*true\s*$/m.test(fm)) continue;
        const cat = fm.match(/^category:\s*"?([^"\n]+)"?\s*$/m)?.[1]?.trim() || "";
        const title = fm.match(/^title:\s*"?([^"\n]+)"?\s*$/m)?.[1]?.trim() || slug;
        bySlug.set(slug, { slug, category: cat, title });
      } catch {
        /* ignore */
      }
    }
  }
  return [...bySlug.values()];
}

/** Kategori tampilan per pilar — dipakai frontmatter `category` + filter /blog. */
const PILLAR_CATEGORY = {
  umum: "Perawatan Gigi",
  estetika: "Estetika Gigi",
  behel: "Behel & Ortodonti",
  anak: "Gigi Anak",
  akar: "Perawatan Saluran Akar",
  scaling: "Scaling & Karang Gigi",
  protesis: "Gigi Palsu & Protesis",
  darurat: "Gigi Darurat",
  harga: "Biaya & Harga",
  cabang: "Klinik & Lokasi",
};

/**
 * Pilih artikel terkait: utamakan kategori sama, lalu kategori lain.
 * Dipakai sebagai `related[]` (maks 3) → memberi tautan masuk antar artikel.
 *
 * ROTASI (16 Nov): dulu selalu mengambil 3 pertama per kategori → artikel
 * lama menumpuk tautan masuk, artikel baru jadi "yatim" (13 tanpa tautan).
 * Sekarang urutan dirotasi deterministik per artikel (hash dari slug diri +
 * slug kandidat) → tiap artikel menunjuk ke kandidat yang BERBEDA, jadi link
 * equity menyebar merata dan artikel baru langsung dapat tautan masuk.
 */
export function pickRelated(item, index, limit = 3) {
  const cat = PILLAR_CATEGORY[item.pillar] || "Perawatan Gigi";
  const self = item.slug;
  const pool = index.filter((p) => p.slug !== self);
  const same = pool.filter((p) => p.category === cat);
  const rest = pool.filter((p) => p.category !== cat);
  const rotate = (arr) =>
    arr
      .map((p) => ({ p, r: hashNum(self + "|" + p.slug, 13) }))
      .sort((a, b) => (a.r - b.r) || (a.p.slug < b.p.slug ? -1 : 1))
      .map((x) => x.p);
  /* Interleave kategori-sendiri & kategori-lain (round-robin).
   * Kalau hanya ambil "kategori sama" → poolnya cuma ~3 artikel sehingga SEMUA
   * artikel nunjuk 3 artikel yang sama (tautan menumpuk, artikel baru yatim).
   * Selang-seling + rotasi → tiap artikel dapat tautan masuk dari artikel
   * yang berbeda dan tersebar lintas kategori. */
  const a = rotate(same);
  const b = rotate(rest);
  const picked = [];
  let ia = 0;
  let ib = 0;
  while (picked.length < limit && (ia < a.length || ib < b.length)) {
    if (ia < a.length) picked.push(a[ia++]);
    if (picked.length < limit && ib < b.length) picked.push(b[ib++]);
  }
  // kalau relatedPool punya slug yang juga live, pakai sebagai prioritas tambahan
  const extra = (item.relatedPool || []).filter(
    (s) => !picked.some((p) => p.slug === s) && index.some((p) => p.slug === s)
  );
  return [...picked, ...extra].slice(0, limit).map((p) => p.slug);
}

/* ------------------------------------------------------- harga (YMYL guard) */

/**
 * `seo/prices.json` = SATU-SATUNYA sumber angka harga.
 * Kalau tidak ada entry yang cocok → compose TIDAK menulis angka sama sekali
 * (cuma faktor-faktor umum). Tidak boleh mengarang.
 */
function loadPrices() {
  try {
    const p = join(HERE, "prices.json");
    if (!existsSync(p)) return { items: {}, faktorBiaya: [] };
    const d = JSON.parse(readFileSync(p, "utf8"));
    return { items: d.items || {}, faktorBiaya: d.faktorBiaya || [] };
  } catch {
    return { items: {}, faktorBiaya: [] };
  }
}

/** Cari harga yang cocok dengan subjek keyword. */
function matchPrice(subject, keyword) {
  const { items } = loadPrices();
  // keyword lebih spesifik daripada subject (subject bisa generik per-pilar)
  const hay = `${keyword || ""} ${subject || ""}`.toLowerCase();
  let best = null;
  for (const [key, val] of Object.entries(items)) {
    if (!val || !val.label) continue;
    const words = key.split(/\s+/).filter((w) => w.length > 3);
    if (!words.length) continue;
    const hit = words.filter((w) => hay.includes(w)).length;
    // cukup kalau minimal 2 keyword cocok, atau 1 kalau key-nya cuma 1 kata
    const need = Math.min(2, words.length);
    if (hit < need) continue;
    const score = hit * 10 + words.length; // lebih panjang & lebih cocok = lebih tinggi
    if (!best || score > best.score) best = { key, val, hit, score };
  }
  return best;
}

/**
 * Subjek bersih dari keyword — buang awalan niat ("biaya", "harga", "apa itu"…)
 * supaya heading tidak jadi "Biaya Biaya Tambal Gigi".
 *
 * PENTING: untuk keyword kurasi, `item.subject` = subjek GENERIK pilar
 * (mis. semua keyword pilar "harga" punya subject "biaya perawatan gigi").
 * Jadi untuk harga selalu pakai keyword, bukan item.subject.
 */
function cleanSubject(keyword, fallback = "") {
  const k = String(keyword || "")
    .replace(/^(harga|tarif|biaya)\s+/i, "")
    .replace(/^apa\s+itu\s+/i, "")
    .replace(/^(apa|cara|bagai\s+apa|bagaimana|kapan|kenapa|mengapa)\s+/i, "")
    .trim();
  return k || String(fallback || "").trim() || String(keyword || "");
}

/**
 * Section khusus harga — hanya dipakai kalau ada harga resmi yang cocok.
 * Kalau tidak ada → null (artikel tetap jalan, tanpa angka).
 */
function priceSection(item) {
  /* Tidak ada daftar harga publik di situs ini — penawaran resmi diberikan
     lewat WhatsApp. Section harga karena itu selalu null (tanpa angka). */
  return null;
}

/* ---------------------------------------------------------------- compose */

/**
 * Susun seed untuk satu item queue dari pool fakta.
 * @returns {object|null} null kalau pillar tidak punya pool (→ status outline)
 */
export function composeSeed(item, { facts, blogSlugs = [] } = {}) {
  const pool = (facts || loadFacts()).pool?.[item.pillar];
  if (!pool || !Array.isArray(pool.sections) || pool.sections.length < 3) return null;

  const angle = item.angle || item.intent || "definisi";
  const kw = item.keyword;

  /* --- pilih H2: cocok angle → jarang dipakai → rotasi hash ---
   *
   * GERBANG REUSE (anti-thin): suatu paragraf hanya boleh dipakai maksimal
   * MAX_SECTION_REUSE artikel. Tanpa ini, 55 paragraf untuk 536 keyword membuat
   * paragraf yang sama muncul 23–48× (terukur 2026-11-13) → duplicate content.
   * Kalau semua kandidat sudah mentok, compose mengembalikan null → keyword
   * tetap `pending` dan baru digenerate lagi setelah pool fakta diperkaya. */
  const wanted = [angle, item.intent, "umum"].filter(Boolean);
  const usage = sectionUsage();
  const scored = pool.sections
    .map((s, i) => ({
      s,
      i,
      hit: (s.tags || []).some((t) => wanted.includes(t)) ? 1 : 0,
      used: usage.get(s.h2) || 0,
      // rotasi deterministik dari keyword supaya subset beda antar artikel
      rot: hashNum(kw + "|" + s.id, 7),
    }))
    // pakai yang belum/banyak sisa dulu, baru yang cocok angle
    .sort(
      (a, b) =>
        (a.used >= MAX_SECTION_REUSE ? 1 : 0) - (b.used >= MAX_SECTION_REUSE ? 1 : 0) ||
        a.used - b.used ||
        b.hit - a.hit ||
        a.rot - b.rot ||
        a.i - b.i
    );

  const pick = (n) => scored.slice(0, Math.min(n, scored.length)).map((x) => x.s);

  // Tolak kalau section yang tersedia sudah mentok dipakai → keyword tetap
  // `pending` sampai pool fakta diperkaya (bukan dipaksa jadi artikel tipis).
  const needSections = NEED_SECTIONS;
  const available = scored.filter((x) => x.used < MAX_SECTION_REUSE).length;
  if (available < needSections) {
    console.warn(
      `[compose] "${kw}" ditahan: section tersedia ${available}/${needSections} (reuse cap ${MAX_SECTION_REUSE}) — perkaya seo/facts/${item.pillar}.json`
    );
    return null;
  }

  /* --- artikel lokal: tambah section fakta cabang --- */
  const locs = loadLocations();
  const isLocal = Array.isArray(item.branches) && item.branches.length > 0;
  let localSection = null;
  if (isLocal) {
    const bs = item.branches.map((sl) => locs.find((l) => l.slug === sl)).filter(Boolean);
    if (bs.length) {
      localSection = {
        h2: `Agen dan pengiriman untuk wilayah ${item.localeLabel || cap(item.locale || "")}`,
        paras: [
          bs
            .map(
              (b) =>
                `${b.name} berada di ${b.address}. Agen ini melayani konsultasi dan pemesanan untuk wilayah sekitarnya, sementara pengiriman unit tetap dilakukan dari workshop Bandung Barat dengan pengemasan khusus alat laboratorium.`
            )
            .join(" "),
          `Alamat lengkap, nomor telepon, dan kanal WhatsApp masing-masing agen bisa dicek di halaman agen sehingga Anda bisa menghubungi titik terdekat lebih dulu sebelum memesan.`,
          `Untuk pengiriman ke wilayah ini, unit tetap disiapkan dari workshop Kabupaten Bandung Barat. Waktu penyiapan bergantung pada ketersediaan stok dan kelengkapan aksesoris; jadwal kirim dikonfirmasi setelah pesanan dicatat, sehingga Anda bisa menyesuaikan dengan jadwal pengujian di laboratorium.`,
          `Pengemasan dilakukan khusus untuk alat laboratorium: komponen presisi dan alat gelas dipisahkan, diberi penahan guncangan, dan dilabeli sesuai daftar kelengkapan. Jika diperlukan, tim dapat menyertakan panduan pemakaian berbahasa Indonesia agar teknisi di lokasi tidak perlu menebak prosedur awal.`,
          `Konsultasi teknis sebelum pembelian tidak dikenakan biaya. Ceritakan metode uji, standar acuan, dan volume pengujian yang akan dijalankan; tim akan menyarankan konfigurasi alat yang paling sesuai dengan anggaran yang tersedia, termasuk opsi pengadaan bertahap bila seluruh kebutuhan belum bisa dipenuhi sekaligus.`,
          `Setelah alat tiba, simpan dokumen pengiriman dan daftar kelengkapan sebagai bagian dari catatan laboratorium. Dokumen ini berguna saat audit mutu, verifikasi dari pemilik proyek, atau ketika ada komponen yang perlu dipesan ulang di kemudian hari.`,
        ],
      };    }
  }

  /* --- FAQ:5 unik, preferensi sesuai angle --- */
  const faqPool = Array.isArray(pool.faqPool) ? pool.faqPool : [];
  const faqScored = faqPool
    .map((f, i) => ({
      f,
      i,
      hit: (f.tags || []).some((t) => wanted.includes(t)) ? 1 : 0,
      rot: hashNum(kw + "#faq" + f.q, 11),
    }))
    .sort((a, b) => b.hit - a.hit || a.rot - b.rot || a.i - b.i);
  const faq = [];
  const seenQ = new Set();
  for (const x of faqScored) {
    if (faq.length >= GATES.faqExact) break;
    const q = String(x.f.q || "").trim();
    if (!q || seenQ.has(q.toLowerCase())) continue;
    seenQ.add(q.toLowerCase());
    faq.push({ q, a: String(x.f.a || "").trim() });
  }
  if (faq.length < GATES.faqExact) return null; // pool FAQ tidak cukup → gagal, jangan dipaksakan

  /* --- related: DINAMIS ---
   * Dahulu statis dari `pool.relatedPool` (4 slug tetap) → artikel baru tidak
   * pernah mendapat tautan masuk. Sekarang: pilih dari artikel yang benar-benar
   * published, utamakan kategori/pilar yang sama → graf internal link tumbuh
   * seiring artikel bertambah. relatedPool tetap dipakai sebagai prioritas tambahan. */
  const liveIndex = publishedIndex();
  const liveSlugs = new Set(liveIndex.map((p) => p.slug));
  const related = pickRelated(
    { ...item, relatedPool: pool.relatedPool },
    liveIndex,
    3
  ).filter((s) => liveSlugs.has(s) || !blogSlugs.length || blogSlugs.includes(s));

  const lead = (LEAD[angle] || LEAD.definisi)(kw);
  const definition = (lead + String(pool.definition || "").trim()).trim();
  const framingFn = FRAMING[angle] || ((k) => DEFAULT_FRAMING.replace("${0}", k));
  const framing = framingFn(kw);

  const money =
    isLocal && item.branches && item.branches[0]
      ? `/cabang/${item.branches[0]}`
      : item.money || pool.money || null;

  const base = {
    title: titleFor(item, pool),
    description: descriptionFor(item, pool),
    category: PILLAR_CATEGORY[item.pillar] || pool.category || "Perawatan Gigi",
    tags: [...new Set([...(pool.tags || []), item.pillar, angle].filter(Boolean))].slice(0, 6),
    definition,
    framing,
    faq,
    checklist: Array.isArray(pool.checklist) ? pool.checklist : [],
    whenToSee: pool.whenToSee || "",
    money,
    moneyLabel: isLocal ? "cabang terdekat Anda" : pool.moneyLabel || undefined,
    related,
    _angle: angle,
    _sections: pick(3),
    _localSection: localSection,
  };

  /* --- harga: ganti 1 section pool dengan section harga resmi (bila ada) ---
   * Hanya untuk angle "harga". Kalau tidak ada harga resmi → biarkan section
   * pool (tanpa angka). Tidak pernah mengarang angka. */
  let priceSec = null;
  if (angle === "harga" || /biaya|harga|tarif/.test(kw)) {
    priceSec = priceSection(item);
    if (priceSec) {
      const secs = base._sections.slice();
      secs[1] = priceSec; // ganti section tengah → jumlah H2 tetap
      base._sections = secs;
    }
  }

  /* --- adaptive: kalau perkiraan mendekati batas bawah, naikkan jumlah section ---
   * Batas keras: H2 total = section + FAQ + closing ≤ 6 (gate).
   *   tanpa lokal → maks 4 section pool
   *   dengan lokal → maks 3 section pool + 1 section lokal = 4 → total 6 H2
   * Estimasi punya margin error ±60 kata, jadi trigger dinaikkan supaya tidak ada
   * artikel yang lolos estimasi lalu jatuh di bawah GATES.wordsMin.
   * ⚠️ Section HARGA harus dipertahankan — kalau adaptive menimpanya, artikel
   *   kehilangan angka harga. */
  const maxSections = localSection ? 3 : 4;
  const est = estimateWords(base);
  if (est < GATES.wordsMin + 80 && scored.length >= maxSections) {
    const grown = pick(maxSections);
    if (priceSec) {
      // sisipkan kembali section harga di posisi yang sama
      const pos = Math.min(1, grown.length - 1);
      grown.splice(pos, 0, priceSec);
      base._sections = grown.slice(0, maxSections);
    } else {
      base._sections = grown;
    }
  }
  return base;
}

function estimateWords(seed) {
  const sec = (seed._sections || [])
    .map((s) => (s.h2 || "").split(/\s+/).length + (s.paras || []).join(" ").split(/\s+/).length)
    .reduce((a, b) => a + b, 0);
  const local = seed._localSection ? seed._localSection.paras.join(" ").split(/\s+/).length + 8 : 0;
  const faq = (seed.faq || []).reduce((a, f) => a + (f.q + " " + f.a).split(/\s+/).length, 0);
  const frame = (seed.framing || "").split(/\s+/).length + (seed.definition || "").split(/\s+/).length;
  const misc = 170; // checklist + closing + disclaimer + links
  return sec + local + faq + frame + misc;
}

/** `sections` untuk buildMdx = pool terpilih (+ section lokal bila ada). */
export function sectionsOf(seed) {
  const out = [...(seed._sections || [])];
  if (seed._localSection) out.push(seed._localSection);
  return out.map(({ h2, paras }) => ({ h2, paras }));
}

/** Judul ≤70 char, memuat keyword supaya relevan langsung terbaca. */
function titleFor(item, pool) {
  const kw = cap(item.keyword);
  const suffix = pool.titleSuffix ? " — " + pool.titleSuffix : "";
  const variants = [
    `${kw}${suffix}`,
    `${kw}: Panduan Lengkap`,
    `${kw} — Panduan Alat Uji`,
    `${cap(item.pillar)}: ${kw}`,
  ];
  const ok = variants.filter((v) => v.length <= GATES.titleMax);
  if (!ok.length) return kw.slice(0, GATES.titleMax);
  return ok[hashNum(item.keyword, ok.length)];
}

function descriptionFor(item, pool) {
  const kw = item.keyword;
  const variants = [
    `Penjelasan ${kw} berdasarkan standar dan praktik laboratorium: apa yang diuji, alat apa yang dibutuhkan, dan apa yang perlu disiapkan sebelum membeli.`,
    `${cap(kw)} dijawab dengan bahasa jujur — definisi, standar acuan, dan langkah berikutnya dari tim teknis Alat Lab Teknik Sipil.`,
    `Semua yang perlu Anda tahu soal ${kw}, dirangkum tim teknis Alat Lab Teknik Sipil tanpa klaim berlebihan.`,
  ];
  const ok = variants.filter((v) => v.length <= GATES.descMax);
  if (!ok.length) return `${cap(kw)} — panduan alat uji dari Alat Lab Teknik Sipil.`.slice(0, GATES.descMax);
  return ok[hashNum(item.keyword + "d", ok.length)];
}

/** Compose + render + gate dalam satu panggilan (dipakai generateBatch). */
export function composeFor(item, { facts, knownHashes = new Set(), blogSlugs = [] } = {}) {
  const seed = composeSeed(item, { facts, blogSlugs });
  if (!seed) {
    return {
      seed: null,
      mdx: null,
      pass: false,
      failures: ["tidak ada pool fakta untuk pilar " + item.pillar],
    };
  }
  const normalized = { ...seed, sections: sectionsOf(seed) };
  const { mdx, wordCount: wc } = buildMdx(item, normalized);
  const g = runGates(mdx, { item, knownHashes, blogSlugs });
  return { seed: normalized, mdx, ...g, wordCount: wc };
}
