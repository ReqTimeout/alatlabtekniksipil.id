# sbdental-seo-runner

Runner SEO 24/7 untuk **sbdental.co.id** (Fase 5b — F7 dashboard + F8 runner VPS).
Dijalankan di **Coolify** pada VPS baru, project `sbdental` (terpisah dari project lain).

## Isi

| Path | Fungsi |
|---|---|
| `runner/Dockerfile` | Image `node:22-slim`, **zero npm dependency**, CMD = idle. **Tanpa `VOLUME`** — data di named volume Coolify |
| `runner/idle.mjs` | CMD container: HTTP server dashboard + refresh otomatis tiap 6 jam |
| `runner/daily.mjs` | Pipeline harian: status check + regenerate dashboard |
| `runner/weekly.mjs` | Pipeline mingguan: daily + Bing submit + IndexNow ping |
| `runner/tick.mjs` | **Publish per jam** (09:00–16:00 WIB): lint → push → tunggu build → ping IndexNow |
| `runner/lib/config.mjs` | Semua konfigurasi dari env Coolify |
| `runner/lib/state.mjs` | State JSON + riwayat 30 hari (volume `/app/data`) |
| `runner/lib/gsc.mjs` | Google Search Console API (JWT RS256, tanpa library) |
| `runner/lib/http.mjs` | HTTP server: routing login/session/dashboard/static/vendor |
| `runner/lib/session.mjs` | Cookie sesi HMAC (HttpOnly/Secure/SameSite) + timing-safe |
| `runner/lib/icons.mjs` | Set ikon SVG inline (dari design system @socio/ui) |
| `runner/assets/dashboard.css` | Design system (tokens @socio/ui) + layout + animasi |
| `runner/assets/dashboard.js` | Chart.js, count-up, sparkline, nav, toast, **drawer mobile, filter, preview** |
| `runner/assets/brand.svg` | Logo Beriklan (orange mark) |
| `runner/assets/fonts/pjs.woff2` | Plus Jakarta Sans variable (self-host) |
| `seo/login.mjs` | Halaman login (port dari (auth)/login socio.my) |
| `runner/lib/notify.mjs` | Notifikasi webhook opsional |
| `seo/seo-status.mjs` | Health check live (robots/sitemap/llms/IndexNow/halaman inti) + GSC |
| `seo/dashboard.mjs` | **Multi-page** (PAGES) + renderPage — self-contained, tanpa CDN |
| `seo/queue.mjs` | Keyword queue: seed, baca/tulis, transisi status |
| `seo/queue.seed.json` | **365 keyword**, 10 pilar, 84 lokal, semua punya `angle` |
| `seo/pillars.json` | keyword kurasi per pilar (tulis manual) |
| `seo/mine-keywords.mjs` | expand kurasi + lokal + audiens + masalah → queue.seed.json |
| `seo/suggest.mjs` | miner long-tail **Google Autocomplete** (local × layanan × niat) |
| `seo/merge-suggest.mjs` | gabung hasil suggest ke bank, **LOCAL FIRST** + filter pihak ketiga |
| `seo/enrich-facts.mjs` | perkaya `seo/facts/*.json` via **MiniMax** (hemat, n=2/panggilan) |
| `seo/facts/*.json` | **10 pool fakta** (sumber konten untuk banyak keyword) |
| `seo/compose.mjs` | sintesis `seed` dari pool fakta (angle → H2/FAQ/framing unik) |
| `seo/schedule.mjs` | jadwal publish 09:00–16:00 WIB, 1 artikel/jam |
| `seo/prices.json` | **satu-satunya** sumber angka harga (kosong = tulis "hubungi klinik") |
| `seo/banner.mjs` | pemetaan keyword/pilar → `public/images/blog/<nama>.jpg` + alt deskriptif |
| `seo/backfill-image.mjs` | isi `image`/`imageAlt` artikel lama (live & draft volume) |
| `seo/content-seed.json` | Template draft siap-generate (900–1010 kata, lolos gate) |
| `seo/generate.mjs` | Generate draft MDX + gate (kata/H2/FAQ/anti-YMYL/anti-CJK/intro-hash) |
| `seo/publish.mjs` | Publish: GitHub Contents API, atau stage bila `GH_TOKEN` kosong |
| `seo/lint.mjs` | Gate konten `node seo/lint.mjs [dir]` (default repo landing) |
| `seo/indexnow.mjs` | Ping IndexNow (maks 10 URL/request) |
| `seo/bing-submit.mjs` | Submit sitemap ke Bing Webmaster API |

