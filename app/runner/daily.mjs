#!/usr/bin/env node
/**
 * runner/daily.mjs — pipeline harian (dipicu Scheduled Task Coolify, 06:00 WIB).
 *
 * Langkah:
 *   1. seo-status  → health check live + GSC 28 hari → update state.json
 *   2. generate    → 8 draft baru dari keyword queue (SEO_GENERATE_COUNT)
 *   3. auto-approve→ draft → approved (default; set SEO_AUTO_APPROVE=0 untuk review-dulu)
 *   4. schedule    → isi slot publish 09:00–16:00 WIB (1/jam)
 *   5. report      → email harian: progres artikel + status worker SEO
 *   6. notify      → webhook kalau ada alert kritis
 *
 * Exit 0 = sehat, exit 1 = ada check FAIL (Coolify/alert bisa menangkap).
 *
 * Auto-publish otomatis penuh = keputusan pemilik situs. Guard tersedia:
 *   SEO_HALT=1         → tick & generate berhenti total
 *   SEO_AUTO_APPROVE=0 → kembali ke mode review-dulu di dashboard
 *   SEO_GENERATE_COUNT → jumlah draft per hari (default 8, maks SEO_GENERATE_COUNT_MAX)
 */

import { runStatus } from "../seo/seo-status.mjs";
import { readState, writeState } from "./lib/state.mjs";
import { CFG } from "./lib/config.mjs";
import { notify, sendEmail } from "./lib/notify.mjs";
import { buildReport } from "./lib/report.mjs";
import { readQueue, writeQueue } from "../seo/queue.mjs";
import { resyncToday, scheduleMeta, SLOTS_PER_DAY, dayKey } from "../seo/schedule.mjs";

const started = Date.now();
const halt = process.env.SEO_HALT === "1";
const autoApprove = process.env.SEO_AUTO_APPROVE !== "0";
const dailyCount = Number(process.env.SEO_GENERATE_COUNT) || 8;

/* Coolify memberi batas 600s untuk scheduled task. Tubuh daily (generate +
   GSC + IndexNow) kadang melewatinya lalu dicap "failed" padahal proses tetap
   jalan di container. Supaya Coolify SELALU exit-0 cepat, daemon-kan diri:
   spawn ulang file ini sebagai anak terpisahkan (log → data/logs/daily.log),
   lalu orang tua langsung exit. Guard SBD_DAILY_DETACHED=1 (set env itu untuk
   menjalankan sinkron/foreground saat debug). */
if (process.env.SBD_DAILY_DETACHED !== "1") {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const self = fileURLToPath(import.meta.url);
  const logDir = path.join(path.dirname(self), "..", "data", "logs");
  let stdio = "ignore";
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const fd = fs.openSync(path.join(logDir, "daily.log"), "a");
    stdio = ["ignore", fd, fd];
  } catch {}
  const child = spawn(process.execPath, [self], {
    detached: true,
    stdio,
    cwd: process.cwd(),
    env: { ...process.env, SBD_DAILY_DETACHED: "1" },
  });
  child.unref();
  console.log("[daily] ter-daemon pid " + child.pid + " → " + (Array.isArray(stdio) ? path.join(logDir, "daily.log") : "log diabaikan"));
  process.exit(0);
}

const { state, summary } = await runStatus();
state.lastDaily = new Date().toISOString();
writeState(state);

console.log(
  "[daily] ok=%d warn=%d fail=%d skip=%d · %ds",
  summary.ok,
  summary.warn,
  summary.fail,
  summary.skip,
  Math.round((Date.now() - started) / 1000)
);

for (const [key, c] of Object.entries(state.checks)) {
  console.log("   " + key.padEnd(10) + " " + c.status.padEnd(5) + " " + c.detail);
}

/* ---------------------------------------------------- produksi konten harian */

let genSummary = null;
let schedSummary = { todayPublished: 0, todayTotal: 0 };

/**
 * CAP BACKLOG — gap analysis B1 (13 Nov).
 * Tanpa cap: daily selalu generate 8/hari padahal kapasitas terbit cuma 8/hari
 * → `approved` menumpuk permanen (terukur: 37 approved vs 4 terbit).
 * Kalau antrean sudah penuh → lewati generate, fokus publish yang tertunda.
 */
