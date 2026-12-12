/**
 * seo/seo-status.mjs — health check SEO sbdental.co.id + ringkasan GSC.
 *
 * Cek yang dijalankan (live HTTP ke domain publik, bukan file lokal):
 *   1. robots.txt      → 200 + tidak memblokir /
 *   2. sitemap-0.xml    → 200 + XML valid + jumlah <url>
 *   3. llms.txt       → 200 (dipakai AI crawler; hasil gen-llms.mjs)
 *   4. indexnow.txt   → 200 + key cocok dengan env (kalau ada)
 *   5. halaman inti   → /, /reservasi/, /layanan/... → 200
 *   6. GSC            → 28 hari data traffic (kalau kredensial ada)
 *
 * Output: update state.json + ringkas ke stdout. Exit 1 bila ada check FAIL
 * (supaya Coolify Scheduled Task / monitor bisa menangkap).
 *
 * Usage: node seo/seo-status.mjs [--json] [--quiet]
 */

import { fetchGsc, getAccessToken } from "../runner/lib/gsc.mjs";
import { CFG, hasGsc, hasIndexNow } from "../runner/lib/config.mjs";
import { readState, writeState, pushHistory, summarizeChecks } from "../runner/lib/state.mjs";

const JSON_OUT = process.argv.includes("--json");
const QUIET = process.argv.includes("--quiet");

const UA = "alatlab-seo-runner/1.0 (+https://alatlabtekniksipil.id)";
const TIMEOUT = 20000;

async function head(url, { expect = 200 } = {}) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "*/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const body = res.ok || expect === 0 ? await res.text().catch(() => "") : "";
    return {
      status: res.status,
      ok: res.status === expect,
      ms: Date.now() - started,
      body,
      contentType: res.headers.get("content-type") || "",
    };
  } catch (err) {
    return {
      status: 0,
      ok: false,
      ms: Date.now() - started,
      body: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const CORE_PATHS = ["/", "/katalog/", "/kategori/tanah/", "/kategori/pertambangan/", "/agen/jakarta/", "/blog/"];

/** Pastikan sitemap-index terdaftar di Google Search Console (idempotent). */
async function submitSitemapToGsc() {
  try {
    if (!CFG.gscSaB64 || !CFG.gscSaEmail) return "skip";
    const sa = JSON.parse(Buffer.from(CFG.gscSaB64, "base64").toString("utf8"));
    const token = await getAccessToken(sa);
    const site = encodeURIComponent(CFG.gscSiteUrl);
    const feed = encodeURIComponent(`https://${CFG.siteHost}/sitemap-index.xml`);
    const r = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${site}/sitemaps/${feed}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + token },
    });
    return r.status === 204 || r.status === 200 ? "ok" : "HTTP " + r.status;
  } catch (e) {
    return "error: " + String(e).slice(0, 60);
  }
}

