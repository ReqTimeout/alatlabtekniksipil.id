#!/usr/bin/env node
/**
 * seo/generate.mjs — template generator artikel blog (review-first, zero-LLM).
 *
 * Alur:
 *   1. pick kandidat: status `pending` + `outline` yang punya content-seed (retry)
 *   2. baca seo/content-seed.json → satu-satunya sumber klaim medis (YMYL guard)
 *   3. render MDX dari template + seed (klaim hanya dari seed; sisanya framing)
 *   4. jalankan gates → lolos = tulis file + status `draft`; gagal = status `outline`
 *   5. update queue
 *
 * Tidak ada auto-publish. Manusia review dulu di dashboard, baru klik Approve.
 * Tidak ada dependency pihak ketiga.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { CFG } from "../runner/lib/config.mjs";
import { readQueue, slugify, patchItems, pickPending } from "./queue.mjs";
import { bannerPath, bannerAlt, bannerFor } from "./banner.mjs";

/* --------------------------------------------------------------- helpers */

export const esc = (s) =>
  String(s ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');

export const stripFm = (raw) => String(raw || "").replace(/^---[\s\S]*?---\s*/, "");

export const wordCount = (text) => String(text || "").split(/\s+/).filter(Boolean).length;

const hash = (s) => createHash("sha1").update(String(s)).digest("hex").slice(0, 16);

const today = () => new Date().toISOString().slice(0, 10);

/** Ambang gate artikel (PLAN §7.3). */
export const GATES = {
  titleMax: 70,
  descMax: 160,
  wordsMin: 900,
  wordsMax: 1600,
  faqExact: 5,
};

const CJK = /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/;
const FORBIDDEN = /\b(di\s*jamin|dijamin|jaminan\s*100|100\s*%\s*aman|terbaik\s+di\s+indonesia|terjamin)\b/i;

/* ----------------------------------------------------------------- seeds */

/** Baca content-seed.json → { meta, seeds } (default kosong bila belum ada). */
export function loadSeeds() {
  try {
    if (!existsSync(CFG.contentSeedPath)) return { meta: {}, seeds: {} };
    const parsed = JSON.parse(readFileSync(CFG.contentSeedPath, "utf8"));
    return { meta: parsed._meta || {}, seeds: parsed.seeds || {} };
  } catch (err) {
    console.error("[generate] content-seed gagal dibaca:", err?.message || err);
    return { meta: {}, seeds: {} };
  }
}

/* --------------------------------------------------------------- templates */

/**
 * Render satu artikel MDX dari seed.
 * ATURAN YMYL: semua kalimat yang memuat klaim medis harus berasal dari seed.
 * Bagian framing (pembuka, checklist, kesimpulan, disclaimer) hanya meta — tanpa klaim baru.
 */
export function buildMdx(item, seed) {
  const date = today();
  const title = seed.title || item.keyword;
  const description = seed.description || "";
  const category = seed.category || "Alat Laboratorium Teknik Sipil";
  const tags = Array.isArray(seed.tags) ? seed.tags : [item.pillar];
  const related = Array.isArray(seed.related) ? seed.related : [];
  const faq = Array.isArray(seed.faq) ? seed.faq : [];

  const bodySections = (seed.sections || [])
    .map(
      (s) =>
        "## " +
        String(s.h2 || "").trim() +
        "\n\n" +
        (s.paras || []).map((p) => String(p).trim()).join("\n\n")
    )
    .join("\n\n");

  const fm = [
    "---",
    `title: "${esc(title)}"`,
    `description: "${esc(description)}"`,
    `keyword: "${esc(item.keyword)}"`,
    `pubDate: ${date}`,
    `updated: ${date}`,
    'author: "Tim Teknis Alat Lab Teknik Sipil"',
    'authorRole: "Tim teknis alat uji"',
    'reviewedBy: "Tim Teknis Alat Lab Teknik Sipil"',
    `category: "${esc(category)}"`,
    "tags: [" + tags.map((t) => `"${esc(t)}"`).join(", ") + "]",
    "draft: true",
    // Banner: pemetaan pilar → public/images/blog/<nama>.jpg (seo/banner.mjs).
    // Alt memuat judul (berisi kata kunci) + konteks gambar → unik antar artikel.
    `image: "${bannerPath(item)}"`,
    `imageAlt: "${bannerAlt(title, item).replace(/"/g, '\\"')}"`,
    // Penting: key YAML yang diikuti baris kosong ter-parse jadi `null`, dan schema
    // Astro (`z.array(...)`) menolak null (default `[]` hanya berlaku kalau key ABSENT).
    // → jangan pernah emit `related:` / `faq:` kalau isinya kosong.
    // (Bug nyata 2026-11-13: `related:` kosong → InvalidContentEntryDataError →
    //  build CF Pages gagal → artikel yang dipublish tidak pernah tampil.)
    ...(faq.length
      ? ["faq:", ...faq.flatMap((f) => [`  - q: "${esc(f.q)}"`, `    a: "${esc(f.a)}"`])]
      : []),
    ...(related.length ? ["related:", ...related.map((r) => `  - ${r}`)] : []),
    "---",
    "",
  ].join("\n");

  // framing: seed boleh menimpa (compose.mjs memakai framing per-angle supaya
  // artikel dalam satu pilar tidak identik paragraf pembukanya).
  const framing =
    (seed.framing || "").trim() ||
    `Pertanyaan ini sering muncul di pencarian dan lebih sering dijawab dengan berita yang saling bertentangan. Halaman ini merangkumnya berdasarkan standar dan praktik laboratorium — definisi, penjelasan, dan langkah yang bisa Anda lakukan sebelum memutuskan.

Yang perlu Anda bawa dari halaman ini adalah gambaran yang jujur: apa yang sebenarnya diuji, apa yang bisa disiapkan sendiri, dan titik di mana Anda perlu melibatkan tim teknis. Tidak ada janji hasil dan tidak ada klaim berlebihan di sini — hanya penjelasan yang bisa dipertanggungjawabkan, supaya keputusan Anda untuk datang atau menunda dibuat dengan informasi yang cukup.`;

  // FAQ tampil di body (wajib untuk FAQ rich result) sekaligus di frontmatter.
  const faqBody = faq.length
    ? "## Pertanyaan yang Sering Diajukan\n\n" +
      faq.map((f) => `**${f.q}**\n\n${f.a}`).join("\n\n")
    : "";

  const checklistBlock = (seed.checklist || []).length
    ? "\n\n**Sebelum memesan alat:**\n\n" +
      seed.checklist.map((c) => "- " + String(c).trim()).join("\n")
    : "";

  const closing =
    "## Kapan Harus Periksa Langsung\n\n" +
    (seed.whenToSee || "") +
    checklistBlock +
    "\n\nArtikel ini informasi umum dan tidak menggantikan konsultasi dengan tim teknis. Kebutuhan setiap laboratorium berbeda — konfigurasi alat dan metode uji sebaiknya dikonfirmasi langsung sebelum pembelian.";

  const relatedLinks = related.length
    ? "Artikel terkait: " + related.map((slug) => `[${slug.replace(/-/g, " ")}](/blog/${slug}/)`).join(" · ")
    : "";

  const moneyLabel = seed.moneyLabel ||
    (seed.money
      ? String(seed.money).split("/").filter(Boolean).pop().split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
      : "");

  const moneyLine = seed.money
    ? `Butuh pemeriksaan langsung? Reservasi konsultasi di [${moneyLabel}](${seed.money}/).`
    : "Butuh pemeriksaan langsung? Reservasi konsultasi [di sini](/reservasi/).";

  const links = [moneyLine, relatedLinks].filter(Boolean).join("\n\n");

  const body = [
    String(seed.definition || "").trim(),
    "",
    framing,
    "",
    bodySections,
    faqBody ? "\n" + faqBody : "",
    "\n" + closing,
    "\n---\n",
    `*Ditinjau tim teknis Alat Lab Teknik Sipil · terakhir diperbarui ${date}.*`,
    "",
    links,
    "",
  ].join("\n");

  return { mdx: fm + "\n" + body, title, description, wordCount: wordCount(stripFm(fm + body)) };
}

/* ------------------------------------------------------------------ gates */

/**
 * Jalankan gates pada MDX hasil generate.
 * @returns {{ pass: boolean, failures: string[], wordCount: number, introHash: string }}
 */
export function runGates(mdx, { item, knownHashes = new Set(), blogSlugs = [] } = {}) {
  const failures = [];
  const fmRaw = (mdx.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || "";
  const body = stripFm(mdx);
  const words = wordCount(body);

  const get = (k) => {
    const m = fmRaw.match(new RegExp("^" + k + ":\\s*(.+)$", "m"));
    return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
  };

  const title = get("title");
  const description = get("description");

  if (!title) failures.push("title kosong");
  if (title.length > GATES.titleMax) failures.push(`title ${title.length} > ${GATES.titleMax}`);
  if (!description) failures.push("description kosong");
  if (description.length > GATES.descMax) failures.push(`description ${description.length} > ${GATES.descMax}`);

  if (words < GATES.wordsMin) failures.push(`body ${words} kata < ${GATES.wordsMin}`);
  if (words > GATES.wordsMax) failures.push(`body ${words} kata > ${GATES.wordsMax}`);

  // FAQ tepat 5 + unik (YMYL)
  const faqQ = [...fmRaw.matchAll(/^\s*-\s*q:\s*"?(.*?)"?\s*$/gm)].map((m) => m[1].toLowerCase().trim());
  if (faqQ.length !== GATES.faqExact) failures.push(`FAQ ${faqQ.length} != ${GATES.faqExact}`);
  if (new Set(faqQ).size !== faqQ.length) failures.push("FAQ ada duplikat");

  // H2 3–6 (PLAN §7.3: format 3–5; toleransi 1 untuk blok penutup)
  const h2 = body.match(/^##\s+/gm) || [];
  if (h2.length < 3) failures.push(`H2 ${h2.length} < 3`);
  if (h2.length > 6) failures.push(`H2 ${h2.length} > 6`);

  /**
   * YAML sequence kosong → `null` → schema Astro `z.array()` menolak →
   * build CF Pages GAGAL → artikel tidak pernah tampil (bug 2026-11-13).
   * Contoh baris berbahaya: `related:` diikuti baris `---` atau key lain.
   * Guard ini menangkap regresi apa pun yang menghasilkan pola tersebut.
   */
  const fmLines = fmRaw.split(/\r?\n/);
  for (let i = 0; i < fmLines.length; i++) {
    const m = fmLines[i].match(/^([A-Za-z_][A-Za-z0-9_]*):\s*$/);
    if (!m) continue;
    const key = m[1];
    if (!["related", "faq", "tags", "categories", "authors"].includes(key)) continue; // hanya sequence
    const nextLine = fmLines[i + 1] ?? "";
    if (!/^\s+-\s/.test(nextLine)) {
      failures.push(`frontmatter ${key}: sequence kosong (ter-escape jadi null → schema Astro gagal)`);
    }
  }

  // CJK / karakter asing
  if (CJK.test(mdx)) failures.push("ada karakter CJK (encoding bermasalah)");

  // Klaim YMYL terlarang
  if (FORBIDDEN.test(body)) failures.push("klaim terlarang (dijamin/jaminan 100%/terbaik)");

  // Intro unik antar artikel
  const introHash = hash(body.replace(/\s+/g, " ").trim().slice(0, 240));
  if (knownHashes.has(introHash)) failures.push("intro duplikat dengan artikel lain");

  // related harus slug yang ada
  for (const r of [...fmRaw.matchAll(/^\s*-\s*([a-z0-9-]+)\s*$/gm)].map((m) => m[1])) {
    if (blogSlugs.length && !blogSlugs.includes(r)) failures.push(`related "${r}" tidak ada`);
  }

  return { pass: failures.length === 0, failures, wordCount: words, introHash };
}

/* --------------------------------------------------------------- inventory */

/** Slug yang sudah ada (volume content + repo landing bila terlihat). */
export function existingSlugs() {
  const set = new Set();
  for (const dir of [CFG.contentPath, join(CFG.repoPath || "", "src/content/blog")]) {
    try {
      if (dir && existsSync(dir)) {
        for (const f of readdirSync(dir)) if (f.endsWith(".mdx")) set.add(f.replace(/\.mdx$/, ""));
      }
    } catch {
      /* ignore */
    }
  }
  return [...set];
}

/**
 * Hash intro seluruh artikel yang sudah ada — untuk gate duplikasi.
 * @param {string|null} excludeSlug file yang dikecualikan (regenerate sendiri
 *   tidak boleh dianggap duplikat dengan dirinya sendiri).
 */
export function knownIntroHashes(excludeSlug = null) {
  const hashes = new Set();
  const dirs = [CFG.contentPath, join(CFG.repoPath || "", "src/content/blog")];
  for (const dir of dirs) {
    try {
      if (!dir || !existsSync(dir)) continue;
      for (const f of readdirSync(dir)) {
        if (!f.endsWith(".mdx")) continue;
        const slug = f.replace(/\.mdx$/, "");
        if (excludeSlug && slug === excludeSlug) continue;
        const body = stripFm(readFileSync(join(dir, f), "utf8"));
        hashes.add(hash(body.replace(/\s+/g, " ").trim().slice(0, 240)));
      }
    } catch {
      /* ignore */
    }
  }
  return hashes;
}

/* ------------------------------------------------------------------ batch */

/**
 * Generate batch artikel.
 * @param {{ count?: number, force?: boolean }} opts
 * @returns {Promise<{ results: Array, generated: number, outlines: number, errors: number }>}
 */
export async function generateBatch({ count, force = false, only = null } = {}) {
  const limit = Math.max(1, Math.min(Number(count) || CFG.generateCount, CFG.generateCountMax));
  const { seeds } = loadSeeds();
  const q = readQueue();
  const blogSlugs = existingSlugs();

  // compose (import malas → tidak ada siklus inisialisasi statis antara
  // generate.mjs ↔ compose.mjs). Taruh SEBELUM pemilihan kandidat karena
  // kapasitas section per pilar dipakai untuk memilih kandidat yang benar-benar
  // bisa produksi (lihat pillarsWithRoom di bawah).
  let composeFor = null;
  let facts = null;
  let pillarHasRoom = null;
  try {
    const m = await import("./compose.mjs");
    composeFor = m.composeFor;
    facts = m.loadFacts();
    /* Sisa section per pilar = section yang belum dipakai MAX_SECTION_REUSE kali.
     * Keyword dari pilar yang sudah mentok akan DITAHAN gerbang reuse → jadi
     * kuota harian terbuang percuma. Jadi kandidat dari pilar yang masih ada
     * bahannya didahulukan (newbie: 83 dari 483 pending adalah pilar "cabang"
     * → tanpa ini hampir semua kuota harian habis jadi "outline"). */
    const usage = m.sectionUsage();
    const cap = m.MAX_SECTION_REUSE;
    const need = m.NEED_SECTIONS;
    const room = new Map();
    for (const [pillar, p] of Object.entries((facts && facts.pool) || {})) {
      const secs = (p && p.sections) || [];
      room.set(pillar, secs.filter((s) => (usage.get(s.h2) || 0) < cap).length);
    }
    pillarHasRoom = (pillar) => (room.get(pillar) ?? 0) >= need;
  } catch (err) {
    console.warn("[generate] compose tidak tersedia:", err?.message || err);
  }

  let candidates;
  if (Array.isArray(only) && only.length) {
    const want = new Set(only.map((k) => String(k)));
    candidates = q.items.filter((i) => want.has(i.keyword));
  } else {
    // kandidat: pending, PLUS outline yang bisa diproses ulang.
    //   - outline dengan content-seed  → retry gate yang dulu gagal
    //   - outline dengan `angle`       → item yang DITAHAN gerbang reuse; wajib dicoba
    //     ulang setiap hari supaya begitu seo/facts/*.json diperkaya, generate
    //     otomatis lanjut. Tanpa ini item yang ditahan jadi outline permanen
    //     dan tidak pernah terbit walau pool sudah cukup.
    // Urutan: yang punya seed dulu (langsung jadi draft), lalu priority (local-first).
    const pool = q.items.filter(
      (i) =>
        i.status === "pending" ||
        (i.status === "outline" && (i.retries || 0) < 2 && (Boolean(seeds[i.keyword]) || Boolean(i.angle)))
    );
    // Urutan: PRIORITY dulu (local × layanan × long-tail sengaja di atas —
    // permintaan owner 2026-11-13), baru keberadaan content-seed sebagai
    // penentu seri, lalu keyword. Dulu urutan dibalik → keyword lokal (prio 96)
    // terus terlewati content-seed (prio 90-92).
    pool.sort((a, b) => {
      // 0) PENDING dulu, outline (retry) belakangan — supaya antrean maju
      const stA = a.status === "pending" ? 0 : 1;
      const stB = b.status === "pending" ? 0 : 1;
      if (stA !== stB) return stA - stB;
      // 1) pillars yang masih punya bahan section → dahulukan (anti buang kuota)
      if (pillarHasRoom) {
        const pa = pillarHasRoom(a.pillar) ? 0 : 1;
        const pb = pillarHasRoom(b.pillar) ? 0 : 1;
        if (pa !== pb) return pa - pb;
      }
      if (b.priority !== a.priority) return b.priority - a.priority;
      const sa = seeds[a.keyword] ? 1 : 0;
      const sb = seeds[b.keyword] ? 1 : 0;
      if (sa !== sb) return sb - sa;
      return a.keyword < b.keyword ? -1 : 1;
    });
    candidates = pool.slice(0, force ? pool.length : limit);
  }
  const results = [];
  const batchHashes = new Set();

  mkdirSync(CFG.contentPath, { recursive: true });

  for (const item of candidates) {
    const seed = seeds[item.keyword];
    // hash intro: kecualikan file sendiri supaya regenerate tidak dianggap duplikat
    const knownHashes = new Set([...knownIntroHashes(item.slug), ...batchHashes]);

    let mdx, title, description, gate;
    if (seed) {
      const built = buildMdx(item, seed);
      mdx = built.mdx;
      title = built.title;
      description = built.description;
      gate = runGates(mdx, { item, knownHashes, blogSlugs });
    } else if (composeFor && facts && facts.pool && facts.pool[item.pillar]) {
      const c = composeFor(item, { facts, knownHashes, blogSlugs });
      if (!c.pass || !c.mdx) {
        results.push({
          keyword: item.keyword,
          slug: item.slug,
          status: "outline",
          retries: (item.retries || 0) + 1,
          reason: (c.failures || []).join("; ") || "compose gagal",
          failures: c.failures || [],
        });
        continue;
      }
      mdx = c.mdx;
      title = c.seed.title;
      description = c.seed.description;
      gate = { ...c, pass: true };
    } else {
      results.push({
        keyword: item.keyword,
        slug: item.slug,
        status: "outline",
        reason: "belum ada content-seed / pool fakta",
        failures: [
          "keyword ini belum punya seed di seo/content-seed.json dan pool fakta di seo/facts.json — isi salah satu dulu",
        ],
      });
      continue;
    }

    if (!gate.pass) {
      results.push({
        keyword: item.keyword,
        slug: item.slug,
        status: "outline",
        reason: gate.failures.join("; "),
        failures: gate.failures,
        wordCount: gate.wordCount,
      });
      continue;
    }

    try {
      const file = join(CFG.contentPath, item.slug + ".mdx");
      writeFileSync(file, mdx);
      knownHashes.add(gate.introHash);
      batchHashes.add(gate.introHash);

      results.push({
        keyword: item.keyword,
        slug: item.slug,
        status: "draft",
        reason: null,
        failures: [],
        wordCount: gate.wordCount,
        title,
        description,
        file,
      });
    } catch (err) {
      results.push({
        keyword: item.keyword,
        slug: item.slug,
        status: "outline",
        reason: err?.message || String(err),
        failures: [err?.message || String(err)],
      });
    }
  }

  // tulis status ke queue (satu kali)
  const map = new Map();
  const nowIso = new Date().toISOString();
  for (const r of results) {
    map.set(r.keyword, {
      status: r.status,
      error: r.reason || null,
      wordCount: r.wordCount || 0,
      gates: r.failures && r.failures.length ? { pass: false, failures: r.failures } : { pass: true, failures: [] },
      file: r.status === "draft" ? r.slug + ".mdx" : null,
      // Wajib: tanpa ini KPI "Dibuat hari ini" di dashboard selalu 0.
      // (setStatus menaikkannya, tapi generateBatch memakai patchItems langsung.)
      ...(r.status === "draft" ? { generatedAt: nowIso } : {}),
    });
  }
  if (map.size) patchItems(map, null);

  const generated = results.filter((r) => r.status === "draft").length;
  const outlines = results.filter((r) => r.status === "outline").length;

  return { results, generated, outlines, errors: 0, limit, picked: results.length };
}

/* -------------------------------------------------------------------- CLI */
const invokedDirectly = process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href;
if (invokedDirectly) {
  const n = Number(process.argv[2]) || undefined;
  generateBatch({ count: n })
    .then((r) => {
      for (const x of r.results) {
        const mark = x.status === "draft" ? "OK  " : "SKIP";
        console.log(`[${mark}] ${x.keyword} → ${x.status}${x.reason ? " · " + x.reason : ""}${x.wordCount ? " · " + x.wordCount + " kata" : ""}`);
      }
      console.log(`\n[generate] draft=${r.generated} outline=${r.outlines} diproses=${r.picked}`);
    })
    .catch((err) => {
      console.error("[generate] gagal:", err?.message || err);
      process.exit(1);
    });
}
