#!/usr/bin/env node
/**
 * seo/mine-keywords.mjs — expand bank keyword: kurasi + lokal + audiens + masalah.
 *
 * Kenapa script, bukan ketikan manual:
 *   dimensi lokal/audiens/masalah bisa di-expand programatik → ratusan keyword
 *   tanpa membakar token, DAN konsisten aturan anti-thin-nya.
 *
 * Usage:
 *   node seo/mine-keywords.mjs            # tulis seo/queue.seed.json
 *   node seo/mine-keywords.mjs --dry-run  # hanya laporan, tidak menulis
 *   node seo/mine-keywords.mjs --merge    # gabung dgn seed lama (default: replace)
 *
 * Sumber:
 *   seo/pillars.json   — keyword kurasi per pilar (tulis manual)
 *   src/data/locations.json — 9 cabang (fakta lokal WAJIB untuk keyword lokal)
 *   src/data/services.json  — 6 layanan
 *
 * Anti-thin (dievaluasi di sini, sebelum masuk seed):
 *   1. dedup keyword persis (case+spasi)
 *   2. tuple (pillar, angle, subject, locale) wajib unik
 *   3. maks MAX_PER_ANGLE non-lokal per (pillar × angle)
 *   4. keyword lokal wajib punya cabang selaras → kalau tidak, REJECT
 *   5. tolak kalau mirip > SIM_THRESHOLD dgn keyword lain (trigram jaccard)
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const MAX_PER_ANGLE = 6; // non-lokal maks per (pillar × angle); gate kemiripan 0.72 tetap jaga jarak
const SIM_THRESHOLD = 0.72; // trigram jaccard → hanya blokir hampir-identik
// Keyword LOKAL tidak kena gate kemiripan & kapasitas angle.
// Guard-nya adalah gate "wajib punya cabang selaras" — artikel lokal berbeda
// karena isinya alamat/jam/layanan cabang yang berbeda, bukan karena kalimatnya.

/* --------------------------------------------------------------- konstanta */

/** Kota/kabupaten yang benar-benar dicakup SB Dental → cabang selaras. */
const CITIES = [
  { key: "bandung", label: "Bandung", branches: ["arcamanik", "sukajadi"] },
  { key: "cimahi", label: "Cimahi", branches: ["cimahi"] },
  { key: "bekasi", label: "Bekasi", branches: ["bekasi"] },
  { key: "depok", label: "Depok", branches: ["depok"] },
  { key: "karawang", label: "Karawang", branches: ["karawang"] },
  { key: "kab-bandung", label: "Kabupaten Bandung", branches: ["cinunuk", "bojongsoang", "kopo"] },
];

/** Angle lokal — tiap template menghasilkan artikel dengan H2/FAQ berbeda. */
const LOCAL_ANGLES = [
  { t: "klinik gigi terdekat di {c}", intent: "lokal", angle: "lokal", pillar: "cabang", p: 88 },
  { t: "klinik gigi buka hari minggu di {c}", intent: "bisnis", angle: "bisnis", pillar: "cabang", p: 84 },
  { t: "dokter gigi anak di {c}", intent: "untuk-siapa", angle: "untuk-siapa", pillar: "anak", p: 84 },
  { t: "klinik gigi buka sampai malam di {c}", intent: "bisnis", angle: "bisnis", pillar: "cabang", p: 80 },
  { t: "biaya scaling gigi di {c}", intent: "harga", angle: "harga", pillar: "harga", p: 86 },
  { t: "klinik gigi dengan dokter spesialis di {c}", intent: "bisnis", angle: "bisnis", pillar: "cabang", p: 80 },
  { t: "perawatan gigi anak di {c}", intent: "untuk-siapa", angle: "untuk-siapa", pillar: "anak", p: 80 },
  { t: "cara ke klinik gigi di {c}", intent: "howto", angle: "howto", pillar: "cabang", p: 74 },
  { t: "biaya pasang behel di {c}", intent: "harga", angle: "harga", pillar: "harga", p: 84 },
  { t: "klinik gigi buka sabtu di {c}", intent: "bisnis", angle: "bisnis", pillar: "cabang", p: 76 },
  { t: "dokter gigi spesialis orthodonti di {c}", intent: "bisnis", angle: "bisnis", pillar: "behel", p: 78 },
  { t: "klinik gigi untuk lansia di {c}", intent: "untuk-siapa", angle: "untuk-siapa", pillar: "protesis", p: 76 },
  { t: "perawatan saluran akar di {c}", intent: "lokal", angle: "lokal", pillar: "akar", p: 78 },
  { t: "klinik gigi dengan dokter gigi anak di {c}", intent: "untuk-siapa", angle: "untuk-siapa", pillar: "anak", p: 78 },
];

