#!/usr/bin/env node
/**
 * seo/bing-submit.mjs — submit URL ke Bing Webmaster API.
 *
 * Env: BING_API_KEY. Tanpa key → skip (tidak menggagalkan pipeline).
 * Usage: node seo/bing-submit.mjs [url]
 *
 * CATATAN API (diuji 2026-11-12):
 *   - `GET  .../json/GetUrlSubmissionQuota`  → 200 (cek apikey valid)
 *   - `POST .../json/SubmitUrl` + JSON body  → 200 ✅ INI YANG DIPAKAI
 *   - `.../json/SubmitSitemap`               → 404 (endpoint sudah dihapus Bing)
 *   - `.../submitsitemap` (lama, GET)        → 404
 * Jadi sitemap dikirim sebagai URL biasa; Bing mengambilnya lalu mengikuti
 * child sitemap di dalamnya. Indexing URL massal tetap lewat IndexNow
 * (seo/indexnow.mjs) — itu jalur utama Bing sekarang.
 */

import { CFG, hasBing } from "../runner/lib/config.mjs";

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  if (!hasBing()) {
    console.log("[bing] skip — BING_API_KEY belum diisi");
    process.exit(0);
  }

  const target =
    process.argv.slice(2).find((a) => !a.startsWith("--")) || "https://" + CFG.siteHost + "/sitemap-index.xml";
  const siteUrl = "https://" + CFG.siteHost;

  const url =
    "https://ssl.bing.com/webmaster/api.svc/json/SubmitUrl?apikey=" + encodeURIComponent(CFG.bingKey);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl, url: target }),
      signal: AbortSignal.timeout(30000),
    });
    const body = await res.text().catch(() => "");
    if (!res.ok) {
      let msg = body.slice(0, 200);
      try {
        const j = JSON.parse(body);
        msg = j.Message || j.message || msg;
      } catch {
        /* bukan JSON — pakai teks mentah */
      }
      console.log("[bing] submit %s → HTTP %d %s", target, res.status, msg);
      process.exit(1);
    }
    console.log("[bing] submit %s → OK", target);
    process.exit(0);
  } catch (err) {
    console.error("[bing] gagal:", err?.message || err);
    process.exit(1);
  }
}
