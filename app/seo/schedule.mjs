/**
 * seo/schedule.mjs — jadwal publish harian: 09:00–16:00 WIB, 1 artikel per jam.
 *
 * Kenapa jam berjalan di WIB lalu dikonversi:
 *   - Host Coolify TZ = UTC (jebakan #14 di coolify.md)
 *   - Semua logika jadwal HARUS di WIB agar client melihat "jam 9 pagi"
 *   - Konversi dilakukan dengan Intl (tanpa dependensi TZ database)
 *
 * Slot hari ini (WIB): 09,10,11,12,13,14,15,16 → maksimal 8 artikel/hari.
 * Di luar jendela (malam / sebelum 09:00) tidak ada yang jatuh tempo.
 */

import { CFG } from "../runner/lib/config.mjs";

export const PUBLISH_START_HOUR = 8; // WIB (slot pertama 08:00)
export const PUBLISH_END_HOUR = 15; // WIB (inklusif → 8 slot: 08:00–15:00)
export const SLOTS_PER_DAY = PUBLISH_END_HOUR - PUBLISH_START_HOUR + 1; // 8

const TZ = CFG.tz || "Asia/Jakarta";

/** YYYY-MM-DD pada zona TZ tertentu. */
export function dayKey(date = new Date(), tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(date);
}

/** Jam + menit dalam zona TZ tertentu → "09:00". */
export function hm(date, tz = TZ) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** Jam berjalan (0-23) pada zona TZ tertentu. */
export function hourIn(date, tz = TZ) {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(date)
  );
}

/**
 * Date objek untuk slot ke-`index` (0-based) hari `day` (YYYY-MM-DD), jam WIB.
 * Menghasilkan ISO string yang benar walau host UTC.
 */
export function slotIso(day, index, tz = TZ) {
  const hour = PUBLISH_START_HOUR + index;
  if (hour > PUBLISH_END_HOUR) return null;
  // Bangun wall-clock WIB lalu konversi ke UTC.
  // Cari offset WIB = +07:00 secara eksplisit (WIB tidak pernah DST).
  const [y, m, d] = String(day).split("-").map(Number);
  const utcMs = Date.UTC(y, m - 1, d, hour, 0, 0) - 7 * 3600 * 1000;
  const iso = new Date(utcMs).toISOString();
  return iso;
}

/** Slot hari ini yang berikutnya dari `from` (default: sekarang). Null kalau sudah lewat 16:00. */
export function nextSlot(from = new Date()) {
  const today = dayKey(from);
  const h = hourIn(from);
  for (let i = 0; i < SLOTS_PER_DAY; i++) {
    const iso = slotIso(today, i);
    if (iso && new Date(iso) > from) return iso;
  }
  // besok slot pertama (09:00 WIB)
  const tmr = dayKey(new Date(from.getTime() + 24 * 3600 * 1000));
  return slotIso(tmr, 0);
}

/**
 * Apakah sekarang berada di dalam jendela publish (09:00–16:00 WIB)?
 * Dipakai runner/tick.mjs untuk menentukan layak tidaknya publish.
 */
export function inWindow(now = new Date()) {
  const h = hourIn(now);
  return h >= PUBLISH_START_HOUR && h <= PUBLISH_END_HOUR;
}

/**
 * Jadwalkan item queue yang belum punya `publishAt`.
 * Urutan: approved dulu, lalu draft; di dalamnya priority desc.
 * Mengembalikan array item yang diubah (sudah dimutasi, TIDAK ditulis ke disk).
 */
export function assignSchedule(items, { from = new Date(), limit = SLOTS_PER_DAY } = {}) {
  const today = dayKey(from);
  const assigned = [];
  let slot = 0;

  // Slot hari ini yang belum terpakai item lain
  const taken = new Set(
    items
      .filter((i) => i.publishAt && dayKey(new Date(i.publishAt)) === today)
      .map((i) => i.publishAt)
  );

  // Hanya `approved` yang layak dijadwalkan. Mode auto-approve mengubah draft →
  // approved dulu di daily.mjs, jadi tetap terjadwal. Mode review (SEO_AUTO_APPROVE=0)
  // membuat draft TIDAK terjadwal sampai di-approve manual — konsisten dengan
  // publishBatch yang hanya menerima `approved`.
  const pool = items
    .filter((i) => !i.publishAt && i.status === "approved")
    .sort((a, b) => {
      const w = { approved: 0, draft: 1 };
      if (w[a.status] !== w[b.status]) return w[a.status] - w[b.status];
      /* Non-kota dulu: varian kota (locale terisi) menyusul supaya tidak mendominasi
         antrean publish dan risiko konten mirip antar kota tertunda. */
      const la = a.locale ? 1 : 0;
      const lb = b.locale ? 1 : 0;
      if (la !== lb) return la - lb;
      return (b.priority || 0) - (a.priority || 0) || String(a.keyword).localeCompare(String(b.keyword));
    });

  for (const item of pool) {
    if (assigned.length >= limit) break;
    let iso = null;
    while (slot < SLOTS_PER_DAY) {
      const cand = slotIso(today, slot++);
      if (cand && !taken.has(cand)) {
        iso = cand;
        break;
      }
    }
    if (!iso) break;
    item.publishAt = iso;
    taken.add(iso);
    assigned.push(item);
  }
  return assigned;
}

/** Item yang sudah jatuh tempo (publishAt <= now, status masih bisa publish). */
export function dueItem(items, now = new Date()) {
  return (
    items
      .filter(
        (i) =>
          i.publishAt &&
          new Date(i.publishAt) <= now &&
          i.status === "approved"  // selaras dgn publishBatch (hanya approved)
      )
      .sort((a, b) => String(a.publishAt).localeCompare(String(b.publishAt)))[0] || null
  );
}