## Env var (isi di Coolify → app `sbdental-seo-runner`)

| Key | Wajib | Keterangan |
|---|---|---|
| `SITE_HOSTNAME` | ya | `sbdental.co.id` |
| `DASHBOARD_HOSTNAME` | ya | `sbdental.beriklan.co.id` |
| `GSC_SITE_URL` | ya | `sc-domain:sbdental.co.id` |
| `GSC_SERVICE_ACCOUNT_JSON_B64` | untuk traffic | base64 JSON service account |
| `GSC_SERVICE_ACCOUNT_EMAIL` | untuk traffic | email SA |
| `BING_API_KEY` | tidak | Bing Webmaster API key |
| `INDEXNOW_KEY` | tidak | **wajib sama** dengan isi `public/indexnow.txt` (sudah terpasang) |
| `CLOUDFLARE_API_TOKEN` | fase publish | token CF (Pages edit) |
| `CLOUDFLARE_ACCOUNT_ID` | fase publish | `182b2b21327ac5d3a446d2ddbc9af05f` |
| `CF_PAGES_PROJECT` | fase publish | `sbdental` |
| `GH_TOKEN` | publish | push konten landing (scope `repo` / Contents RW) |
| `RESEND_API_KEY` | email report | API key Resend (restricted "send only" tidak apa) |
| `NOTIFY_EMAIL_TO` | email report | penerima laporan harian/mingguan |
| `NOTIFY_EMAIL_FROM` | email report | **wajib domain terverifikasi** di resend.com/domains (lihat bawah) |
| `NOTIFY_WEBHOOK_URL` | tidak | webhook Telegram/Resend (opsional, di samping email) |
| `DASHBOARD_USER` / `DASHBOARD_PASS` | tidak | Login dashboard (default: terbuka + noindex) |
| `SESSION_SECRET` | disarankan | Kunci HMAC cookie sesi (default: diturunkan dari DASHBOARD_PASS) |
| `SEO_ASSETS_PATH` / `SEO_VENDOR_PATH` | tidak | `/app/runner/assets` · `/app/vendor` |
| `SEO_QUEUE_PATH` | tidak | `/app/data/queue.json` (volume) |
| `SEO_CONTENT_PATH` | tidak | `/app/data/content` (volume, draft MDX) |
| `SEO_PUBLISH_DIR` | tidak | `/app/data/publish-out` (stage bila tanpa GH_TOKEN) |
| `SEO_GENERATE_COUNT` / `_MAX` | tidak | default `3` / `10` (batas klik batch) |
| `GH_REPO` / `GH_BRANCH` / `GH_CONTENT_DIR` | tidak | `ReqTimeout/sbdental.co.id` · `main` · `src/content/blog` |
| `SEO_REPO_PATH` | tidak | checkout repo landing (opsional, untuk lint lokal) |
| `SEO_HALT` | tidak | `1` → tick & generate berhenti total (saklar darurat) |
| `SEO_AUTO_APPROVE` | tidak | default `1` (full-auto). `0` → kembali review-dulu |
| `TZ` | tidak | `Asia/Jakarta` |

Semua env **tidak** disimpan di repo. Nilai rahasia disimpan terenkripsi di DB Coolify.

## Pipeline keyword → draft → review → publish (F8)

```
queue.seed.json ──seed──▶ queue.json ──generate──▶ content/*.mdx ──approve──▶ publish
      120 keyword           status:                 gate 900–1600 kata      GH API
                            pending / draft /       H2 3–6 · FAQ unik       (GH_TOKEN)
                            approved / published    anti-YMYL · anti-CJK    atau stage
                            / dropped               intro-hash unik         ke SEO_PUBLISH_DIR
```

- **Review dulu di dashboard** — tidak ada auto-publish. Tombol hanya muncul di status yang valid (`generate` di `pending`, `approve`/`drop` di `draft`, `publish` di `approved`, `republish` di `published`).
- **Tanpa `GH_TOKEN`** → artikel di-stage ke `SEO_PUBLISH_DIR` dan status **tetap `approved`** (jujur: belum masuk repo landing). Pesan toast menjelaskan ini.
- **IndexNow** hanya dipanggil untuk item yang benar-benar lewat GitHub (`via === "github"`).
- Regenerate memakai **seeded-first** + lintas-batch intro-hash → tidak ada artikel kembar.
- **Mode full-auto (default)**: daily generate 8 → auto-approve → jadwalkan 09:00–16:00 WIB.
  Saklar: `SEO_AUTO_APPROVE=0` (review dulu) · `SEO_HALT=1` (berhenti total).
