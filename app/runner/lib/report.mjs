/**
 * runner/lib/report.mjs — penyusun laporan email (harian / mingguan).
 *
 * Dipakai runner/daily.mjs dan runner/weekly.mjs. Tidak pernah melempar error:
 * laporan gagal dibuat tidak boleh menggagalkan pipeline.
 *
 * Isi laporan (permintaan klien 2026-11-12):
 *   - progress artikel  → statistik keyword queue
 *   - worker SEO        → hasil health check + alert
 *   - trafik GSC 28 hari (kalau sudah dikonfigurasi)
 *   - delta 7 hari (khusus weekly)
 */

import { readState } from "./state.mjs";
import { readQueue, queueStats } from "../../seo/queue.mjs";
import { dayKey, scheduleMeta } from "../../seo/schedule.mjs";
import { buildTracking } from "../../seo/tracking.mjs";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const pad = (s, n) => String(s).padEnd(n);

function fmtNum(n) {
  return typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("id-ID") : "—";
}

function fmtPct(n) {
  return typeof n === "number" && Number.isFinite(n) ? (n * 100).toFixed(1) + "%" : "—";
}

function statusEmoji(s) {
  return s === "ok" ? "Baik" : s === "warn" ? "Perhatian" : s === "fail" ? "Gagal" : "Lewati";
}

const CHECK_NAMES = { robots: "Akses mesin pencari", sitemap: "Peta situs", llms: "Info untuk AI", indexnow: "Notifikasi mesin pencari", pages: "Halaman utama", gsc: "Data Google" };

/** Ringkasan artikel dalam bentuk baris teks. */
function articleLines(st, items = []) {
  const b = st.byStatus || {};
  const today = dayKey();
  const created = items.filter((i) => i.generatedAt && dayKey(new Date(i.generatedAt)) === today).length;
  const pubToday = items.filter((i) => i.publishedAt && dayKey(new Date(i.publishedAt)) === today).length;
  const m = scheduleMeta(items);
  return [
    "  DIBUAT HARI INI : " + created + " artikel",
    "  TERBIT HARI INI : " + pubToday + "  (jadwal " + m.window + ")",
    "",
    "  total kata kunci : " + fmtNum(st.total),
    "  belum dimulai    : " + fmtNum(b.pending || 0),
    "  menyusun kerangka: " + fmtNum(b.outline || 0),
    "  artikel dibuat   : " + fmtNum(b.draft || 0),
    "  siap terbit      : " + fmtNum(b.approved || 0),
    "  terbit           : " + fmtNum(b.published || 0),
    "  dibuang          : " + fmtNum(b.dropped || 0),
  ].join("\n");
}

/** Ringkasan health check worker SEO. */
function checkLines(state) {
  const checks = state.checks || {};
  const keys = Object.keys(checks);
  if (!keys.length) return "  (belum ada hasil pemeriksaan)";
  const c = { ok: 0, warn: 0, fail: 0, skip: 0 };
  const rows = [];
  for (const k of keys) {
    const it = checks[k] || {};
    c[it.status] = (c[it.status] || 0) + 1;
    rows.push(
      "  " +
        pad(CHECK_NAMES[k] || k, 22) +
        pad(statusEmoji(it.status), 11) +
        (it.detail || "")
    );
  }
  return (
    "  ringkasan: baik=" + c.ok + " perhatian=" + c.warn + " gagal=" + c.fail + " lewati=" + c.skip + "\n" +
    rows.join("\n")
  );
}

function alertLines(state) {
  const a = state.alerts || [];
  if (!a.length) return "  tidak ada peringatan";
  const lvl = { warn: "PERHATIAN", crit: "PENTING", info: "INFO" };
  return a
    .slice(0, 10)
    .map((x) => "  [" + (lvl[x.level] || "INFO") + "] " + x.message)
    .join("\n");
}

function gscLines(state) {
  const g = state.gsc || {};
  if (g.clicks == null && g.impressions == null) {
    return "  (Data Google sedang dikumpulkan — biasanya muncul 1–2 minggu setelah artikel tayang)";
  }
  const prev = g.prev || {};
  const delta = (cur, old) => {
    if (typeof cur !== "number" || typeof old !== "number" || old === 0) return "";
    const d = ((cur - old) / old) * 100;
    return "  (" + (d >= 0 ? "+" : "") + d.toFixed(1) + "% vs periode sebelumnya)";
  };
  return [
    "  klik       : " + fmtNum(g.clicks) + delta(g.clicks, prev.clicks),
    "  tayang     : " + fmtNum(g.impressions) + delta(g.impressions, prev.impressions),
    "  rasio klik : " + fmtPct(g.ctr),
    "  posisi     : " + (g.position != null ? Number(g.position).toFixed(1) : "—"),
  ].join("\n");
}

