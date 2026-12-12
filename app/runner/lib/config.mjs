/**
 * runner/lib/config.mjs — konfigurasi terpusat (semua dari env Coolify).
 *
 * Tidak ada nilai default yang sensitif. Kalau env belum diisi, fitur terkait
 * degrade gracefully (dashboard menampilkan "belum dikonfigurasi"), bukan crash.
 */

const int = (v, d) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? n : d;
};

export const CFG = {
  // Domain
  siteHost: process.env.SITE_HOSTNAME || "alatlabtekniksipil.id",
  dashboardHost: process.env.DASHBOARD_HOSTNAME || "seo-alatlab.beriklan.co.id",

  // Paths (dalam container)
  statePath: process.env.SEO_STATE_PATH || "/app/data/state.json",
  wwwPath: process.env.SEO_WWW_PATH || "/app/data/www",
  port: int(process.env.PORT, 8080),

  // Keyword queue + konten draft (persist di VOLUME, bukan image layer)
  queuePath: process.env.SEO_QUEUE_PATH || "/app/data/queue.json",
  queueSeedPath: process.env.SEO_QUEUE_SEED_PATH || "/app/seo/queue.seed.json",
  contentPath: process.env.SEO_CONTENT_PATH || "/app/data/content",
  contentSeedPath: process.env.SEO_CONTENT_SEED_PATH || "/app/seo/content-seed.json",

  // Batas generate per klik (kuota aman; review manusia sebelum publish)
  generateCount: int(process.env.SEO_GENERATE_COUNT, 3),
  generateCountMax: int(process.env.SEO_GENERATE_COUNT_MAX, 10),

  // Google Search Console
  gscSiteUrl: process.env.GSC_SITE_URL || "sc-domain:alatlabtekniksipil.id",
  // OAuth (user token) — WAJIB untuk URL Inspection API (service account ditolak).
  gscOAuthClientId: process.env.GSC_OAUTH_CLIENT_ID || "",
  gscOAuthClientSecret: process.env.GSC_OAUTH_CLIENT_SECRET || "",
  gscOAuthRedirectUri: process.env.GSC_OAUTH_REDIRECT_URI || "",
  gscTokenPath: process.env.GSC_TOKEN_PATH || "/app/data/gsc-oauth.json",
  gscOAuthStatePath: process.env.GSC_OAUTH_STATE_PATH || "/app/data/gsc-oauth-state.json",
  gscSaB64: process.env.GSC_SERVICE_ACCOUNT_JSON_B64 || "",
  gscSaEmail: process.env.GSC_SERVICE_ACCOUNT_EMAIL || "",

  // Bing Webmaster
  bingKey: process.env.BING_API_KEY || "",

  // IndexNow
  indexnowKey: process.env.INDEXNOW_KEY || "",

  // Cloudflare (Pages deploy landing + dashboard)
  cfToken: process.env.CLOUDFLARE_API_TOKEN || "",
  cfAccountId: process.env.CLOUDFLARE_ACCOUNT_ID || "",
  cfPagesProject: process.env.CF_PAGES_PROJECT || "alatlabtekniksipil",

  // GitHub — publish MDX ke repo landing (Contents API, tanpa clone)
  ghToken: process.env.GH_TOKEN || "",
  ghRepo: process.env.GH_REPO || "ReqTimeout/alatlabtekniksipil.id",
  ghBranch: process.env.GH_BRANCH || "main",
  ghContentDir: process.env.GH_CONTENT_DIR || "app/src/content/blog",

  // Lokal staging publish (dipakai bila GitHub token belum ada)
  publishDir: process.env.SEO_PUBLISH_DIR || "/app/data/publish-out",

  // Checkout repo landing bila ada (opsional; untuk gate lint lokal)
  repoPath: process.env.SEO_REPO_PATH || "",

  // Notifikasi
  notifyWebhook: process.env.NOTIFY_WEBHOOK_URL || "",

  // Resend — email report harian/mingguan ke klien
  resendKey: process.env.RESEND_API_KEY || "",
  notifyEmailTo: process.env.NOTIFY_EMAIL_TO || "",
  // Email INTERNAL (agency) untuk alert/pipeline bermasalah — BUKAN klien.
  // Kosong = alert email tidak dikirim ke siapa pun (tetap ada webhook + log).
  alertEmailTo: process.env.ALERT_EMAIL_TO || "",
  // from wajib memakai domain terverifikasi di resend.com/domains.
  // Default `onboarding@resend.dev` hanya boleh kirim ke email pemilik akun Resend.
  notifyEmailFrom: process.env.NOTIFY_EMAIL_FROM || "sbdental SEO <onboarding@resend.dev>",
  /** Tembusan (CC) laporan — mis. kantor agensi. Kosong = tidak ada CC. */
  notifyCc: process.env.NOTIFY_CC || "",
  /** Jam kirim report harian (WIB). Host TZ = UTC → cron = jam-7. */
  reportDailyAt: process.env.REPORT_DAILY_AT || "17:00",

  // Basic auth dashboard (kosong = dashboard terbuka; tetap noindex)
  authUser: process.env.DASHBOARD_USER || "",
  authPass: process.env.DASHBOARD_PASS || "",

  tz: process.env.TZ || "Asia/Jakarta",

  // Ambang alert
  maxCtrDrop: Number(process.env.ALERT_CTR_DROP ?? 0.25),
  minImpressions: int(process.env.ALERT_MIN_IMPRESSIONS, 100),
};

export const hasGsc = () => Boolean(CFG.gscSaB64 && CFG.gscSaEmail);
export const hasBing = () => Boolean(CFG.bingKey);
export const hasIndexNow = () => Boolean(CFG.indexnowKey);
export const hasCf = () => Boolean(CFG.cfToken && CFG.cfAccountId);