- **Rantai aman**: `tick` **lint dulu** → push GitHub → **tunggu CF Pages 200** → baru ping IndexNow.
  Lint gagal = tidak jadi push (melindungi build landing).

## Route dashboard (`seo/dashboard.mjs` → `PAGES`)

| Route | Halaman |
|---|---|
| `/` · `/dashboard` | Ringkasan (KPI + chart) |
| `/traffic` | GSC klik/tayang/CTR/posisi |
| `/konten` | Status indexing sitemap/robots |
| `/keywords` | 120 keyword + filter status + search |
| `/drafts` | Chip draft + preview (H3/kata/FAQ/internal link) |
| `/health` | Health check live |
| `/riwayat` | Log pipeline 30 hari |
| `/alerts` | Alert CTR/anomali |

Query: `?f=` (filter status, hanya di `/keywords`), `?d=` (slug draft, hanya di `/drafts`), `?msg=` (toast).

**Kontrak page builder:** `page.build(state, meta, ctx)` — `ctx` = `{ filter, slug }`.
Semua builder HARUS tanda tangan 3 argumen (kesalahan lama: `page(state, filter)` → `slug` jadi objek meta).

## POST API (butuh session; tanpa session → 302 `/login`)

| Endpoint | Body | Efek |
|---|---|---|
| `/api/generate` | `count` | Batch generate dari pool `pending` ∪ `outline` |
| `/api/generate-one` | `keyword` | Regenerate 1 keyword (row action) |
| `/api/status` | `keyword`, `status` | `draft`/`approved`/`published`/`dropped` |
| `/api/status-drop` | `keyword` | → `dropped` |
| `/api/status-restore` | `keyword` | → `pending` |
| `/api/publish` | `keyword` | Terbitkan item `approved` (GH API / stage) |
| `/api/republish` | `keyword` | Terbitkan ulang item `published` |

Semua POST memakai **`setStatusSafe`** (gagal tulis state → pesan, bukan 500) dan
**`safeNext`** (redirect hanya ke path di `PAGES` — tolak open-redirect `//evil.com`).

## Scheduled Task (Coolify)

| Task | Jadwal (WIB) | Command | Cron (UTC) |
|---|---|---|---|
| daily | 06:00 Asia/Jakarta | `node runner/daily.mjs` | `0 23 * * *` |
| **hourly-publish** | **tiap jam (publish 09:00–16:00 WIB)** | **`node runner/tick.mjs`** | **`0 * * * *`** |
| weekly | Senin 07:00 | `node runner/weekly.mjs` | `0 0 * * 1` |

Host TZ = **UTC** → 06:00 WIB = 23:00 UTC hari sebelumnya.

## Jalankan manual (di dalam container)

```bash
docker exec -it <container> node runner/daily.mjs
docker exec -it <container> node seo/seo-status.mjs --json
docker exec -it <container> node seo/dashboard.mjs
docker exec -it <container> node seo/generate.mjs 3
docker exec -it <container> node seo/lint.mjs /app/data/publish-out
```

## Keyword LOCAL-FIRST + anti-thin (Fase 1-3 lanjutan, 2026-11-13)

Prioritas terbit: **local (kecamatan/kota) × layanan × long-tail Google Suggest**.

```
seo/suggest.mjs        → 600 request throttled → 415 kandidat lokal
   endpoint: suggestqueries.google.com/complete/search?client=firefox&hl=id&gl=id&q=...
   (UNOFFICIAL — wajib throttle, back-off 429/503; teknik: recursive expansion)
seo/merge-suggest.mjs  → filter pihak ketiga / kata sampah / area di luar cakupan
                         + anti near-duplikat (trigram) → 168 keyword lokal baru
                         + petakan area → cabang (locations.json) → wajib fakta lokal
```

### Gerbang reuse (ANTI-THIN — ini pengganti "generate semua 365")

Masalah terukur: **55 paragraf untuk 536 keyword** → paragraf sama dipakai **23–48×**
→ duplicate content. Maka:

- `SEO_MAX_SECTION_REUSE` (default **4**) — suatu `## H2` maksimal muncul di 4 artikel
- `compose.mjs` menghitung pemakaian dari file MDX yang sudah ada (tanpa registry)
- kalau section tersedia < 3 → compose balik `null` → keyword **ditahan** (log jelas),
  bukan dipaksa jadi artikel tipis
