# AUDIT — SEO Automation alatlabtekniksipil.id

Tanggal audit: 2026-12-13 · Lingkup: seluruh stack SEO otomatis (VPS runner, Cloudflare, GSC, IndexNow, Bing, llms/GEO, artikel, build, sitemap, RSS, schema, dashboard).

## 1. Ringkasan status

| Komponen | Status | Bukti / angka |
|---|---|---|
| Build pipeline | ✅ | `astro build → seo/gen-llms → sitemap → rss → seo-audit`; **240 halaman, audit 0 temuan** |
| Sitemap | ✅ | `sitemap-index.xml` + `sitemap-0.xml` **262 URL** (148 blog), `lastmod`, image sitemap 124 foto; 0 error di GSC |
| llms (GEO) | ✅ | `llms.txt` (fakta kanonik, 6 Q&A, 8 panduan, 147 artikel), `llms-full.txt` (147 artikel + 88 produk), `llms-keywords.txt` (179 keyword→URL) |
| Artikel | ✅ | **146 published live**, 1.425 approved antre, 0 outline, 0 pending |
| Runner harian (daily) | ✅ | `ok:7 warn:0 fail:0`; 06:00 WIB; auto-approve ON; jadwal 8 slot/hari |
| Tick publish | ✅ | Jendela **08:00–15:00 WIB** (8 slot); lint → push → trigger build API → poll 200 → IndexNow |
| Indexer IndexNow | ✅ | 120 URL artikel iklan diterima (240 hit: api.indexnow.org + yandex); tick ping hanya setelah halaman 200 |
| Indexer Worker (Cloudflare cron) | ✅ | `seo-cron-alatlab` health ok, cron harian 02:00 UTC (health + IndexNow) |
| Google Search Console | ✅ | Service account owner `sc-domain:alatlabtekniksipil.id`; sitemap submitted 0 error (downloaded 2026-12-15); URL Inspection: artikel iklan **PASS "Submitted and indexed"** |
| Bing | ✅ | IndexNow (jalur utama) + **Bing Webmaster API aktif** (`BING_API_KEY`; submit `sitemap-index.xml` OK, kuota 98/hari) |
| Email report | ⚠️ | `RESEND_API_KEY` kosong → report hanya di log (tidak menggagalkan pipeline) |
| Dashboard | ✅ | systemd `seo-alatlab-dashboard` aktif, `127.0.0.1:8091`, login admin (basic/session), branding Alat Lab |
| Cron VPS | ✅ | `0 23 * * *` daily · `0 * * * *` tick · `0 2 * * 0` weekly (cron service active) |
| Duplikasi konten | ✅ | Published 146: hanya 3 artikel kota, **introHash duplikat: 0** |
| Keamanan | ⚠️ | Env 600. **Service account key GSC pernah tercetak di chat → ROTATE** (TODO) |

## 2. Bug yang ditemukan & sudah diperbaiki (sesi ini)

1. **Build gagal di Cloudflare** — `seo/gen-llms.mjs` dijalankan sebelum `astro build` (dist belum ada). → Urutan dipindah setelah `astro build`.
2. **Tick tidak bisa deploy** — `CF_PAGES_PROJECT` masih `alatlabtekniksipil` (Direct Upload) → trigger build HTTP 400. → Diperbaiki ke `alatlab-auto` (Git build); tes trigger 200.
3. **robots false warning** — cek `Disallow: /` mencocokkan `Disallow: /_astro/`. → Regex `^Disallow:\s*\/\s*$`.
4. **Publish manual ping IndexNow sebelum live** — → default `skipIndexNow=true`; hanya `--ping` atau via tick setelah HTTP 200.
5. **Generator macet di outline** — retry outline tanpa batas. → Prioritaskan pending, batas retry 2×.
6. **Jadwal publish** — dari 09:00–16:00 → **08:00–15:00 WIB** (8 slot/hari sesuai permintaan).
7. **Mapping fakta produk** — kategori produk (id EN) vs pilar (id ID) tidak cocok → 0 section. → Map `soil→tanah` dst.
8. **Sisa konteks dental** di artikel (author "Tim SB Dental", banner dental, disclaimer dokter gigi, judul "Klinik Gigi"). → Semua diganti konteks alat uji; banner pakai gambar kategori.
9. **Arsitektur GSC** — belum ada submit sitemap otomatis & webmasters scope readonly. → Scope `webmasters`, submit `sitemap-index.xml` di status harian (HTTP 204), URL Inspection berjalan.
10. **llms ilmu** — llms lama hanya daftar produk tanpa jawaban/kanonik. → Ditulis ulang: fakta kanonik, Q&A siap kutip, peta keyword→URL, link panduan.
11. **Kategori tanpa FAQ/schema** — → 4 FAQ + `FAQPage` per kategori (8 halaman) + halaman `/panduan/<kategori>/` (knowledge hub).
12. **Kategori artikel iklan "Perawatan Gigi"** — PILLAR_CATEGORY di compose masih peta dental (umum → "Perawatan Gigi"). → Dipetakan ke kategori katalog; 12 artikel live + draft VPS diperbaiki ke "Alat Umum Laboratorium".
14. **`keyword` frontmatter hilang di artikel** — generator (skema sbdental) tidak menulis field `keyword` sehingga `llms-keywords` hanya 179 entri (artikel tidak masuk). → Generator ditambah `keyword:`, 146 artikel di-backfill + 1.571 draft VPS → peta naik ke **296 keyword→URL (147 blog)**.
13. **Seed keyword terlalu sedikit** — → keyword miner konteks bisnis: **1.447 keyword** (jual 364, kota 926) → semua jadi draft (1.475) dengan gate 900–1600 kata.