const BACKLOG_MAX = Number(process.env.SEO_BACKLOG_MAX || 16);
if (halt) {
  console.log("[daily] SEO_HALT=1 → produksi konten dilewati");
} else {
  try {
    const { generateBatch } = await import("../seo/generate.mjs");
    const q0 = readQueue();
    const backlog = (q0.items || []).filter(
      (i) => i.status === "approved" || i.status === "draft"
    ).length;
    if (backlog >= BACKLOG_MAX) {
      console.log(
        "[daily] generate dilewati — antrean penuh (" + backlog + "/" + BACKLOG_MAX +
          "). Fokus publish yang tertunda."
      );
      genSummary = { generated: 0, outlines: 0 };
    } else {
      genSummary = await generateBatch({ count: dailyCount });
    }
    console.log(
      "[daily] generate: draft=%d outline=%d (target %d/hari)",
      genSummary.generated,
      genSummary.outlines,
      dailyCount
    );

    const q = readQueue();
    let approved = 0;
    /**
     * Mutasi LANGSUNG pada objek q, lalu writeQueue(q) satu kali di bawah.
     * JANGAN pakai setStatus() di sini: setStatus membaca queue dari disk dan
     * menulis sendiri, lalu writeQueue(q) menimpanya dengan objek lama →
     * approval terbatal. (Bug nyata 2026-11-13: publish gagal "tidak ada item
     * berstatus approved".)
     */
    const nowIso = new Date().toISOString();
    for (const item of q.items || []) {
      if (item.status !== "draft") continue;
      if (autoApprove) {
        item.status = "approved";
        item.approvedAt = nowIso;
        item.updatedAt = nowIso;
        approved++;
      } else {
        console.log("   [review] menunggu approve manual:", item.keyword);
      }
    }
    // resyncToday (bukan assignSchedule): jadwal hari ini disinkronkan dengan
    // kondisi nyata — kalau ada artikel terbit lebih awal, slot jam-nya digeser
    // supaya quota harian tetap 8 (bug: slot bolong → tick idle).
    const assigned = resyncToday(q.items || []);
    writeQueue(q);

    const m = scheduleMeta(q.items || []);
    schedSummary = { todayPublished: m.todayPublished, todayTotal: m.todayTotal };
    console.log(
      "[daily] approved=%d · jadwal hari ini %d/%d slot (%s) · next %s",
      approved,
      m.todayTotal,
      SLOTS_PER_DAY,
      m.window,
      m.nextAt ? new Date(m.nextAt).toISOString() : "-"
    );
    if (assigned.length) {
      console.log("   slot:", assigned.map((i) => new Date(i.publishAt).toISOString().slice(11, 16) + "Z " + i.keyword).join(" · "));
    }
  } catch (err) {
    console.error("[daily] produksi konten gagal:", err?.stack || err);
    await notify("sbdental SEO daily: produksi konten gagal", String(err?.message || err), "crit");
  }
}

/* ------------------------------------- self-healing: pool fakta menipis */

/* Kalau bahan (pool fakta) menipis → generate berhenti → artikel baru tidak
 * dibuat (gejala: KPI "Dibuat hari ini" = 0 padahal masih pending banyak).
 * Setelah generate, cek sisa section tiap pilar; yang menipis langsung di
 * top-up pakai LLM (butuh kredensial di env: SEO_LLM_* atau MINIMAX_API_KEY).
 *
 * CATATAN PERSISTENSI: seo/facts/*.json di container TIDAK persisten — hanya
 * /app/data yang di-mount. Jadi top-up di sini = jaring pengaman sampai deploy
 * berikutnya; versi durable dijalankan dari mesin dev lalu di-commit+push. */
