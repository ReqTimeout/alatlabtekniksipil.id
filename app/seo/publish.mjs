#!/usr/bin/env node
/**
 * seo/publish.mjs — terbitkan artikel yang sudah di-approve manusia.
 *
 * Alur (PLAN §7.1):
 *   queue.status = approved  →  baca MDX dari /app/data/content/<slug>.mdx
 *     → flip draft:false + updated=today
 *     → push ke repo landing via GitHub Contents API (bila GH_TOKEN ada)
 *     → atau stage ke /app/data/publish-out/ (bila token belum ada)
 *     → queue.status = published
 *     → IndexNow ping (bila INDEXNOW_KEY ada)
 *
 * TIDAK PERNAH menerbitkan item yang belum `approved`. Review dulu, baru klik.
 * Zero dependency (node:fetch bawaan Node 22).
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CFG, hasIndexNow } from "../runner/lib/config.mjs";
import { readQueue, setStatus } from "./queue.mjs";
import { ping } from "./indexnow.mjs";

const GH_API = "https://api.github.com";

/* ------------------------------------------------------------ frontmatter */

function setFmField(raw, key, value) {
  const re = new RegExp("^(" + key + ":\\s*)(.*)$", "m");
  if (re.test(raw)) return raw.replace(re, "$1" + value);
  // sisipkan tepat setelah baris pertama frontmatter
  return raw.replace(/^---\r?\n/, "---\n" + key + ": " + value + "\n");
}

const stripFm = (raw) => String(raw || "").replace(/^---[\s\S]*?---\s*/, "");

/* -------------------------------------------------------------- github api */

async function ghHeaders() {
  return {
    Authorization: "Bearer " + CFG.ghToken,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "sbdental-seo-runner",
  };
}

