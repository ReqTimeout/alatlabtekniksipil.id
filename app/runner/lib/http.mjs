/**
 * runner/lib/http.mjs — HTTP server dashboard sbdental (zero dependency).
 *
 * Route:
 *   GET  /                → Ringkasan (butuh session) | 302 → /login
 *   GET  /traffic|/konten|/keywords|/drafts|/health|/riwayat|/alerts → halaman
 *   GET  /login           → halaman login
 *   POST /login           → validasi kredensial → set cookie sesi → 302 /
 *   POST /logout          → hapus cookie → 302 /login
 *   POST /api/generate    → batch generate draft dari content-seed
 *   POST /api/generate-one→ regenerate satu keyword
 *   POST /api/status      → ubah status item queue (approve dsb)
 *   POST /api/status-drop → buang item
 *   POST /api/status-restore → pulihkan item ke pending
 *   POST /api/publish     → terbitkan item approved (GH API / stage)
 *   POST /api/republish   → terbitkan ulang item published
 *   GET  /api/state       → state.json (butuh session)
 *   GET  /healthz         → 200 ok (healthcheck Coolify, tanpa auth)
 *   GET  /assets/*        → asset statis (css, js, brand, font) dari image
 *   GET  /vendor/*        → chart.js (vendored di image)
 *
 * Proteksi: cookie sesi HttpOnly (HMAC) + header noindex (dashboard internal).
 * Semua aksi mutasi wajib POST + session valid (anti CSRF dari halaman lain).
 */

import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join, normalize, extname } from "node:path";
import { CFG } from "./config.mjs";
import {
  authUrl, newState, verifyState, clearState, exchangeCode, refreshAccessToken,
  inspectUrl, tokenInfo, saveTokens, readTokens,
} from "./gsc-oauth.mjs";
import {
  COOKIE_NAME,
  parseCookies,
  verify,
  sign,
  sessionCookie,
  clearCookie,
  checkCredentials,
} from "./session.mjs";
import { renderLogin } from "../../seo/login.mjs";
import { renderPage, PAGES } from "../../seo/dashboard.mjs";
import { readState, writeState } from "./state.mjs";
import { setStatus } from "../../seo/queue.mjs";
import { generateBatch } from "../../seo/generate.mjs";
import { publishBatch } from "../../seo/publish.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const ASSETS_DIR = process.env.SEO_ASSETS_PATH || "/app/assets";
const VENDOR_DIR = process.env.SEO_VENDOR_PATH || "/app/vendor";

const NOINDEX = { "X-Robots-Tag": "noindex, nofollow, noarchive" };

function send(res, status, body, type = "text/plain; charset=utf-8", extra = {}) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    ...NOINDEX,
    ...extra,
  });
  res.end(body);
}

function redirect(res, location, extra = {}) {
  res.writeHead(302, { Location: location, "Cache-Control": "no-store", ...NOINDEX, ...extra });
  res.end();
}

function serveStatic(res, root, relPath) {
  const safe = normalize(relPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(root, safe);
  if (!filePath.startsWith(root)) return send(res, 403, "Forbidden");
  if (!existsSync(filePath) || !statSync(filePath).isFile()) return send(res, 404, "Not Found");
  const ext = extname(filePath).toLowerCase();
  const immutable = filePath.includes("/fonts/") || filePath.includes("/vendor/");
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": immutable ? "public, max-age=604800, immutable" : "public, max-age=300",
    ...NOINDEX,
  });
  createReadStream(filePath).pipe(res);
}

function isAuthed(req) {
  const cookies = parseCookies(req.headers.cookie);
  const payload = verify(cookies[COOKIE_NAME]);
  return Boolean(payload);
}

/** Batasi param `next` hanya ke path internal (anti open-redirect). */
function safeNext(raw) {
  try {
    const u = new URL(String(raw || "/"), "http://localhost");
    if (u.origin !== "http://localhost") return "/";
    const p = u.pathname || "/";
    return Object.prototype.hasOwnProperty.call(PAGES, p) ? p + u.search.replace(/[?&]msg=[^&]*/g, "") : "/";
  } catch {
    return "/";
  }
}

function withMsg(next, msg) {
  const base = String(next || "/").split("?")[0];
  return msg ? base + "?msg=" + encodeURIComponent(msg) : base;
}

/** setStatus tapi tidak melempar — mengembalikan pesan galat bila keyword tak ada. */
function setStatusSafe(kw, status, extra = {}) {
  try {
    setStatus(kw, status, extra);
    return null;
  } catch (err) {
    return err?.message || String(err);
  }
}

