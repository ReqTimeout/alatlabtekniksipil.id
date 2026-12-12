#!/usr/bin/env node
/**
 * runner/weekly.mjs — pipeline mingguan (dipicu Scheduled Task Coolify).
 *
 * = daily + submit sitemap ke Bing + ping IndexNow untuk seluruh URL sitemap
 *   + email laporan mingguan (progres artikel, worker SEO, trend 7 hari).
 */

import { runStatus } from "../seo/seo-status.mjs";
import { readState, writeState } from "./lib/state.mjs";
import { notify, sendEmail } from "./lib/notify.mjs";
import { CFG } from "./lib/config.mjs";
import { buildReport } from "./lib/report.mjs";
import { spawn } from "node:child_process";

function run(script) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [script], { stdio: "inherit" });
    p.on("close", (code) => resolve(code ?? 0));
  });
}

const started = Date.now();

const { state, summary } = await runStatus();
state.lastWeekly = new Date().toISOString();
writeState(state);

console.log("[weekly] --- submit bing ---");
const bingCode = await run("seo/bing-submit.mjs");

console.log("[weekly] --- ping indexnow ---");
const indexnowCode = await run("seo/indexnow.mjs");

console.log(
  "[weekly] selesai dalam %ds (status ok=%d warn=%d fail=%d, bing=%d, indexnow=%d)",
  Math.round((Date.now() - started) / 1000),
  summary.ok,
  summary.warn,
  summary.fail,
  bingCode,
  indexnowCode
);

// Email laporan mingguan → NOTIFY_EMAIL_TO (Resend). Gagal kirim ≠ pipeline gagal.
const report = buildReport("weekly", { bingCode, indexnowCode });
const mail = await sendEmail(report);
console.log(
  "[weekly] email report: " +
    (mail.sent ? "terkirim id=" + mail.id : "GAGAL (" + (mail.reason || mail.status || "?") + ")")
);

// ---- report mingguan ke klien (+cc) ----
const wreport = buildReport("weekly");
const wmail = await sendEmail(wreport);
console.log(
  "[weekly] email report: " +
    (wmail.sent ? "terkirim id=" + wmail.id : "GAGAL (" + (wmail.reason || wmail.status || "?") + ")")
);
{
  const st = readState();
  st.reports = Array.isArray(st.reports) ? st.reports : [];
  st.reports.push({
    kind: "mingguan",
    at: new Date().toISOString(),
    status: wmail.sent ? "sent" : "failed",
    to: CFG.notifyEmailTo,
    cc: CFG.notifyCc || null,
    summary: `Peta situs ${bingCode === 0 ? "terkirim" : "gagal"} · Notifikasi artikel ${indexnowCode === 0 ? "terkirim" : "gagal"}`,
  });
  if (st.reports.length > 60) st.reports = st.reports.slice(-60);
  st.reportsEnv = {
    to: CFG.notifyEmailTo,
    cc: CFG.notifyCc || null,
    dailyAt: CFG.reportDailyAt,
    weeklyAt: process.env.REPORT_WEEKLY_AT || "Senin 07:00",
  };
  writeState(st);
}

const crit = (state.alerts || []).filter((a) => a.level === "crit");
if (crit.length) {
  await notify("sbdental SEO weekly: " + crit.length + " alert kritis", crit.map((a) => a.message).join("\n"), "crit");
}

process.exit(summary.fail > 0 || bingCode !== 0 || indexnowCode !== 0 ? 1 : 0);
