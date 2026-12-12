#!/usr/bin/env node
/**
 * seo/enrich-facts.mjs — perkaya pool fakta pakai MiniMax (hemat token).
 *
 * Masalah yang diselesaikan:
 *   55 paragraf untuk 536 keyword → paragraf sama dipakai 23–48× → duplicate content.
 *   Gerbang `MAX_SECTION_REUSE` (compose.mjs) menahan generate saat pool habis;
 *   script ini menambah section baru supaya generate bisa jalan lagi.
 *
 * Cara hemat:
 *   - N section dalam SATU panggilan (default 4) → ~25 panggilan untuk ~100 section
 *   - model `MiniMax-M3.1-Flash` (paling murah); ganti dengan --model MiniMax-M3 untuk kualitas
 *   - hanya menulis section yang LOLOS validasi (H2 unik, ≥3 paragraf, tanpa klaim terlarang)
 *
 * Usage:
 *   node seo/enrich-facts.mjs --pillar scaling --n 4
 *   node seo/enrich-facts.mjs --all --n 3 --model MiniMax-M3.1-Flash
 *   node seo/enrich-facts.mjs --all --dry-run          # hanya tampilkan rencana
 */

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FACTS_DIR = join(HERE, "facts");

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const API_KEY = process.env.MINIMAX_API_KEY || "";
const BASE = "https://api.minimax.io/anthropic/v1";
const MODEL = val("--model", "MiniMax-M3.1-Flash");

/* Provider-agnostic: kalau SEO_LLM_BASE_URL + SEO_LLM_API_KEY + SEO_LLM_MODEL
 * diisi → pakai endpoint OpenAI-compatible (Qwen Token Plan / GLM / Hunyuan /
 * DeepSeek / apa pun yg kompatibel). Kalau tidak → turun ke MiniMax.
 * Dipisah supaya top-up pool bisa jalan walau MiniMax kehabisan kredit,
 * dan seamlessly pindah ke key baru begitu klien kasihkan. */
const OPENAI_BASE = (process.env.SEO_LLM_BASE_URL || "").replace(/\/+$/, "");
const OPENAI_KEY = process.env.SEO_LLM_API_KEY || "";
const OPENAI_MODEL = process.env.SEO_LLM_MODEL || "";
const USE_OPENAI = Boolean(OPENAI_BASE && OPENAI_KEY && OPENAI_MODEL);
const OPENAI_MAX_TOKENS = Number(process.env.SEO_LLM_MAX_TOKENS || 9000);

// n=2 per panggilan: M3.1-Flash memakai "adaptive thinking" (~7k token) yang
// tidak skala linier — n=4 membuat model kehabisan budget sebelum menulis teks
// (terukur: stop=max_tokens, content=["thinking"], teks kosong).
const N = Number(val("--n", 2));
const DRY = has("--dry-run");

if (!USE_OPENAI && !API_KEY) {
  console.error(
    "[enrich] tidak ada kredensial LLM. Isi salah satu:\n" +
      "  (A) generic  : SEO_LLM_BASE_URL + SEO_LLM_API_KEY + SEO_LLM_MODEL\n" +
      "  (B) MiniMax  : MINIMAX_API_KEY"
  );
  process.exit(1);
}

/* --------------------------------------------------------------- validasi */

const FORBIDDEN = /\b(di\s*jamin|jaminan\s*100|100\s*%\s*aman|terbaik\s+di\s+indonesia|terjamin)\b/i;
const PRICE = /\brp\s?\d|\d{1,3}[.,]\d{3}\b/i;