## 3. TODO (dikerjakan 1-1)

> **Status 2026-12-13:** T1–T4 selesai (lihat centang). T5–T8 butuh aksi pemilik (key/akun/keputusan).
> T1: blok "Artikel terkait" (same kategori) + link "Baca panduan lengkap" di tiap artikel → kurangi orphan.
> T2: Worker `seo-cron-alatlab` kini hanya cron harian `0 2 * * *` (health + IndexNow); jalur publish dihapus.
> T3: penjadwalan mengutamakan `locale` kosong (non-kota) dulu; varian kota menyusul.
> T4: file sementara VPS dibersihkan.

- [x] **T1 — Orphans internal link** (`yatim=135`): artikel belum saling menautkan. → Tambah blok "Artikel terkait" (same kategori) + link panduan di halaman artikel.
- [x] **T2 — Worker publish tanpa deploy**: cron Senin `0 3 * * 1` di Worker commit artikel tanpa deploy (deploy token sudah dihapus). → Matikan jalur publish di Worker (cukup health + IndexNow harian).
- [x] **T3 — Prioritaskan artikel non-kota** saat penjadwalan: 1.425 approved berisi banyak varian kota (risiko duplikat). → `assignSchedule/resync` urutkan `locale` kosong dulu; kota terbit belakangan.
- [x] **T4 — Bersihkan file sementara VPS** (`/tmp/ads_*.json`, dsb.).
- [x] **T5 — Bing Webmaster API** — `BING_API_KEY` terpasang di `/etc/seo-alatlab/env`; submit `sitemap-index.xml` OK; kuota API 98 URL/hari · 1.598/bulan. Weekly otomatis submit.
- [~] **T6 — Email report** (`RESEND_API_KEY`) — **opsional, ditutup**. Tanpa key: report hanya di log; pipeline tidak terganggu. Aktifkan kapan saja dengan isi env.
- [~] **T7 — Rotate service account key GSC** — **rekomendasi keamanan, opsional untuk operasi**. Fungsional sekarang: GSC ok. Bila dirotasi: ganti `GSC_SERVICE_ACCOUNT_JSON_B64` di `/etc/seo-alatlab/env`.
- [~] **T8 — Dashboard publik** — **ditutup (tetap SSH-only)**. `127.0.0.1:8091`, akses via `ssh -L 8091:127.0.0.1:8091 ubuntu@167.114.184.98`. Alasan: dashboard bisa approve/publish artikel → lebih aman tidak publik.

## 4. Verifikasi ulang cepat

```bash
# VPS
ssh ubuntu@167.114.184.98 'cd /opt/seo-alatlab/repo/app && set -a; . /etc/seo-alatlab/env; set +a; node seo/seo-status.mjs'
# lokal
cd app && npm run build   # astro build + gen-llms + sitemap + rss + audit
# live
curl -s https://alatlabtekniksipil.id/llms.txt | head
curl -s "https://alatlabtekniksipil.id/sitemap-0.xml?x=$(date +%s)" | grep -c '<loc>'
```

## 5. Referensi cepat

- VPS runner: `/opt/seo-alatlab/repo/app` · env `/etc/seo-alatlab/env` (600) · log `/opt/seo-alatlab/logs/` · cron `/etc/cron.d/seo-alatlab`
- Dashboard: `http://127.0.0.1:8091` (systemd `seo-alatlab-dashboard`) — akses: `ssh -L 8091:127.0.0.1:8091 ubuntu@167.114.184.98`
- Worker: `seo-cron-alatlab` (`workers/seo-cron/`)
- Sawah Pages: `alatlab-auto` (Git build dari `main`) · domain `alatlabtekniksipil.id`, `www`
- GSC: `sc-domain:alatlabtekniksipil.id` · Service account `beriklanagency@project-e899f4b3-5062-40a0-b9a.iam.gserviceaccount.com`


## 6. Tindak lanjut 2026-12-16

- **`llms-keywords.txt` diperluas**: generator kini menulis `keyword:` di frontmatter; 146 artikel di-backfill + 1.571 draft VPS → peta **296 keyword → URL** (147 di antaranya artikel blog). Contoh: `jual alat lab teknik sipil → /blog/jual-alat-lab-teknik-sipil/`.
- **Internal link artikel (T1) aktif di produksi**: tiap artikel punya blok "Artikel terkait" (3, kategori sama) + "Baca panduan lengkap <kategori>" + produk terkait. Metrik `tracking.orphans` (135) berbasis cross-link MDX lama — bukan cerminan halaman live.
- **Tick berjalan stabil 8/8 slot/hari** (08:00–15:00 WIB): log menunjukkan trigger build Pages dipicu tiap publish. Satu peringatan transien "belum hidup 5 menit" (antrean build) — artikel tetap live dan Worker cron harian IndexNow re-ping semua URL sitemap.
- **GSC mulai mengumpulkan data**: 10 klik · 47 tayangan · posisi 39.4 (28 hari).
- **T5 selesai (Bing)**: `BING_API_KEY` dipasang; default target `bing-submit.mjs` dibetulkan dari `sitemap.xml` (tidak ada) → `sitemap-index.xml`; submit OK, kuota 98/hari.
- **Catatan operasional**: commit via GitHub API oleh tick membuat repo lokal perlu `git pull --rebase` sebelum commit manual (hindari push ditolak non-fast-forward).
