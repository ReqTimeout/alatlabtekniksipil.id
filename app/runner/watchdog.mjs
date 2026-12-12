#!/usr/bin/env node
/**
 * runner/watchdog.mjs — memastikan pipeline otomatis benar-benar hidup.
 *
 * Gap analysis C4 (13 Nov): kalau `hourly-publish` mati (container down, task
 * disabled, cron gagal) TIDAK ADA yang memberitahu — karena notifikasi juga
 * jalan lewat cron yang sama.
 *
 * Watchdog = tugas terpisah (cron tiap 30 menit) yang memeriksa dari DALAM
 * container (tidak butuh akses DB Coolify):
 *   1. /healthz runner hidup
 *   2. publish terakhir < 2 jam lalu (dari state.json → `lastPublishAt`)
 *   3. laporan harian terakhir < 30 jam lalu (state.json → `lastReportAt`)
 *   4. schedule hari ini punya slot kosong (pipeline macet)
 * Kalau ada yang tidak beres → kirim email + webhook.
 *
 * Task Coolify (cron, UTC): `0,30 * * * *`
 */

import { CFG } from "./lib/config.mjs";
import { notify, sendEmail } from "./lib/notify.mjs";
import { readState } from "./lib/state.mjs";
import { readQueue } from "../seo/queue.mjs";
import { scheduleMeta } from "../seo/schedule.mjs";

const MAX_AGE_HOURLY = 2; // jam — publish per jam
const MAX_AGE_DAILY = 30; // jam — laporan harian
const MAX_AGE_RUN = 26; // jam — daily sekali sehari 17:00 WIB (siklus 24 jam + grace 2 jam). Sebelumnya 6 jam → alarm palsu tiap 30 menit karena daily memang hanya jalan sekali sehari.

const problems = [];

/* 1) health check runner */
try {
  const res = await fetch(`http://127.0.0.1:${CFG.port || 8080}/healthz`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) problems.push(`healthcheck runner HTTP ${res.status}`);
} catch (err) {
  problems.push(`healthcheck runner gagal: ${err?.message || err}`);
}

/* 2) jejak waktu di state.json */
const state = readState();
const now = Date.now();
const ageH = (iso) => (iso ? (now - new Date(iso).getTime()) / 3600000 : Infinity);

const lastPublish = state.lastPublishAt || null;
const lastReport = state.lastReportAt || null;
const lastRun = state.lastRunAt || null;

/* Jam sekarang di WIB — dipakai untuk membatasi cek publish ke jendela kerja.
   Publish hanya terjadi 09:00–16:00 WIB, jadi di luar jendela (malam + pagi
   sebelum slot pertama) "publish terakhir lama" itu NORMAL, bukan gangguan. */
let nowHourWIB = 12;
try {
  nowHourWIB = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: CFG.tz || "Asia/Jakarta", hour: "2-digit", hour12: false }).format(new Date())
  );
} catch {}
const inPublishWindow = nowHourWIB >= 9 && nowHourWIB <= 16;

/**
 * Grace period: watchdog baruCapture berfungsi kalau jejak waktu SUDAH ADA.
 * Kalau belum pernah ada (fresh deploy / belum ada tick), jangan alarm — cukup
 * diamkan sampai pipeline sempat jalan sekali.
 */
const started = state.updatedAt ? new Date(state.updatedAt) : null;
const graceOver = started ? ageH(started.toISOString()) > 1 : false; // >1 jam sejak state dibuat

let schedNow = null;
try {
  schedNow = scheduleMeta(readQueue().items || []);
} catch {}
const todayPublished = schedNow?.todayPublished ?? 0;
// Slot pertama (09:00) belum wajib terbit sebelum jam 10 — jangan alarm pagi-pagi.
const firstSlotDue = nowHourWIB >= 10 || todayPublished > 0;

if (lastPublish) {
  if (inPublishWindow && firstSlotDue && ageH(lastPublish) > MAX_AGE_HOURLY) {
    problems.push(
      `publish terakhir ${ageH(lastPublish).toFixed(1)} jam lalu (maks ${MAX_AGE_HOURLY} jam · jendela 09:00-16:00 WIB)`
    );
  }
} else if (graceOver && inPublishWindow) {
  problems.push(`belum ada publish sama sekali (>1 jam sejak runner start)`);
}

if (lastReport && ageH(lastReport) > MAX_AGE_DAILY) {
  problems.push(
    `laporan harian terakhir ${ageH(lastReport).toFixed(1)} jam lalu (maks ${MAX_AGE_DAILY} jam)`
  );
} else if (!lastReport && graceOver) {
  problems.push(`belum ada laporan harian sama sekali (>1 jam sejak runner start)`);
}

if (lastRun && ageH(lastRun) > MAX_AGE_RUN) {
  problems.push(
    `pipeline harian terakhir jalan ${ageH(lastRun).toFixed(1)} jam lalu (maks ${MAX_AGE_RUN} jam)`
  );
} else if (!lastRun && graceOver) {
  problems.push(`pipeline harian belum pernah jalan (>1 jam sejak runner start)`);
}

/* 3) slot jadwal hari ini yang kosong → pipeline macet */
try {
  const q = readQueue();
  const m = scheduleMeta(q.items || []);
  const nowHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: CFG.tz || "Asia/Jakarta", hour: "2-digit", hour12: false }).format(new Date()));
  if (nowHour >= 10 && m.todayTotal > 0 && m.todayPublished === 0) {
    problems.push(`slot 09:00–16:00 WIB belum ada yang terbit hari ini (${m.todayTotal} terjadwal)`);
  }
} catch (err) {
  problems.push(`cek jadwal gagal: ${err?.message || err}`);
}

/* 4) laporkan */
if (!problems.length) {
  console.log("[watchdog] semua normal");
  process.exit(0);
}

const msg =
  "Pipeline SEO otomatis bermasalah:\n" +
  problems.map((p) => "  - " + p).join("\n") +
  "\n\nCek: https://" +
  CFG.dashboardHost;

console.error("[watchdog] " + msg);
await notify("sbdental watchdog: pipeline bermasalah", msg, "crit");
// Alert HANYA ke email internal (agency). Klien tidak boleh menerima email
// masalah — klien hanya menerima laporan harian (17:00 WIB) dari daily.mjs.
if (!CFG.alertEmailTo) {
  console.log("[watchdog] ALERT_EMAIL_TO kosong — email alert dilewati (webhook/log saja)");
} else {
  await sendEmail({
    to: CFG.alertEmailTo,
    subject: "[sbdental SEO] Pipeline bermasalah — perlu tindakan",
  text: msg,
  html:
    '<div style="font-family:system-ui,sans-serif;max-width:560px">' +
    '<div style="background:#b91c1c;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0"><strong>Pipeline SEO otomatis bermasalah</strong></div>' +
    '<div style="border:1px solid #e2e8f0;border-top:0;padding:16px 20px;border-radius:0 0 10px 10px"><ul style="margin:0;padding-left:18px">' +
    problems.map((p) => `<li>${p}</li>`).join("") +
    "</ul></div></div>",
  });
}
process.exit(1);
