#!/usr/bin/env node
/**
 * seo/tracking.mjs — sistem tracking INTERNAL SEO (melengkapi GSC).
 *
 * GSC memberi data LUAR (impresi, klik, posisi dari mesin pencari).
 * Tracking internal memberi data DALAM (kita yang controlling):
 *   - funnel konten : keyword → draft → approved → published → terindeks
 *   - skor kualitas  : kelengkapan artikel (kata, H2, FAQ, gambar, internal link, schema)
 *   - graf tautan    : berapa inbound/outbound internal link antar artikel
 *   - status indexasi : URL mana yang sudah muncul di data GSC
 *
 * Semua disimpan di state.json (volume) → dibaca dashboard & laporan email.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CFG } from "../runner/lib/config.mjs";

/* --------------------------------------------------------------- kualitas */

const SKOR_RULES = [
  { key: "words", label: "900–1600 kata", weight: 25, test: (a) => a.words >= 900 && a.words <= 1600 },
  { key: "h2", label: "3–6 sub-judul (H2)", weight: 15, test: (a) => a.h2 >= 3 && a.h2 <= 6 },
  { key: "faq", label: "5 FAQ (schema FAQPage)", weight: 20, test: (a) => a.faq === 5 },
  { key: "image", label: "Banner + alt teks", weight: 15, test: (a) => Boolean(a.image) && Boolean(a.imageAlt) },
  { key: "related", label: "3 internal link (related)", weight: 10, test: (a) => a.related >= 3 },
  { key: "money", label: "Tautan money page", weight: 10, test: (a) => Boolean(a.money) },
  { key: "title", label: "Title ≤70 & description ≤160", weight: 5, test: (a) => a.titleOk && a.descOk },
];

