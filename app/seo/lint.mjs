#!/usr/bin/env node
/**
 * lint.mjs — gate artikel blog (port pola article-lint socio, disederhanakan).
 * Rules (artikel non-draft): title ≤70, desc ≤160, FAQ = 5, body ≥600 kata,
 * tanpa klaim YMYL terlarang (dijamin/jaminan 100%/terbaik di/100% aman),
 * related & slug valid. Exit 1 bila gagal → build berhenti.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

// Default: repo landing (src/content/blog). Bisa dioverride: node seo/lint.mjs <dir>
const BLOG = process.argv[2]
  ? resolve(process.argv[2])
  : new URL("../src/content/blog/", import.meta.url).pathname;
const FAIL = [];
const files = readdirSync(BLOG).filter((f) => f.endsWith(".mdx"));

function parseFM(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  let inFaq = false;
  let faq = [];
  let cur = null;
  let inRelated = false;
  let related = [];
  for (const line of m[1].split(/\r?\n/)) {
    if (/^faq:\s*$/.test(line)) {
      inFaq = true;
      continue;
    }
    if (inFaq && /^\s*-\s*q:\s*(.*)$/.test(line)) {
      cur = { q: line.replace(/^\s*-\s*q:\s*/, "").trim() };
      faq.push(cur);
      continue;
    }
    if (inFaq && /^\s*a:\s*(.*)$/.test(line)) {
      if (cur) cur.a = line.replace(/^\s*a:\s*/, "").trim();
      continue;
    }
    if (inFaq && /^\S/.test(line)) inFaq = false;

    if (/^related:\s*$/.test(line)) {
      inRelated = true;
      continue;
    }
    if (inRelated && /^\s*-\s*(.+)$/.test(line)) {
      related.push(line.replace(/^\s*-\s*/, "").trim().replace(/^["']|["']$/g, ""));
      continue;
    }
    if (inRelated) inRelated = false;

    const kv = line.match(/^(\w[\w-]*):\s*(.+)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  out.faq = faq;
  out.relatedList = related;
  return out;
}

const slugs = files.map((f) => f.replace(/\.mdx$/, ""));

/**
 * Slug yang dianggap ADA untuk gate `related`.
 * Masalah lama: saat tick lint hanya 1 file di tmp dir, semua `related` dianggap
 * tidak ada → lint selalu gagal → publish tak pernah jalan.
 * Perbaikan: union dir yang di-lint + repo blog + volume draft runner.
 */
const EXTRA_DIRS = [
  new URL("../src/content/blog/", import.meta.url).pathname,
  process.env.SEO_CONTENT_PATH || "/app/data/content",
];
for (const d of EXTRA_DIRS) {
  try {
    const abs = resolve(d);
    if (abs === BLOG) continue;
    for (const f of readdirSync(abs)) {
      if (f.endsWith(".mdx")) slugs.push(f.replace(/\.mdx$/, ""));
    }
  } catch {
    /* dir tidak ada — abaikan */
  }
}
const known = new Set(slugs);

/** Frontmatter wajib ada dan ditutup `---` — file terpotong harus gagal rapi, bukan crash. */
function m_frontmatter_ok(text) {
  return /^---\r?\n[\s\S]*?\r?\n---/.test(text);
}

for (const f of files) {
  const raw = readFileSync(join(BLOG, f), "utf8");
  const fm = parseFM(raw);
  const slug = f.replace(/\.mdx$/, "");
  if (String(fm.draft).toLowerCase() === "true") continue;

  const body = raw.replace(/^---[\s\S]*?---/, "");
  const words = body.split(/\s+/).filter(Boolean).length;
  const label = `[${slug}]`;

  if (!m_frontmatter_ok(raw)) FAIL.push(`${label} frontmatter tidak valid / tidak tertutup (---)`);
  if ((fm.title ?? "").length > 70) FAIL.push(`${label} title >70 char (${(fm.title ?? "").length})`);
  if ((fm.description ?? "").length > 160) FAIL.push(`${label} description >160 char`);
  if (!(fm.title ?? "").trim()) FAIL.push(`${label} title kosong`);
  // file rusak → parseFM mengembalikan {} (tanpa faq). Jangan crash; laporkan sebagai gagal.
  const faqList = Array.isArray(fm.faq) ? fm.faq : [];
  if (faqList.length !== 5) FAIL.push(`${label} FAQ harus tepat 5 item (YMYL), ada ${faqList.length}`);
  const qs = faqList.map((x) => (x.q ?? "").toLowerCase());
  if (new Set(qs).size !== qs.length) FAIL.push(`${label} FAQ ada pertanyaan duplikat`);
  if (words < 600) FAIL.push(`${label} body ${words} kata < 600`);

  const forbidden = /\b(di\s*jamin|dijamin|jaminan\s*100|100\s*%\s*aman|terbaik\s+di\s+indonesia|terjamin)\b/i;
  if (forbidden.test(body)) FAIL.push(`${label} ada klaim terlarang (YMYL): dijamin/jaminan 100%/terbaik di indonesia`);

  for (const r of fm.relatedList || []) {
    if (r && !known.has(r)) FAIL.push(`${label} related "${r}" tidak ditemukan`);
  }

  /**
   * Sequence YAML kosong → `null` → schema Astro `z.array()` menolak → build
   * CF Pages gagal. Harus ditangkap DI SINI supaya `runner/tick.mjs` menolak
   * push sebelum build rusak. (Bug 2026-11-13: `related:` kosong lolos lint,
   * gagal di `astro build`, artikel tidak tampil.)
   */
  const fmRaw = (raw.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || "";
  const fmLines = fmRaw.split(/\r?\n/);
  for (let i = 0; i < fmLines.length; i++) {
    const m = fmLines[i].match(/^([A-Za-z_][A-Za-z0-9_]*):\s*$/);
    if (!m) continue;
    if (!["related", "faq", "tags", "categories", "authors"].includes(m[1])) continue;
    if (!/^\s+-\s/.test(fmLines[i + 1] ?? "")) {
      FAIL.push(`${label} frontmatter ${m[1]} sequence kosong (akan jadi null → build gagal)`);
    }
  }
}

if (FAIL.length) {
  console.error("[lint] GAGAL:");
  FAIL.forEach((x) => console.error("  -", x));
  process.exit(1);
}
console.log(`[lint] OK — ${files.length} artikel diperiksa, semua gate lolos`);
