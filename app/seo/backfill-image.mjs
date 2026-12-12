#!/usr/bin/env node
/**
 * seo/backfill-image.mjs — isi `image` + `imageAlt` pada artikel yang sudah ada.
 *
 * Menangani dua lokasi sekaligus:
 *   1. `src/content/blog/*.mdx`  → artikel LIVE di repo landing (di-commit & push)
 *   2. `CFG.contentPath/*.mdx`   → draft kerja di volume VPS (tanpa git)
 *
 * Pemilihan banner memakai queue (punya `pillar` + `keyword`); kalau tidak ada
 * di queue, jatuh ke slug → cari di queue via slug, terakhir fallback ke keyword
 * yang disimpulkan dari slug.
 *
 * Usage:
 *   node seo/backfill-image.mjs --dry-run     # laporan saja
 *   node seo/backfill-image.mjs               # tulis semua
 *   SEO_CONTENT_PATH=/app/data/content node seo/backfill-image.mjs --only-drafts
 */

import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CFG } from "../runner/lib/config.mjs";
import { readQueue } from "./queue.mjs";
import { bannerFor, bannerPath, bannerAlt, applyImage } from "./banner.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const LIVE = join(ROOT, "src", "content", "blog");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const ONLY_DRAFTS = argv.includes("--only-drafts");

function itemFor(slug) {
  let q = { items: [] };
  try {
    q = readQueue();
  } catch { /* queue belum ada */ }
  const bySlug = (q.items || []).find((i) => i.slug === slug);
  if (bySlug) return bySlug;
  // fallback: slug → keyword ("apa-itu-scaling-gigi" → "apa itu scaling gigi")
  return {
    slug,
    keyword: slug.replace(/-/g, " "),
    pillar: null,
  };
}

function backfillDir(dir, label) {
  if (!existsSync(dir)) {
    console.log(`[backfill] ${label}: ${dir} tidak ada — dilewati`);
    return { total: 0, changed: 0, missing: [] };
  }
  const files = readdirSync(dir).filter((f) => f.endsWith(".mdx"));
  let changed = 0;
  const missing = [];
  for (const f of files) {
    const slug = f.replace(/\.mdx$/, "");
    const path = join(dir, f);
    const raw = readFileSync(path, "utf8");
    const item = itemFor(slug);
    const name = bannerFor(item);
    if (!existsSync(join(ROOT, "public", "images", "blog", `${name}.jpg`))) {
      missing.push(`${slug} → ${name}.jpg`);
    }
    const next = applyImage(raw, item);
    if (next !== raw) {
      changed++;
      if (!DRY) writeFileSync(path, next);
    }
  }
  console.log(`[backfill] ${label}: ${files.length} file, ${DRY ? "akan diubah" : "diubah"} ${changed}`);
  if (missing.length) {
    console.log(`  PERINGATAN banner belum ada (${missing.length}):`);
    missing.slice(0, 6).forEach((m) => console.log("    -", m));
  }
  return { total: files.length, changed, missing };
}

console.log(`[backfill] mode=${DRY ? "dry-run" : "tulis"}${ONLY_DRAFTS ? " (drafts saja)" : ""}`);
if (!ONLY_DRAFTS) backfillDir(LIVE, "live (src/content/blog)");
backfillDir(CFG.contentPath, `draft (volume ${CFG.contentPath})`);
