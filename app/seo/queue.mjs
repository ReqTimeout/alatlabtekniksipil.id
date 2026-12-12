/**
 * seo/queue.mjs — keyword queue (adaptasi pola socio.my seo/queue.json).
 *
 * Sumber benar: VOLUME /app/data/queue.json (persist tiap container recreate).
 * Seed: seo/queue.seed.json di image — di-copy sekali saat volume masih kosong.
 *
 * Lifecycle item (review-first, bukan auto-publish):
 *   pending  → ada di queue, belum digenerate
 *   outline  → digenerate TAPI tanpa content-seed (butuh konten, gate selalu gagal)
 *   draft    → digenerate + gates jalan, menunggu review manusia
 *   approved → ditandai layak terbit ( klik tombol di dashboard )
 *   published→ sudah diterbitkan
 *   dropped  → dibuang
 *
 * Tidak ada dependency pihak ketiga.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { dirname } from "node:path";
import { CFG } from "../runner/lib/config.mjs";

export const STATUSES = ["pending", "outline", "draft", "approved", "published", "dropped"];

/** slug aman URL dari keyword/bebas. */
export function slugify(s) {
  return String(s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function emptyQueue() {
  return {
    _meta: { version: 1, seededAt: null, updatedAt: null, source: "seed" },
    items: [],
  };
}

/**
 * Baca queue. Kalau volume masih kosong → copy seed dari image.
 * Idempotent: seed hanya disalin sekali.
 */
export function readQueue({ seedIfEmpty = true } = {}) {
  const path = CFG.queuePath;
  try {
    if (existsSync(path)) {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      return { ...emptyQueue(), ...parsed, items };
    }
  } catch (err) {
    console.error("[queue] gagal baca, fallback seed:", err?.message || err);
  }

  if (!seedIfEmpty) return emptyQueue();
  return seedQueue();
}

/** Salin seed → volume lalu baca. */
export function seedQueue() {
  const q = emptyQueue();
  try {
    if (existsSync(CFG.queueSeedPath)) {
      const seed = JSON.parse(readFileSync(CFG.queueSeedPath, "utf8"));
      const items = Array.isArray(seed.items) ? seed.items : [];
      const now = new Date().toISOString();
      q.items = items.map((it) => normalizeItem(it, now));
      q._meta = { version: 1, seededAt: now, updatedAt: now, source: "seed" };
    } else {
      console.warn("[queue] seed tidak ditemukan:", CFG.queueSeedPath);
    }
  } catch (err) {
    console.error("[queue] seed gagal dibaca:", err?.message || err);
  }
  writeQueue(q);
  console.log("[queue] seed ditulis → %s (%d keyword)", CFG.queuePath, q.items.length);
  return q;
}

/** Rapikan satu item seed supaya shape konsisten. */
function normalizeItem(raw, now) {
  const keyword = String(raw.keyword || "").trim();
  return {
    keyword,
    slug: raw.slug || slugify(keyword),
    pillar: raw.pillar || "lainnya",
    intent: raw.intent || "definisi",
    priority: Number.isFinite(raw.priority) ? raw.priority : 70,
    status: STATUSES.includes(raw.status) ? raw.status : "pending",
    cluster: raw.cluster || raw.pillar || "",
    locale: raw.locale || "id",
    added_by: raw.added_by || "mine-keywords",
    notes: raw.notes || "",
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    generatedAt: raw.generatedAt || null,
    approvedAt: raw.approvedAt || null,
    publishedAt: raw.publishedAt || null,
    // —— field resep (dibutuhkan seo/compose.mjs) ——
    // JANGAN dihapus: seo/mine-keywords.mjs menghasilkan ini dan compose
    // membaca angle/subject/money/branches untuk memilih fakta + struktur H2.
    angle: raw.angle || null,
    subject: raw.subject || null,
    money: raw.money || null,
    audience: raw.audience || null,
    problem: raw.problem || null,
    pair: raw.pair || null,
    localeLabel: raw.localeLabel || null,
    branches: Array.isArray(raw.branches) ? raw.branches : null,
    publishAt: raw.publishAt || null,
    gates: raw.gates || null,
    wordCount: raw.wordCount || 0,
    error: raw.error || null,
  };
}

export function writeQueue(q) {
  q._meta = { ...(q._meta || emptyQueue()._meta), updatedAt: new Date().toISOString() };
  mkdirSync(dirname(CFG.queuePath), { recursive: true });
  writeFileSync(CFG.queuePath, JSON.stringify(q, null, 2));
  return q;
}

/** Statistik untuk KPI dashboard. */
export function queueStats(q = readQueue()) {
  const items = q.items || [];
  const byStatus = {};
  const byPillar = {};
  for (const s of STATUSES) byStatus[s] = 0;
  for (const it of items) {
    byStatus[it.status] = (byStatus[it.status] || 0) + 1;
    byPillar[it.pillar] = (byPillar[it.pillar] || 0) + 1;
  }
  // runway = draft siap terbit ÷ kuota harian (dipakai KPI PLAN §7.7)
  const ready = (byStatus.approved || 0) + (byStatus.draft || 0);
  return {
    total: items.length,
    byStatus,
    byPillar,
    ready,
    pending: byStatus.pending || 0,
    outline: byStatus.outline || 0,
    draft: byStatus.draft || 0,
    approved: byStatus.approved || 0,
    published: byStatus.published || 0,
    dropped: byStatus.dropped || 0,
    runwayDays: ready, // placeholder; ramp-gate yang menentukan kuota nyata
  };
}

/** Set status satu item (keyword exact-match). */
export function setStatus(keyword, status, extra = {}) {
  if (!STATUSES.includes(status)) throw new Error("status tidak dikenal: " + status);
  const q = readQueue();
  const item = q.items.find((i) => i.keyword === keyword);
  if (!item) throw new Error("keyword tidak ada di queue: " + keyword);
  const now = new Date().toISOString();
  Object.assign(item, extra, { status, updatedAt: now });
  if (status === "draft" || status === "outline") item.generatedAt = now;
  if (status === "approved") item.approvedAt = now;
  if (status === "published") item.publishedAt = now;
  writeQueue(q);
  return item;
}

/** Tandai banyak item sekaligus (dipakai generate batch). */
export function patchItems(map, status) {
  const q = readQueue();
  const now = new Date().toISOString();
  let n = 0;
  for (const item of q.items) {
    const patch = map.get(item.keyword);
    if (!patch) continue;
    Object.assign(item, patch, { updatedAt: now });
    if (status) item.status = status;
    if (status === "draft" || status === "outline") item.generatedAt = now;
    n += 1;
  }
  writeQueue(q);
  return n;
}

/** Pilih N kandidat pending teratas (priority desc) — pola pickDrafts socio. */
export function pickPending(q = readQueue(), count = 3) {
  return q.items
    .filter((i) => i.status === "pending")
    .sort((a, b) => b.priority - a.priority || (a.keyword < b.keyword ? -1 : 1))
    .slice(0, Math.max(0, count));
}
