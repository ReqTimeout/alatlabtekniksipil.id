/**
 * runner/lib/ui.mjs — builder komponen dashboard (string HTML).
 *
 * PORT pola komponen dari @wa/ui (wa-assistant/packages/ui/src/components):
 * Card, StatCard, PageHeader, Toolbar, Table, StatusBadge, EmptyState, LiveDot,
 * NumberFlow, Segmented, Field — tapi tanpa Svelte, karena runner ini
 * zero-dependency (HTML string + CSS + vanilla JS).
 *
 * Semua kelas CSS ada di runner/assets/dashboard.css (identitas visual sama
 * dengan dashboard wa-assistant: primary hijau, Sora display, kartu radius 16px).
 */

import { icon } from "./icons.mjs";

export const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const fmtInt = (v) => (Number.isFinite(v) ? Number(v).toLocaleString("id-ID") : "—");
export const fmtNum = (v, d = 1) => (Number.isFinite(v) ? Number(v).toFixed(d) : "—");
export const fmtPct = (v, d = 2) => (Number.isFinite(v) ? (v * 100).toFixed(d) + "%" : "—");

/** Angka ringkas Indonesia: 1,2rb / 3,4jt */
export function fmtCompact(v) {
  if (!Number.isFinite(v)) return "—";
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, "") + "jt";
  if (v >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, "") + "rb";
  return String(v);
}

