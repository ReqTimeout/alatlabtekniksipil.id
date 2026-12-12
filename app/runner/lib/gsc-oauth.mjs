/**
 * runner/lib/gsc-oauth.mjs — OAuth (Authorization Code) untuk Google Search Console.
 *
 * KENAPA perlu OAuth (service account tidak cukup):
 *   - **URL Inspection API** (`v1/urlInspection/index:inspect`) → HANYA bisa dipanggil
 *     dengan **OAuth user token**. Service account DITOLAK (403) walau punya akses
 *     property yang sama. Ini satu-satunya cara tahu artikel mana yang sudah terindeks.
 *   - Token ini juga mengizinkan submit sitemap & ambil data search console.
 *
 * Alur:
 *   1. Dashboard → "Hubungkan GSC" → GET /api/gsc/connect
 *      → server bikin URL Google + simpan `state` (anti CSRF) → 302 ke Google
 *   2. User login/ consented di Google → kembali ke
 *      GET /api/gsc/callback?code=...&state=...
 *      → tukar kode jadi token → simpan refresh_token → 302 ke dashboard
 *   3. SETIAP HARI runner refresh access_token dari refresh_token.
 *
 * Token TIDAK disimpan di state.json (itu ikut dilayani ke dashboard) — disimpan
 * terpisah di `/app/data/gsc-oauth.json` (mode 0600).
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { CFG } from "./config.mjs";

const TOKEN_FILE = CFG.gscTokenPath || "/app/data/gsc-oauth.json";
const STATE_FILE = CFG.gscOAuthStatePath || "/app/data/gsc-oauth-state.json";

export const SCOPES = [
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/webmasters",
].join(" ");

export const REDIRECT_URI =
  CFG.gscOAuthRedirectUri || `https://${CFG.dashboardHost}/api/gsc/callback`;

/* --------------------------------------------------------------- storage */

function writeSecure(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2));
  try {
    chmodSync(file, 0o600);
  } catch {
    /* FS tanpa chmod — abaikan */
  }
}

export function readTokens() {
  try {
    if (!existsSync(TOKEN_FILE)) return null;
    return JSON.parse(readFileSync(TOKEN_FILE, "utf8"));
  } catch {
    return null;
  }
}

export function saveTokens(tokens) {
  writeSecure(TOKEN_FILE, tokens);
}

export function clearTokens() {
  try {
    if (existsSync(TOKEN_FILE)) unlinkSync(TOKEN_FILE);
  } catch {
    /* abaikan */
  }
}

/** Metadata aman untuk ditampilkan di dashboard (tanpa token). */
export function tokenInfo() {
  const t = readTokens();
  if (!t) return { connected: false };
  return {
    connected: true,
    email: t.email || null,
    connectedAt: t.connectedAt || null,
    expiresAt: t.expiresAt || null,
    hasRefreshToken: Boolean(t.refresh_token),
    scopes: t.scope || null,
  };
}

/* ----------------------------------------------------------------- state */

export function newState() {
  const state = randomBytes(24).toString("base64url");
  writeSecure(STATE_FILE, { state, createdAt: Date.now() });
  return state;
}

/** State valid kalau cocok & belum lebih dari 15 menit. */
export function verifyState(incoming) {
  try {
    if (!existsSync(STATE_FILE)) return false;
    const saved = JSON.parse(readFileSync(STATE_FILE, "utf8"));
    if (!saved.state || saved.state !== incoming) return false;
    if (Date.now() - (saved.createdAt || 0) > 15 * 60 * 1000) return false;
    return true;
  } catch {
    return false;
  }
}

export function clearState() {
  try {
    if (existsSync(STATE_FILE)) unlinkSync(STATE_FILE);
  } catch {
    /* abaikan */
  }
}

/* ------------------------------------------------------------------ auth */

export function authUrl(state) {
  const p = new URLSearchParams({
    client_id: CFG.gscOAuthClientId || "",
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline", // agar Google memberi refresh_token
    prompt: "consent", // paksa persetujuan ulang → refresh token baru
    include_granted_scopes: "true",
    state,
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + p.toString();
}

export async function exchangeCode(code) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: CFG.gscOAuthClientId || "",
      client_secret: CFG.gscOAuthClientSecret || "",
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }).toString(),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_description || data.error || "HTTP " + res.status);
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
    scope: data.scope || SCOPES,
    connectedAt: new Date().toISOString(),
  };
}

/** Refresh access token dari refresh_token (dipakai harian). */
export async function refreshAccessToken() {
  const t = readTokens();
  if (!t || !t.refresh_token) return null;
  // masih valid?
  if (t.expires_at && t.expires_at > Date.now() + 60_000) return t.access_token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: t.refresh_token,
      client_id: CFG.gscOAuthClientId || "",
      client_secret: CFG.gscOAuthClientSecret || "",
      grant_type: "refresh_token",
    }).toString(),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) return null;
  t.access_token = data.access_token;
  t.expires_at = Date.now() + (Number(data.expires_in || 3600) - 60) * 1000;
  saveTokens(t);
  return t.access_token;
}

/* ------------------------------------------------------- url inspection */

/**
 * Periksa status indeks 1 URL lewat URL Inspection API.
 * @returns {Promise<{ok:boolean, verdict?:string, coverage?:string, indexing?:string, error?:string}>}
 */
export async function inspectUrl(accessToken, siteUrl, url) {
  const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    method: "POST",
    headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" },
    body: JSON.stringify({ inspectionUrl: url, siteUrl }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error: data?.error?.message || "HTTP " + res.status,
    };
  }
  const r = data.inspectionResult?.indexStatusResult || {};
  return {
    ok: true,
    verdict: r.verdict || null, // PASS | NEUTRAL | FAIL | PARTIAL
    coverage: r.coverageState || null, // "Submitted and indexed" | "Crawled - currently not indexed" | …
    indexing: r.indexingState || null, // INDEXING_ALLOWED | BLOCKED_BY_META_TAG | 404 | …
    robots: r.robotsTxtState || null,
    lastCrawled: r.lastCrawledTime || null,
    pageFetch: r.pageFetchState || null,
  };
}

/**
 * Panggil URL Inspection API **langsung dengan service account** (JWT assertion).
 *
 * TEMUAN 2026-11-13: ternyata endpoint `v1/urlInspection/index:inspect`
 * **MENERIMA service account** dengan scope `webmasters.readonly` —
 * dokumen resmi seemedynya hanya user OAuth, tapi hasil uji nyata:
 *   verdict=PASS, coverage="Submitted and indexed".
 * → Alur OAuth (yang tadi saya bangun) jadi OPSIONAL, bukan syarat.
 * → Tidak perlu Client ID/Secret, tidak perlu persetujuan manual.
 */
export async function inspectUrlWithServiceAccount(siteUrl, url) {
  const { getAccessToken } = await import("./gsc.mjs");
  const { CFG: cfg } = await import("./config.mjs");
  let sa;
  try {
    sa = JSON.parse(Buffer.from(cfg.gscSaB64, "base64").toString("utf8"));
  } catch (err) {
    return { ok: false, error: "service account gagal dibaca: " + (err?.message || err) };
  }
  let access;
  try {
    access = await getAccessToken(sa);
  } catch (err) {
    return { ok: false, error: "token SA gagal: " + (err?.message || err) };
  }
  return inspectUrl(access, siteUrl, url);
}

export { TOKEN_FILE };
