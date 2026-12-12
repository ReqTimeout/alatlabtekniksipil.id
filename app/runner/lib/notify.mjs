/**
 * runner/lib/notify.mjs — notifikasi opsional (webhook generik / Telegram / email Resend).
 * Tidak pernah melempar error: notifikasi gagal tidak boleh menggagalkan pipeline.
 */

import { CFG } from "./config.mjs";

export async function notify(title, message, level = "info") {
  if (!CFG.notifyWebhook) return { sent: false, reason: "no webhook" };
  try {
    const body = JSON.stringify({
      text: "[" + level.toUpperCase() + "] " + title + "\n" + message,
      title,
      message,
      level,
      host: CFG.siteHost,
      at: new Date().toISOString(),
    });
    const res = await fetch(CFG.notifyWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(15000),
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Kirim email via Resend. Butuh `RESEND_API_KEY` + `NOTIFY_EMAIL_TO`.
 *
 * PENTING (Resend 403): `from` harus memakai domain yang sudah diverifikasi di
 * https://resend.com/domains. Default `onboarding@resend.dev` hanya boleh kirim
 * ke email pemilik akun Resend — kalau `NOTIFY_EMAIL_TO` berbeda, Resend menolak.
 *
 * @param {{ subject: string, text?: string, html?: string }} msg
 * @returns {Promise<{ sent: boolean, id?: string, status?: number, reason?: string }>}
 */
export async function sendEmail(msg) {
  if (!CFG.resendKey) return { sent: false, reason: "RESEND_API_KEY belum diisi" };
  // `msg.to` menimpa penerima default (mis. alert internal → ALERT_EMAIL_TO).
  const to = (Array.isArray(msg.to) ? msg.to[0] : msg.to) || CFG.notifyEmailTo;
  if (!to) return { sent: false, reason: "NOTIFY_EMAIL_TO belum diisi" };
  // CC dari msg.cc atau env NOTIFY_CC (pisah koma)
  const cc = String(msg.cc ?? CFG.notifyCc ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x && x !== CFG.notifyEmailTo);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + CFG.resendKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: CFG.notifyEmailFrom,
        to: [to],
        ...(cc && cc.length ? { cc } : {}),
        subject: msg.subject,
        text: msg.text || "",
        html: msg.html || undefined,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        status: res.status,
        reason: data.message || data.name || "HTTP " + res.status,
      };
    }
    return { sent: true, id: data.id };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