function validateSections(arr, existingH2) {
  const out = [];
  const problems = [];
  if (!Array.isArray(arr)) return { out, problems: ["bukan array"] };
  for (const s of arr) {
    const h2 = String(s?.h2 || "").trim();
    const paras = Array.isArray(s?.paras) ? s.paras.map((p) => String(p).trim()).filter(Boolean) : [];
    if (!h2 || h2.length < 8) { problems.push("h2 terlalu pendek/kosong"); continue; }
    if (existingH2.has(h2.toLowerCase())) { problems.push("h2 duplikat: " + h2.slice(0, 40)); continue; }
    if (paras.length < 3) { problems.push("paragraf <3: " + h2.slice(0, 40)); continue; }
    const words = paras.join(" ").split(/\s+/).length;
    if (words < 130) { problems.push(`terlalu pendek (${words} kata): ${h2.slice(0, 40)}`); continue; }
    const body = paras.join(" ");
    if (FORBIDDEN.test(body)) { problems.push("klaim terlarang: " + h2.slice(0, 40)); continue; }
    if (PRICE.test(body)) { problems.push("ada angka harga: " + h2.slice(0, 40)); continue; }
    if (/[぀-ヿ一-鿿가-힯]/.test(body)) { problems.push("ada karakter CJK: " + h2.slice(0, 40)); continue; }
    out.push({
      id: "x" + Math.random().toString(36).slice(2, 8),
      h2,
      tags: (() => {
        const raw = Array.isArray(s.tags) ? s.tags.map((t) => String(t).toLowerCase().trim()) : [];
        // paksa ke daftar tag yang dikenali compose (menentukan angle→section matching)
        const kept = raw.filter((t) => ALLOWED_TAGS.some((a) => t.includes(a)));
        const mapped = kept.map((t) => ALLOWED_TAGS.find((a) => t.includes(a)) || t);
        return mapped.length ? [...new Set(mapped)] : ["umum"];
      })(),
      paras,
    });
  }
  return { out, problems };
}

/* ------------------------------------------------------------------- LLM */

const BALANCE_HINT =
  " (kredit LLM habis — top up akun provider, atau ganti ke key lain lewat SEO_LLM_*)";

function errMsg(res, data) {
  const msg =
    data?.error?.message || data?.error?.status_msg || data?.base_resp?.status_msg || JSON.stringify(data).slice(0, 300);
  const code = data?.base_resp?.status_code;
  const isBalance =
    res === 402 ||
    code === 1008 ||
    /insufficient|balance|quota|too many requests/i.test(String(msg));
  return "HTTP " + res + ": " + msg + (isBalance ? BALANCE_HINT : "");
}

