/**
 * runner/idle.mjs — entrypoint container (CMD).
 *
 * Coolify menganggap application = service. Kalau CMD langsung exit → container
 * restart-loop. Jadi CMD ini:
 *   1. start HTTP server (login + dashboard, render on-the-fly dari state.json)
 *   2. refresh state berkala (default 6 jam) supaya KPI tetap segar
 *   3. tetap hidup
 *
 * Pipeline harian/mingguan dipicu Scheduled Task Coolify (docker exec).
 */

import { startServer } from "./lib/http.mjs";
import { CFG } from "./lib/config.mjs";
import { readState } from "./lib/state.mjs";
import { runStatus } from "../seo/seo-status.mjs";

const REFRESH_MS = Number(process.env.DASHBOARD_REFRESH_MS || 6 * 60 * 60 * 1000);

startServer();

// refresh pertama kalau state belum pernah dibuat
if (!readState().updatedAt) {
  try {
    await runStatus();
    console.log("[idle] state awal dibuat");
  } catch (err) {
    console.error("[idle] refresh awal gagal:", err?.message || err);
  }
}

setInterval(async () => {
  try {
    console.log("[idle] refresh state (terjadwal internal)");
    await runStatus();
  } catch (err) {
    console.error("[idle] refresh gagal:", err?.message || err);
  }
}, REFRESH_MS);

console.log(
  "[idle] runner aktif · site=%s dashboard=%s port=%d",
  CFG.siteHost,
  CFG.dashboardHost,
  CFG.port
);

// Jaga proses tetap hidup
setInterval(() => {}, 1 << 30);