- saat pool diperkaya, item yang ditahan otomatis dicoba ulang (masuk pool generate)

### Perkaya pool (MiniMax)

```bash
node seo/enrich-facts.mjs --all --n 2          # n=2 PER PANGILAN (wajib)
node seo/enrich-facts.mjs --pillar scaling --n 2
```

| Konfigurasi | Keterangan |
|---|---|
| model | `MiniMax-M3.1-Flash` (env `MINIMAX_API_KEY`) |
| `max_tokens` | **9000** — model wajib *adaptive thinking* (~7k token); kurang dari itu → `stop=max_tokens`, `content:["thinking"]`, teks kosong |
| `n` | **2 per panggilan** — n=4 membuat thinking kehabisan budget |
| validator | tolak H2 duplikat, <3 paragraf, <130 kata, CJK, angka `Rp`, klaim jaminan |

Kapasitas terukur (2026-11-13): **67 section → 87 artikel** (≈11 hari @8/hari).
Ritme berkelanjutan: **±4 section per pilar per minggu** supaya terus sanggup 56 artikel/minggu.

## Fase 4 — desain blog (2026-11-13)

**`/blog/` listing**
- kartu **bergambar** (`aspect-[16/9]`, `loading="lazy"`) + featured post terbaru
- `<time datetime>` (mesin-baca) + **menit baca** + kategori
- CTA band gradien di bawah (bahasa visual sama dgn homepage)
- JSON-LD `ItemList` (dibatasi 24) + `BreadcrumbList` — **menggantikan `Blog` yang
  membawa SEMUA `BlogPosting`** (akan membengkak saat artikel ratusan)
- breadcrumb visual, empty-state dengan CTA

**Single post (`BlogPost.astro`)**
- **TOC** dari H2 body mentah — id di-slugify meniru renderer Astro
  (`Apa itu Scaling?` → `apa-itu-scaling`); diverifikasi 6/6 artikel nol anchor rusak
- **menit baca** (200 kata/menit) + `<time datetime>`
- **share**: WhatsApp · X · Facebook · salin tautan (clipboard API)
- **reading progress bar** (fixed, `scaleX` dari scroll)
- **sticky CTA mobile** (Booking + Chat) — `md:hidden`
- **prev/next** kronologis + **related bergambar** + link "kembali ke semua artikel"
- Article schema + `wordCount`, `articleSection`, `keywords`
- `prose-headings:scroll-mt-28` → anchor TOC tidak tertutup navbar fixed

**Bug ikut diperbaiki**
- footer `/privacy` `/terms` **404** → dibuat (2 halaman baru)
- 2 artikel ber-`pubDate` **masa depan** (14 & 16 Nov) → diganti tanggal lalu
- `lastmod` sitemap nol entri (lihat Image SEO)

## Image SEO (banner 13 gambar)

13 banner `1600×900` dibuat dengan MiniMax `H3-Image`, teks tiap gambar **diverifikasi satu per satu**
(3 kali regenerasi karena typo `Perawatan`/`mungkin`).

| Lapisan | Implementasi |
|---|---|
| Pemetaan | `seo/banner.mjs` — pilar → banner (+ sub-kata: veneer/bleaching, tambal/konsultasi, sensitif/scaling) |
| Generator baru | `buildMdx()` selalu menulis `image:` + `imageAlt:` |
| Artikel lama | `node seo/backfill-image.mjs` (live + `--only-drafts` untuk volume) |
| Render | `<img width="1600" height="900" alt>` (BUKAN `<Image astro:assets>` — file di `public/`) → anti-CLS |
| `alt` | `${title} — <konteks gambar>` → unik antar artikel, memuat kata kunci |
| og:image | banner (foto + hook text) → CTR sosial |
| Sitemap | `seo/fix-sitemap.mjs` menyisipkan `<image:image><image:loc><image:title><image:caption>` |
| `lastmod` | **diperbaiki** — astro tidak mengeluarkannya, dulu `replace()` tidak pernah cocok (0 entri tertulis) |

Verifikasi live: 27/27 URL punya `lastmod`, 6 artikel punya `image:image`, banner `200`.

## Email report (Resend)

`runner/lib/report.mjs` menyusun laporan → `runner/lib/notify.mjs#sendEmail` kirim via Resend.