/** Layanan uang-page — tiap layanan × angle yang membaca natural. */
const SERVICES = [
  ["scaling gigi", "/layanan/scalling"],
  ["bleaching gigi", "/layanan/bleaching"],
  ["dental spa", "/layanan/dental-spa"],
  ["pasang behel", "/layanan/orthodontics"],
  ["konsultasi dokter gigi", "/layanan/konsultasi-dokter-gigi-profesional"],
  ["perawatan saluran akar", "/layanan/perawatan-saluran-akar"],
];
const SERVICE_TMPL = [
  { t: "biaya {s}", intent: "harga", angle: "harga", p: 84 },
  { t: "berapa lama proses {s}", intent: "frekuensi", angle: "frekuensi", p: 80 },
  { t: "{s} perlu berapa kali", intent: "frekuensi", angle: "frekuensi", p: 76 },
  { t: "persiapan sebelum {s}", intent: "howto", angle: "howto", p: 80 },
  { t: "perawatan setelah {s}", intent: "pasca", angle: "pasca", p: 82 },
  { t: "apakah {s} aman dilakukan", intent: "mitos", angle: "mitos", p: 78 },
  { t: "{s} cocok untuk siapa", intent: "untuk-siapa", angle: "untuk-siapa", p: 76 },
  { t: "tanda Anda membutuhkan {s}", intent: "gejala", angle: "gejala", p: 80 },
];

/** Prosedur nyata di klinik (tak semua ada di services.json, tapi benar-benar dicari). */
const PROCEDURES = [
  ["tambal gigi", "/layanan/konsultasi-dokter-gigi-profesional", 90],
  ["cabut gigi", "/layanan/konsultasi-dokter-gigi-profesional", 88],
  ["sealant gigi", "/layanan/konsultasi-dokter-gigi-profesional", 80],
  ["fluoridasi gigi", "/layanan/konsultasi-dokter-gigi-profesional", 76],
  ["pemeriksaan rontgen gigi", "/layanan/konsultasi-dokter-gigi-profesional", 78],
  ["kontrol gigi rutin", "/layanan/konsultasi-dokter-gigi-profesional", 84],
];
const PROCEDURE_TMPL = [
  { t: "{s} itu apa", intent: "definisi", angle: "definisi", p: 0 },
  { t: "biaya {s}", intent: "harga", angle: "harga", p: -4 },
  { t: "kapan perlu {s}", intent: "howto", angle: "howto", p: -2 },
  { t: "perawatan setelah {s}", intent: "pasca", angle: "pasca", p: -6 },
  { t: "apakah {s} sakit", intent: "mitos", angle: "mitos", p: -6 },
];

/** Pasangan pembanding — tiap pasang = satu artikel "A vs B". */
const COMPARISONS = [
  ["tambal gigi", "cabut gigi", "darurat", 84],
  ["crown gigi", "veneer gigi", "estetika", 82],
  ["sealant gigi", "fluoridasi gigi", "anak", 78],
  ["gigi palsu lepasan", "gigi palsu tetap", "protesis", 80],
  ["perawatan saluran akar", "cabut gigi", "akar", 86],
  ["scaling ultrasonik", "scaling manual", "scaling", 76],
  ["konsultasi dokter gigi umum", "dokter gigi spesialis", "umum", 74],
  ["pasta gigi fluoride", "pasta gigi herbal", "umum", 70],
];