function historyLines(state) {
  const h = Array.isArray(state.history) ? state.history : [];
  if (h.length < 2) return "  (belum cukup data riwayat)";
  const last = h[h.length - 1];
  const week = h.find((r) => r.date <= last.date && r.date >= dayOffset(last.date, -7));
  if (!week || week === last) return "  " + last.date + " — klik " + fmtNum(last.clicks);
  const d = (a, b) => {
    if (typeof a !== "number" || typeof b !== "number") return "—";
    const x = a - b;
    return (x >= 0 ? "+" : "") + fmtNum(x);
  };
  return [
    "  " + last.date + " : klik " + fmtNum(last.clicks) + " · tayang " + fmtNum(last.impressions),
    "  vs 7 hari lalu : klik " + d(last.clicks, week.clicks) + " · tayang " + d(last.impressions, week.impressions),
  ].join("\n");
}

function dayOffset(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Susun laporan.
 * @param {"daily"|"weekly"} period
 * @param {{ bingCode?: number, indexnowCode?: number, extra?: string }} [opts]
 * @returns {{ subject: string, text: string, html: string }}
 */
export function buildReport(period, opts = {}) {
  const state = readState();
  let st = { byStatus: {} };
  let items = [];
  try {
    const q = readQueue();
    items = q.items || [];
    st = queueStats(q);
  } catch {
    /* queue belum ada — biarkan default */
  }

  const now = new Date();
  const tanggal =
    now.toLocaleDateString("id-ID", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const judul =
    period === "weekly"
      ? "Laporan Mingguan SEO — " + tanggal
      : "Laporan Harian SEO — " + tanggal;

  const sections = [];
  sections.push(["PROGRES ARTIKEL", articleLines(st, items)]);
  sections.push(["PEMERIKSAAN SITUS", checkLines(state)]);
  sections.push(["PERFORMA DI GOOGLE (28 hari)", gscLines(state)]);

  if (period === "weekly") {
    sections.push(["TREN 7 HARI", historyLines(state)]);
    sections.push([
      "PEMBERITAHUAN KE MESIN PENCARI",
      "  Peta situs        : " + (opts.bingCode === 0 ? "terkirim" : opts.bingCode == null ? "—" : "gagal") +
        "\n  Notifikasi artikel: " + (opts.indexnowCode === 0 ? "terkirim" : opts.indexnowCode == null ? "—" : "gagal"),
    ]);
  }

  // ---- tracking internal (data sisi kita) ----
  try {
    const t = buildTracking(state);
    const inv = t.inventory || {};
    const f = t.funnel || {};
    const l = t.links || {};
    sections.push([
      "DATA INTERNAL",
      [
        "  artikel terbit      : " + fmtNum(inv.published || 0),
        "  artikel menunggu    : " + fmtNum(inv.drafts || 0),
        "  kata kunci tersedia : " + fmtNum(f.keyword || 0),
        "  rata-rata kualitas  : " + fmtNum(inv.avgScore || 0) + " / 100",
        "  tautan antar artikel: " + fmtNum(l.total || 0),
        "  artikel tanpa tautan: " + fmtNum(l.orphans || 0),
      ].join("\n"),
    ]);
  } catch (err) {
    sections.push(["DATA INTERNAL", "  tidak tersedia"]);
  }

  sections.push(["PERINGATAN", alertLines(state)]);

  const text =
    "sbdental SEO\n" + judul + "\n" + "=".repeat(56) + "\n\n" +
    sections.map(([t, b]) => t + "\n" + "-".repeat(56) + "\n" + b + "\n").join("\n") +
    "\nDashboard: https://sbdental.beriklan.co.id\n";

  const html =
    '<div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'color:#0f172a;line-height:1.55;max-width:640px;margin:0 auto">' +
    '<div style="background:#4f46e5;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0">' +
    '<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.85">sbdental.co.id · SEO</div>' +
    '<div style="font-size:19px;font-weight:700;margin-top:4px">' + esc(judul) + "</div></div>" +
    '<div style="border:1px solid #e2e8f0;border-top:0;padding:20px 22px;border-radius:0 0 10px 10px;background:#fff">' +
    sections
      .map(
        ([t, b]) =>
          '<div style="margin-bottom:20px">' +
          '<div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;' +
          'color:#4f46e5;border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-bottom:8px">' +
          esc(t) +
          "</div>" +
          '<pre style="margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;' +
          "white-space:pre-wrap;color:#334155;background:#f8fafc;padding:12px;border-radius:6px\">" +
          esc(b) +
          "</pre></div>"
      )
      .join("") +
    '<div style="font-size:13px;margin-top:4px"><a href="https://sbdental.beriklan.co.id" ' +
    'style="color:#4f46e5;font-weight:600;text-decoration:none">Buka dashboard SEO →</a></div>' +
    "</div></div>";

  return {
    subject: (period === "weekly" ? "[sbdental SEO] " : "[sbdental SEO] ") + judul,
    text,
    html,
  };
}
