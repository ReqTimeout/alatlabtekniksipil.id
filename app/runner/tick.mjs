#!/usr/bin/env node
/**
 * runner/tick.mjs — jendela publish HOURLY (Coolify scheduled task: `0 * * * *` UTC).
 *
 * Alur satu tick:
 *   1. SEO_HALT aktif?          → berhenti (tanpa error)
 *   2. di luar 09:00–16:00 WIB? → berhenti
 *   3. resyncToday()           → sinkronkan slot hari ini dengan kondisi nyata
 *   4. slotItem()              → ambil 1 item untuk slot ke-N hari ini
 *   5. LINT file draft itu      → GAGAL? jangan push (lindungi build CF Pages)
 *   6. publishBatch(1)          → push ke GitHub Contents API
 *   7. poll URL sampai 200      → tunggu CF Pages selesai build (maks 5 menit)
 *   8. ping IndexNow            → HANYA setelah halaman benar-benar hidup
 *
 * Kenapa lint dulu sebelum push:
 *   build landing = `seo/lint.mjs && astro build && ...`. Kalau lint gagal,
 *   CF Pages build gagal → SITUS DOWN. Jadi pemeriksaan wajib terjadi di sisi kita.
 *
 * Exit: 0 = tidak ada yang harus dikerjakan / sukses · 1 = ada kegagalan perlu perhatian.
 */

import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawn } from "node:child_process";
import { CFG } from "./lib/config.mjs";
import { readQueue, writeQueue } from "../seo/queue.mjs";
import { readState, writeState } from "./lib/state.mjs";
import { assignSchedule, dueItem, slotItem, resyncToday, inWindow, dayKey, hm, scheduleMeta, SLOTS_PER_DAY } from "../seo/schedule.mjs";
import { notify, sendEmail } from "./lib/notify.mjs";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const IS_MAIN =
  process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href;

/* --------------------------------------------------------------- helper */

function runLint(dir) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [join(ROOT, "seo", "lint.mjs"), dir], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code: code ?? 1, out: out.trim() }));
  });
}