async function ghGetSha(path) {
  const url = `${GH_API}/repos/${CFG.ghRepo}/contents/${path}?ref=${encodeURIComponent(CFG.ghBranch)}`;
  const res = await fetch(url, { headers: await ghHeaders(), signal: AbortSignal.timeout(20000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("GitHub GET HTTP " + res.status);
  const j = await res.json();
  return j.sha || null;
}

async function ghPutFile(path, content, message) {
  const sha = await ghGetSha(path);
  const body = { message, content: Buffer.from(content, "utf8").toString("base64"), branch: CFG.ghBranch };
  if (sha) body.sha = sha;
  const res = await fetch(`${GH_API}/repos/${CFG.ghRepo}/contents/${path}`, {
    method: "PUT",
    headers: { ...(await ghHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error("GitHub PUT HTTP " + res.status + (t ? " · " + t.slice(0, 200) : ""));
  }
  return true;
}

/* ------------------------------------------------------------------ publish */

/**
 * Publish semua item berstatus `approved`.
 * @param {{ count?: number, dryRun?: boolean }} opts
 */
export async function publishBatch({ count = 10, dryRun = false, only = null, skipIndexNow = true } = {}) {
  const q = readQueue();
  let targets = q.items
    .filter((i) => i.status === "approved")
    .sort((a, b) => b.priority - a.priority || (a.keyword < b.keyword ? -1 : 1));

  if (Array.isArray(only) && only.length) {
    const want = new Set(only.map((k) => String(k)));
    targets = targets.filter((i) => want.has(i.keyword));
  }
  targets = targets.slice(0, Math.max(1, count));

  const results = [];
  const publishedUrls = [];

  if (!targets.length) {
    return { results, published: 0, message: "tidak ada item berstatus approved" };
  }

  mkdirSync(CFG.publishDir, { recursive: true });

  for (const item of targets) {
    try {
      const file = join(CFG.contentPath, item.slug + ".mdx");
      if (!existsSync(file)) {
        results.push({ slug: item.slug, keyword: item.keyword, ok: false, error: "file draft tidak ada: " + file });
        continue;
      }

      const raw = readFileSync(file, "utf8");
      const today = new Date().toISOString().slice(0, 10);
      // pubDate = tanggal GO-LIVE (WIB), bukan tanggal generate. Blog mengurutkan
      // & menampilkan pubDate; kalau tetap tanggal generate, artikel yang baru
      // terbit tidak naik ke atas → terlihat "tidak terbit".
      const pubDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: CFG.tz || "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      let mdx = setFmField(raw, "draft", "false");
      mdx = setFmField(mdx, "pubDate", pubDate);
      mdx = setFmField(mdx, "updated", today);

      const remotePath = `${CFG.ghContentDir}/${item.slug}.mdx`;
      let via = "stage";

      if (dryRun) {
        via = "dry-run";
      } else if (CFG.ghToken) {
        await ghPutFile(remotePath, mdx, `content(blog): publish ${item.slug}`);
        via = "github";
        writeFileSync(file, mdx);
        setStatus(item.keyword, "published", { error: null, file: item.slug + ".mdx" });
      } else {
        // Belum ada GH_TOKEN: simpan hasilnya, tapi JANGAN menandai published —
        // artikelnya memang belum masuk repo landing. Status tetap approved.
        writeFileSync(join(CFG.publishDir, item.slug + ".mdx"), mdx);
        writeFileSync(file, mdx);
        via = "stage";
      }

      const url = `https://${CFG.siteHost}/blog/${item.slug}/`;
      publishedUrls.push(url);
      results.push({ slug: item.slug, keyword: item.keyword, ok: true, via, url });
    } catch (err) {
      const msg = err?.message || String(err);
      results.push({ slug: item.slug, keyword: item.keyword, ok: false, error: msg });
      try {
        setStatus(item.keyword, "approved", { error: msg }); // tetap approved, bisa dicoba lagi
      } catch {
        /* ignore */
      }
    }
  }

  const published = results.filter((r) => r.ok).length;

  // IndexNow hanya untuk yang benar-benar masuk repo (bukan sekadar distage).
  // `skipIndexNow` dipakai runner/tick.mjs supaya ping dilakukan SETELAH CF Pages
  // selesai build — ping sebelum halaman hidup hanya membuang kuota.
  const trulyPublished = results.filter((r) => r.ok && r.via === "github");
  if (!dryRun && !skipIndexNow && trulyPublished.length && hasIndexNow()) {
    try {
      const r = await ping(trulyPublished.map((x) => x.url), CFG.indexnowKey.trim());
      results.push({ slug: "_indexnow", ok: r.sent > 0, via: "indexnow", sent: r.sent, error: r.error || null });
    } catch (err) {
      results.push({ slug: "_indexnow", ok: false, via: "indexnow", error: err?.message || String(err) });
    }
  }

  const stagedOnly = !dryRun && !CFG.ghToken && published > 0;
  return {
    results,
    published: trulyPublished.length,
    staged: results.filter((r) => r.ok && r.via === "stage").length,
    publishedUrls,
    stagedOnly,
    message: dryRun
      ? `dry-run: ${published} artikel siap diterbitkan (tidak ada perubahan)`
      : stagedOnly
        ? `${published} artikel distage ke ${CFG.publishDir} — isi GH_TOKEN untuk push otomatis ke repo landing`
        : `${trulyPublished.length} artikel diterbitkan`,
  };
}

/* -------------------------------------------------------------------- CLI */
const isMain = process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href;
if (isMain) {
  const dryRun = process.argv.includes("--dry-run");
  const pingNow = process.argv.includes("--ping");
  const n = Number(process.argv.filter((a) => !a.startsWith("--"))[2]) || 10;
  publishBatch({ count: n, dryRun, skipIndexNow: !pingNow })
    .then((r) => {
      for (const x of r.results) {
        if (x.slug === "_indexnow") {
          console.log(`[indexnow] sent=${x.sent ?? 0}${x.error ? " err=" + x.error : ""}`);
          continue;
        }
        console.log(`[${x.ok ? "OK  " : "FAIL"}] ${x.slug} → ${x.via || ""}${x.error ? " · " + x.error : ""}`);
      }
      console.log("\n[publish]", r.message);
    })
    .catch((err) => {
      console.error("[publish] gagal:", err?.message || err);
      process.exit(1);
    });
}
