#!/usr/bin/env node
/**
 * fix-sitemap.mjs — port dari socio seo/fix-sitemap.mjs + IMAGE SITEMAP.
 *
 * Dua perbaikan (2026-11-13):
 *   1. lastmod — astro sitemap TIDAK mengeluarkan <lastmod>, jadi logika lama
 *      yang hanya `replace(<lastmod>…)` TIDAK PERNAH cocok (ternyata 0 entri
 *      tertulis walau log bilang "lastmod blog=5"). Sekarang <lastmod> disisipkan.
 *   2. <image:image> — injeksi gambar banner per artikel supaya gambar terindeks
 *      (namespace xmlns:image sudah tersedia dari astro sitemap).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIST = new URL("../dist/", import.meta.url).pathname;
const BLOG_DIR = new URL("../src/content/blog/", import.meta.url).pathname;

const escXml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w[\w-]*):\s*(.+)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const lastmods = new Map(); // "/blog/slug" -> ISO date
const images = new Map(); // "/blog/slug" -> { src, title, caption }
for (const f of readdirSync(BLOG_DIR).filter((f) => f.endsWith(".mdx"))) {
  const raw = readFileSync(join(BLOG_DIR, f), "utf8");
  const fm = parseFrontmatter(raw);
  if (String(fm.draft).toLowerCase() === "true") continue;
  const slug = f.replace(/\.mdx$/, "");
  const date = fm.updated || fm.pubDate;
  if (date) lastmods.set(`/blog/${slug}`, new Date(date).toISOString().slice(0, 10));
  if (fm.image) {
    images.set(`/blog/${slug}`, {
      src: fm.image, // path relatif → dibuat absolut di bawah
      title: fm.title || slug,
      caption: fm.imageAlt || fm.description || fm.title || slug,
    });
  }
}
const buildDate = new Date().toISOString().slice(0, 10);

const sitemapPath = join(DIST, "sitemap-0.xml");
let xml = readFileSync(sitemapPath, "utf8");

let lastmodWritten = 0;
let imageWritten = 0;

xml = xml.replace(/<url>([\s\S]*?)<\/url>/g, (block) => {
  const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1] ?? "";
  const url = loc ? new URL(loc) : null;
  const path = url ? url.pathname.replace(/\/$/, "") || "/" : "/";
  const lastmod = lastmods.get(path) ?? buildDate;

  // inti <url> tanpa tag pembuka/penutup
  let inner = block.replace(/^<url>/, "").replace(/<\/url>$/, "");

  // (1) lastmod — disisipkan kalau astro tidak mengeluarkannya
  if (/<lastmod>/.test(inner)) {
    inner = inner.replace(/<lastmod>[\s\S]*?<\/lastmod>/, `<lastmod>${lastmod}</lastmod>`);
  } else {
    inner = inner.replace(/<\/loc>/, `</loc><lastmod>${lastmod}</lastmod>`);
    lastmodWritten++;
  }

  // (2) image sitemap — hanya untuk artikel yang punya banner
  const img = images.get(path);
  if (img && url) {
    const abs = img.src.startsWith("http") ? img.src : `${url.origin}${img.src}`;
    inner +=
      `<image:image>` +
      `<image:loc>${escXml(abs)}</image:loc>` +
      `<image:title>${escXml(img.title)}</image:title>` +
      `<image:caption>${escXml(img.caption)}</image:caption>` +
      `</image:image>`;
    imageWritten++;
  }

  return `<url>${inner}</url>`;
});

writeFileSync(sitemapPath, xml);
console.log(
  `[fix-sitemap] lastmod blog=${lastmods.size} sumber · disisipkan=${lastmodWritten} · ` +
    `image=${imageWritten} entri · halaman statis → ${buildDate}`
);