/** "2 jam lalu" — format Indonesia (sama gaya wa-assistant) */
export function ago(iso, now = Date.now()) {
  if (!iso) return "—";
  const s = Math.floor((now - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s} dtk lalu`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} mnt lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} hr lalu`;
  return `${Math.floor(d / 30)} bln lalu`;
}

/* ------------------------------------------------------------------ tone */

export const TONES = {
  primary: { bg: "var(--primary-soft)", fg: "var(--primary-ink)" },
  accent: { bg: "var(--accent-soft)", fg: "var(--accent-ink)" },
  success: { bg: "var(--success-soft)", fg: "var(--success-ink)" },
  warning: { bg: "var(--warning-soft)", fg: "var(--warning-ink)" },
  danger: { bg: "var(--danger-soft)", fg: "var(--danger-ink)" },
  neutral: { bg: "var(--ink-100)", fg: "var(--ink-600)" },
};

/* ----------------------------------------------------------------- card */

/**
 * Card — header + body. Padding body 20px (p-5) seperti @wa/ui Card.
 */
export function card({ title, subtitle, actions = "", body = "", padded = true, cls = "", delay = 0, attrs = "" }) {
  return (
    `<section class="card reveal ${cls}" ${attrs} style="--d:${delay}ms">` +
    (title
      ? `<div class="card-head"><div><h2 class="card-title">${esc(title)}</h2>${
          subtitle ? `<p class="card-sub">${subtitle}</p>` : ""
        }</div>${actions ? `<div class="toolbar-right">${actions}</div>` : ""}</div>`
      : "") +
    `<div class="card-body${padded ? "" : " tight"}">${body}</div>` +
    `</section>`
  );
}

/* ------------------------------------------------------------- stat card */

/**
 * StatCard — label kapital + angka tabular + hint/delta + sparkline.
 * `value` boleh string (mis. "11:00 WIB") → tanpa countup.
 */
export function statCard({
  label,
  value,
  ico,
  tone = "neutral",
  hint = "",
  delta = null,
  spark = [],
  href = null,
  delay = 0,
  tip = "",
}) {
  const t = TONES[tone] || TONES.neutral;
  const isNum = typeof value === "number" && Number.isFinite(value);
  const inner =
    (ico ? `<span class="kpi-mark" aria-hidden="true">${icon(ico, 86)}</span>` : "") +
    `<div class="kpi-top"><span class="kpi-label"${tip ? ` data-tip="${esc(tip)}" tabindex="0"` : ""}>` +
    esc(label) +
    `</span>` +
    (ico ? `<span class="kpi-ico" style="background:${t.bg};color:${t.fg}">${icon(ico, 19)}</span>` : "") +
    `</div>` +
    `<div class="kpi-value"${isNum ? ` data-countup="${value}"` : ""}>` +
    (isNum ? fmtInt(value) : esc(value)) +
    `</div>` +
    `<div class="kpi-foot">` +
    (delta != null && Number.isFinite(delta)
      ? `<span class="delta ${delta >= 0 ? "up" : "down"}">${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta).toFixed(1)}%</span>`
      : hint || "—") +
    `</div>` +
    (spark.length > 1
      ? `<div class="kpi-spark" data-spark='${JSON.stringify(spark)}' data-color="${t.fg}"></div>`
      : "");
  const cls = `kpi${tone !== "neutral" ? " is-" + tone : ""} reveal`;
  const style = ` style="--d:${delay}ms"`;
  return href
    ? `<a href="${esc(href)}" class="${cls}"${style}>${inner}</a>`
    : `<div class="${cls}"${style}>${inner}</div>`;
}

/* ------------------------------------------------------------ page header */

export function pageHeader({ title, subtitle, status, statusTone = "neutral", actions = "" }) {
  return (
    `<div class="page-head">` +
    `<div><h1 class="page-title">${esc(title)}</h1>` +
    (subtitle ? `<p class="page-sub">${subtitle}</p>` : "") +
    `</div>` +
    `<div class="page-actions">` +
    (status ? `<span class="page-status ${esc(statusTone)}">${esc(status)}</span>` : "") +
    actions +
    `</div></div>`
  );
}

/* ---------------------------------------------------------------- toolbar */

export function toolbar({ left = "", right = "" }) {
  return `<div class="toolbar"><div class="toolbar-left">${left}</div><div class="toolbar-right">${right}</div></div>`;
}

/** Segmented control — link-based (server-side) */
export function segmented(items, activeValue) {
  return (
    `<div class="segmented">` +
    items
      .map(
        (it) =>
          `<a href="${esc(it.href)}" class="${it.value === activeValue ? "active" : ""}">${esc(it.label)}</a>`
      )
      .join("") +
    `</div>`
  );
}

/* ------------------------------------------------------------------ table */

/**
 * Table serbaguna.
 * @param {{head: string[], rows: string[][], foot?: string, sortable?: boolean}} opts
 */
export function table({ head, rows, foot = "", cls = "" }) {
  return (
    `<div class="table-wrap ${cls}"><table><thead><tr>` +
    head.map((h) => `<th>${h}</th>`).join("") +
    `</tr></thead><tbody>` +
    rows
      .map(
        (r) =>
          `<tr>` + r.map((c) => `<td>${c}</td>`).join("") + `</tr>`
      )
      .join("") +
    `</tbody></table></div>` +
    (foot ? `<div class="table-foot">${foot}</div>` : "")
  );
}

/* ------------------------------------------------------------ status badge */

const STATUS_TONE = {
  published: "ok",
  approved: "primary",
  draft: "info",
  pending: "warn",
  outline: "warn",
  dropped: "crit",
  ok: "ok",
  warn: "warn",
  fail: "crit",
  crit: "crit",
  skip: "neutral",
  neutral: "neutral",
  info: "info",
  accent: "accent",
  primary: "primary",
  success: "ok",
};

export function statusBadge(status, label = null) {
  const tone = STATUS_TONE[String(status).toLowerCase()] || "neutral";
  return `<span class="pill ${tone}">${esc(label || status)}</span>`;
}

/* ------------------------------------------------------------- empty state */

export function emptyState({ icon: ico = "search", title, description = "", action = "" }) {
  return (
    `<div class="empty">` +
    (ico ? `<span class="empty-art">${icon(ico, 22)}</span>` : "") +
    `<strong>${esc(title)}</strong>` +
    (description ? `<span style="max-width:420px">${description}</span>` : "") +
    action +
    `</div>`
  );
}

/* ---------------------------------------------------------------- live dot */

export function liveDot(label = "Tayang", lastUpdate = null) {
  return (
    `<span class="live-dot" data-live-dot data-last="${esc(lastUpdate || "")}">` +
    `<i></i><span>${esc(label)}</span>` +
    (lastUpdate ? `<span class="sub">· ${esc(ago(lastUpdate))}</span>` : "") +
    `</span>`
  );
}

/* ----------------------------------------------------------------- buttons */

export function button({ label, href, variant = "secondary", size = "md", ico, type = "submit", cls = "", formaction = "" }) {
  const clsAll = `btn ${variant}${size !== "md" ? " " + size : ""} ${cls}`;
  const icoHtml = ico ? icon(ico, size === "sm" ? 14 : 16) + " " : "";
  if (href) {
    return `<a class="${clsAll}" href="${esc(href)}">${icoHtml}${esc(label)}</a>`;
  }
  return `<button class="${clsAll}" type="${esc(type)}"${formaction ? ` formaction="${esc(formaction)}"` : ""}>${icoHtml}${esc(label)}</button>`;
}

/* -------------------------------------------------------------- pipeline */

export function pipelineStrip(stats) {
  const order = ["pending", "outline", "draft", "approved", "published", "dropped"];
  const label = {
    pending: "Menunggu",
    outline: "Menyusun kerangka",
    draft: "Artikel",
    approved: "Siap terbit",
    published: "Terbit",
    dropped: "Dibuang",
  };
  const total = Math.max(1, ...order.map((s) => stats[s] || 0));
  return (
    `<div class="pipeline">` +
    order
      .map(
        (s) =>
          `<div class="pipeline-row" data-tone="${esc(s)}">` +
          `<div class="pipeline-label">${esc(label[s] || s)}</div>` +
          `<div class="pipeline-bar"><span style="width:${Math.round(((stats[s] || 0) / total) * 100)}%"></span></div>` +
          `<div class="pipeline-count">${fmtInt(stats[s] || 0)}</div>` +
          `</div>`
      )
      .join("") +
    `</div>`
  );
}
