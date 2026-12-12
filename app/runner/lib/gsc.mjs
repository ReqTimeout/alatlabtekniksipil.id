/**
 * runner/lib/gsc.mjs — Google Search Console API (zero dependency).
 *
 * Auth: service account JSON (base64 di env) → JWT RS256 (node:crypto) →
 * token endpoint oauth2 → Search Analytics query API.
 *
 * Env:
 *   GSC_SERVICE_ACCOUNT_JSON_B64  base64 JSON service account
 *   GSC_SERVICE_ACCOUNT_EMAIL     opsional; diambil dari JSON bila kosong
 *   GSC_SITE_URL                  mis. sc-domain:sbdental.co.id
 */

import crypto from "node:crypto";
import { CFG, hasGsc } from "./config.mjs";

const b64url = (buf) => Buffer.from(buf).toString("base64url");

function loadServiceAccount() {
  const raw = Buffer.from(CFG.gscSaB64, "base64").toString("utf8");
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) {
    throw new Error("service account JSON tidak punya client_email/private_key");
  }
  return sa;
}

export async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: CFG.gscSaEmail || sa.client_email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const signingInput = b64url(JSON.stringify(header)) + "." + b64url(JSON.stringify(claims));
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = signer.sign(sa.private_key);
  const assertion = signingInput + "." + b64url(signature);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    const reason = json.error_description || json.error || "unknown";
    throw new Error("GSC token gagal (" + res.status + "): " + reason);
  }
  return json.access_token;
}

/** Query Search Analytics. dimensions: ["query"] | ["page"] | [] */
async function query(token, { startDate, endDate, dimensions = [], rowLimit = 50 }) {
  const url =
    "https://searchconsole.googleapis.com/webmasters/v3/sites/" +
    encodeURIComponent(CFG.gscSiteUrl) +
    "/searchAnalytics/query";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ startDate, endDate, dimensions, rowLimit, dataState: "final" }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || "HTTP " + res.status;
    throw new Error("GSC query gagal: " + msg);
  }
  return json.rows || [];
}

const iso = (d) => d.toISOString().slice(0, 10);

function normalize(rows) {
  const n = rows.length || 1;
  const clicks = rows.reduce((a, r) => a + (r.clicks || 0), 0);
  const impressions = rows.reduce((a, r) => a + (r.impressions || 0), 0);
  const ctrSum = rows.reduce((a, r) => a + (r.ctr || 0), 0);
  const posSum = rows.reduce((a, r) => a + (r.position || 0), 0);
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    position: n ? posSum / n : 0,
  };
}

/**
 * Data GSC 28 hari terakhir + 28 hari sebelumnya (untuk banding).
 * Return: { ok, skipped?, data?, error? }
 */
export async function fetchGsc() {
  if (!hasGsc()) {
    return { ok: false, skipped: true, error: "GSC_SERVICE_ACCOUNT_JSON_B64 belum diisi di Coolify" };
  }
  try {
    const sa = loadServiceAccount();
    const token = await getAccessToken(sa);

    const end = new Date();
    const start = new Date(end.getTime() - 27 * 86400000);
    const prevEnd = new Date(start.getTime() - 86400000);
    const prevStart = new Date(prevEnd.getTime() - 27 * 86400000);

    const period = {
      startDate: iso(start),
      endDate: iso(end),
    };
    const prevPeriod = {
      startDate: iso(prevStart),
      endDate: iso(prevEnd),
    };

    const [totals, qRows, pRows, prevTotals] = await Promise.all([
      query(token, { ...period }),
      query(token, { ...period, dimensions: ["query"], rowLimit: 40 }),
      query(token, { ...period, dimensions: ["page"], rowLimit: 25 }),
      query(token, { ...prevPeriod }),
    ]);

    const cur = normalize(totals);
    const prev = normalize(prevTotals);

    const topQueries = qRows
      .map((r) => ({
        query: r.keys ? r.keys[0] : "",
        clicks: r.clicks || 0,
        impressions: r.impressions || 0,
        ctr: r.ctr || 0,
        position: r.position || 0,
      }))
      .sort((a, b) => b.impressions - a.impressions);

    const topPages = pRows
      .map((r) => ({
        page: r.keys ? r.keys[0] : "",
        clicks: r.clicks || 0,
        impressions: r.impressions || 0,
        ctr: r.ctr || 0,
        position: r.position || 0,
      }))
      .sort((a, b) => b.impressions - a.impressions);

    return {
      ok: true,
      data: {
        period: { start: period.startDate, end: period.endDate },
        prevPeriod: { start: prevPeriod.startDate, end: prevPeriod.endDate },
        ...cur,
        prev,
        topQueries,
        topPages,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