/** Ringkas isi satu file MDX. */
export function analyzeMdx(raw, slug) {
  const fmRaw = (raw.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || "";
  const body = raw.replace(/^---[\s\S]*?---\s*/, "");
  const get = (k) => {
    const m = fmRaw.match(new RegExp("^" + k + ':\\s*(.*)$', "m"));
    return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
  };
  const faqCount = (fmRaw.match(/^\s*-\s*q:/gm) || []).length;
  const relatedCount = (fmRaw.match(/^\s*-\s+[a-z0-9-]+\s*$/gm) || []).length;
  const words = body.split(/\s+/).filter(Boolean).length;
  const h2 = (body.match(/^##\s+/gm) || []).length;
  const links = [...body.matchAll(/\]\(\/blog\/([a-z0-9-]+)\//g)].map((m) => m[1]);
  return {
    slug,
    title: get("title"),
    titleOk: get("title").length <= 70 && get("title").length > 0,
    descOk: get("description").length <= 160 && get("description").length > 0,
    descLen: get("description").length,
    image: get("image"),
    imageAlt: get("imageAlt"),
    money: /\]\(\/layanan\/|\]\(\/cabang\//.test(body),
    faq: faqCount,
    h2,
    words,
    related: relatedCount,
    inboundLinks: links,
  };
}

/** Hitung skor kualitas 0–100 + rincian mana yang kurang. */
export function scoreArticle(a) {
  let score = 0;
  const miss = [];
  for (const r of SKOR_RULES) {
    if (r.test(a)) score += r.weight;
    else miss.push(r.label);
  }
  return { score, miss, total: SKOR_RULES.reduce((s, r) => s + r.weight, 0) };
}

/* ------------------------------------------------------- inventaris artikel */

/**
 * Inventaris artikel: published (live) + draft (menunggu).
 * Dipakai untuk funnel, skor kualitas, dan graf tautan internal.
 *
 * Sumber: UNION volume `/app/data/content` (semua MDX hasil generate; yang
 * published ditulis balik draft:false) + salinan image `src/content/blog`
 * (fallback artikel pra-pipeline), dedupe per slug. Status queue jadi sumber
 * benar bila slug terdaftar.
 * Bug lama (23 Nov): published hanya dibaca dari salinan image yang BEKU sejak
 * deploy terakhir → tick publish via Contents API tanpa redeploy runner →
 * dashboard/email/IndexNow/GSC inspection hanya melihat 28 dari 90 artikel.
 */
export function inventory() {
  const published = [];
  const drafts = [];

  const statusBySlug = new Map();
  try {
    const q = JSON.parse(readFileSync(CFG.queuePath, "utf8"));
    for (const i of q.items || []) if (i.slug) statusBySlug.set(i.slug, i.status);
  } catch {
    /* queue tidak terbaca — klasifikasi dari flag draft saja */
  }

  const seen = new Set();
  const dirs = [CFG.contentPath, join(CFG.repoPath || "", "src/content/blog")];
  for (const dir of dirs) {
    if (!dir || !existsSync(dir)) continue;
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
        const qStatus = statusBySlug.get(slug);
        if (qStatus === "dropped") continue;
        const isDraft = qStatus
          ? qStatus !== "published"
          : /^draft:\s*true\s*$/m.test(raw);
        const bucket = isDraft ? drafts : published;
        const a = analyzeMdx(raw, slug);
        const scored = scoreArticle(a);
        bucket.push({ ...a, ...scored, status: isDraft ? "draft" : "published" });
      } catch {
        /* ignore */
      }
    }
  }
  return { published, drafts };
}

/* --------------------------------------------------------------- tracking */

/**
 * Bangun laporan tracking internal.
 * @param {object} state state.json
 */
export function buildTracking(state) {
  const inv = inventory();

  // graf tautan internal antar artikel published
  const bySlug = new Map(inv.published.map((a) => [a.slug, a]));
  const inbound = new Map();
  for (const a of inv.published) {
    for (const target of a.inboundLinks) {
      if (!bySlug.has(target)) continue;
      inbound.set(target, (inbound.get(target) || 0) + 1);
    }
  }
  const orphans = inv.published.filter((a) => !(inbound.get(a.slug) > 0));

  // funnel
  const queue = readQueueSafe();
  const funnel = {
    keyword: queue.length,
    draft: inv.drafts.length,
    approved: queue.filter((i) => i.status === "approved").length,
    published: inv.published.length,
    dropped: queue.filter((i) => i.status === "dropped").length,
  };

  // skor kualitas
  const scored = inv.published.map((a) => ({ slug: a.slug, title: a.title, score: a.score, miss: a.miss, words: a.words }));
  const avgScore = scored.length
    ? Math.round(scored.reduce((s, a) => s + a.score, 0) / scored.length)
    : 0;
  const worst = [...scored].sort((a, b) => a.score - b.score).slice(0, 8);

  // status indexasi (dari GSC top pages bila ada)
  const gscPages = state?.gsc?.topPages || [];
  const indexed = new Set(gscPages.map((p) => String(p.url || p).replace(/\/+$/, "").split("/").pop()));

  return {
    generatedAt: new Date().toISOString(),
    funnel,
    inventory: {
      published: inv.published.length,
      drafts: inv.drafts.length,
      avgScore,
      scoreMax: scored.length ? 100 : 0,
      orphans: orphans.map((a) => ({ slug: a.slug, title: a.title, score: a.score })),
      worst,
      indexedCount: indexed.size,
    },
    links: {
      total: inv.published.reduce((s, a) => s + a.inboundLinks.filter((t) => bySlug.has(t)).length, 0),
      orphans: orphans.length,
    },
    quality: scored,
  };
}

function readQueueSafe() {
  try {
    const p = CFG.queuePath;
    if (!existsSync(p)) return [];
    const q = JSON.parse(readFileSync(p, "utf8"));
    return q.items || [];
  } catch {
    return [];
  }
}

/** Simpan cuplikan tracking ke state.json (agar dashboard & email punya angka sama). */
export function persistTracking(state) {
  const t = buildTracking(state);
  state.tracking = {
    updatedAt: t.generatedAt,
    funnel: t.funnel,
    inventory: t.inventory,
    links: t.links,
  };
  return t;
}

export { SKOR_RULES };
