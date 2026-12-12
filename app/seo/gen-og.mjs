#!/usr/bin/env node
/**
 * gen-og.mjs — OG sharecards per money page + blog (pola socio).
 * Output: dist/og/layanan-<slug>.jpg, dist/og/cabang-<slug>.jpg, dist/og/blog-<slug>.jpg
 * Desain: navy #012551, bar brand #3598F3, judul putih ≤3 baris, URL di bawah.
 */
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import sharp from "sharp";

const ROOT = new URL("../", import.meta.url).pathname;
const DIST = join(ROOT, "dist", "og");
mkdirSync(DIST, { recursive: true });

const W = 1200;
const H = 630;
const PAD = 80;
const MAX_CHARS = 26; // perkiraan per baris @56px

function wrap(text, max = MAX_CHARS) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      lines.push(cur.trim());
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function card(title, url) {
  const lines = wrap(title);
  const fontSize = lines.length >= 3 ? 48 : 56;
  const startY = 290;
  const tspans = lines
    .map((l, i) => `<tspan x="${PAD}" y="${startY + i * (fontSize + 14)}">${esc(l)}</tspan>`)
    .join("");
  const svg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#012551"/>
      <rect x="0" y="0" width="${W}" height="10" fill="#3598F3"/>
      <text x="${PAD}" y="150" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" font-weight="bold" fill="#3598F3" letter-spacing="2">SB DENTAL</text>
      <text font-family="DejaVu Sans, Arial, sans-serif" font-size="${fontSize}" font-weight="bold" fill="#ffffff">${tspans}</text>
      <text x="${PAD}" y="${H - 70}" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" fill="#51A7FB">${esc(url)}</text>
    </svg>`,
  );
  return sharp({ create: { width: W, height: H, channels: 3, background: "#012551" } })
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 85 });
}

function parseFM(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const out = {};
  for (const line of (m?.[1] ?? "").split(/\r?\n/)) {
    const kv = line.match(/^(\w[\w-]*):\s*(.+)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const jobs = [];
try {
  const services = JSON.parse(readFileSync(join(ROOT, "src/data/services.json"), "utf8"));
  for (const s of services) jobs.push({ file: `layanan-${s.slug}.jpg`, title: s.name, url: `/layanan/${s.slug}/` });
} catch {}
try {
  const locs = JSON.parse(readFileSync(join(ROOT, "src/data/locations.json"), "utf8"));
  for (const l of locs) jobs.push({ file: `cabang-${l.slug}.jpg`, title: `Klinik Gigi ${l.name}`, url: `/cabang/${l.slug}/` });
} catch {}
try {
  const blogDir = join(ROOT, "src/content/blog");
  for (const f of readdirSync(blogDir).filter((f) => f.endsWith(".mdx"))) {
    const fm = parseFM(readFileSync(join(blogDir, f), "utf8"));
    if (String(fm.draft).toLowerCase() === "true") continue;
    jobs.push({ file: `blog-${f.replace(/\.mdx$/, "")}.jpg`, title: fm.title ?? "", url: "/blog/" });
  }
} catch {}

await Promise.all(
  jobs.map(async (j) => {
    const buf = await card(j.title, j.url).toBuffer();
    writeFileSync(join(DIST, j.file), buf);
  }),
);
console.log(`[gen-og] ${jobs.length} sharecards ditulis ke dist/og/`);
