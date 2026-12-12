/**
 * seo/banner.mjs — pemetaan keyword/pilar → banner gambar.
 *
 * Dipakai BERSAMA oleh:
 *   - seo/generate.mjs   → saat menyusun frontmatter artikel baru
 *   - seo/backfill-image.mjs → melengkapi artikel lama (live & draft di volume)
 *
 * Prinsip: 13 banner melayani 533 keyword. Yang memilih banner adalah PILAR
 * (+ penajam sub-kata untuk pilar yang punya lebih dari satu banner), jadi
 * semua keyword yang relate mendapat gambar yang sama relevan.
 */

import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
export const BANNER_DIR = join(ROOT, "public", "images", "blog");

/** Nama file (tanpa ekstensi) yang tersedia di public/images/blog/. */
export const BANNERS = [
  "scaling", "bleaching", "veneer", "behel", "dental-spa", "konsultasi",
  "tambal", "cabut-gigi", "saluran-akar", "gigi-palsu", "gigi-anak",
  "lokasi", "biaya",
];

const BY_PILLAR = {
  scaling: "scaling",
  behel: "behel",
  anak: "gigi-anak",
  akar: "saluran-akar",
  darurat: "cabut-gigi",
  protesis: "gigi-palsu",
  harga: "biaya",
  cabang: "lokasi",
};

/**
 * Pilih nama banner untuk satu keyword.
 * @param {{pillar?:string, keyword?:string, intent?:string, locale?:string}} item
 * @returns {string} nama file tanpa ".jpg"
 */
export function bannerFor(item = {}) {
  const pillar = item.pillar || "";
  const k = String(item.keyword || "").toLowerCase();

  // — penajam sub-kata (pilar yang punya lebih dari satu banner) —
  if (/dental\s*spa/.test(k)) return "dental-spa";
  if (pillar === "estetika") return /veneer/.test(k) ? "veneer" : "bleaching";
  if (pillar === "umum") {
    if (/\btambal|berlubang|lubang|plombir/.test(k)) return "tambal";
    // keluhan rongga mulut yang berkaitan dengan plak/karang/gusi → banner scaling
    if (/sensitif|bau mulut|karang|plak|gusi|berdarah/.test(k)) return "scaling";
    if (/anak|bayi/.test(k)) return "gigi-anak";
    return "konsultasi";
  }

  if (BY_PILLAR[pillar]) return BY_PILLAR[pillar];

  // fallback berbasis kata kunci (aman kalau pilar tak dikenal / keyword lama di luar queue)
  if (/behel|orthodontic/.test(k)) return "behel";
  if (/scaling|karang|sensitif|bau mulut|gusi|berdarah|plak/.test(k)) return "scaling";
  if (/bleaching|pemutih|veneer/.test(k)) return "bleaching";
  if (/anak|bayi/.test(k)) return "gigi-anak";
  if (/saluran akar|psa/.test(k)) return "saluran-akar";
  if (/cabut|sakit|darurat/.test(k)) return "cabut-gigi";
  if (/gigi palsu|crown|implan/.test(k)) return "gigi-palsu";
  if (/biaya|harga/.test(k)) return "biaya";
  if (/klinik|dokter gigi|terdekat/.test(k)) return "lokasi";
  if (/tambal|lubang/.test(k)) return "tambal";
  return "konsultasi";
}

/** Path publik untuk banner. */
export function bannerPath(nameOrItem) {
  const name = typeof nameOrItem === "string" ? nameOrItem : bannerFor(nameOrItem);
  return `/images/blog/${name}.jpg`;
}

/** Alt deskriptif: memuat judul (berisi kata kunci) + konteks gambar. */
export function bannerAlt(title, item = {}) {
  const name = bannerFor(item);
  const context = {
    scaling: "wanita muda tersenyum di klinik gigi setelah scaling karang gigi",
    bleaching: "wanita muda tersenyum lebar dengan gigi putih di klinik gigi",
    veneer: "wanita muda tersenyum percaya diri dengan gigi rapi di klinik gigi",
    behel: "wanita muda berbehel tersenyum di klinik ortodonti",
    "dental-spa": "wanita muda rileks menikmati perawatan dental spa",
    konsultasi: "wanita muda berkonsultasi dengan dokter gigi di klinik modern",
    tambal: "wanita muda tenang di kursi perawatan klinik gigi",
    "cabut-gigi": "wanita muda memegang pipi karena sakit gigi di depan klinik gigi",
    "saluran-akar": "wanita muda tersenyum lega setelah perawatan saluran akar",
    "gigi-palsu": "wanita tersenyum nyaman dengan gigi pengganti di klinik gigi",
    "gigi-anak": "ibu muda dan anak tersenyum di klinik gigi anak",
    lokasi: "wanita muda mengajak di depan pintu masuk klinik gigi",
    biaya: "wanita muda meninjau rincian biaya di meja resepsionis klinik gigi",
  }[name];
  return context ? `${title} — ${context}` : String(title || "");
}

/** "sudah ada file banner-nya?" */
export function bannerExists(name) {
  return existsSync(join(BANNER_DIR, `${name}.jpg`));
}

/** Backfill: sisipkan/perbarui `image:` + `imageAlt:` pada satu isi MDX. */
export function applyImage(mdx, item) {
  const path = bannerPath(item);
  const alt = bannerAlt(item.title || item.keyword || "", item);
  let out = mdx;
  const fmMatch = out.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return out;
  let fm = fmMatch[1];

  if (/^image:\s*/m.test(fm)) fm = fm.replace(/^image:.*$/m, `image: "${path}"`);
  else fm = fm.replace(/^(draft:\s*(?:true|false))\s*$/m, `$1\nimage: "${path}"`);
  if (!/^image:/m.test(fm)) fm += `\nimage: "${path}"`;

  if (/^imageAlt:\s*/m.test(fm)) fm = fm.replace(/^imageAlt:.*$/m, `imageAlt: "${alt.replace(/"/g, '\\"')}"`);
  else fm += `\nimageAlt: "${alt.replace(/"/g, '\\"')}"`;

  out = out.replace(fmMatch[1], fm);
  return out;
}

/** Ambil slug dari path file MDX. */
export const slugOf = (f) => f.replace(/\.mdx$/, "");
