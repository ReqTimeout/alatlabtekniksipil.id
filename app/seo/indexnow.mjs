#!/usr/bin/env node
/**
 * seo/indexnow.mjs — ping URL ke IndexNow (Bing/Yandex/Naver).
 *
 * Key: env INDEXNOW_KEY, atau public/indexnow.txt di repo landing.
 * Endpoint: api.indexnow.org (redistribute) + yandex.com (fallback).
 * Batch maks 10 URL per request.
 *
 * Usage: node seo/indexnow.mjs [url ...]
 *        tanpa argumen → ambil URL dari sitemap.xml publik
 */

import { CFG, hasIndexNow } from "../runner/lib/config.mjs";

const ENDPOINTS = ["https://api.indexnow.org/indexnow", "https://yandex.com/indexnow"];
const BATCH_MAX = 10;

function keyFromEnvOrFile() {
  if (CFG.indexnowKey) return CFG.indexnowKey.trim();
  return "";
}

function locsOf(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map((m) => m[1].trim());
}

async function fetchXml(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) return "";
  return res.text();
}

/* Ambil SEMUA URL artikel: bila sitemap.xml adalah sitemapindex, ikuti tiap
   child sitemap (sitemap-0.xml, dst.) lalu kumpulkan <loc> halaman aslinya. */
async function fetchSitemapUrls() {
  const base = "https://" + CFG.siteHost;
  try {
    const xml = await fetchXml(base + "/sitemap.xml");
    if (!xml) return [];
    if (/<sitemapindex/i.test(xml)) {
      const children = locsOf(xml);
      const all = [];
      for (const child of children) {
        const sub = await fetchXml(child);
        if (sub) all.push(...locsOf(sub));
      }
      return [...new Set(all)];
    }
    return locsOf(xml);
  } catch {
    return [];
  }
}

export async function ping(urls, key) {
  const keyLocation = "https://" + CFG.siteHost + "/indexnow.txt";
  let sent = 0;
  let lastError = null;
  for (let i = 0; i < urls.length; i += BATCH_MAX) {
    const batch = urls.slice(i, i + BATCH_MAX);
    const payload = { host: CFG.siteHost, key, keyLocation, urlList: batch };
    let ok = false;
    for (const endpoint of ENDPOINTS) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20000),
        });
        if (res.ok || res.status === 202) {
          ok = true;
          sent += batch.length;
          break;
        }
        lastError = endpoint + " HTTP " + res.status;
      } catch (err) {
        lastError = endpoint + " " + (err?.message || err);
      }
    }
    if (!ok) console.error("[indexnow] batch gagal:", lastError);
  }
  return { sent, error: lastError };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  if (!hasIndexNow()) {
    console.log("[indexnow] skip — INDEXNOW_KEY belum diisi");
    process.exit(0);
  }
  const key = keyFromEnvOrFile();
  const argvUrls = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const urls = argvUrls.length ? argvUrls : await fetchSitemapUrls();
  if (!urls.length) {
    console.log("[indexnow] tidak ada URL untuk diping");
    process.exit(0);
  }
  const res = await ping(urls, key);
  console.log("[indexnow] %d URL diping%s", res.sent, res.error ? " (error: " + res.error + ")" : "");
  process.exit(res.error ? 1 : 0);
}
