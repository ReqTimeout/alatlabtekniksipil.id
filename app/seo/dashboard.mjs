/**
 * seo/dashboard.mjs — generate HTML dashboard sbdental (MULTI-PAGE).
 *
 * Sumber data:
 *   - runner/lib/state.mjs  → state.json (hasil pipeline harian/mingguan)
 *   - seo/queue.mjs         → queue.json (keyword queue review-first)
 *   - /app/data/content/*.mdx (draft artikel hasil seo/generate.mjs)
 *
 * Route (dioverride runner/lib/http.mjs):
 *   /  /traffic  /konten  /keywords  /drafts  /health  /riwayat  /alerts
 *
 * Design system di-port dari @socio/ui (socio.my/repo/packages/ui):
 * tokens + primitives (glass, reveal stagger, card-lift, pop-in, focus-ring).
 * Branding: logo Beriklan. Charts: Chart.js (vendored /vendor/chart.umd.js).
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { icon } from "../runner/lib/icons.mjs";
import { CFG } from "../runner/lib/config.mjs";
import { readState, summarizeChecks } from "../runner/lib/state.mjs";
import { readQueue, queueStats, STATUSES } from "./queue.mjs";
import { buildTracking } from "./tracking.mjs";
import { tokenInfo } from "../runner/lib/gsc-oauth.mjs";
import {
  TONES, pageHeader, statCard, emptyState, statusBadge, ago, fmtCompact, segmented,
} from "../runner/lib/ui.mjs";
import { dayKey, hm, scheduleMeta, slotIso, nextSlot, SLOTS_PER_DAY, PUBLISH_START_HOUR, PUBLISH_END_HOUR } from "./schedule.mjs";

/* ---------------------------------------------------------------- helpers */

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmtInt = (v) => (Number.isFinite(v) ? Number(v).toLocaleString("id-ID") : "-");
const fmtPct = (v, d = 2) => (Number.isFinite(v) ? (v * 100).toFixed(d) + "%" : "-");
const fmtNum = (v, d = 1) => (Number.isFinite(v) ? Number(v).toFixed(d) : "-");

function delta(cur, prev, { invert = false, digits = 0 } = {}) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  const d = (cur - prev) / prev;
  const up = d > 0;
  const good = invert ? !up : up;
  const cls = Math.abs(d) < 0.001 ? "flat" : good ? "up" : "down";
  const arrow = Math.abs(d) < 0.001 ? "→" : up ? "▲" : "▼";
  return '<span class="delta ' + cls + '">' + arrow + " " + (d * 100).toFixed(digits) + "%</span>";
}

const CHECK_LABELS = {
  robots: "Akses Mesin Pencari",
  sitemap: "Peta Situs",
  llms: "Info untuk AI",
  indexnow: "Notifikasi ke Mesin Pencari",
  pages: "Halaman inti",
  gsc: "Data Google",
};

const VERDICT_LABELS = {
  PASS: "Terindeks",
  NEUTRAL: "Belum terindeks",
  PARTIAL: "Belum terindeks",
  FAIL: "Tidak terindeks",
};

const STATUS_LABELS = {
  pending: "Belum dimulai",
  outline: "Menyusun kerangka",
  draft: "Artikel dibuat",
  approved: "Siap terbit",
  published: "Terbit",
  dropped: "Dibuang",
};

/* -------------------------------------------------------------------- nav */

const NAV = [
  {
    group: "Ringkasan",
    items: [
      { id: "ringkasan", href: "/", label: "Ringkasan", ico: "home" },
      { id: "traffic", href: "/traffic", label: "Performa", ico: "chart" },
    ],
  },
  {
    group: "Produksi",
    items: [
      { id: "keywords", href: "/keywords", label: "Kata Kunci", ico: "search" },
      { id: "drafts", href: "/drafts", label: "Artikel", ico: "file" },
    ],
  },
  {
    group: "Konten & Situs",
    items: [
      { id: "konten", href: "/konten", label: "Konten", ico: "globe" },
      { id: "tracking", href: "/tracking", label: "Data Internal", ico: "activity" },
      { id: "indexasi", href: "/indexasi", label: "Indeks Google", ico: "globe" },
      { id: "health", href: "/health", label: "Kesehatan Situs", ico: "shield" },
      { id: "riwayat", href: "/riwayat", label: "Riwayat", ico: "clock" },
      { id: "alerts", href: "/alerts", label: "Peringatan", ico: "bell" },
    ],
  },
  {
    group: "Laporan",
    items: [
      { id: "laporan", href: "/laporan", label: "Laporan", ico: "receipt" },
    ],
  },
];

const ALL_NAV = NAV.flatMap((g) => g.items);

function navHtml(activeId) {
  return NAV.map(
    (g) =>
      '<div class="nav-group">' +
      '<p class="nav-group-title">' +
      esc(g.group) +
      "</p>" +
      '<ul class="nav-list">' +
      g.items
        .map(
          (it) =>
            '<li><a class="nav-item' +
            (it.id === activeId ? " active" : "") +
            '" href="' +
            it.href +
            '" aria-current="' +
            (it.id === activeId ? "page" : "") +
            '">' +
            '<span class="nav-ico">' +
            icon(it.ico, 18) +
            "</span>" +
            '<span class="nav-label">' +
            esc(it.label) +
            "</span>" +
            (it.badge ? '<span class="nav-badge">' + esc(it.badge) + "</span>" : "") +
            "</a></li>"
        )
        .join("") +
      "</ul></div>"
  ).join("");
}

function dockHtml(activeId) {
  const items = ALL_NAV.slice(0, 5);
  return items
    .map(
      (it) =>
        '<a class="dock-item' +
        (it.id === activeId ? " is-active" : "") +
        '" href="' +
        it.href +
        '">' +
        icon(it.ico, 19) +
        "<span>" +
        esc(it.label) +
        "</span></a>"
    )
    .join("");
}

/* ------------------------------------------------------------------ kpi */

function kpiCard({ label, ico, value, decimals = 0, prefix = "", suffix = "", deltaHtml = "", spark = [], color = "#4f46e5", variant = "", tip = "", href = "" }) {
  kpiCard.i = (kpiCard.i || 0) + 60;
  const inner =
    '' +
    (ico ? '<span class="kpi-mark" aria-hidden="true">' + icon(ico, 86) + "</span>" : "") +
    '<div class="kpi-top"><span class="kpi-label"' +
    (tip ? ' data-tip="' + esc(tip) + '" tabindex="0"' : "") +
    ">" +
    esc(label) +
    '</span><span class="kpi-ico">' +
    icon(ico, 19) +
    "</span></div>" +
    '<div class="kpi-value"' +
    (decimals ? ' data-decimals="' + decimals + '"' : "") +
    (prefix ? ' data-prefix="' + prefix + '"' : "") +
    (suffix ? ' data-suffix="' + suffix + '"' : "") +
    ' data-countup="' +
    (Number.isFinite(value) ? value : 0) +
    '">' +
    (Number.isFinite(value)
      ? prefix + (decimals ? fmtNum(value, decimals) : fmtInt(value)) + suffix
      : '<span style="color:var(--color-ink-400)">—</span>') +
    "</div>" +
    '<div class="kpi-foot">' +
    (deltaHtml || '<span style="color:var(--color-ink-400)">—</span>') +
    "</div>" +
    (spark.length > 1
      ? '<div class="kpi-spark" data-spark=\'' +
        JSON.stringify(spark) +
        "'\" data-color=\"" +
        color +
        "\"></div>"
      : "");
  const wrapCls =
    '<' + (href ? 'a class="kpi' : 'div class="kpi') +
    (variant ? " is-" + variant : "") +
    ' reveal" style="--d:' + kpiCard.i + 'ms"' +
    (href ? ' href="' + esc(href) + '"' : "") +
    ">";
  return wrapCls + inner + (href ? "</a>" : "</div>");
}

/* ---------------------------------------------------------------- shell */

/**
 * KPI non-numerik (countup butuh angka). Dipakai untuk "jadwal berikutnya"
 * yang isinya jam + judul artikel.
 */
function kpiNote({ label, ico, headline, sub, foot = "", color = "#4f46e5", variant = "", tip = "", href = "" }) {
  kpiCard.i = (kpiCard.i || 0) + 60;
  return (
    (href ? '<a class="kpi' : '<div class="kpi') +
    (variant ? " is-" + variant : "") +
    ' reveal" style="--d:' +
    kpiCard.i +
    'ms"' +
    (href ? ' href="' + esc(href) + '"' : "") +
    ">" +
    (ico ? '<span class="kpi-mark" aria-hidden="true">' + icon(ico, 86) + "</span>" : "") +
    '<div class="kpi-top"><span class="kpi-label"' +
    (tip ? ' data-tip="' + esc(tip) + '" tabindex="0"' : "") +
    ">" +
    esc(label) +
    '</span><span class="kpi-ico">' +
    icon(ico, 19) +
    "</span></div>" +
    '<div class="kpi-value" style="font-size:1.35rem;line-height:1.25">' +
    esc(headline) +
    "</div>" +
    (sub ? '<div class="kpi-foot" style="white-space:normal">' + esc(sub) + "</div>" : "") +
    '<div class="kpi-foot">' +
    (foot || '<span style="color:var(--color-ink-400)">—</span>') +
    "</div>" +
    (href ? "</a>" : "</div>")
  );
}