async function ask(prompt, system, maxTokens = 9000) {
  /* (A) endpoint OpenAI-compatible — provider bebas */
  if (USE_OPENAI) {
    const res = await fetch(`${OPENAI_BASE}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${OPENAI_KEY}` },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        max_tokens: maxTokens,
        temperature: 0.5,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(180000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(errMsg(res.status, data));
    const msg = data?.choices?.[0]?.message || {};
    // beberapa model reasoning: jawaban akhir ada di content, proses berpikir
    // di reasoning_content — pakai content dulu, fallback reasoning_content.
    const text = String(msg.content || msg.reasoning_content || "").trim();
    if (!text) throw new Error("balasan kosong dari " + OPENAI_MODEL);
    return { text, usage: data?.usage };
  }

  /* (B) MiniMax (anthropic-compatible) */
  const res = await fetch(`${BASE}/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      temperature: 0.5,
      system,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(180000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errMsg(res.status, data));
  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
  if (!text.trim()) throw new Error("balasan kosong dari " + MODEL);
  return { text, usage: data.usage };
}

function parseJson(text) {
  const m = text.match(/\[[\s\S]*\]|\{[\s\S]*\}/);
  if (!m) throw new Error("tidak ada JSON di balasan");
  return JSON.parse(m[0]);
}

const ALLOWED_TAGS = [
  "definisi","howto","mitos","harga","bandingan","gejala","frekuensi",
  "lokal","untuk-siapa","pasca","bisnis","umum",
];

const SYSTEM = `Anda penulis fakta medis gigi berbahasa Indonesia untuk klinik gigi SB Dental.
Keluarkan HANYA JSON valid, tanpa markdown, tanpa penjelasan.
Aturan keras:
- Setiap objek: {"h2": "...", "tags": [...], "paras": ["...", "...", "..."]}
- tepat 3 paragraf per objek, tiap paragraf 55-80 kata
- tag hanya dari: definisi howto mitos harga bandingan gejala frekuensi lokal untuk-siapa pasca bisnis
- H2 harus deskriptif (bukan pertanyaan), 4-9 kata
- DILARANG: angka harga (Rp...), kata "dijamin/jaminan 100/100% aman/terjamin/terbaik di indonesia"
- DILARANG karakter Tionghoa/Latin acak, kata tidak senonoh, mengarang statistik/studi/persentase
- Tulis netral, faktual, gaya klinik (bukan promosi)`;

/* ------------------------------------------------------------------- main */

function loadPillars() {
  const out = {};
  for (const f of readdirSync(FACTS_DIR).filter((x) => x.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(join(FACTS_DIR, f), "utf8"));
    const p = d.pool || d;
    for (const [k, v] of Object.entries(p)) if (!k.startsWith("_")) out[k] = { file: f, data: v };
  }
  return out;
}

const pillars = loadPillars();
const targets = has("--all")
  ? Object.keys(pillars)
  : [val("--pillar", "")].filter((p) => pillars[p]);

if (!targets.length) {
  console.error("[enrich] pilar tidak dikenal. Tersedia:", Object.keys(pillars).join(", "));
  process.exit(1);
}

console.log(
  `[enrich] model=${USE_OPENAI ? OPENAI_MODEL : MODEL} · n=${N}/pilar · pilar=${targets.join(", ")}`
);

for (const p of targets) {
  const { file, data } = pillars[p];
  const existingH2 = new Set((data.sections || []).map((s) => s.h2.toLowerCase()));
  const existingIds = (data.sections || []).map((s) => s.id);

  if (DRY) {
    console.log(`  ${p}: punya ${(data.sections || []).length} section, file ${file} → tambah ${N}`);
    continue;
  }

  const prompt = `Pilar: ${p}
Definisi yang sudah ada: "${String(data.definition || "").slice(0, 300)}"
Section yang SUDAH ADA (jangan ulangi judulnya):
${(data.sections || []).map((s) => "- " + s.h2).join("\n")}

Buat ${N} section BARU untuk pilar ini. Berbeda sudut pandang dari yang sudah ada.
Balas JSON array berisi tepat ${N} objek dengan kunci h2, tags, paras.`;

  try {
    const { text, usage } = await ask(prompt, SYSTEM);
    const arr = parseJson(text);
    const { out, problems } = validateSections(arr, existingH2);
    console.log(`  ${p}: minta ${N} → valid ${out.length} | tolak: ${problems.length ? problems.join(" ; ") : "-"}`);
    console.log(
      `      token in=${usage?.input_tokens ?? usage?.prompt_tokens ?? "?"} out=${usage?.output_tokens ?? usage?.completion_tokens ?? "?"}`
    );
    if (!out.length) continue;

    // tambahkan ke file pilar (pertahankan id lama, beri id baru)
    let nextId = existingIds.length + 1;
    for (const s of out) s.id = "x" + String(nextId++).padStart(2, "0");
    data.sections = [...(data.sections || []), ...out];

    const full = JSON.parse(readFileSync(join(FACTS_DIR, file), "utf8"));
    // simpan apapun bentuk awalnya (ada `_meta` + `pool`, atau langsung pool)
    if (full.pool) full.pool[p] = data;
    else full[p] = data;
    writeFileSync(join(FACTS_DIR, file), JSON.stringify(full, null, 2));
    console.log(`      ditulis → seo/facts/${file} (total ${(data.sections || []).length} section)`);
  } catch (err) {
    console.error(`  ${p}: GAGAL — ${err.message}`);
  }
}

if (!DRY) {
  const total = Object.values(loadPillars()).reduce((a, x) => a + (x.data.sections || []).length, 0);
  console.log(`[enrich] TOTAL section di semua pool: ${total}`);
}