/** Trigger build Cloudflare Pages via API (webhook GitHub tidak wajib). */
async function triggerPagesBuild(log) {
  if (!CFG.cfToken || !CFG.cfAccountId) return null;
  try {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CFG.cfAccountId}/pages/projects/${CFG.cfPagesProject}/deployments`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${CFG.cfToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ branch: CFG.ghBranch || "main" }),
      }
    );
    const j = await r.json().catch(() => ({}));
    if (j?.success) {
      log(`build Pages dipicu (${j.result.short_id}) → menunggu antrean/build`);
      return j.result.short_id;
    }
    log(`trigger build gagal HTTP ${r.status}`);
  } catch (e) {
    log(`trigger build error: ${String(e).slice(0, 80)}`);
  }
  return null;
}

async function waitLive(url, { timeoutMs = 5 * 60 * 1000, intervalMs = 10_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
        headers: { "user-agent": "sbdental-seo-runner/1.0" },
      });
      lastStatus = res.status;
      if (res.ok) return { ok: true, status: res.status };
    } catch {
      /* jaringan belum siap — coba lagi */
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return { ok: false, status: lastStatus };
}

const log = (...a) => console.log("[tick]", ...a);

/* ----------------------------------------------------------------- main */

async function tick() {
  /**
   * `SEO_TICK_AT` = hook uji. Meng-override "sekarang" sehingga jalur publish
   * bisa diuji di luar jendela 09:00–16:00 WIB tanpa menunggu jam berjalan.
   * Contoh: SEO_TICK_AT=2026-11-13T09:05:00+07:00 node runner/tick.mjs
   * Sengaja TIDAK didokumentasikan sebagai fitur produksi.
   */
  const now = process.env.SEO_TICK_AT ? new Date(process.env.SEO_TICK_AT) : new Date();
  if (process.env.SEO_TICK_AT) log("UJI: waktu dipaksa →", now.toISOString());

  if (process.env.SEO_HALT === "1") {
    log("SEO_HALT=1 → berhenti (halt aktif)");
    return 0;
  }

  if (!inWindow(now)) {
    const meta = scheduleMeta(readQueue().items, now);
    log(
      `di luar jendela publish (WIB ${hm(now)}, window ${meta.window}) → tidak ada yang diterbitkan`
    );
    return 0;
  }

  const q = readQueue();
  const items = q.items || [];

  // 1) Sinkronkan slot hari ini dengan kondisi nyata.
  //    (Artikel yang terbit lebih awal — mis. uji manual — menyisakan slot
  //     bolong; tanpa resync, tick berikutnya menganggap "tidak ada yang jatuh
  //     tempo" padahal masih ada artikel siap terbit. Bug terbukti 13 Nov 02:00
  //     & 03:00 UTC: dua slot terlewat begitu saja.)
  const changed = resyncToday(items, { from: now });
  if (changed.length) {
    writeQueue(q);
    log(
      "jadwal hari ini disinkronkan:",
      changed.length,
      "item →",
      changed.map((i) => hm(new Date(i.publishAt))).join(",")
    );
  }

  // 2) Ambil item untuk slot ke-N hari ini (N = jumlah yang sudah terbit).
  const { item: due, slotIndex, publishedToday } = slotItem(items, now);
  if (!due) {
    const m = scheduleMeta(items, now);
    log(`tidak ada artikel siap terbit (sudah ${m.todayPublished}/${m.todayTotal} hari ini)`);
    return 0;
  }
  // Kalau slot ke-N sudah terisi (artikel terbit lebih awal), tick ini menyelisai.
  if (publishedToday > slotIndex) {
    const m = scheduleMeta(items, now);
    log(
      `slot ke-${publishedToday} sudah terisi (slot ${slotIndex + 1}) — ` +
        `tidak ada yang perlu diterbitkan (${m.todayPublished}/${m.todayTotal} hari ini)`
    );
    return 0;
  }

  log(
    `terbit sekarang (slot ${slotIndex + 1}/${SLOTS_PER_DAY}): "${due.keyword}"` +
      (due.publishAt ? ` → ${hm(new Date(due.publishAt))} WIB` : "")
  );

  // 3) LINT dulu — lindungi build CF Pages
  const src = join(CFG.contentPath, (due.slug || "") + ".mdx");
  if (!existsSync(src)) {
    const msg = `draft tidak ada di ${src} untuk "${due.keyword}"`;
    log("GAGAL:", msg);
    await notify("sbdental SEO tick: draft hilang", msg, "crit");
    return 1;
  }

  const tmp = mkdtempSync(join(tmpdir(), "sbdpub-"));
  try {
    const raw = readFileSync(src, "utf8");
    // lint melewatkan draft:true → salin dengan draft:false (persis seperti yang akan dipublish)
    writeFileSync(join(tmp, due.slug + ".mdx"), raw.replace(/^draft:\s*true\s*$/m, "draft: false"));
    const lint = await runLint(tmp);
    if (lint.code !== 0) {
      const msg = `lint GAGAL sebelum publish "${due.keyword}":\n${lint.out}`;
      log("GAGAL LINT → tidak jadi push (lindungi build landing)\n" + lint.out);
      await notify("sbdental SEO tick: lint gagal", msg, "crit");
      return 1;
    }
    log("lint OK → lanjut push");
  } finally {
    try {
      rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* abaikan */
    }
  }

  // 4) publish (tanpa ping IndexNow dulu — nunggu halaman hidup)
  const { publishBatch } = await import("../seo/publish.mjs");
  const res = await publishBatch({ only: [due.keyword], count: 1, skipIndexNow: true });
  const row = (res.results || []).find((r) => r.slug && r.slug !== "_indexnow");

  if (!row || row.ok === false || res.published === 0) {
    const msg =
      `publish "${due.keyword}" tidak sukses: ` +
      (row?.error || res.message || "tanpa detail");
    log("GAGAL:", msg);
    await notify("sbdental SEO tick: publish gagal", msg, "crit");
    return 1;
  }

  const url = row.url || `https://${CFG.siteHost}/blog/${row.slug}/`;
  log("push OK →", url);

  // 4b) picu build Pages lewat API (tidak bergantung webhook GitHub)
  await triggerPagesBuild(log);

  // 5) tunggu CF Pages selesai build
  const live = await waitLive(url);
  if (!live.ok) {
    const msg = `${url} belum hidup setelah 5 menit (status terakhir ${live.status}). IndexNow dilewati agar tidak mem-ping URL yang belum ada.`;
    log("PERHATIAN:", msg);
    await notify("sbdental SEO tick: build landing lambat", msg, "warn");
    return 1;
  }
  log("halaman hidup →", live.status);

  // jejak waktu untuk watchdog
  {
    const st = readState();
    st.lastPublishAt = new Date().toISOString();
    writeState(st);
  }

  // 6) ping IndexNow SETELAH halaman benar-benar ada
  let pinged = false;
  try {
    const { ping, hasIndexNow } = await import("../seo/indexnow.mjs");
    if (CFG.indexnowKey) {
      const r = await ping([url], CFG.indexnowKey.trim());
      pinged = r && r.sent > 0;
      log("IndexNow:", pinged ? "terkirim (" + r.sent + ")" : "gagal" + (r.error ? " — " + r.error : ""));
    } else {
      log("IndexNow: skip (INDEXNOW_KEY kosong)");
    }
  } catch (err) {
    log("IndexNow gagal:", err?.message || err);
  }

  // 7) ringkasan email singkat (ringan — laporan penuh tetap dari daily)
  const m = scheduleMeta(readQueue().items, new Date());
  log(`hari ini ${m.todayPublished}/${m.todayTotal} terbit · berikutnya ${m.nextAt ? hm(new Date(m.nextAt)) + " WIB" : "-"}`);
  if (m.todayPublished === m.todayTotal && m.todayTotal > 0) {
    await sendEmail({
      subject: `[sbdental SEO] Jadwal hari ini tuntas — ${m.todayTotal} artikel terbit`,
      text:
        `Jadwal publish hari ini selesai: ${m.todayTotal} artikel terbit pada ${m.window}.\n\n` +
        `Artikel terakhir: ${due.keyword}\n${url}\n\n` +
        `Dashboard: https://sbdental.beriklan.co.id\n`,
      html:
        `<div style="font-family:system-ui,sans-serif;color:#0f172a;max-width:560px">` +
        `<div style="background:#4f46e5;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0">` +
        `<strong>sbdental SEO · jadwal hari ini tuntas</strong></div>` +
        `<div style="border:1px solid #e2e8f0;border-top:0;padding:16px 20px;border-radius:0 0 10px 10px">` +
        `<p><b>${m.totalSlots || m.todayTotal} artikel</b> terbit pada ${m.window}.</p>` +
        `<p>Artikel terakhir: <a href="${url}">${due.keyword}</a></p>` +
        `<p><a href="https://sbdental.beriklan.co.id">Buka dashboard</a></p></div></div>`,
    }).then((r) => log("email ringkasan:", r.sent ? "terkirim" : r.reason || "gagal"));
  }

  return 0;
}

if (IS_MAIN) {
  try {
    process.exitCode = await tick();
  } catch (err) {
    console.error("[tick] exception:", err?.stack || err);
    process.exitCode = 1;
  }
}

export { tick, waitLive };