async function readBody(req, limit = 16 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("body terlalu besar");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseForm(body) {
  const out = {};
  try {
    for (const [k, v] of new URLSearchParams(body)) out[k] = v;
  } catch {
    /* ignore */
  }
  return out;
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    const method = (req.method || "GET").toUpperCase();

    try {
      /* ---------------------------------------------------------- health */
      if (pathname === "/healthz") return send(res, 200, "ok");

      /* ---------------------------------------------------------- assets */
      if (pathname.startsWith("/assets/")) {
        return serveStatic(res, ASSETS_DIR, pathname.slice("/assets/".length));
      }
      if (pathname.startsWith("/vendor/")) {
        return serveStatic(res, VENDOR_DIR, pathname.slice("/vendor/".length));
      }

      /* ----------------------------------------------------------- login */
      if (pathname === "/login" && method === "POST") {
        const form = parseForm(await readBody(req));
        if (checkCredentials(form.username, form.password)) {
          const token = sign(form.username || CFG.authUser || "admin");
          return redirect(res, "/", { "Set-Cookie": sessionCookie(token) });
        }
        return redirect(res, "/login?e=1");
      }

      if (pathname === "/login") {
        if (isAuthed(req)) return redirect(res, "/");
        const err = url.searchParams.get("e") === "1" ? "Nama pengguna atau kata sandi salah. Coba lagi." : null;
        return send(res, 200, renderLogin({ error: err }), MIME[".html"]);
      }

      if (pathname === "/logout" && method === "POST") {
        return redirect(res, "/login", { "Set-Cookie": clearCookie() });
      }

      /* ---------------------------------------------------------- halaman */
      if (method === "GET" && Object.prototype.hasOwnProperty.call(PAGES, pathname)) {
        if (!isAuthed(req)) return redirect(res, "/login");
        const filter = url.searchParams.get("f") || undefined;
        const group = url.searchParams.get("group") || undefined;
        const slug = url.searchParams.get("d") || undefined;
        const msg = url.searchParams.get("msg") || undefined;
        return send(res, 200, renderPage(pathname, { state: readState(), filter, group, slug, msg }), MIME[".html"]);
      }

      /* ------------------------------------------------------ GSC OAuth */
      /* Callback datang dari Google → TIDAK ada session. Auth-nya pakai
         `state` (anti CSRF) yang disimpan runner, bukan cookie sesi. */
      if (pathname === "/api/gsc/callback" && method === "GET") {
        const code = url.searchParams.get("code");
        const st = url.searchParams.get("state");
        const err = url.searchParams.get("error");
        if (err) return redirect(res, "/indexasi?msg=" + encodeURIComponent("GSC: " + err));
        if (!code || !verifyState(st)) {
          return redirect(res, "/indexasi?msg=" + encodeURIComponent("GSC: state tidak valid / kedaluwarsa"));
        }
        clearState();
        try {
          const tok = await exchangeCode(code);
          // ambil email akun yang mengotorisasi
          try {
            const r = await fetch("https://oauth2.googleapis.com/userinfo/v2/me", {
              headers: { authorization: "Bearer " + tok.access_token },
              signal: AbortSignal.timeout(15000),
            });
            const me = await r.json().catch(() => ({}));
            tok.email = me.email || null;
          } catch {
            /* email opsional */
          }
          saveTokens(tok);
          return redirect(res, "/indexasi?msg=" + encodeURIComponent("GSC terhubung" + (tok.email ? ": " + tok.email : "")));
        } catch (e) {
          return redirect(res, "/indexasi?msg=" + encodeURIComponent("GSC gagal: " + (e?.message || e)));
        }
      }

      /* Mulai OAuth → 302 ke Google. Butuh session (tombol di dashboard). */
      if (pathname === "/api/gsc/connect" && method === "GET") {
        if (!isAuthed(req)) return redirect(res, "/login");
        if (!CFG.gscOAuthClientId || !CFG.gscOAuthClientSecret) {
          return redirect(res, "/indexasi?msg=" + encodeURIComponent("GSC OAuth belum dikonfigurasi (client id/secret kosong)"));
        }
        const st = newState();
        return redirect(res, authUrl(st));
      }

      /* ------------------------------------------------- aksi mutasi (POST) */
      if (method === "POST" && pathname.startsWith("/api/")) {
        if (!isAuthed(req)) return redirect(res, "/login");

        const form = parseForm(await readBody(req));
        const next = safeNext(form.next || url.searchParams.get("next") || req.headers.referer);
        const kw = (form.keyword || "").trim();
        const go = (msg) => redirect(res, withMsg(next, msg));

        switch (pathname) {
          case "/api/gsc/inspect": {
            // Service account suffices untuk URL Inspection API (dibuktikan 13 Nov).
            // OAuth hanya dipakai bila env OAuth diisi (fallback).
            let access = null;
            let inspectSa = null;
            try {
              const mod = await import("./gsc-oauth.mjs");
              inspectSa = mod.inspectUrlWithServiceAccount;
              access = { sa: true };
            } catch {
              /* abaikan */
            }
            const useSa = Boolean(inspectSa);
            if (!useSa) {
              const t = await refreshAccessToken();
              if (!t) return go("GSC belum terhubung (OAuth kosong & service account gagal)");
              access = { token: t };
            }
            const { readQueue } = await import("../../seo/queue.mjs");
            const { inventory } = await import("../../seo/tracking.mjs");
            const inv = inventory();
            const urls = inv.published.map((a) => `https://${CFG.siteHost}/blog/${a.slug}/`);
            if (!urls.length) return go("Tidak ada artikel terbit untuk diperiksa");
            const results = [];
            let ok = 0;
            for (const u of urls) {
              let r;
              try {
                r = useSa
                  ? await inspectSa(CFG.gscSiteUrl, u)
                  : await inspectUrl(access.token, CFG.gscSiteUrl, u);
              } catch (e) {
                r = { ok: false, error: e?.message || String(e) };
              }
              if (r.ok) ok++;
              results.push({ url: u, ...r });
              await new Promise((r2) => setTimeout(r2, 250)); // throttle API
            }
            const st = readState();
            st.indexation = {
              checkedAt: new Date().toISOString(),
              total: results.length,
              ok,
              items: results,
            };
            writeState(st);
            const indexed = results.filter((r) => r.verdict === "PASS").length;
            return go(`Indexasi diperiksa: ${indexed}/${results.length} terindeks`);
          }

          case "/api/generate": {
            const r = await generateBatch({ count: Number(form.count) || CFG.generateCount });
            const draft = r.results.filter((x) => x.status === "draft");
            const outline = r.results.filter((x) => x.status === "outline");
            const msg = draft.length
              ? `${draft.length} draft dibuat: ${draft.map((d) => d.slug).join(", ")}`
              : outline.length
                ? `0 draft — ${outline.length} gagal gate (${outline[0].reason || "?"})`
                : "Tidak ada kandidat (queue kosong atau semua sudah diproses)";
            return go(msg);
          }

          case "/api/generate-one": {
            if (!kw) return go("Keyword wajib diisi");
            const err1 = setStatusSafe(kw, "pending", { error: null });
            if (err1) return go(err1);
            const r = await generateBatch({ only: [kw], force: true });
            const first = r.results[0];
            if (!first) return go("Keyword tidak ditemukan di queue");
            return go(first.status === "draft" ? `Draft dibuat: ${first.slug}` : `Gagal: ${first.reason}`);
          }

          case "/api/status": {
            if (!kw) return go("Keyword wajib diisi");
            const status = form.status || "approved";
            const err2 = setStatusSafe(kw, status, { error: null });
            if (err2) return go(err2);
            return go(`Status → ${status}`);
          }

          case "/api/status-drop": {
            if (!kw) return go("Keyword wajib diisi");
            const err3 = setStatusSafe(kw, "dropped");
            if (err3) return go(err3);
            return go("Item dibuang");
          }

          case "/api/status-restore": {
            if (!kw) return go("Keyword wajib diisi");
            const err4 = setStatusSafe(kw, "pending", { error: null });
            if (err4) return go(err4);
            return go("Item dipulihkan ke pending");
          }

          case "/api/publish": {
            if (kw) {
              const err5 = setStatusSafe(kw, "approved", { error: null });
              if (err5) return go(err5);
            }
            const r = await publishBatch({ only: kw ? [kw] : null, count: kw ? 1 : CFG.generateCount });
            const bad = r.results.filter((x) => !x.ok && x.slug !== "_indexnow");
            const ok = r.results.filter((x) => x.ok && x.slug !== "_indexnow").length;
            if (!ok) return go(bad[0] ? `Gagal terbit: ${bad[0].error}` : "Tidak ada item approved");
            return go((r.message || `${ok} artikel diterbitkan`) + (bad.length ? ` · ${bad.length} gagal` : ""));
          }

          case "/api/republish": {
            if (!kw) return go("Keyword wajib diisi");
            const err6 = setStatusSafe(kw, "approved", { error: null });
            if (err6) return go(err6);
            const r = await publishBatch({ only: [kw], count: 1 });
            const first = r.results.find((x) => x.ok && x.slug !== "_indexnow");
            if (!first) {
              const bad = r.results.find((x) => !x.ok && x.slug !== "_indexnow");
              return go(`Gagal: ${(bad && bad.error) || "tidak ada"}`);
            }
            return go(r.message || (first.via === "github" ? "Diterbitkan ulang" : `Distage ke ${CFG.publishDir}`));
          }

          default:
            return send(res, 404, "Not Found");
        }
      }

      if (pathname === "/api/state") {
        if (!isAuthed(req)) return send(res, 401, JSON.stringify({ error: "unauthenticated" }), MIME[".json"]);
        return send(res, 200, JSON.stringify(readState()), MIME[".json"]);
      }

      return send(res, 404, "Not Found");
    } catch (err) {
      console.error("[http] error:", err?.message || err);
      return send(res, 500, "Internal Error");
    }
  });
}

export function startServer() {
  const server = createServer();
  server.listen(CFG.port, "0.0.0.0", () => {
    console.log("[idle] dashboard http server listen :%d (assets=%s vendor=%s)", CFG.port, ASSETS_DIR, VENDOR_DIR);
  });
  return server;
}