function shell({ active, title, subtitle, body, dataBlob, overallText, overall, updated, msg, nextAt }) {
  kpiCard.i = 0;
  // Versi aset utk cache-busting (berubah tiap state tersimpan/deploy)
  const ASSET_V = (() => {
    try {
      const t = updated ? new Date(updated).getTime() : 0;
      return (t ? t.toString(36) : "1") + "-" + (process.env.APP_VERSION || "0").slice(0, 7);
    } catch {
      return "1";
    }
  })();
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<title>${esc(title)} · Panel SEO Alat Lab Teknik Sipil</title>
<link rel="icon" href="/assets/brand.svg">
<link rel="stylesheet" href="/assets/dashboard.css?v=${ASSET_V}">
    <link rel="stylesheet" href="/assets/islands.css?v=${ASSET_V}">
<script>
  /* Dark mode: baca preferensi SEBELUM render supaya tidak ada flash putih.
     (Bug wa-assistant: localStorage ditulis tapi tidak pernah dibaca saat boot.) */
  (function () {
    try {
      var t = localStorage.getItem("sbd-theme");
      if (!t) t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      if (t === "dark") document.documentElement.classList.add("dark");
    } catch (e) {}
  })();
</script>
</head>
<body data-toast="${esc(msg || "")}" data-next="${esc(nextAt || "")}">
<div class="app">
  <aside class="sidebar" id="sidebar">
    <div class="sidebar-brand">
      <span class="brand-mark">${icon("activity", 20)}</span>
      <div class="sidebar-brand-text">
        <strong>beriklan<span>.seo</span></strong>
        <span>Alat Lab Teknik Sipil · panel SEO</span>
      </div>
    </div>

    <nav class="nav">${navHtml(active)}</nav>

    <div class="sidebar-foot">
      <div class="sidebar-status">
        <span class="status-dot ${overall} dot-pulse"></span>
        <span>${esc(overallText)}</span>
      </div>
      <div class="sidebar-status">
        ${icon("clock", 13)} <span>Diperbarui ${esc(updated)}</span>
      </div>
      <button class="nav-item" type="button" data-theme-toggle>
        <span class="nav-ico" data-theme-ico>${icon("moon", 18)}</span>
        <span class="nav-label" data-theme-label>Gelap</span>
      </button>
      <div class="user-chip">
        <span class="avatar">SB</span>
        <span class="user-chip-text">
          <strong>Alat Lab Teknik Sipil</strong>
          <span>Panel SEO Alat Lab Teknik Sipil</span>
        </span>
      </div>
      <form method="POST" action="/logout">
        <button class="nav-item" type="submit" style="width:100%;border:0;background:transparent">
          <span class="nav-ico">${icon("logout", 18)}</span>
          <span class="nav-label">Keluar</span>
        </button>
      </form>
    </div>
  </aside>

  <div class="main">
    <header class="topbar">
      <div class="topbar-crumb">
        <span class="crumb-root">Alat Lab Teknik Sipil</span>
        <span class="crumb-sep">${icon("chevron_right", 14)}</span>
        <span class="crumb-cur">${esc(title)}</span>
      </div>
      <div class="topbar-meta">
        <span class="topbar-count" data-countdown title="Artikel berikutnya terbit otomatis">${icon("clock", 14)} <b>—</b></span>
        <span class="topbar-clock"><span class="live-dot-i"></span><span data-clock>--:--:--</span> WIB</span>
        <button class="icon-btn plain" type="button" data-refresh title="Muat ulang data" aria-label="Muat ulang data">${icon("refresh", 17)}</button>
      </div>
    </header>
    <header class="mobile-bar">
      <button class="icon-btn menu-btn" type="button" data-menu aria-label="Buka menu" aria-expanded="false">${icon("menu", 18)}</button>
      <div class="mobile-bar-title">${esc(title)}</div>
      <button class="icon-btn plain" type="button" data-refresh title="Muat ulang" aria-label="Muat ulang">${icon("refresh", 17)}</button>
    </header>

    <main class="content vt-in">
${body}

      <footer class="footer-note">
        Panel performa SEO Alat Lab Teknik Sipil · data diperbarui otomatis setiap jam · ${esc(CFG.siteHost)}
      </footer>
    </main>
  </div>
</div>

<div class="sidebar-scrim" data-menu-scrim></div>

<nav class="dock glass">
  ${dockHtml(active)}
</nav>

<div class="toast-host"></div>

<script id="sb-data" type="application/json">${dataBlob}</script>
<script src="/vendor/chart.umd.js"></script>
<script src="/assets/dashboard.js?v=${ASSET_V}"></script>
    <script src="/assets/islands.js?v=${ASSET_V}" defer></script>
</body>
</html>
`;
}

/* ------------------------------------------------------- state passthrough */

function stateMeta(state) {
  const summary = summarizeChecks(state.checks || {});
  const overall = summary.fail > 0 ? "crit" : summary.warn > 0 ? "warn" : "ok";
  const overallText =
    summary.fail > 0
      ? summary.fail + " pemeriksaan gagal"
      : summary.warn > 0
        ? summary.warn + " perlu perhatian"
        : "Semua pemeriksaan baik";
  const updated = state.updatedAt
    ? new Date(state.updatedAt).toLocaleString("id-ID", { timeZone: CFG.tz })
    : "-";
  return { summary, overall, overallText, updated };
}

function dataBlob(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

function empty(text) {
  return '<div class="empty">' + text + "</div>";
}

function card({ title, sub, right = "", body, padded = true, delay = 100, cls = "", attrs = "" }) {
  const head =
    title || sub || right
      ? '<div class="card-head"><div><div class="card-title">' +
        title +
        '</div><div class="card-sub">' +
        (sub || "") +
        "</div></div>" +
        right +
        "</div>"
      : "";
  return (
    '<div class="card reveal ' +
    cls +
    '" ' + attrs + ' style="--d:' +
    delay +
    'ms">' +
    head +
    '<div class="card-body' + (padded ? "" : " tight") + '">' +
    body +
    "</div></div>"
  );
}

/* Kartu chart "menunggu data": area chart dekoratif + pill, bukan kotak kosong */
function awaitArt(cls, text) {
  return (
    '<div class="await ' + cls + '">' +
    '<svg class="await-art" viewBox="0 0 320 90" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><linearGradient id="ag-' + cls + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="currentColor" stop-opacity=".18"/>' +
    '<stop offset="1" stop-color="currentColor" stop-opacity="0"/>' +
    '</linearGradient></defs>' +
    '<path d="M0 78 C 50 76, 90 72, 130 64 C 170 56, 210 44, 250 36 C 280 30, 300 26, 320 22 L320 90 L0 90 Z" fill="url(#ag-' + cls + ')"/>' +
    '<path class="await-line" d="M0 78 C 50 76, 90 72, 130 64 C 170 56, 210 44, 250 36 C 280 30, 300 26, 320 22" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
    '</svg>' +
    '<div class="await-tag"><span class="pill neutral">Menunggu data</span><span>' + text + '</span></div>' +
    '</div>'
  );
}

/* ============================================================ PAGE: RINGKASAN */

/** State "mengumpulkan data" yang elegan (radar berdenyut), bukan chart rusak. */
function collectState(title, desc, ico = "radio") {
  return (
    '<div class="collect">' +
    '<div class="collect-radar" aria-hidden="true"><span class="ring"></span><span class="ring"></span><span class="ring"></span>' +
    '<span class="core">' + icon(ico, 20) + "</span></div>" +
    '<div class="collect-title">' + esc(title) + "</div>" +
    '<div class="collect-desc">' + desc + "</div>" +
    "</div>"
  );
}

/** Tile health check ringkas (ikon + nama + detail). */
function healthTiles(checks) {
  const entries = Object.entries(checks);
  if (!entries.length) return empty("Belum ada pemeriksaan dijalankan.");
  const icoFor = { ok: "check", warn: "alert", fail: "x", crit: "x" };
  return (
    '<div class="check-grid">' +
    entries
      .map(([key, c]) => {
        const tone = c.status === "ok" ? "ok" : c.status === "warn" ? "warn" : "fail";
        return (
          '<div class="check-tile ' + tone + '"><span class="ct-ico">' + icon(icoFor[c.status] || "info", 17) + "</span>" +
          '<div style="min-width:0"><div class="ct-name">' + esc(CHECK_LABELS[key] || key) + "</div>" +
          '<div class="ct-detail" title="' + esc(c.detail || "") + '">' + esc(c.detail || c.status) + "</div></div></div>"
        );
      })
      .join("") +
    "</div>"
  );
}

/** Donut pipeline + legend klikable. */
function donutPipeline(stats) {
  const order = ["pending", "outline", "draft", "approved", "published", "dropped"];
  const colors = {
    pending: "var(--ink-300)", outline: "var(--mango-400)", draft: "var(--accent-500)",
    approved: "var(--primary-400)", published: "var(--success)", dropped: "var(--danger)",
  };
  const total = order.reduce((a, s) => a + (stats.byStatus[s] || 0), 0);
  const legend = order
    .map((s) => {
      const n = stats.byStatus[s] || 0;
      const pct = total ? Math.round((n / total) * 100) : 0;
      return (
        '<a class="donut-leg" href="/keywords?f=' + s + '"><span class="dot" style="background:' + colors[s] + '"></span>' +
        '<span class="lg-label">' + esc(STATUS_LABELS[s] || s) + "</span>" +
        '<span class="lg-n">' + fmtInt(n) + '</span><span class="lg-pct">' + pct + "%</span></a>"
      );
    })
    .join("");
  return (
    '<div class="donut-wrap"><div class="donut-box"><canvas id="chart-pipeline"></canvas>' +
    '<div class="donut-center"><b>' + fmtInt(total) + "</b><span>kata kunci</span></div></div>" +
    '<div class="donut-legend">' + legend + "</div></div>"
  );
}

/** Timeline jadwal hari ini (rail jam + node + artikel, klik → preview). */
function schedTimeline(items, today, sched, nextAt) {
  const rows = [];
  for (let s = 0; s < SLOTS_PER_DAY; s++) {
    const iso = slotIso(today, s);
    const item = items.find((x) => x.publishAt === iso);
    const jam = String(PUBLISH_START_HOUR + s).padStart(2, "0") + ":00";
    const isNext = nextAt === iso;
    const isNow = sched.currentHour === PUBLISH_START_HOUR + s && sched.inWindow;
    const isPub = item && item.status === "published";
    const cls = "sched-row" + (isPub ? " is-published" : "") + (isNext ? " is-next" : "") + (isNow ? " is-now" : "");
    let kwHtml, badge;
    if (item) {
      const st = item.status;
      const tone = st === "published" ? "ok" : st === "approved" ? "primary" : st === "draft" ? "info" : "neutral";
      kwHtml = '<a class="sched-kw" href="/drafts?d=' + encodeURIComponent(item.slug || "") + '" title="Klik untuk pratinjau">' + esc(item.keyword) + "</a>";
      badge = '<span class="pill ' + tone + '">' + esc(STATUS_LABELS[st] || st) + "</span>";
    } else {
      kwHtml = '<span class="sched-kw is-empty">jadwal kosong</span>';
      badge = '<span class="pill neutral">—</span>';
    }
    rows.push(
      '<div class="' + cls + '">' +
        '<span class="sched-hour">' + jam + "</span>" +
        '<span class="sched-rail"><span class="sched-node"></span></span>' +
        kwHtml +
        '<span class="sched-tags">' + badge + "</span>" +
      "</div>"
    );
  }
  return '<div class="sched">' + rows.join("") + "</div>";
}

function pageRingkasan(state, meta) {
  const gsc = state.gsc || {};
  const history = Array.isArray(state.history) ? state.history : [];
  const checks = state.checks || {};
  const hasTraffic = Number.isFinite(gsc.clicks);

  const q = readQueue();
  const items = q.items || [];
  const stats = queueStats(q);
  const today = dayKey();
  const sched = scheduleMeta(items);

  const createdToday = items.filter((i) => i.generatedAt && dayKey(new Date(i.generatedAt)) === today).length;
  const publishedToday = items.filter((i) => i.publishedAt && dayKey(new Date(i.publishedAt)) === today).length;
  const ready = (stats.draft || 0) + (stats.approved || 0);
  const projected = !sched.nextAt && ready > 0 ? nextSlot() : null;
  const nextAt = sched.nextAt || projected;

  /* Sparkline nyata: jumlah publish per hari (14 hari) dari queue. */
  const pubSeries = (() => {
    const days = [];
    for (let d = 13; d >= 0; d--) {
      const key = dayKey(new Date(Date.now() - d * 86400000));
      days.push(items.filter((i) => i.publishedAt && dayKey(new Date(i.publishedAt)) === key).length);
    }
    return days;
  })();
  const genSeries = (() => {
    const days = [];
    for (let d = 13; d >= 0; d--) {
      const key = dayKey(new Date(Date.now() - d * 86400000));
      days.push(items.filter((i) => i.generatedAt && dayKey(new Date(i.generatedAt)) === key).length);
    }
    return days;
  })();

  /* ---- HERO mission-control ---- */
  const hero =
    '<section class="hero">' +
    '<div class="hero-grid"><div class="hero-left">' +
    '<span class="hero-eyebrow"><span class="hdot"></span> Mesin SEO aktif · ' + esc(meta.overallText) + "</span>" +
    '<h1 class="hero-title">Alat Lab Teknik Sipil tumbuh di Google, otomatis.</h1>' +
    '<p class="hero-sub">Sistem menulis, menjadwalkan, dan menerbitkan artikel setiap jam kerja — lalu melaporkan hasilnya ke Anda.</p>' +
    '<div class="hero-stats">' +
    '<div class="hero-stat"><b>' + fmtInt(stats.byStatus.published || 0) + "</b><span>artikel terbit</span></div>" +
    '<div class="hero-stat"><b>' + fmtInt(ready) + "</b><span>siap terbit</span></div>" +
    '<div class="hero-stat"><b>' + fmtInt(stats.total) + "</b><span>kata kunci dipantau</span></div>" +
    '<div class="hero-stat"><b>' + fmtInt(stats.runwayDays ?? 0) + "</b><span>cadangan hari</span></div>" +
    "</div></div>" +
    '<div class="hero-right">' +
    '<div class="hero-count"><span class="hc-label">Terbit berikutnya</span>' +
    '<span class="hc-time" data-hero-count>' + (nextAt ? hm(new Date(nextAt)) + " WIB" : "—") + "</span>" +
    '<span class="hc-sub">' + esc(sched.nextKeyword || (projected ? "jadwal kosong — tulis artikel dulu" : "antrian kosong")) + "</span></div>" +
    '<a class="hero-cta" href="/keywords">' + icon("sparkles", 16) + " Lihat rencana kata kunci</a>" +
    "</div></div></section>";

  /* ---- KPI row ---- */
  const pipelineKpis =
    kpiCard({ label: "Dibuat hari ini", href: "/drafts", tip: "Artikel baru yang dibuat otomatis oleh sistem hari ini.", ico: "file", value: createdToday, color: "#0d9488", spark: genSeries, deltaHtml: `<span>kuota ${SLOTS_PER_DAY}/hari</span>` }) +
    kpiCard({ label: "Terbit hari ini", href: "/konten", tip: "Artikel yang tayang di alatlabtekniksipil.id hari ini.", ico: "send", value: publishedToday, color: "#06b6d4", variant: "accent", spark: pubSeries, deltaHtml: `<span>dari ${sched.todayTotal} terjadwal</span>` }) +
    kpiCard({ label: "Siap terbit", href: "/drafts?f=approved", tip: "Artikel yang sudah disetujui dan menunggu jadwal tayang.", ico: "check", value: ready, color: "#f59e0b", variant: "warn", deltaHtml: `<span>${stats.pending} menunggu · ${stats.published} tayang</span>` }) +
    kpiNote({ label: "Jadwal berikutnya", tip: "Artikel berikutnya yang akan terbit otomatis di jam ini.", ico: "clock", headline: nextAt ? hm(new Date(nextAt)) + " WIB" : "—", sub: sched.nextKeyword || (projected ? "jadwal kosong — tulis artikel dulu" : "antrian kosong"), foot: `<span>${projected && !sched.nextAt ? "diproyeksikan · " : ""}${sched.window}</span>`, variant: sched.inWindow ? "accent" : "" });

  const hasTrafficData = history.length > 1 && history.some((h) => (h.clicks || 0) + (h.impressions || 0) > 0);
  const hasPosData = history.length > 1 && history.some((h) => (h.position || 0) > 0 && (h.impressions || 0) > 0);

  /* ---- GSC panel ---- */
  const gscBody =
    `<div class="mini-stats">` +
    [
      ["Klik", hasTraffic ? fmtInt(gsc.clicks) : "—", "Berapa kali orang mengeklik artikel Anda dari hasil pencarian Google."],
      ["Tayangan", hasTraffic ? fmtInt(gsc.impressions) : "—", "Berapa kali artikel Anda muncul di hasil pencarian Google."],
      ["Rasio Klik", hasTraffic ? fmtPct(gsc.ctr) : "—", "Persentase orang yang mengklik dari yang melihat artikel muncul."],
      ["Posisi", hasTraffic ? fmtNum(gsc.position, 1) : "—", "Rata-rata urutan artikel di hasil Google — 1 berarti paling atas."],
    ]
      .map(([k, v, tip]) => `<div class="mini-stat"><span${tip ? ` data-tip="${tip}" tabindex="0"` : ""}>${k}</span><b>${v}</b></div>`)
      .join("") +
    `</div>` +
    (hasTraffic && gsc.clicks === 0 && gsc.impressions === 0
      ? collectState("Google sedang mengenali situs Anda", "Peta situs sudah aktif. Tayangan pertama biasanya muncul dalam 1–2 minggu — panel ini terisi otomatis.", "globe")
      : `<div style="color:var(--ink-400);font-size:.8rem">Periode ${esc((gsc.period && gsc.period.start) || "—")} → ${esc((gsc.period && gsc.period.end) || "—")}</div>`);

  return (
    hero +
    `
      <section class="kpi-grid">${pipelineKpis}</section>

      <div class="charts-grid two" style="margin-top:16px">
        ${card({
          title: "Jadwal Terbit Hari Ini",
          sub: `${esc(sched.window)} · 1 artikel per jam · klik judul untuk pratinjau`,
          delay: 100,
          right: `<a class="pill link" href="/drafts">lihat artikel</a>`,
          body: schedTimeline(items, today, sched, nextAt),
        })}
        ${card({
          title: "Alur Produksi Konten",
          sub: "Kata kunci → ditulis → dijadwalkan → terbit",
          delay: 160,
          right: `<a class="pill link" href="/keywords">lihat kata kunci</a>`,
          body: donutPipeline(stats),
        })}
      </div>

      <div class="charts-grid two" style="margin-top:16px">
        ${card({
          title: "Tren 30 hari",
          sub: "Klik &amp; tayangan harian · data Google",
          delay: 240,
          right: `<span class="pill ${hasTrafficData ? "ok" : "neutral"}">${hasTrafficData ? history.length + " hari" : "mengumpulkan"}</span>`,
          body: hasTrafficData
            ? '<div class="chart-box"><canvas id="chart-traffic"></canvas></div>'
            : collectState("Menunggu tayangan pertama", "Grafik klik & tayangan terisi otomatis begitu Google menayangkan artikel Anda (biasanya 1–2 minggu).", "trending_up"),
        })}
        ${card({
          title: "Posisi rata-rata",
          sub: "Semakin kecil semakin baik",
          delay: 300,
          body: hasPosData
            ? '<div class="chart-box"><canvas id="chart-position"></canvas></div>'
            : collectState("Posisi belum tercatat", "Posisi muncul setelah artikel tayang di hasil pencarian Google. Semakin kecil angkanya, semakin atas.", "chart"),
        })}
      </div>

      <div class="charts-grid two" style="margin-top:16px">
        ${card({
          title: "Data Google",
          sub: "28 hari · panel sekunder (situs masih baru)",
          delay: 180,
          right: `<a class="pill link" href="/traffic">detail</a>`,
          body: gscBody,
        })}
        ${card({
          title: "Kesehatan Situs",
          sub: "Diperiksa langsung ke situs Anda setiap hari",
          delay: 220,
          right: `<a class="pill link" href="/health">detail</a>`,
          body: healthTiles(checks),
        })}
      </div>`);
}

function pipelineStrip(stats) {
  // Bar progress (pola @wa/ui) + label + count, masing-masing bisa diklik ke filter.
  const order = ["pending", "outline", "draft", "approved", "published", "dropped"];
  const total = Math.max(1, ...order.map((s) => stats.byStatus[s] || 0));
  return (
    '<div class="pipeline">' +
    order
      .map(
        (s) =>
          '<a class="pipeline-row" data-tone="' +
          esc(s) +
          '" href="/keywords?f=' +
          s +
          '">' +
          '<div class="pipeline-label">' +
          esc(STATUS_LABELS[s] || s) +
          "</div>" +
          '<div class="pipeline-bar"><span style="width:' +
          Math.round(((stats.byStatus[s] || 0) / total) * 100) +
          '%"></span></div>' +
          '<div class="pipeline-count">' +
          fmtInt(stats.byStatus[s] || 0) +
          "</div>" +
          "</a>"
      )
      .join("") +
    "</div>"
  );
}

/* ============================================================ PAGE: TRAFFIC */

function pageTraffic(state) {
  const gsc = state.gsc || {};
  const history = Array.isArray(state.history) ? state.history : [];
  const info = tokenInfo();
  const hasTrafficData = history.length > 1 && history.some((h) => (h.clicks || 0) + (h.impressions || 0) > 0);
  const hasPosData = history.length > 1 && history.some((h) => (h.position || 0) > 0 && (h.impressions || 0) > 0);
  const connected = info.connected || Number.isFinite(gsc.clicks);
  const collectMsg = connected
    ? "Google terhubung. Data tayangan pertama biasanya muncul 1–2 minggu setelah artikel tayang — panel ini terisi otomatis."
    : "Hubungkan Google untuk melihat klik, tayangan, dan posisi artikel Anda di Google.";

  const rank = (i) => '<span class="rank' + (i < 3 ? " top" : "") + '">' + (i + 1) + "</span>";
  const cells = (r) =>
    '<td class="num">' + fmtInt(r.clicks) + '</td><td class="num">' + fmtInt(r.impressions) + '</td><td class="num">' + fmtPct(r.ctr) + '</td><td class="num">' + fmtNum(r.position) + "</td>";

  const queryRows = (gsc.topQueries || [])
    .map((q, i) => "<tr><td>" + rank(i) + '</td><td class="q">' + esc(q.query) + "</td>" + cells(q) + "</tr>")
    .join("");
  const pageRows = (gsc.topPages || [])
    .map((p, i) => "<tr><td>" + rank(i) + '</td><td class="q">' + esc(p.page) + "</td>" + cells(p) + "</tr>")
    .join("");

  const emptyCollect = collectState("Belum ada tayangan tercatat", collectMsg, "search");

  return (
    pageHeader({
      title: "Performa",
      subtitle: "Klik, tayangan, rasio klik, dan posisi dari data Google (28 hari).",
      status: connected ? (info.email || "Terhubung") : "28 hari",
      statusTone: connected ? "ok" : "info",
      actions: connected ? "" : '<a class="btn primary" href="/api/gsc/connect">' + icon("link", 16) + " Hubungkan Google</a>",
    }) +
    `
      <div class="charts-grid two">
        ${card({
          title: "Kata Kunci Teratas",
          sub: "28 hari · urutan tayangan",
          delay: 120,
          body: queryRows
            ? '<div class="table-wrap"><table class="data" data-sortable><thead><tr><th></th><th data-sort>Kata kunci</th><th class="num" data-sort>Klik</th><th class="num" data-sort>Tayangan</th><th class="num" data-sort>Rasio Klik</th><th class="num" data-sort>Posisi</th></tr></thead><tbody>' + queryRows + "</tbody></table></div>"
            : emptyCollect,
        })}
        ${card({
          title: "Sebaran Pencarian",
          sub: "8 kata kunci teratas",
          delay: 180,
          body: (gsc.topQueries || []).length
            ? '<div class="chart-box"><canvas id="chart-queries"></canvas></div>'
            : collectState("Menunggu pencarian pertama", "Kata yang benar-benar diketik orang akan muncul di sini setelah artikel tayang.", "search"),
        })}
      </div>

      <div style="margin-top:16px">
        ${card({
          title: "Halaman Teratas",
          sub: "28 hari · urutan tayangan",
          delay: 240,
          body: pageRows
            ? '<div class="table-wrap"><table class="data" data-sortable><thead><tr><th></th><th data-sort>Halaman</th><th class="num" data-sort>Klik</th><th class="num" data-sort>Tayangan</th><th class="num" data-sort>Rasio Klik</th><th class="num" data-sort>Posisi</th></tr></thead><tbody>' + pageRows + "</tbody></table></div>"
            : collectState("Belum ada halaman terukur", "Artikel yang mendapat tayangan di Google akan terdaftar di sini, diurutkan dari yang paling banyak dilihat.", "globe"),
        })}
      </div>

      <div style="margin-top:16px">
        ${card({
          title: "Tren posisi harian",
          sub: history.length + " hari terakhir",
          delay: 300,
          body: hasPosData
            ? '<div class="chart-box"><canvas id="chart-position"></canvas></div>'
            : collectState("Posisi belum tercatat", "Posisi muncul setelah artikel tayang di hasil pencarian Google. Semakin kecil, semakin atas.", "chart"),
        })}
      </div>`);
}

/* ============================================================ PAGE: KONTEN */

function pageKonten(state) {
  const checks = state.checks || {};
  const copyBtn = (href, label, ico) =>
    '<button class="copy-row" data-copy="' +
    esc(href) +
    '"><span>' +
    icon(ico, 16) +
    " " +
    esc(label) +
    "</span>" +
    icon("copy", 15) +
    "</button>";

  return (
    pageHeader({ title: "Konten & Indeks Google", subtitle: "Status indeks Google, peta situs, dan info yang dikirim ke mesin pencari.", status: "Peta Situs", statusTone: "info" }) +
    `
      <div class="charts-grid two">
        ${card({
          title: "Cakupan Indeks",
          sub: "Peta situs &amp; halaman inti",
          delay: 100,
          body:
            '<div class="copy-list">' +
            copyBtn("https://" + CFG.siteHost + "/sitemap.xml", "Peta Situs", "newspaper") +
            copyBtn("https://" + CFG.siteHost + "/llms.txt", "Info untuk AI", "sparkles") +
            copyBtn("https://" + CFG.siteHost + "/robots.txt", "Akses Mesin Pencari", "shield") +
            copyBtn("https://" + CFG.siteHost + "/", CFG.siteHost, "globe") +
            "</div>",
        })}
        ${card({
          title: "Distribusi status",
          sub: "Hasil pemeriksaan situs",
          delay: 160,
          body: '<div class="chart-box" style="height:210px"><canvas id="chart-checks"></canvas></div>',
        })}
      </div>

      <div style="margin-top:.75rem">
        ${card({
          title: "Halaman &amp; aset",
          sub: "Status pemeriksaan harian",
          delay: 220,
          body: Object.keys(checks).length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Pemeriksaan</th><th>Status</th><th>Detail</th></tr></thead><tbody>' +
              Object.entries(checks)
                .map(
                  ([k, c]) =>
                    "<tr><td>" +
                    esc(CHECK_LABELS[k] || k) +
                    '</td><td><span class="pill ' +
                    esc(c.status) +
                    '">' +
                    esc(c.status) +
                    '</span></td><td class="q">' +
                    esc(c.detail || "") +
                    "</td></tr>"
                )
                .join("") +
              "</tbody></table></div>"
            : empty("Belum ada pemeriksaan dijalankan."),
        })}
      </div>`);
}

/* ============================================================ PAGE: HEALTH */

function pageHealth(state, meta) {
  const checks = state.checks || {};
  const summary = meta.summary;
  const rows = Object.entries(checks)
    .map(
      ([key, c]) =>
        '<div class="check-row"><span class="pill ' +
        esc(c.status) +
        '">' +
        esc(c.status) +
        "</span><div><div class=\"check-name\">" +
        esc(CHECK_LABELS[key] || key) +
        '</div><div class="check-detail">' +
        esc(c.detail || "") +
        "</div></div></div>"
    )
    .join("");

  return (
    pageHeader({ title: "Kesehatan Situs", subtitle: "Pemeriksaan langsung ke situs Anda — dijalankan setiap hari.", status: meta.overallText, statusTone: meta.overall === "ok" ? "ok" : meta.overall === "warn" ? "warn" : "crit" }) +
    `
      ${card({
        title: "Kesehatan Situs",
        sub: "Diperiksa langsung ke situs Anda setiap hari",
        delay: 80,
        right: `<span class="pill ${summary.fail ? "fail" : summary.warn ? "warn" : "ok"}">${esc(meta.overallText)}</span>`,
        body: rows || empty("Belum ada pemeriksaan dijalankan."),
      })}`);
}

/* ============================================================ PAGE: RIWAYAT */

function pageRiwayat(state) {
  const history = Array.isArray(state.history) ? state.history : [];
  const rows = history
    .slice()
    .reverse()
    .map(
      (h) =>
        "<tr><td>" +
        esc(h.date) +
        '</td><td class="num">' +
        fmtInt(h.clicks) +
        '</td><td class="num">' +
        fmtInt(h.impressions) +
        '</td><td class="num">' +
        fmtPct(h.ctr) +
        '</td><td class="num">' +
        fmtNum(h.position) +
        '</td><td class="num">' +
        (h.checksOk || 0) +
        " / " +
        (h.checksWarn || 0) +
        " / " +
        (h.checksFail || 0) +
        "</td></tr>"
    )
    .join("");

  return (
    pageHeader({ title: "Riwayat", subtitle: "Rekam jejak 30 hari terakhir.", status: (state.history || []).length + " hari", statusTone: "info" }) +
    `
      ${card({
        title: "Riwayat harian",
        sub: "Catatan per hari · 30 hari terakhir",
        delay: 80,
        body: rows
          ? '<div class="table-wrap"><table class="data"><thead><tr><th>Tanggal</th><th class="num">Klik</th><th class="num">Tayangan</th><th class="num">Rasio Klik</th><th class="num">Posisi</th><th class="num">Baik/Perhatian/Gagal</th></tr></thead><tbody>' +
            rows +
            "</tbody></table></div>"
          : empty("Riwayat kosong — data akan terisi otomatis setiap hari (06:00 WIB)."),
      })}`);
}

/* ============================================================= PAGE: ALERTS */

function pageAlerts(state) {
  const alerts = Array.isArray(state.alerts) ? state.alerts : [];
  const body = alerts.length
    ? alerts
        .map(
          (a) =>
            '<div class="alert ' +
            esc(a.level) +
            '"><span class="alert-dot"></span><div><div class="alert-msg">' +
            esc(a.message) +
            '</div><div class="alert-at">' +
            esc(a.at) +
            "</div></div></div>"
        )
        .join("")
    : empty("Tidak ada peringatan aktif. Semua pemeriksaan dalam status baik.");

  return (
    pageHeader({ title: "Peringatan", subtitle: "Peringatan otomatis dari pemeriksaan situs dan perubahan data yang tidak wajar.", status: (state.alerts || []).length + " peringatan", statusTone: (state.alerts || []).length ? "warn" : "ok" }) +
    `
      ${card({
        title: "Peringatan",
        sub: "Peringatan otomatis dari proses harian",
        delay: 80,
        right: `<span class="pill ${alerts.length ? "warn" : "ok"}">${alerts.length} aktif</span>`,
        body,
      })}`);
}

/* ========================================================== PAGE: KEYWORDS */

const PILLARS = [
  "umum", "estetika", "behel", "anak", "akar",
  "scaling", "protesis", "darurat", "harga", "cabang",
];

function statusPill(s) {
  const tone = {
    pending: "neutral",
    outline: "warn",
    draft: "info",
    approved: "accent",
    published: "ok",
    dropped: "fail",
  };
  return '<span class="pill ' + (tone[s] || "neutral") + '">' + esc(STATUS_LABELS[s] || s) + "</span>";
}

function rowActions(item) {
  const kw = esc(item.keyword);
  const btn = (action, label, ico, cls) =>
    '<form method="POST" action="/api/' +
    action +
    '" class="inline"><input type="hidden" name="keyword" value="' +
    kw +
    '"><button class="btn-mini ' +
    (cls || "") +
    '" type="submit" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label + ": " + item.keyword) +
    '">' +
    icon(ico, 13) +
    "</button></form>";

  if (item.status === "pending" || item.status === "outline")
    return btn("generate-one", "Tulis artikel", "sparkles", "go");
  if (item.status === "draft") return btn("status", "Setujui untuk terbit", "check", "go") + btn("status-drop", "Buang", "trash", "bad");
  if (item.status === "approved") return btn("publish", "Terbitkan", "send", "go") + btn("status-drop", "Kembalikan ke rancangan", "x", "bad");
  if (item.status === "published") return btn("republish", "Terbitkan ulang", "refresh", "");
  return btn("status-restore", "Pulihkan", "refresh", "");
}

/** Jadwal terbit ISO → "14 Nov · 12.00" (WIB). */
function fmtJadwal(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const tgl = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(d);
  const jam = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return tgl + " · " + jam;
}

/** Aksi per baris draft: workflow (setujui/terbitkan/ulang) + regenerate + buang/kembalikan. */
function draftActions(i) {
  const kw = esc(i.keyword);
  const btn = (action, label, ico, cls, extra) =>
    '<form method="POST" action="/api/' + action + '" class="inline">' +
    '<input type="hidden" name="keyword" value="' + kw + '">' + (extra || "") +
    '<button class="btn-mini ' + (cls || "") + '" type="submit" title="' + esc(label) +
    '" aria-label="' + esc(label + ": " + i.keyword) + '">' + icon(ico, 14) + "</button></form>";
  let out = "";
  if (i.status === "draft")
    out += btn("status", "Setujui untuk terbit", "check", "go", '<input type="hidden" name="status" value="approved">');
  else if (i.status === "approved") out += btn("publish", "Terbitkan sekarang", "send", "go");
  else if (i.status === "published") out += btn("republish", "Terbitkan ulang", "refresh", "");
  out += btn("generate-one", "Tulis ulang artikel", "edit", "");
  if (i.status === "draft") out += btn("status-drop", "Buang artikel", "trash", "bad");
  else if (i.status === "approved") out += btn("status-drop", "Kembalikan ke rancangan", "x", "bad");
  return out;
}

/* --- META pengelompokan keyword (bahasa klien, bukan jargon SEO) --- */

const INTENT_META = [
  { id: "lokal", name: "Cari klinik terdekat", ico: "pin", value: "gold",
    why: "Orang mencari klinik gigi di dekat mereka — biasanya siap datang hari itu juga." },
  { id: "harga", name: "Tanya harga & biaya", ico: "wallet", value: "gold",
    why: "Orang membandingkan biaya sebelum memutuskan — sinyal kuat akan jadi pasien." },
  { id: "bisnis", name: "Pilih klinik & rekomendasi", ico: "star", value: "silver",
    why: "Orang mencari klinik terbaik atau rekomendasi dokter — tahap memilih." },
  { id: "gejala", name: "Keluhan & nyeri", ico: "activity", value: "silver",
    why: "Orang mencari penyebab sakit gigi atau keluhan tertentu." },
  { id: "mitos", name: "Mitos & keamanan", ico: "shield", value: "silver",
    why: "Pertanyaan seperti \u201capakah aman?\u201d — jawaban jujur membangun kepercayaan." },
  { id: "untuk-siapa", name: "Khusus anak & keluarga", ico: "users", value: "silver",
    why: "Orang mencari dokter gigi untuk anak atau kondisi khusus." },
  { id: "pasca", name: "Perawatan pasca-prosedur", ico: "heart", value: "silver",
    why: "Panduan setelah prosedur — misal perawatan setelah cabut gigi. Pembaca: pasien kami." },
  { id: "howto", name: "Cara merawat gigi", ico: "list", value: "bronze",
    why: "Tips perawatan sehari-hari — membangun kepercayaan jangka panjang." },
  { id: "bandingan", name: "Membandingkan pilihan", ico: "grid", value: "bronze",
    why: "Perbedaan jenis perawatan, misal veneer vs bleaching." },
  { id: "frekuensi", name: "Berapa sering", ico: "refresh", value: "bronze",
    why: "Pertanyaan frekuensi, misal \u201cscaling tiap berapa bulan\u201d." },
  { id: "definisi", name: "Apa itu ...", ico: "book", value: "bronze",
    why: "Orang baru mengenal istilah perawatan — tahap paling awal." },
];

const PILLAR_META = [
  { id: "cabang", name: "Klinik per lokasi", ico: "pin", value: "gold",
    why: "Halaman untuk tiap kota/kelurahan — orang mencari klinik di wilayah mereka." },
  { id: "harga", name: "Biaya & harga", ico: "wallet", value: "gold",
    why: "Kata \u201charta\u201d paling sering diketik sebelum orang datang ke klinik." },
  { id: "umum", name: "Perawatan umum", ico: "heart", value: "silver",
    why: "Tambal gigi, gigi sensitif, dan perawatan dasar." },
  { id: "behel", name: "Behel & ortodonti", ico: "sliders", value: "silver",
    why: "Pasang behel, jenis behel, retainer." },
  { id: "scaling", name: "Scaling & karang gigi", ico: "sparkles", value: "silver",
    why: "Pembersihan karang gigi dan tandanya." },
  { id: "anak", name: "Dokter gigi anak", ico: "users", value: "silver",
    why: "Perawatan gigi untuk anak-anak." },
  { id: "darurat", name: "Gigi darurat", ico: "zap", value: "silver",
    why: "Gigi bungsu, nyeri mendadak, gigi copot." },
  { id: "estetika", name: "Pemutih & estetika", ico: "star", value: "bronze",
    why: "Bleaching, veneer, senyum lebih rapi." },
  { id: "akar", name: "Saluran akar", ico: "activity", value: "bronze",
    why: "Perawatan syaraf gigi." },
  { id: "protesis", name: "Gigi palsu & mahkota", ico: "crown", value: "bronze",
    why: "Dentur, jembatan, crown." },
];

const INTENT_BY_ID = Object.fromEntries(INTENT_META.map((m) => [m.id, m]));
const PILLAR_BY_ID = Object.fromEntries(PILLAR_META.map((m) => [m.id, m]));

/** Prioritas angka 0-100 -> 3 tingkat dengan bintang (bahasa klien). */
function tierOf(p) {
  if (p >= 88) return { label: "Utama", stars: 3, cls: "gold" };
  if (p >= 76) return { label: "Penting", stars: 2, cls: "silver" };
  return { label: "Cadangan", stars: 1, cls: "bronze" };
}

function pageKeywords(state, meta, ctx = {}) {
  const filter = ctx.filter;
  const group = ctx.group === "pillar" ? "pillar" : "intent";
  const q = readQueue();
  const stats = queueStats(q);
  const f = filter || "all";

  const chips = ["all", ...STATUSES]
    .map((s) => {
      const n = s === "all" ? stats.total : stats.byStatus[s] || 0;
      const label = s === "all" ? "Semua" : STATUS_LABELS[s];
      return (
        '<a class="chip' +
        (f === s ? " is-on" : "") +
        '" href="/keywords?f=' +
        s +
        "&group=" +
        group +
        '"><span class="pill ' +
        (s === "all" ? "neutral" : { pending: "neutral", outline: "warn", draft: "info", approved: "accent", published: "ok", dropped: "fail" }[s] || "neutral") +
        '">' +
        n +
        "</span>" +
        esc(label) +
        "</a>"
      );
    })
    .join("");

  const filtered = q.items
    .filter((i) => f === "all" || i.status === f)
    .sort((a, b) => b.priority - a.priority || (a.keyword < b.keyword ? -1 : 1));

  const field = group === "intent" ? "intent" : "pillar";
  const META = group === "intent" ? INTENT_META : PILLAR_META;
  const otherLabel = (i) => {
    const m = (group === "intent" ? PILLAR_BY_ID[i.pillar] : INTENT_BY_ID[i.intent]);
    return m ? m.name : i[field] || "-";
  };

  const kwRow = (i) => {
    const t = tierOf(i.priority ?? 0);
    return (
      '<tr data-row data-kw="' +
      esc(i.keyword) +
      '" data-status="' +
      esc(i.status) +
      '" data-layanan="' +
      esc(otherLabel(i)) +
      '" data-area="' +
      esc(i.localeLabel || "Umum") +
      '"><td class="q kw">' +
      esc(i.keyword) +
      "</td><td>" +
      '<span class="pill neutral dim-pill">' +
      esc(otherLabel(i)) +
      "</span></td><td>" +
      (i.localeLabel ? '<span class="area-chip">' + esc(i.localeLabel) + "</span>" : '<span class="td-dim">Umum</span>') +
      '</td><td class="pri-cell"><span class="stars ' +
      t.cls +
      '">' +
      "\u2605".repeat(t.stars) +
      "\u2606".repeat(3 - t.stars) +
      '</span><span class="tier-label">' +
      t.label +
      "</span></td><td>" +
      statusPill(i.status) +
      '</td><td class="num">' +
      (i.wordCount || "\u2014") +
      "</td>" +
      '<td class="act">' +
      rowActions(i) +
      "</td></tr>"
    );
  };

  const known = new Set(META.map((m) => m.id));
  const groups = META.map((m) => ({ ...m, items: filtered.filter((i) => i[field] === m.id) }));
  const leftovers = filtered.filter((i) => !known.has(i[field]));
  if (leftovers.length)
    groups.push({ id: "_lainnya", name: "Lainnya", ico: "grid", value: "bronze", why: "Kata lain di luar kategori utama.", items: leftovers });

  const sections = groups
    .filter((g) => g.items.length)
    .map((g, gi) => {
      const pub = g.items.filter((x) => x.status === "published").length;
      const wip = g.items.filter((x) => x.status === "draft" || x.status === "approved").length;
      const pct = g.items.length ? Math.round((pub / g.items.length) * 100) : 0;
      const head2 =
        group === "intent"
          ? ["Kata Kunci", "Layanan", "Area", "Prioritas", "Status", "Kata", ""]
          : ["Kata Kunci", "Maksud pencari", "Area", "Prioritas", "Status", "Kata", ""];
      return card({
        title: "",
        padded: false,
        cls: "grp",
        attrs: "data-grp",
        delay: 120 + gi * 40,
        body:
          '<div class="grp-head">' +
          '<span class="grp-ico ' +
          g.value +
          '">' +
          icon(g.ico, 19) +
          "</span>" +
          '<div class="grp-title"><div class="grp-name">' +
          esc(g.name) +
          (g.value === "gold" ? ' <span class="grp-tag">' + icon("zap", 11) + " PALING BERNILAI</span>" : "") +
          "</div>" +
          '<div class="grp-why">' +
          esc(g.why) +
          "</div></div>" +
          '<div class="grp-stats"><div class="grp-nums"><b>' +
          pub +
          "</b> dari " +
          g.items.length +
          " terbit" +
          (wip ? " · " + wip + " diproses" : "") +
          '</div><div class="grp-bar"><i style="width:' +
          pct +
          '%"></i></div></div>' +
          '<svg class="grp-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="ring-bg" cx="20" cy="20" r="16"/><circle class="ring-fg" cx="20" cy="20" r="16" style="--p:' +
          pct +
          '"/></svg>' +
          "</div>" +
          '<div class="table-wrap"><table class="data"><thead><tr>' +
          head2.map((h) => "<th>" + h + "</th>").join("") +
          "</tr></thead><tbody>" +
          g.items.map(kwRow).join("") +
          "</tbody></table></div>",
      });
    })
    .join("");

  const ready = q.items.filter((i) => i.intent === "lokal" || i.intent === "harga").length;
  const step = (ico, t, d) =>
    '<div class="explain-step"><span class="explain-ico">' +
    icon(ico, 18) +
    '</span><div><b>' +
    t +
    "</b><span>" +
    d +
    "</span></div></div>";
  const arrow = '<span class="explain-arrow">' + icon("arrow_right", 16) + "</span>";

  const runway = Math.min(999, stats.runwayDays ?? 0);
  const seg = segmented(
    [
      { href: "/keywords?f=" + f + "&group=intent", label: "Per maksud pencarian", value: "intent" },
      { href: "/keywords?f=" + f + "&group=pillar", label: "Per layanan", value: "pillar" },
    ],
    group
  );

  return (
    pageHeader({
      title: "Rencana Kata Kunci",
      subtitle: "Setiap kata di bawah = 1 artikel yang kami tulis agar Alat Lab Teknik Sipil muncul saat orang mencarinya di Google.",
      status: fmtInt(stats.total) + " kata kunci",
      statusTone: "info",
      actions:
        '<form method="POST" action="/api/generate" class="inline"><input type="hidden" name="count" value="' +
        CFG.generateCount +
        '"><button class="btn go" type="submit">' +
        icon("sparkles", 15) +
        " Tulis " +
        CFG.generateCount +
        " artikel</button></form>",
    }) +
    `
      <section class="explain-band reveal" style="--d:0ms">
        <div class="explain-steps">
          ${step("search", "Orang mencari", "\u201cdokter gigi terdekat\u201d, \u201charga scaling\u201d…")}
          ${arrow}
          ${step("book", "Kami menulis", "1 artikel yang menjawab tiap kata")}
          ${arrow}
          ${step("trending_up", "Alat Lab Teknik Sipil muncul", "di hasil pencarian Google")}
        </div>
        <div class="explain-gold">${icon("zap", 14)} <b>${fmtInt(ready)}</b>&nbsp;kata = orang <b>siap datang</b> ke klinik</div>
      </section>

      <section class="kpi-grid four">
        ${statCard({ label: "Total kata kunci", ico: "search", value: stats.total, tone: "primary", hint: "kata yang dipantau", delay: 60, tip: "Seluruh kata pencarian yang dipetakan ke rencana artikel Alat Lab Teknik Sipil." })}
        ${statCard({ label: "Sudah terbit", ico: "check", value: stats.byStatus.published || 0, tone: "success", hint: "artikel tayang di Google", delay: 120, tip: "Artikel yang sudah tayang dan bisa ditemukan di Google." })}
        ${statCard({ label: "Diproses", ico: "eye", value: (stats.byStatus.draft || 0) + (stats.byStatus.approved || 0), tone: "warn", hint: "sedang ditulis & siap terbit", delay: 180, tip: "Artikel yang sedang ditulis atau sudah menunggu jadwal tayang." })}
        ${statCard({ label: "Belum dimulai", ico: "clock", value: (stats.byStatus.pending || 0) + (stats.byStatus.outline || 0), tone: "neutral", hint: "menunggu jadwal", delay: 240, tip: "Kata yang masih dalam antrean penulisan — dikerjakan bertahap." })}
      </section>

      <div style="margin-top:.75rem">
        ${card({
          title: "",
          body:
            '<div class="kw-controls"><div class="chips">' +
            chips +
            '</div><span data-island="filter-dropdown"></span><input class="search" data-filter type="search" placeholder="Cari kata kunci…" aria-label="Cari kata kunci (tekan / untuk fokus)" title="Tekan / untuk fokus ke sini"></div>' +
            '<div class="kw-viewrow">' +
            seg +
            '<div class="tier-legend"><span><span class="stars gold">\u2605\u2605\u2605</span> Utama — dikerjakan lebih dulu</span><span><span class="stars silver">\u2605\u2605</span> Penting — masuk rencana</span><span><span class="stars bronze">\u2605</span> Cadangan — sisa kapasitas</span></div></div>',
        })}
      </div>

      ${sections}

      <div class="table-foot" style="margin-top:8px">${filtered.length} kata kunci ditampilkan · cadangan ± ${runway} hari pada laju saat ini</div>`
  );
}

/* ============================================================ PAGE: DRAFTS */

function stripFm(raw) {
  return String(raw || "").replace(/^---[\s\S]*?---\s*/, "");
}

function fmField(raw, key) {
  const m = String(raw || "").match(new RegExp("^" + key + ":\\s*(.+)$", "m"));
  if (!m) return "";
  return m[1].trim().replace(/^["']|["']$/g, "");
}

/** markdown MDX → HTML ringkas untuk preview (h2/h3, list, bold, link, hr). */
function mdToHtml(md) {
  const lines = String(md || "").split(/\r?\n/);
  let out = "";
  let para = [];
  let inList = false;

  const inline = (s) =>
    esc(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" rel="nofollow">$1</a>')
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  const flushPara = () => {
    if (para.length) {
      out += "<p>" + inline(para.join(" ")) + "</p>";
      para = [];
    }
  };
  const closeList = () => {
    if (inList) {
      out += "</ul>";
      inList = false;
    }
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      flushPara();
      closeList();
      continue;
    }
    if (/^#{2,4}\s+/.test(t)) {
      flushPara();
      closeList();
      const level = (t.match(/^#+/) || [""])[0].length;
      const tag = level <= 2 ? "h3" : "h4";
      out += "<" + tag + ">" + inline(t.replace(/^#+\s+/, "")) + "</" + tag + ">";
      continue;
    }
    if (/^[-*]\s+/.test(t)) {
      flushPara();
      if (!inList) {
        out += "<ul>";
        inList = true;
      }
      out += "<li>" + inline(t.replace(/^[-*]\s+/, "")) + "</li>";
      continue;
    }
    if (/^---+$/.test(t)) {
      flushPara();
      closeList();
      out += "<hr>";
      continue;
    }
    if (/^\*\*[^*]+\*\*$/.test(t)) {
      flushPara();
      closeList();
      out += "<p class=\"lead\">" + inline(t) + "</p>";
      continue;
    }
    closeList();
    para.push(t);
  }
  flushPara();
  closeList();
  return out;
}

function readDraftFile(slug) {
  const file = join(CFG.contentPath, slug + ".mdx");
  if (!existsSync(file)) return null;
  return readFileSync(file, "utf8");
}

function pageDrafts(state, meta, ctx = {}) {
  const slug = ctx.slug;
  const f = ["draft", "approved", "published"].includes(ctx.filter) ? ctx.filter : "all";
  const q = readQueue();
  const rank = { draft: 0, approved: 1, published: 2 };
  const all = q.items
    .filter((i) => ["draft", "approved", "published"].includes(i.status))
    .sort((a, b) => rank[a.status] - rank[b.status] || b.priority - a.priority);

  const counts = { all: all.length, draft: 0, approved: 0, published: 0 };
  all.forEach((i) => { counts[i.status] += 1; });
  const list = f === "all" ? all : all.filter((i) => i.status === f);

  /* Sumber preview untuk Sheet (drawer): fetch /drafts?d=… mengambil .preview + .card-sub.
   * Dirender tersembunyi agar halaman tetap berupa tabel bersih. */
  const active = slug ? all.find((i) => i.slug === slug) : all[0];
  const raw = active ? readDraftFile(active.slug) : null;
  let source = "";
  if (active) {
    const desc = raw ? fmField(raw, "description") || "" : "";
    const bodyHtml = raw
      ? mdToHtml(stripFm(raw))
      : "<p>Artikel belum tersedia. Tulis ulang kata kunci ini.</p>";
    source =
      '<div class="draft-source" hidden><div class="card-sub">' + esc(desc) + "</div>" +
      '<div class="preview">' + bodyHtml + "</div></div>";
  }

  const chips = [["all", "Semua"], ["draft", "Rancangan"], ["approved", "Siap terbit"], ["published", "Terbit"]]
    .map(
      ([s, label]) =>
        '<a class="chip' + (f === s ? " is-on" : "") + '" href="/drafts?f=' + s + '">' +
        '<span class="pill">' + counts[s] + "</span>" + esc(label) + "</a>"
    )
    .join("");

  const layananOf = (i) =>
    (INTENT_BY_ID[i.intent] && INTENT_BY_ID[i.intent].name) ||
    (PILLAR_BY_ID[i.pillar] && PILLAR_BY_ID[i.pillar].name) ||
    i.pillar || "—";

  const rows = list
    .map((i) => {
      const lay = layananOf(i);
      const schedVal = i.publishAt ? String(new Date(i.publishAt).getTime()) : "0";
      return (
        '<tr data-row data-kw="' + esc(i.keyword) + '" data-status="' + esc(i.status) + '" data-layanan="' + esc(lay) + '">' +
        '<td class="q kw"><a class="draft-link" href="/drafts?d=' + encodeURIComponent(i.slug || "") + '" title="Klik untuk pratinjau">' + esc(i.keyword) + "</a>" +
        (i.localeLabel ? '<span class="sub">' + esc(i.localeLabel) + "</span>" : "") + "</td>" +
        '<td data-sort-value="' + rank[i.status] + '">' + statusPill(i.status) + "</td>" +
        '<td><span class="pill neutral dim-pill">' + esc(lay) + "</span></td>" +
        '<td class="num">' + (i.wordCount || "—") + "</td>" +
        '<td class="num" data-sort-value="' + schedVal + '">' + fmtJadwal(i.publishAt) + "</td>" +
        '<td class="act"><div class="row-acts">' + draftActions(i) + "</div></td>" +
        "</tr>"
      );
    })
    .join("");

  const toolbar =
    '<div class="draft-toolbar"><div class="chips-row">' + chips + "</div>" +
    '<input class="search" data-filter type="search" placeholder="Cari artikel…" aria-label="Cari artikel (tekan / untuk fokus)" title="Tekan / untuk fokus"></div>';

  const tableBody = list.length
    ? toolbar +
      '<div class="table-wrap"><table class="data draft-table"><thead><tr>' +
      "<th>Artikel</th><th>Status</th><th>Layanan</th>" +
      '<th class="num">Kata</th><th class="num">Jadwal terbit</th><th>Aksi</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>" +
      '<div class="table-foot"><span>' + list.length + " artikel" + (f !== "all" ? " · filter " + esc(STATUS_LABELS[f] || f) : "") + "</span>" +
      '<span class="td-dim">Klik judul untuk pratinjau · Setujui → jadwalkan → terbit</span></div>'
    : toolbar +
      empty('Belum ada artikel pada filter ini. Buka <a href="/keywords">Kata Kunci</a> lalu klik <strong>Tulis artikel</strong> pada kata kunci berstatus Belum dimulai.');

  return (
    source +
    pageHeader({
      title: "Tinjau Artikel",
      subtitle: "Kelola artikel sebelum tayang: pratinjau, setujui, jadwalkan, terbitkan.",
      status: fmtInt(counts.draft + counts.approved) + " perlu tinjauan",
      statusTone: "info",
    }) +
    `<div style="margin-top:.75rem">${card({
      title: "Daftar artikel",
      right: '<span class="pill neutral">' + fmtInt(all.length) + " artikel</span>",
      delay: 80,
      padded: false,
      body: tableBody,
    })}</div>`
  );
}

/* ============================================================= registry */


/* --------------------------------------------------------- halaman tracking */

/**
 * Tracking INTERNAL — melengkapi GSC.
 * GSC = data luar (impresi/klik/posisi). Halaman ini = data dalam:
 * funnel produksi, skor kualitas artikel, graf tautan internal, artikel yatim.
 */
function pageTracking(state, meta) {
  const t = state.tracking || buildTracking(state);
  const inv = t.inventory || {};
  const funnel = t.funnel || {};
  const links = t.links || {};

  const funnelRows = [
    ["Kata kunci tersedia", funnel.keyword || 0, "var(--ink-400)"],
    ["Artikel siap ditinjau", funnel.draft || 0, "var(--accent-500)"],
    ["Disetujui (antre)", funnel.approved || 0, "var(--primary-500)"],
    ["Terbit di situs", funnel.published || 0, "var(--success)"],
    ["Dibuang", funnel.dropped || 0, "var(--danger)"],
  ];
  const maxF = Math.max(1, ...funnelRows.map((r) => r[1]));

  const kpis =
    statCard({ label: "Artikel Terbit", value: inv.published || 0, ico: "globe", tone: "success", hint: "tayang di situs", delay: 0 }) +
    statCard({ label: "Rata-rata Skor", value: inv.avgScore || 0, ico: "shield", tone: "primary", hint: "dari 100 poin kelengkapan", delay: 60 }) +
    statCard({ label: "Tautan Antar Artikel", value: links.total || 0, ico: "link", tone: "accent", hint: "tautan antar artikel terbit", delay: 120 }) +
    statCard({ label: "Artikel Tanpa Tautan", value: links.orphans || 0, ico: "alert", tone: links.orphans > 0 ? "warning" : "neutral", hint: "belum dapat tautan masuk", delay: 180 }) +
    statCard({ label: "Artikel Menunggu", value: inv.drafts || 0, ico: "file", tone: "neutral", hint: "menunggu jadwal terbit", delay: 240 });

  const worst = inv.worst || [];
  const orphans = inv.orphans || [];

  const qualityTable =
    `<div class="table-wrap"><table><thead><tr>` +
    `<th>Artikel</th><th>Skor</th><th>Kekurangan</th>` +
    `</tr></thead><tbody>` +
    (worst.length
      ? worst
          .map(
            (a) =>
              `<tr><td><div class="strong">${esc((a.title || a.slug).slice(0, 64))}</div>` +
              `<div class="sub">${esc(a.slug)} · ${fmtInt(a.words)} kata</div></td>` +
              `<td><span class="pill ${a.score >= 80 ? "ok" : a.score >= 60 ? "warn" : "crit"}">${a.score}</span></td>` +
              `<td><div class="sub">${a.miss && a.miss.length ? esc(a.miss.join(", ")) : "— lengkap"}</div></td></tr>`
          )
          .join("")
      : `<tr><td colspan="3"><div class="empty" style="border:0;background:transparent;padding:24px">Belum ada artikel terbit untuk dinilai.</div></td></tr>`) +
    `</tbody></table></div>`;

  return (
    pageHeader({
      title: "Data Internal",
      subtitle: "Data sisi kita sendiri: produksi, kualitas, dan tautan antar artikel — melengkapi data Google.",
      status: inv.published ? "Aktif" : "Belum ada",
      statusTone: inv.published ? "ok" : "warn",
      actions: `<a class="btn" href="/riwayat">Riwayat</a>`,
    }) +
    `<section class="kpi-grid">${kpis}</section>` +
    `<div class="charts-grid two" style="margin-top:16px">` +
    card({
      title: "Alur Produksi Konten",
      subtitle: "Dari kata kunci menjadi artikel yang tayang",
      delay: 120,
      body:
        `<div class="pipeline">` +
        funnelRows
          .map(
            ([label, n, color]) =>
              `<div class="pipeline-row"><div class="pipeline-label">${esc(label)}</div>` +
              `<div class="pipeline-bar"><span style="width:${Math.round((n / maxF) * 100)}%;background:${color}"></span></div>` +
              `<div class="pipeline-count">${fmtInt(n)}</div></div>`
          )
          .join("") +
        `</div>`,
    }) +
    card({
      title: "Artikel Tanpa Tautan Masuk",
      subtitle: "Tidak ada artikel lain yang menaut ke sini",
      delay: 180,
      body: orphans.length
        ? `<div class="copy-list">` +
          orphans
            .slice(0, 10)
            .map(
              (o) =>
                `<div class="copy-row"><span style="min-width:0"><span class="k">${esc((o.title || o.slug).slice(0, 56))}</span></span>` +
                `<span class="pill ${o.score >= 80 ? "ok" : "warn"}">skor ${o.score}</span></div>`
            )
            .join("") +
          `</div>`
        : emptyState({ icon: "check", title: "Semua artikel punya tautan masuk", description: "Semua artikel sudah saling terhubung." }),
    }) +
    `</div>` +
    `<div style="margin-top:16px">` +
    card({
      title: "Skor Kualitas Artikel Terbit",
      subtitle: "Kelengkapan: panjang, struktur, tanya-jawab, gambar, tautan antar artikel",
      delay: 240,
      padded: false,
      body: qualityTable,
    }) +
    `</div>`
  );
}

/* ---------------------------------------------------------- halaman laporan */

/**
 * Laporan — riwayat report harian/mingguan yang terkirim + jadwal pengiriman.
 */
function pageLaporan(state, meta) {
  const reports = (state.reports || []).slice().reverse();
  const env = state.reportsEnv || {};

  const kpis =
    statCard({ label: "Laporan Terkirim", value: reports.length, ico: "receipt", tone: "primary", hint: "total riwayat", delay: 0 }) +
    statCard({ label: "Laporan Terakhir", value: reports[0] ? ago(reports[0].at) : "—", ico: "clock", tone: "accent", hint: reports[0] ? reports[0].kind : "belum ada", delay: 60 }) +
    statCard({ label: "Penerima", value: env.to || "—", ico: "users", tone: "neutral", hint: "tujuan utama", delay: 120 }) +
    statCard({ label: "Tembusan", value: env.cc || "—", ico: "mail", tone: "neutral", hint: "tembusan laporan", delay: 180 }) +
    statCard({ label: "Jadwal Harian", value: env.dailyAt || "—", ico: "calendar", tone: "success", hint: "waktu kirim", delay: 240 });

  const rows = reports.length
    ? reports
        .map(
          (r) =>
            `<tr><td><div class="strong">${esc(r.kind)}</div><div class="sub">${esc(r.at || "")}</div></td>` +
            `<td>${statusBadge(r.status === "sent" ? "ok" : r.status === "failed" ? "crit" : "warn", r.status)}</td>` +
            `<td class="sub">${esc(r.to || "—")}${r.cc ? " · tembusan " + esc(r.cc) : ""}</td>` +
            `<td class="sub">${esc((r.summary || "").slice(0, 80))}</td></tr>`
        )
        .join("")
    : `<tr><td colspan="4"><div class="empty" style="border:0;background:transparent;padding:24px">Belum ada laporan terkirim. Laporan harian dikirim otomatis jam ${esc(env.dailyAt || "17:00")} WIB.</div></td></tr>`;

  return (
    pageHeader({
      title: "Laporan",
      subtitle: "Riwayat laporan otomatis ke klien + jadwal pengiriman",
      status: reports.length ? "Aktif" : "Menunggu",
      statusTone: reports.length ? "ok" : "warn",
    }) +
    `<section class="kpi-grid">${kpis}</section>` +
    `<div style="margin-top:16px">` +
    card({
      title: "Riwayat Laporan Terkirim",
      subtitle: "Harian (klien) & mingguan (ringkasan performa)",
      delay: 120,
      padded: false,
      body:
        `<div class="table-wrap"><table><thead><tr><th>Jenis</th><th>Status</th><th>Penerima</th><th>Ringkasan</th></tr></thead><tbody>${rows}</tbody></table></div>`,
    }) +
    `</div>`
  );
}


/* -------------------------------------------------------- halaman indexasi */

/**
 * Indexasi — status indeks per URL (GSC URL Inspection API).
 *
 * Ini satu-satunya cara tahu artikel mana yang BENAR-BENAR ada di Google:
 * Search Analytics hanya memberi angka agregat (dan itu pun masih 0).
 * URL Inspection API HANYA bisa dipanggil dengan OAuth user token.
 */
function pageIndexasi(state, meta) {
  const info = tokenInfo();
  const idx = state.indexation || { items: [], total: 0, ok: 0, checkedAt: null };
  const items = idx.items || [];
  const indexed = items.filter((r) => r.verdict === "PASS").length;
  const notIndexed = items.filter((r) => r.verdict && r.verdict !== "PASS").length;
  const errors = items.filter((r) => !r.ok).length;

  const verdictTone = (v) =>
    v === "PASS" ? "ok" : v === "FAIL" ? "crit" : v === "PARTIAL" ? "warn" : v ? "info" : "neutral";

  const rows = items.length
    ? items
        .map(
          (r) =>
            `<tr><td><div class="strong">${esc(r.url.replace(/^https?:\/\/[^/]+/, ""))}</div>` +
            `<div class="sub">${esc(r.url)}</div></td>` +
            `<td>${statusBadge(r.ok ? (r.verdict || "neutral") : "crit", r.ok ? (VERDICT_LABELS[r.verdict] || r.verdict || "?") : "gagal")}</td>` +
            `<td class="sub">${esc(r.coverage || "—")}</td>` +
            `<td class="sub">${esc(r.indexing || "—")}</td>` +
            `<td class="sub">${esc(r.lastCrawled ? r.lastCrawled.replace("T", " ").slice(0, 16) : "—")}</td>` +
            `<td class="sub">${esc(r.error || "—")}</td></tr>`
        )
        .join("")
    : `<tr><td colspan="6"><div class="empty" style="border:0;background:transparent;padding:24px">Belum ada pemeriksaan indeks. Klik "Periksa Indeks" di kanan atas.</div></td></tr>`;

  const kpis =
    statCard({ label: "Terindeks", value: indexed, ico: "check", tone: "success", hint: "sudah terdaftar di Google", delay: 0 }) +
    statCard({ label: "Belum Terindeks", value: notIndexed, ico: "alert", tone: notIndexed ? "warning" : "neutral", hint: "perlu didaftarkan ulang", delay: 60 }) +
    statCard({ label: "Total Diperiksa", value: idx.total || 0, ico: "globe", tone: "primary", hint: "artikel terbit", delay: 120 }) +
    statCard({ label: "Gagal Diperiksa", value: errors, ico: "alert", tone: errors ? "danger" : "neutral", hint: "tidak bisa diperiksa", delay: 180 }) +
    statCard({
      label: "Metode Akses",
      value: info.connected ? "Akun Google" : "Otomatis",
      ico: "link",
      tone: "primary",
      hint: info.connected ? info.email || "Terhubung" : "sudah aktif, tanpa persetujuan manual",
      delay: 240,
    });

  // Service account SUDAH cukup untuk URL Inspection API (dibuktikan 13 Nov) →
  // tombol utama selalu "Periksa indexasi". OAuth hanya opsional (fallback/ekstra).
  const connectBtn =
    `<form method="POST" action="/api/gsc/inspect" class="inline">` +
    `<input type="hidden" name="next" value="/indexasi">` +
    `<button class="btn primary" type="submit">${icon("refresh", 16)} Periksa Indeks</button></form>` +
    (info.connected
      ? ""
      : `<a class="btn" href="/api/gsc/connect" title="Opsional: hubungkan akun Google untuk akses tambahan">${icon("link", 16)} Hubungkan Google (opsional)</a>`);

  return (
    pageHeader({
      title: "Indeks Google",
      subtitle: "Status tiap artikel di Google — diperiksa langsung satu per satu, otomatis.",
      status: info.connected ? (info.email || "Terhubung") : "Otomatis",
      statusTone: info.connected ? "ok" : "info",
      actions: connectBtn,
    }) +
    `<section class="kpi-grid">${kpis}</section>` +
    (info.connected
      ? `<p class="page-sub" style="margin-top:12px">Terhubung ${esc(info.email || "")} · terakhir dicek ${
          idx.checkedAt ? esc(idx.checkedAt.replace("T", " ").slice(0, 16)) : "belum pernah"
        }</p>`
      : `<div class="alert" style="margin-top:16px"><span class="alert-dot"></span><div class="alert-msg">` +
        `Pemeriksaan berjalan <strong>otomatis</strong> — tanpa persetujuan manual. ` +
        `Situs yang diperiksa: <code>${esc(CFG.gscSiteUrl.replace("sc-domain:", ""))}</code>. ` +
        `Klik "Periksa Indeks" untuk memeriksa tiap artikel satu per satu. ` +
        `Tombol "Hubungkan Google" hanya untuk akses tambahan.</div></div>`) +
    `<div style="margin-top:16px">` +
    card({
      title: "Status Indeks per Artikel",
      subtitle: "Terindeks = sudah terdaftar di Google · Belum = masih diproses · Tidak = belum terdaftar"
      ,
      delay: 120,
      padded: false,
      body:
        `<div class="table-wrap"><table><thead><tr>` +
        `<th>Halaman</th><th>Status</th><th>Keterangan</th><th>Indeks Google</th><th>Terakhir Dicek Google</th><th>Kendala</th>` +
        `</tr></thead><tbody>${rows}</tbody></table></div>`,
    }) +
    `</div>`
  );
}

const PAGES = {
  "/": { active: "ringkasan", title: "Ringkasan", build: pageRingkasan },
  "/dashboard": { active: "ringkasan", title: "Ringkasan", build: pageRingkasan },
  "/traffic": { active: "traffic", title: "Performa", build: pageTraffic },
  "/konten": { active: "konten", title: "Konten & Indeks Google", build: pageKonten },
  "/tracking": { active: "tracking", title: "Data Internal", build: pageTracking },
  "/indexasi": { active: "indexasi", title: "Indeks Google", build: pageIndexasi },
  "/keywords": { active: "keywords", title: "Kata Kunci", build: pageKeywords },
  "/drafts": { active: "drafts", title: "Tinjau Artikel", build: pageDrafts },
  "/health": { active: "health", title: "Kesehatan Situs", build: pageHealth },
  "/riwayat": { active: "riwayat", title: "Riwayat", build: pageRiwayat },
  "/alerts": { active: "alerts", title: "Peringatan", build: pageAlerts },
  "/laporan": { active: "laporan", title: "Laporan", build: pageLaporan },
};

/**
 * @param {string} pathname
 * @param {{ state?: object, filter?: string, slug?: string, msg?: string }} opts
 * @returns {string} full HTML
 */
export function renderPage(pathname, { state, filter, group, slug, msg } = {}) {
  const st = state || readState();
  const meta = stateMeta(st);
  const page = PAGES[pathname] || PAGES["/"];

  let body;
  try {
    body = page.build(st, meta, { filter, group, slug });
  } catch (err) {
    body = '<div class="card"><div class="empty">Gagal memuat halaman: ' + esc(err?.message || err) + "</div></div>";
  }

  let nextAt = "";
  let pipeline = {};
  try {
    const q = readQueue();
    const sched = scheduleMeta(q.items || []);
    nextAt = sched.nextAt || "";
    pipeline = queueStats(q).byStatus || {};
  } catch {}

  return shell({
    active: page.active,
    title: page.title,
    subtitle: "alatlabtekniksipil.id",
    body,
    dataBlob: dataBlob({ history: st.history || [], gsc: st.gsc || {}, checks: st.checks || {}, pipeline }),
    overallText: meta.overallText,
    overall: meta.overall,
    updated: meta.updated,
    nextAt,
    msg,
  });
}

/** @deprecated gunakan renderPage — dipertahankan agar import lama tidak putus. */
export function renderDashboard(state = readState(), opts = {}) {
  return renderPage("/", { state, ...opts });
}

export { PAGES };