/** Audiens × subjek pilar (hanya paduan yang memang masuk akal). */
const AUDIENCES = [
  { key: "anak", label: "anak", pillars: ["umum", "estetika", "behel", "scaling", "darurat"] },
  { key: "remaja", label: "remaja", pillars: ["behel", "estetika", "umum"] },
  { key: "dewasa", label: "dewasa", pillars: ["behel", "estetika", "scaling", "akar", "protesis"] },
  { key: "lansia", label: "lansia", pillars: ["protesis", "umum", "scaling", "darurat"] },
  { key: "ibu-hamil", label: "ibu hamil", pillars: ["scaling", "estetika", "umum", "darurat"] },
  { key: "perokok", label: "perokok", pillars: ["scaling", "umum", "darurat"] },
];
const AUDIENCE_TMPL = [
  { t: "{a} perlu {s}", intent: "untuk-siapa", angle: "untuk-siapa", p: 74 },
  { t: "{s} untuk {a}", intent: "untuk-siapa", angle: "untuk-siapa", p: 78 },
  { t: "perawatan gigi {a}", intent: "untuk-siapa", angle: "untuk-siapa", p: 80 },
];

/** Long-tail berbasis masalah/gejala — tiap masalah = artikel tersendiri. */
const PROBLEMS = [
  ["gigi berlubang", "gejala", "gejala", "umum", 88],
  ["gigi goyang", "gejala", "gejala", "umum", 86],
  ["bau mulut", "gejala", "gejala", "umum", 86],
  ["gusi berdarah", "gejala", "gejala", "scaling", 86],
  ["gigi sensitif", "gejala", "gejala", "umum", 84],
  ["gigi retak", "gejala", "gejala", "darurat", 82],
  ["gigi copot", "gejala", "gejala", "darurat", 82],
  ["sariawan berulang", "gejala", "gejala", "darurat", 80],
  ["gigi berwarna kuning", "gejala", "gejala", "estetika", 82],
  ["gigi berdesis", "gejala", "gejala", "darurat", 76],
  ["mulut kering", "gejala", "gejala", "umum", 76],
  ["nyeri sampai telinga", "gejala", "gejala", "akar", 78],
  ["pembengkakan di gusi", "gejala", "gejala", "akar", 80],
  ["gigi bengkak", "gejala", "gejala", "darurat", 82],
];
const PROBLEM_TMPL = [
  { t: "penyebab {m}", intent: "gejala", angle: "gejala", p: 0 },
  { t: "cara mengatasi {m}", intent: "howto", angle: "howto", p: -2 },
  { t: "apakah {m} berbahaya", intent: "mitos", angle: "mitos", p: -6 },
];

/** Preventive / howto long-tail. */
const HOWTO_EXTRA = [
  ["cara menghilangkan plak gigi", "umum", 84],
  ["cara menguatkan gigi", "umum", 80],
  ["cara mencegah sariawan", "darurat", 78],
  ["cara memilih pasta gigi", "umum", 76],
  ["cara menghilangkan kerak kuning di gigi", "estetika", 80],
  ["cara merawat mulut setelah cabut gigi", "darurat", 82],
  ["cara merawat gigi setelah tambal", "darurat", 80],
  ["cara mengatasi gigi susu anak berlubang", "anak", 82],
  ["cara menjaga kesehatan gusi", "scaling", 82],
  ["cara mencegah gigi ompong pada dewasa", "protesis", 78],
  ["cara meredakan gusi bengkak", "scaling", 80],
  ["cara membersihkan karang gigi di rumah", "scaling", 84],
  ["cara mengatasi napas bau", "umum", 82],
  ["cara merawat gigi tiruan", "protesis", 78],
  ["cara menjaga gigi tetap rapi tanpa behel", "behel", 76],
  ["cara mengetahui gigi butuh tindakan", "umum", 78],
  ["cara mengurangi rasa takut ke dokter gigi", "cabang", 76],
  ["cara menyiapkan budget perawatan gigi", "harga", 74],
];

/* ---------------------------------------------------------------- helpers */

const norm = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function trigrams(s) {
  const t = " " + norm(s) + " ";
  const set = new Set();
  for (let i = 0; i < t.length - 2; i++) set.add(t.slice(i, i + 3));
  return set;
}