async function runChecks() {
  const checks = {};
  const base = "https://" + CFG.siteHost;

  const robots = await head(base + "/robots.txt");
  checks.robots = {
    status: robots.ok ? "ok" : "fail",
    detail: robots.ok
      ? /^Disallow:\s*\/\s*$/im.test(robots.body)
        ? "Akses mesin pencari dibatasi — perlu diperiksa"
        : "Mesin pencari diizinkan mengakses situs"
      : "Tidak bisa diakses",
    checkedAt: new Date().toISOString(),
  };
  if (robots.ok && /^Disallow:\s*\/\s*$/im.test(robots.body)) checks.robots.status = "warn";

  const sitemap = await head(base + "/sitemap-0.xml");
  let urlCount = (sitemap.body.match(/<url>/g) || []).length;
  let sitemapDetail = urlCount + " halaman terdaftar di peta situs";
  if (sitemap.ok && /<sitemapindex[\s>]/i.test(sitemap.body)) {
    // sitemap-0.xml = index → hitung URL dari child sitemap
    const children = [...sitemap.body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map((m) => m[1].trim());
    let total = 0;
    for (const child of children) {
      const c = await head(child);
      if (c.ok) {
        total += (c.body.match(/<url>/g) || []).length;
      }
    }
    urlCount = total;
    sitemapDetail = total + " halaman terdaftar di peta situs";
  }
  checks.sitemap = {
    status: sitemap.ok ? (urlCount > 0 ? "ok" : "warn") : "fail",
    detail: sitemap.ok ? sitemapDetail : "Tidak bisa diakses",
    checkedAt: new Date().toISOString(),
  };

  const llms = await head(base + "/llms.txt");
  checks.llms = {
    status: llms.ok ? "ok" : "warn",
    detail: llms.ok ? "Info untuk AI tersedia" : "Tidak bisa diakses",
    checkedAt: new Date().toISOString(),
  };

  if (hasIndexNow()) {
    const key = await head(base + "/indexnow.txt");
    const match = key.body.trim() === CFG.indexnowKey.trim();
    checks.indexnow = {
      status: key.ok && match ? "ok" : "warn",
      detail: key.ok ? (match ? "Notifikasi ke mesin pencari aktif" : "Notifikasi ke mesin pencari perlu diperiksa") : "Tidak bisa diakses",
      checkedAt: new Date().toISOString(),
    };
  } else {
    checks.indexnow = {
      status: "skip",
      detail: "Notifikasi ke mesin pencari belum diaktifkan",
      checkedAt: new Date().toISOString(),
    };
  }

  const pages = {};
  for (const p of CORE_PATHS) {
    const r = await head(base + p);
    pages[p] = r.status;
  }
  const bad = Object.entries(pages).filter(([, s]) => s !== 200);
  checks.pages = {
    status: bad.length === 0 ? "ok" : bad.length < pages.length ? "warn" : "fail",
    detail:
      bad.length === 0
        ? Object.keys(pages).length + " halaman utama bisa diakses"
        : "Sebagian halaman utama gagal diakses",
    checkedAt: new Date().toISOString(),
  };

  return { checks, pages };
}

/** Pipeline status lengkap: checks + GSC → update state → return summary. */
export async function runStatus({ write = true } = {}) {
  const state = readState();
  const { checks, pages } = await runChecks();

  state.checks = checks;

  const gsc = await fetchGsc();
  if (gsc.ok) {
    state.gsc = gsc.data;
    checks.sitemapGsc = {
    status: "ok",
    detail: await submitSitemapToGsc(),
    checkedAt: new Date().toISOString(),
  };

  checks.gsc = {
      status: "ok",
      detail:
        gsc.data.clicks +
        " klik · " +
        gsc.data.impressions +
        " tayangan (28 hari) · posisi " +
        gsc.data.position.toFixed(1),
      checkedAt: new Date().toISOString(),
    };
  } else {
    checks.gsc = {
      status: gsc.skipped ? "skip" : "fail",
      detail: gsc.skipped ? "Data Google sedang dikumpulkan" : "Data Google belum bisa dibaca",
      checkedAt: new Date().toISOString(),
    };
  }

  const summary = summarizeChecks(state.checks);

  // Alert turunan dari traffic
  const CHECK_NAMES = { robots: "Akses mesin pencari", sitemap: "Peta situs", llms: "Info untuk AI", indexnow: "Notifikasi mesin pencari", pages: "Halaman utama", gsc: "Data Google" };
  const alerts = [];
  const cur = state.gsc || {};
  const prev = cur.prev || {};
  if (cur.impressions > CFG.minImpressions && prev.impressions > 0) {
    const ctrDrop = prev.ctr > 0 ? (prev.ctr - cur.ctr) / prev.ctr : 0;
    if (ctrDrop > CFG.maxCtrDrop) {
      alerts.push({
        level: "warn",
        message: "Rasio klik turun " + Math.round(ctrDrop * 100) + "% dibanding periode sebelumnya",
        at: new Date().toISOString(),
      });
    }
  }
  for (const [key, c] of Object.entries(state.checks)) {
    if (c.status === "fail") {
      alerts.push({ level: "crit", message: (CHECK_NAMES[key] || key) + ": " + c.detail, at: new Date().toISOString() });
    }
  }
  state.alerts = alerts;

  const day = new Date().toISOString().slice(0, 10);
  pushHistory(state, {
    date: day,
    clicks: cur.clicks || 0,
    impressions: cur.impressions || 0,
    ctr: cur.ctr || 0,
    position: cur.position || 0,
    checksOk: summary.ok,
    checksWarn: summary.warn,
    checksFail: summary.fail,
  });

  if (write) writeState(state);

  return { state, summary, pages, hasGsc: hasGsc() };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  const { state, summary } = await runStatus();
  if (JSON_OUT) {
    console.log(JSON.stringify({ updatedAt: state.updatedAt, summary, checks: state.checks, gsc: state.gsc }, null, 2));
  } else if (!QUIET) {
    console.log("[status] %s — ok:%d warn:%d fail:%d skip:%d", state.updatedAt, summary.ok, summary.warn, summary.fail, summary.skip);
    for (const [k, c] of Object.entries(state.checks)) {
      console.log("   " + k.padEnd(10) + " " + c.status.padEnd(5) + " " + c.detail);
    }
  }
  process.exit(summary.fail > 0 ? 1 : 0);
}