| Jadwal | Isi |
|---|---|
| harian (`runner/daily.mjs`) | progres artikel (queue stats) + worker SEO (health check) + GSC 28 hari + alert |
| mingguan (`runner/weekly.mjs`) | di atas + trend 7 hari + hasil submit Bing & IndexNow |

Gagal kirim email **tidak** menggagalkan pipeline (hanya dicatat di log).

> ⚠️ **Resend 403**: `from` harus memakai **domain terverifikasi**
> (https://resend.com/domains). Default `onboarding@resend.dev` hanya boleh kirim
> ke email pemilik akun Resend. Setelah domain diverifikasi, isi `NOTIFY_EMAIL_FROM`
> mis. `SEO <seo@sbdental.co.id>`.

## API eksternal — catatan uji 2026-11-12

| Layanan | Endpoint | Hasil |
|---|---|---|
| Google Search Console | `searchconsole.googleapis.com/webmasters/v3/sites/{site}/searchAnalytics/query` (JWT RS256, scope `webmasters.readonly`) | ✅ `sc-domain:sbdental.co.id` terbaca — SA harus ditambahkan sebagai user di Search Console |
| IndexNow | `https://api.indexnow.org/indexnow` | ✅ key cocok dengan `public/indexnow.txt` |
| Bing — cek key | `GET ssl.bing.com/webmaster/api.svc/json/GetUrlSubmissionQuota` | ✅ 200 (kuota 100/hari) |
| Bing — kirim URL | `POST .../json/SubmitUrl` + JSON `{siteUrl,url}` | ✅ 200 |
| Bing — kirim sitemap | `.../json/SubmitSitemap` · `.../submitsitemap` | ❌ **404 — endpoint sudah dihapus Bing**. Sitemap dikirim sebagai URL via `SubmitUrl` |
| Resend | `POST https://api.resend.com/emails` | ⛔ 403 sampai domain diverifikasi |

## Gate lint konten (`seo/lint.mjs`)

`node seo/lint.mjs [dir]` — default dir = checkout repo landing (`SEO_REPO_PATH`).
Wajib lolos sebelum publish: 900–1600 kata, H2 3–6, FAQ 1–5 unik, 3 internal link,
`title ≤70`, `description ≤160`, anti-YMYL, anti-CJK, `related` = YAML list.

## Output

- `http://167.114.184.98:8000` → dashboard Coolify (panel)
- `https://sbdental.beriklan.co.id` → dashboard SEO (traefik + Let's Encrypt)
- `/healthz` → healthcheck container
- `/status.json` → state JSON mentah (monitoring)

## Catatan

- **CMD harus idle**, bukan pipeline. Kalau CMD exit → container restart-loop dan
  Scheduled Task balapan dengan restart.
- **Persistensi data = named volume Coolify, bukan `VOLUME` di Dockerfile.**
  `VOLUME ["/app/data"]` bikin anonymous volume baru tiap deploy → queue/draft hilang
  senyap. Baris `local_persistent_volumes` (DB Coolify): `j3qjt7kqedl68mhilucgb7lg_data`
  → `/app/data`. Verifikasi: `docker inspect` mount harus `volume j3qjt7kqedl68mhilucgb7lg_data`.
- Env var **level project tidak terinjeksi ke container** di Coolify → pasang env
  di **level aplikasi** (`is_runtime: true`).
- Dashboard memakai `X-Robots-Tag: noindex` + `<meta name="robots" noindex>` karena
  berisi data internal.
- Chart.js **di-vendor** ke image saat build (`/app/vendor/chart.umd.js`); skrip
  runtime tetap zero-dependency (Chart.js hanya dimuat di browser).
- Design system & komponen di-port dari `@socio/ui` (socio.my) — file aslinya
  TIDAK diubah, hanya dibaca.

## Verifikasi (2026-11-12)

- Deploy commit `2e6690b` → Coolify `running:healthy`, `/healthz` 200.
- 8 route desktop 1440 + mobile 390: 200, h1 benar, **tanpa overflow**, nav/dock aktif.
- Drawer mobile: tombol menu → scrim → terbuka → klik scrim menutup. **0 console error** (Chart.js sudah ke-vendor).
- Live E2E: seed 120 → `/api/generate` 6 draft → filter `draft=6 all=120` → preview 5 H3 →
  approve → publish **stage** (`GH_TOKEN` kosong) dengan pesan jujur.
- Redirect aman: `next=https://evil.com/` → `/`; `next=/keywords` → `/keywords?msg=…`.