function similarity(a, b) {
  const A = trigrams(a),
    B = trigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

function slugify(s) {
  return norm(s)
    .split(" ")
    .filter(Boolean)
    .join("-");
}

/* ------------------------------------------------------------------ mine */

function mine() {
  const pillars = JSON.parse(readFileSync(join(HERE, "pillars.json"), "utf8")).pillars;
  const locations = JSON.parse(readFileSync(join(ROOT, "src/data/locations.json"), "utf8"));
  const branchBySlug = Object.fromEntries(locations.map((l) => [l.slug, l]));

  const out = [];
  const rejected = [];
  const seen = new Set();
  const angleCount = new Map(); // "pillar|angle|subjekkey" → n (non-lokal)

  const push = (kw, intent, priority, angle, pillar, extra = {}, opts = {}) => {
    const key = norm(kw);
    if (!key || seen.has(key)) {
      rejected.push({ kw, why: "duplikat" });
      return;
    }
    if (!opts.local) {
      // gate kemiripan trigram (non-lokal saja)
      for (const existing of out) {
        if (!existing.locale && similarity(existing.keyword, kw) > SIM_THRESHOLD) {
          rejected.push({
            kw,
            why: "mirip " + Math.round(similarity(existing.keyword, kw) * 100) + "% dgn " + existing.keyword,
          });
          return;
        }
      }
      // gate kapasitas angle per (pillar × angle)
      const ak = `${pillar}|${angle}`;
      const n = angleCount.get(ak) || 0;
      if (n >= MAX_PER_ANGLE) {
        rejected.push({ kw, why: `angle ${angle} penuh (${n}/${MAX_PER_ANGLE}) di pilar ${pillar}` });
        return;
      }
      angleCount.set(ak, n + 1);
    }
    // gate lokal: wajib punya cabang selaras
    if (opts.local) {
      if (!extra.branches || !extra.branches.length) {
        rejected.push({ kw, why: "lokal tanpa cabang selaras" });
        return;
      }
      const valid = extra.branches.filter((b) => branchBySlug[b]);
      if (!valid.length) {
        rejected.push({ kw, why: "cabang tidak dikenal di locations.json" });
        return;
      }
      extra.branches = valid;
    }

    seen.add(key);
    out.push({
      keyword: kw,
      pillar,
      intent,
      priority: priority + (opts.local ? 4 : 0), // lokal lebih relevan lokal → naik sedikit
      angle,
      slug: slugify(kw),
      ...extra,
    });
  };

  // 1) kurasi manual
  for (const p of pillars) {
    for (const [kw, intent, prio, angle] of p.keywords) {
      push(kw, intent, prio, angle, p.id, { subject: p.subjects[0], money: p.money });
    }
  }

  // 2) lokal: kota × angle
  for (const c of CITIES) {
    for (const a of LOCAL_ANGLES) {
      push(a.t.replace("{c}", c.label), a.intent, a.p, a.angle, a.pillar, {
        subject: "klinik gigi " + c.label,
        locale: c.key,
        localeLabel: c.label,
        branches: c.branches,
      }, { local: true });
    }
  }

  // 3) [DIBUHAKAN] area per cabang sengaja TIDAK dibuat — duplikat /cabang/<slug>
  //    (money page). Blog lokal cukup di level kota (butuh fakta cabang berbeda).

  // 4) audiens × subjek pilar
  for (const a of AUDIENCES) {
    for (const p of pillars) {
      if (!a.pillars.includes(p.id)) continue;
      const subj = p.subjects[0];
      for (const t of AUDIENCE_TMPL) {
        const kw = t.t.replace("{a}", a.label).replace("{s}", subj);
        push(kw, t.intent, t.p + 4, t.angle, p.id, { subject: subj, audience: a.label, money: p.money });
      }
    }
  }

  // 5) masalah/gejala
  for (const [m, intent, angle, pillar, prio] of PROBLEMS) {
    const p = pillars.find((x) => x.id === pillar);
    for (const t of PROBLEM_TMPL) {
      push(t.t.replace("{m}", m), t.intent, prio + t.p, t.angle, pillar, {
        subject: m,
        problem: m,
        money: p ? p.money : "/layanan/konsultasi-dokter-gigi-profesional",
      });
    }
  }

  // 6) howto tambahan
  for (const [kw, pillar, prio] of HOWTO_EXTRA) {
    const p = pillars.find((x) => x.id === pillar);
    push(kw, "howto", prio, "howto", pillar, {
      subject: kw,
      money: p ? p.money : "/layanan/konsultasi-dokter-gigi-profesional",
    });
  }

  // 7) layanan × angle
  for (const [svc, money] of SERVICES) {
    const p = pillars.find((x) => x.money === money) || pillars[0];
    for (const t of SERVICE_TMPL) {
      push(t.t.replace("{s}", svc), t.intent, t.p, t.angle, p.id, {
        subject: svc,
        money,
      });
    }
  }

  // 8) prosedur × angle
  for (const [proc, money, prio] of PROCEDURES) {
    const p = pillars.find((x) => x.money === money) || pillars[0];
    for (const t of PROCEDURE_TMPL) {
      push(t.t.replace("{s}", proc), t.intent, prio + t.p, t.angle, p.id, {
        subject: proc,
        money,
      });
    }
  }

  // 9) pasangan pembanding → satu artikel "A vs B"
  for (const [a, b, pillar, prio] of COMPARISONS) {
    const p = pillars.find((x) => x.id === pillar);
    push(`perbedaan ${a} dan ${b}`, "bandingan", prio, "bandingan", pillar, {
      subject: `${a} vs ${b}`,
      pair: [a, b],
      money: p ? p.money : "/layanan/konsultasi-dokter-gigi-profesional",
    });
    push(`${a} atau ${b} mana yang lebih baik`, "bandingan", prio - 6, "bandingan", pillar, {
      subject: `${a} vs ${b}`,
      pair: [a, b],
      money: p ? p.money : "/layanan/konsultasi-dokter-gigi-profesional",
    });
  }

  out.sort((a, b) => b.priority - a.priority || a.keyword.localeCompare(b.keyword));
  return { out, rejected, pillars };
}

/* ------------------------------------------------------------------- main */

const dry = process.argv.includes("--dry-run");
const merge = process.argv.includes("--merge");

const { out, rejected, pillars } = mine();

const byPillar = {};
const byIntent = {};
for (const k of out) {
  byPillar[k.pillar] = (byPillar[k.pillar] || 0) + 1;
  byIntent[k.intent] = (byIntent[k.intent] || 0) + 1;
}

console.log("[mine] keyword   :", out.length);
console.log("[mine] ditolak   :", rejected.length);
console.log("[mine] per pilar :", JSON.stringify(byPillar));
console.log("[mine] per intent:", JSON.stringify(byIntent));
console.log("[mine] lokal     :", out.filter((k) => k.locale).length);

if (rejected.length) {
  const why = {};
  for (const r of rejected) why[r.why.replace(/\s*\(.*/, "").replace(/ .*/, "")] = (why[r.why.replace(/\s*\(.*/, "").replace(/ .*/, "")] || 0) + 1;
  console.log("[mine] alasan tolak:", JSON.stringify(why));
}

if (!dry) {
  const target = join(HERE, "queue.seed.json");
  let payload;
  if (merge && existsSync(target)) {
    const old = JSON.parse(readFileSync(target, "utf8"));
    const oldItems = Array.isArray(old) ? old : old.items || old.keywords || [];
    const map = new Map(out.map((k) => [k.keyword, k]));
    for (const o of oldItems) if (!map.has(o.keyword)) map.set(o.keyword, o);
    payload = { _meta: { version: 2, generatedAt: new Date().toISOString(), source: "mine-keywords.mjs" }, items: [...map.values()] };
  } else {
    payload = { _meta: { version: 2, generatedAt: new Date().toISOString(), source: "mine-keywords.mjs" }, items: out };
  }
  writeFileSync(target, JSON.stringify(payload, null, 2));
  console.log("[mine] ditulis   :", target, `(${payload.items.length} item)`);
}