try {
  const { loadFacts, sectionUsage, MAX_SECTION_REUSE, NEED_SECTIONS } = await import("../seo/compose.mjs");
  const usage = sectionUsage();
  const facts = loadFacts();
  const thin = [];
  for (const [pillar, p] of Object.entries((facts && facts.pool) || {})) {
    const secs = (p && p.sections) || [];
    const avail = secs.filter((s) => (usage.get(s.h2) || 0) < MAX_SECTION_REUSE).length;
    if (avail < NEED_SECTIONS + 2) thin.push({ pillar, avail });
  }
  if (thin.length) {
    console.log(
      "[daily] bahan artikel menipis → top-up pool: " +
        thin.map((t) => t.pilar + "(" + t.avail + ")").join(", ")
    );
    const hasLlm =
      (process.env.SEO_LLM_BASE_URL && process.env.SEO_LLM_API_KEY && process.env.SEO_LLM_MODEL) ||
      process.env.MINIMAX_API_KEY;
    if (!hasLlm) {
      console.warn(
        "[daily] top-up dilewati — belum ada kredensial LLM. Setel SEO_LLM_BASE_URL + " +
          "SEO_LLM_API_KEY + SEO_LLM_MODEL (atau MINIMAX_API_KEY) di env aplikasi."
      );
    } else {
      const { spawnSync } = await import("node:child_process");
      const { fileURLToPath } = await import("node:url");
      const { dirname, join } = await import("node:path");
      const script = join(dirname(fileURLToPath(import.meta.url)), "../seo/enrich-facts.mjs");
      for (const t of thin) {
        const r = spawnSync(process.execPath, [script, "--pillar", t.pillar, "--n", "2"], {
          stdio: "inherit",
          timeout: 300000,
          env: process.env,
        });
        if (r.status !== 0) {
          console.warn("[daily] top-up pool " + t.pilar + " gagal (status " + r.status + ")");
        }
      }
    }
  } else {
    console.log("[daily] bahan artikel masih cukup");
  }
} catch (err) {
  console.warn("[daily] cek bahan artikel gagal:", err?.message || err);
}

/* Cek status indeks artikel di Google (URL Inspection API). Dulu inspeksi SEMUA
   URL terbit tiap hari — dengan 160+ artikel itu ~18 menit, melewati batas 600s
   scheduled task Coolify (dan satu panggilan yang menggantung menahan seluruh
   loop, karena tak ada timeout per-URL). Sekarang INKCREMENTAL: periksa URL yang
   belum pernah dicek + yang recheck-nya jatuh tempo (unindexed tiap 14 hari,
   indexed tiap 45 hari), CAP per hari, tiap panggilan dibatasi timeout. Hasil
   lama dipertahankan (merge) supaya dashboard /indexasi tetap lengkap. Sweep
   penuh tetap tersedia lewat tombol "Periksa Indeks" di dashboard (http.mjs). */
try {
  const { refreshAccessToken, inspectUrl, inspectUrlWithServiceAccount, tokenInfo } = await import("./lib/gsc-oauth.mjs");
  const info = tokenInfo();
  const useSa = !info.connected; // OAuth opsional — service account cukup (dibuktikan 13 Nov)
  if (info.connected || useSa) {
    const access = info.connected ? await refreshAccessToken() : null;
    if (useSa || access) {
      const { inventory } = await import("../seo/tracking.mjs");
      const inv = inventory();
      const allUrls = inv.published.map((a) => `https://${CFG.siteHost}/blog/${a.slug}/`);
      const st0 = readState();
      const topChecked = st0.indexation?.checkedAt;
      const prev = {};
      for (const it of st0.indexation?.items || []) if (it?.url) prev[it.url] = { checkedAt: topChecked, ...it };
      const DAY = 86400000;
      const nowMs = Date.now();
      const RECHECK_UNINDEXED = Number(process.env.GSC_RECHECK_UNINDEXED_DAYS || 14);
      const RECHECK_INDEXED = Number(process.env.GSC_RECHECK_INDEXED_DAYS || 45);
      const need = [];
      const later = [];
      for (const u of allUrls) {
        const p = prev[u];
        if (!p) { need.push(u); continue; }
        const ageD = (nowMs - new Date(p.checkedAt || 0).getTime()) / DAY;
        const limit = p.verdict === "PASS" ? RECHECK_INDEXED : RECHECK_UNINDEXED;
        if (ageD > limit) (p.verdict === "PASS" ? later : need).push(u);
      }
      const cap = Number(process.env.GSC_DAILY_CAP || 30);
      const targets = need.concat(later).slice(0, cap);
      console.log(
        "[daily] GSC inkremental: periksa " + targets.length + "/" + allUrls.length +
          " URL (baru=" + need.length + " jatuh-tempo=" + later.length + " cap=" + cap + ")"
      );
      const PER_TIMEOUT = Number(process.env.GSC_PER_TIMEOUT_MS || 8000);
      const merged = { ...prev };
      let done = 0;
      for (const u of targets) {
        let r;
        try {
          r = await Promise.race([
            useSa ? inspectUrlWithServiceAccount(CFG.gscSiteUrl, u) : inspectUrl(access, CFG.gscSiteUrl, u),
            new Promise((res) => setTimeout(() => res({ ok: false, error: "timeout" }), PER_TIMEOUT)),
          ]);
        } catch (e) { r = { ok: false, error: e?.message || String(e) }; }
        merged[u] = { url: u, checkedAt: new Date().toISOString(), ...r };
        done++;
        await new Promise((r2) => setTimeout(r2, 180));
      }
      const items = allUrls.map((u) => merged[u]).filter(Boolean);
      st0.indexation = {
        checkedAt: new Date().toISOString(),
        total: items.length,
        ok: items.filter((r) => r.ok).length,
        incremental: true,
        inspectedNow: done,
        items,
      };
      writeState(st0);
      const pass = items.filter((r) => r.verdict === "PASS").length;
      console.log("[daily] indexasi: " + pass + "/" + items.length + " PASS (" + done + " diperiksa baru)");
    }
  }
} catch (err) {
  console.warn("[daily] cek indexasi gagal:", err?.message || err);
}