/**
 * Item yang harus terbit pada slot jam ini — dengan urutan "slot ke-N hari ini".
 *
 * ⚠️ Bug lama (terbukti 2026-11-13 02:00 & 03:00 UTC):
 *   `dueItem()` memakai `publishAt <= now`. Kalau sebuah slot sudah terisi
 *   oleh publikasi LEBIH AWAL (mis. uji manual), item itu jadi `published`
 *   → tidak lagi memenuhi syarat → slot berikutnya kosong → tick berbunyi
 *   "tidak ada yang jatuh tempo" padahal masih ada artikel siap terbit.
 *   Akibatnya quota harian tidak terpenuhi.
 *
 * Fix: hitung **slot ke-N hari ini** (N = jamWIB - 9), lalu ambil item
 * `approved` ke-(N+1) berdasarkan urutan publishAt — item yang belum
 * dipublish di slot mana pun. Item tanpa `publishAt` pun ikut dihitung
 * (diurutkan di akhir) supaya tidak menggantung selamanya.
 *
 * @param {Array} items
 * @param {Date} now
 * @returns {{ item: object|null, slotIndex: number, publishedToday: number }}
 */
export function slotItem(items, now = new Date()) {
  const today = dayKey(now);
  const h = hourIn(now);
  const slotIndex = Math.max(0, h - PUBLISH_START_HOUR); // 0-based
  const publishedToday = items.filter(
    (i) => i.publishedAt && dayKey(new Date(i.publishedAt)) === today
  ).length;

  // Kandidat: approved, belum published hari ini, urut publishAt (terlama dulu),
  // item tanpa publishAt di akhir.
  const candidates = items
    .filter((i) => i.status === "approved")
    .filter((i) => !(i.publishedAt && dayKey(new Date(i.publishedAt)) === today))
    .sort((a, b) => {
      const pa = a.publishAt || "9999";
      const pb = b.publishAt || "9999";
      if (pa !== pb) return pa.localeCompare(pb);
      const la = a.locale ? 1 : 0;
      const lb = b.locale ? 1 : 0;
      if (la !== lb) return la - lb;
      return (b.priority || 0) - (a.priority || 0) || String(a.keyword).localeCompare(String(b.keyword));
    });

  // Target: sudah terbit hari ini = publishedToday, jadi ambil kandidat ke-(publishedToday)
  const item = candidates[0] || null;
  return { item, slotIndex, publishedToday };
}

/**
 * Jadwal ulang slot HARI INI berdasarkan kondisi nyata.
 *
 * Sebelumnya `assignSchedule` hanya mengisi slot yang masih kosong → kalau ada
 * artikel terbit lebih awal (uji manual), slot jam-nya jadi bolong dan
 * jadwal tidak sinkron dengan realita.
 *
 * Fix: atur ulang `publishAt` untuk sisa artikel `approved` mulai dari slot
 * ke-(jumlah yang sudah terbit hari ini), sehingga:
 *   - slot selalu terisi berurutan
 *   - dashboard menampilkan jadwal yang benar
 *   - artikel tanpa publishAt pun dapat jadwal (tidak menggantung)
 *
 * @returns {Array} item yang berubah
 */
export function resyncToday(items, { from = new Date() } = {}) {
  const today = dayKey(from);
  const publishedToday = items.filter(
    (i) => i.publishedAt && dayKey(new Date(i.publishedAt)) === today
  ).length;

  // Kosongkan jadwal hari ini untuk yang belum terbit
  for (const i of items) {
    if (i.publishAt && dayKey(new Date(i.publishAt)) === today && i.status !== "published") {
      i.publishAt = null;
    }
  }

  const pool = items
    .filter((i) => i.status === "approved")
    .sort((a, b) => {
      const pa = a.publishAt || "9999";
      const pb = b.publishAt || "9999";
      if (pa !== pb) return pa.localeCompare(pb);
      const la = a.locale ? 1 : 0;
      const lb = b.locale ? 1 : 0;
      if (la !== lb) return la - lb;
      return (b.priority || 0) - (a.priority || 0) || String(a.keyword).localeCompare(String(b.keyword));
    });

  const changed = [];
  for (let s = publishedToday; s < SLOTS_PER_DAY; s++) {
    const item = pool[s - publishedToday];
    if (!item) break;
    const iso = slotIso(today, s);
    if (!iso) break;
    if (item.publishAt !== iso) {
      item.publishAt = iso;
      changed.push(item);
    }
  }
  return changed;
}

/** Ringkasan jadwal untuk dashboard. */
export function scheduleMeta(items, now = new Date()) {
  const today = dayKey(now);
  const todays = items
    .filter((i) => i.publishAt && dayKey(new Date(i.publishAt)) === today)
    .sort((a, b) => String(a.publishAt).localeCompare(String(b.publishAt)));
  const done = todays.filter((i) => i.status === "published").length;
  const pending = todays.filter((i) => i.status !== "published");
  const next = pending.find((i) => new Date(i.publishAt) > now) || pending[0] || null;
  return {
    window: PUBLISH_START_HOUR + ":00–" + PUBLISH_END_HOUR + ":00 WIB",
    slots: SLOTS_PER_DAY,
    todayTotal: todays.length,
    todayPublished: done,
    nextAt: next ? next.publishAt : null,
    nextKeyword: next ? next.keyword : null,
    inWindow: inWindow(now),
    currentHour: hourIn(now),
  };
}
