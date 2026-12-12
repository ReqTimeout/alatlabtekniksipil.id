/**
 * runner/lib/state.mjs — state runner (JSON di volume /app/data).
 *
 * Shape:
 * {
 *   updatedAt, lastDaily, lastWeekly,
 *   checks: { <key>: { status: 'ok'|'warn'|'fail'|'skip', detail, checkedAt } },
 *   alerts: [ { level, message, at } ],
 *   gsc:   { clicks, impressions, ctr, position, prev: {...}, topQueries: [], topPages: [], coverage: {} },
 *   history: [ { date, clicks, impressions, ctr, position, checksOk, checksWarn, checksFail } ]  // max 30 hari
 * }
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { CFG } from "./config.mjs";

const MAX_HISTORY = 30;

export function readState() {
  try {
    if (!existsSync(CFG.statePath)) return emptyState();
    const parsed = JSON.parse(readFileSync(CFG.statePath, "utf8"));
    return { ...emptyState(), ...parsed };
  } catch {
    return emptyState();
  }
}

export function emptyState() {
  return {
    updatedAt: null,
    lastDaily: null,
    lastWeekly: null,
    checks: {},
    alerts: [],
    gsc: {},
    history: [],
    /** Riwayat report yang terkirim (daily/weekly) — untuk halaman /laporan */
    reports: [],
    /** Jejak waktu untuk watchdog (runner/watchdog.mjs) */
    lastPublishAt: null,
    lastReportAt: null,
    lastRunAt: null,
    /** Konfigurasi pengiriman report (tujuan, cc, jadwal) — untuk /laporan */
    reportsEnv: {},
  };
}

export function writeState(state) {
  state.updatedAt = new Date().toISOString();
  mkdirSync(dirname(CFG.statePath), { recursive: true });
  writeFileSync(CFG.statePath, JSON.stringify(state, null, 2));
  return state;
}

/** Tambah/push satu snapshot harian ke history (idempotent per tanggal). */
export function pushHistory(state, snapshot) {
  const day = (snapshot.date || new Date().toISOString()).slice(0, 10);
  const history = Array.isArray(state.history) ? state.history : [];
  const row = { date: day, ...snapshot };
  const idx = history.findIndex((h) => h.date === day);
  if (idx >= 0) history[idx] = row;
  else history.push(row);
  history.sort((a, b) => (a.date < b.date ? -1 : 1));
  state.history = history.slice(-MAX_HISTORY);
  return state;
}

/** Hitung ringkasan level alert dari daftar checks. */
export function summarizeChecks(checks = {}) {
  const out = { ok: 0, warn: 0, fail: 0, skip: 0, total: 0 };
  for (const c of Object.values(checks)) {
    out.total += 1;
    if (c.status === "ok") out.ok += 1;
    else if (c.status === "warn") out.warn += 1;
    else if (c.status === "fail") out.fail += 1;
    else out.skip += 1;
  }
  return out;
}