/* ------------------------------------ automated indexer: IndexNow full sweep */

/* Submit ulang SEMUA artikel terbit ke IndexNow (Bing/Yandex/Naver) tiap hari,
   bukan cuma yang baru publish. Menjaga seluruh konten tetap segar di indeks
   mesin pencari. Aman & idempoten — mesin pencari cukup crawl ulang. */
try {
  const { ping } = await import("../seo/indexnow.mjs");
  if (CFG.indexnowKey) {
    const { inventory } = await import("../seo/tracking.mjs");
    const urls = inventory().published.map((a) => `https://${CFG.siteHost}/blog/${a.slug}/`);
    if (urls.length) {
      const r = await ping(urls, CFG.indexnowKey.trim());
      console.log(
        "[daily] IndexNow full-index: " + r.sent + "/" + urls.length + " URL" +
          (r.error ? " (error: " + r.error + ")" : "")
      );
    }
  }
} catch (err) {
  console.warn("[daily] IndexNow full-index gagal:", err?.message || err);
}

/* ------------------------------------------------------------ laporan email */

const report = buildReport("daily");
const mail = await sendEmail(report);
console.log(
  "[daily] email report: " +
    (mail.sent ? "terkirim id=" + mail.id : "GAGAL (" + (mail.reason || mail.status || "?") + ")")
);

// catat riwayat report + config pengiriman (dibaca halaman /laporan)
const st = readState();
st.reports = Array.isArray(st.reports) ? st.reports : [];
st.reports.push({
  kind: "harian",
  at: new Date().toISOString(),
  status: mail.sent ? "sent" : "failed",
  to: CFG.notifyEmailTo,
  cc: CFG.notifyCc || null,
  summary: `${genSummary ? genSummary.generated : 0} artikel dibuat · ${schedSummary.todayPublished}/${schedSummary.todayTotal} terbit`,
});
if (st.reports.length > 60) st.reports = st.reports.slice(-60);
st.reportsEnv = {
  to: CFG.notifyEmailTo,
  cc: CFG.notifyCc || null,
  dailyAt: CFG.reportDailyAt,
  weeklyAt: process.env.REPORT_WEEKLY_AT || "Senin 07:00",
};
st.lastReportAt = new Date().toISOString();
st.lastRunAt = st.lastReportAt;

/* Snapshot tracking internal → state.tracking.
   Tanpa ini, /tracking selalu menghitung ulang dari file (lambat + angkanya bisa
   bergeser saat dipantau). Dengan snapshot: halaman instan, angka konsisten dengan
   email, dan bisa dibandingkan antar hari. */
try {
  const { persistTracking } = await import("../seo/tracking.mjs");
  persistTracking(st);
  console.log(
    "[daily] tracking snapshot: terbit=" + st.tracking.inventory.published +
      " skor=" + st.tracking.inventory.avgScore +
      " link=" + st.tracking.links.total +
      " yatim=" + st.tracking.links.orphans
  );
} catch (err) {
  console.warn("[daily] tracking snapshot gagal:", err?.message || err);
}
writeState(st);

const crit = (state.alerts || []).filter((a) => a.level === "crit");
if (crit.length) {
  await notify("sbdental SEO daily: " + crit.length + " alert kritis", crit.map((a) => a.message).join("\n"), "crit");
}

process.exit(summary.fail > 0 ? 1 : 0);
