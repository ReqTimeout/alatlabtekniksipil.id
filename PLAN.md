# PLAN — alatlabtekniksipil.id (Redesign alatujiteknik.com ke Domain Baru)

> Dibuat 2026-12-07 · hasil vision Playwright + audit terukur `vision/alatujiteknik/report.json`
> **Konten sudah diambil penuh (7 Des): `content/alatujiteknik/products.json` (88 produk) + `pages.json` (12 halaman) — lihat §8.0**
> Benchmark utama (desain + tooling SEO): **`sariglassbangunan.com`** (`/Volumes/miniex/Users/Shared/maabook-legacy/Downloads/sariglassbangunan.com`) — Astro 7.3, paling matang
> Benchmark mesin konten otomatis: `sbdental.co.id` · **Brand final: "Alat Lab Teknik Sipil" (brand domain) + PT. Mekanika Micasa Mesin / "Alat Uji Teknik Sipil" (legal & lini produk) — keduanya dipakai**

---

## 1. Audit Kondisi Saat Ini (terverifikasi via Playwright, 7 Des 2026)

### 1.1 Stack lama

WordPress 7.1.4 + Elementor + WooCommerce + plugin WhatsApp (twwr). GTM+GA sudah terpasang.
**26 file CSS + 34 file JS** di homepage → berat, khas Elementor.

### 1.2 Temuan SEO — semua terukur, bukan tebakan

| Masalah | Bukti | Dampak |
|---|---|---|
| **Meta description KOSONG di 8/8 halaman** | `descLen: 0` home, profil, katalog, kontak, 4 kategori | Google rakit snippet sendiri → CTR anjlok |
| **Tidak ada H1 di semua halaman non-produk** | `h1: []` di home + 7 halaman lain (Elementor pakai H2 untuk judul hero) | Google buta topik halaman |
| **Title home 93 karakter** | "Alat Uji Teknik Sipil – Alat Uji Tanah, Alat Uji Aspal…" | Terpotong di SERP |
| **Zero JSON-LD di home & kategori** | `jsonld: []` — hanya `BreadcrumbList` di halaman produk | Tidak ada Organization/LocalBusiness/Product → E-E-A-T nol |
| **OG tag generik** | `og:title = "Home"`, tanpa og:description/og:image | Share WA/FB tidak menarik (padahal bisnis ini chat-driven) |
| **50% gambar tanpa alt** | home: 6 dari 12 img `alt=""` | Google Images & aksesibilitas hilang |
| **Sitemap bawaan WP bocor** | `wp-sitemap` memuat CPT sampah: `twwr_whatsapp_agent`, `twwr_whatsapp_chat`, `users-1` | Sinyal terpecah, crawl budget mubazir |
| **Zero konten informatif** | Tidak ada blog/artikel sama sekali — hanya 8 halaman + 88 produk | Tidak ada long-tail; semua traffic bergantung nama produk |
| **4 video embed YouTube di home** | iframe hitam (gagal load saat audit) | LCP killer |
| **Struktur kategori tidak konsisten** | Mining Equipment = halaman biasa (`/mining-equipment/`), bukan `product-category` | Navigasi & breadcrumb kacau |

### 1.3 Aset yang bagus (dipertahankan & diamplifikasi)

- **Katalog nyata: 88 produk** di 7 kategori: soil, aggregate, asphalt, concrete, cement, general, misc (+ mining sebagai halaman)
- **Trust kuat**: PT. Mekanika Micasa Mesin, berdiri **1991** (35 th), 700+ klien, 5000+ produk dipesan, alamat jelas (Jl. Raya Cimareme 140, Ngamprah, Bandung Barat 40552), **3 agen: Malang, Cianjur, Jawa Timur (Surabaya)** + nomor WA 0813-8877-677 / 0812-1477-7769
- B2B quote-based (harga tidak ditampilkan) → model "Hubungi via WhatsApp" = konversi utama

### 1.4 Temuan desain (screenshot: `home-desktop.png`, `home-mobile.png`)

Red–maroon Elementor generik: hero foto buram, logo tampil dobel di header, banner kategori model "tempel teks di foto", peta Indonesia clip-art, kartu value-prop standar. Mobile tidak overflow (ok) tapi hierarki visual lemah. Kesan: **situs katalog tahun 2015**, bukan supplier 35 tahun.

---

## 2. Target

1. **Desain pro/premium**: industrial-trust (bukan template Elementor), cepat (Lighthouse ≥ 95), mobile-first, CTA WhatsApp dominan.
2. **SEO friendly**: semua temuan §1.2 diperbaiki by design (H1, meta, schema, OG, alt, sitemap bersih).
3. **Automated SEO ala sbdental.co.id**: mesin keyword→artikel→publish harian tanpa tulisan manual, lengkap dengan gate anti-thin, IndexNow, llms.txt, dashboard produksi.
4. **Migrasi penuh 88 produk** dengan **rewrite copywriting** (§8.5) — situs lama tetap jalan sendiri, tanpa redirect.

---

## 3. Stack & Arsitektur (benchmark #1: sariglassbangunan.com — diverifikasi dari source)

| Layer | Pilihan | Sumber |
|---|---|---|
| Framework | **Astro 7.3 static** (`output:'static'`, getStaticPaths ribuan halaman) | sariglass live |
| UI islands | **Svelte 5 runes only** (`export let`/`on:` legacy dilarang) — filter katalog, search, mobile dock, kalkulator | sariglass AGENTS.md |
| Styling | **Tailwind v4** token `@theme` di `global.css` | sariglass |
| Motion | **motion@13** (primary) + **gsap@3.15** (SVG only) + lenis scroll | sariglass |
| Image | **sharp** build-time WebP/AVIF multi-rendisi (400/600/800/1200w) + `@unpic/svelte` | sariglass |
| Search | **fuse.js** instant client-side (halaman `/cari`) | sariglass |
| Carousel | embla-carousel-svelte | sariglass |
| Data | TS/JSON modules: `products.ts`, `categories.ts`, `areas.ts`, `brands.ts`, `testimonials.ts`, `villages.json` (pola persis sariglass `src/data/`) | sariglass |
| SEO lib | port `src/lib/seo/meta.ts` (title budget + builder per halaman) & `schema.ts` (Organization, LocalBusiness+Geo+OpeningHours, FAQ, Breadcrumb, HowTo, Speakable, ClaimReview, **Product+Offer**) + `SpeakableInjector.astro` | sariglass |
| Build chain | `gen-llms → astro build → strip-html-comments → generate-sitemaps → check-trailing-slash → check-budget → seo-audit` (prebuild: `check-git-tracked`) | sariglass package.json |
| Tooling | `seo-audit` (ratusan cek, mode strict), `indexnow`, `gsc-inspect`, `bing-submit`, `verify-indexing`, `deploy` | sariglass scripts/ |
| Mesin konten | port pipeline sbdental: `mine-keywords, facts/, angles, compose, generate, schedule, tick, publish, lint` (gate anti-thin) + `gen-article/gen-from-queue` gaya sariglass | sbdental + sariglass |
| Hosting situs | **Cloudflare Pages** (token & account di `cloudflare.md`) — static saja | user punya kredensial CF |
| **Mesin SEO (runner)** | **VPS Coolify OVH `167.114.184.98` — clone persis `sbdental-seo-runner`**: app Docker `node:22-slim` zero-dep, dashboard login (theme @socio/ui + Plus Jakarta Sans + Chart.js, 8 route `/traffic /konten /keywords /drafts /health /riwayat /alerts`), cron `daily`(generate 8)/`tick`(publish 09–16 WIB 1/jam)/`weekly`/`watchdog`, named volume `/app/data`, publish via GitHub Contents API → CF Pages auto-build, IndexNow + GSC API. **Login Coolify menyusul dari user** | user keputusan 7 Des |
| Tracking | GTM/GA4 **milik domain baru sendiri** (jangan pakai container lama) + event `whatsapp_click`; beacon gaya sariglass opsional fase 2 | §11 #5 |
| QA gate | `astro check` 0 error, `seo-audit:strict` 0 warning sebelum commit | sariglass AGENTS.md |

---

## 4. Arsitektur Informasi & URL

```
/                        Home (money page)
/profil/                 Company profile + timeline 1991 → sekarang
/katalog/                Index 7 kategori + search/filter produk
/kategori/[slug]/        7 kategori — money page per kategori (SNI, fungsi, daftar alat)
/produk/[slug]/          88 produk — Product schema + FAQ + related + CTA WA
/agen/[kota]/            3 agen (malang, cianjur, surabaya) — LocalBusiness schema
/area/[slug]/            (gaya sariglass hyperlocal) kota target: Bandung, Jakarta, Surabaya, Semarang, Medan… — Geo + AdministrativeArea schema, fakta lokal dari agents.json
/cari/                   instant search produk (fuse.js)
/pesan/                  Halaman pemesanan/RFQ sederhana (form → WA deep link)
/kontak/                 NAP lengkap + peta + jam operasional
/blog/                   Listing (filter pilar, pagination 12)
/blog/[slug]/            Artikel mesin SEO otomatis
/panduan/[slug]/         (Fase 2) hub panduan: "Uji Sand Cone", "Pengujian Marshall"…
/llms.txt /llms-full.txt /llms-keywords.txt   ← gen otomatis (GEO / AI search)
/feed/rss.xml
```

**Aturan penting:** `/produk/*` & `/kategori/*` = money page, **jangan** ditumpuki artikel blog (pelajaran gate #4 sbdental). Blog hanya long-tail informasional.

---

## 5. Design System "Industrial Premium" (token diadaptasi dari `sariglassbangunan.com/src/styles/global.css`)

- **Warna (`@theme` Tailwind v4, scale siap pakai)**: merah brand `--color-merah-600 #DC2626` (primary) + scale 50–900; kuning safety `--color-kuning-400 #FACC15`; netral cool slate (`surface #F8FAFC`, `border #E2E8F0`, `ink #0F172A`); aksen teal `#0D9488` (variasi section); `--color-wa #25D366`. Shadow warm-tinted, radius token 8/12/16/24/pill. Kontras WCAG AA.
- **Tipografi**: display **Manrope**, heading **Plus Jakarta Sans**, body **Inter**, mono **Geist Mono** (semua `@fontsource-variable`, self-host — persis sariglass).
- **Hero**: bukan foto buram — grid produk nyata + headline value ("Supplier Alat Uji Teknik Sipil Sejak 1991 — 700+ Laboratorium di Seluruh Indonesia") + dual CTA (WhatsApp + Lihat Katalog) + strip trust logo (SNI, PU, universitas).
- **Kategori cards**: foto alat asli (bukan banner tempel) dengan overlay gelap, ikon line, jumlah produk → konsisten dengan `/layanan` sbdental.
- **Produk**: gallery zoom, spesifikasi tabel (standar SNI/ASTM, kapasitas, dimensi), "Tanya via WhatsApp" sticky (mobile bottom bar: [WhatsApp] [Katalog]).
- **Bukti sosial**: section angka 1991/700+/5000+ dibuat proper (count-up on reveal), testimoni, foto gudang/kirim.
- **Motion**: reveal on scroll halus (IntersectionObserver, tanpa lib berat), `prefers-reduced-motion` dihormati.
- **Aturan**: 0 console error, 0 overflowX di 390px, LCP < 2.0s, semua `<img>` alt + width/height + `loading=lazy` (kecuali hero `fetchpriority=high`).

---

## 6. SEO Teknis Fondasi (per halaman, by design)

1. **Title**: pattern `[Topik] – Alat Uji Teknik Sipil | Mekanika Micasa` ≤ 60 char; home: `Alat Uji Teknik Sipil — Supplier Alat Uji Tanah, Aspal & Beton Sejak 1991` (≤60).
2. **Meta description** wajib 140–158 char, unik, gate lint (sudah ada di pipeline sbdental).
3. **H1 tepat satu** per halaman (hero = H1, bukan H2 Elementor).
4. **JSON-LD otomatis dari data**:
   - sitewide: `Organization` (+ logo, sameAs) & `LocalBusiness` (NAP, geo, jam, telepon)
   - `/produk/*`: `Product` (name, image, description, brand, category) + `Offer` `price:"0"`/`priceSpecification` → pakai `availability: InStock` + CTA; karena harga tidak dibuka, gunakan schema tanpa harga (valid)
   - `/kategori/*`: `CollectionPage` + `ItemList`
   - breadcrumb `BreadcrumbList` semua halaman; `FAQPage` di produk/kategori/blog
   - blog: `Article` + `wordCount` + `author` (E-E-A-T)
5. **OG + twitter card per halaman** + `og:image` per produk/blog (port `seo/gen-og.mjs`).
6. **Sitemap bersih** hanya URL publik (buang CPT whatsapp/users) via `fix-sitemap.mjs`; submit GSC + **IndexNow** tiap publish.
7. **robots.txt** baru + `llms.txt` (AI crawler — pola sbdental).
8. **Canonical self-referential** semua halaman + 301 `www→apex` internal domain baru saja (bukan dari domain lama — lihat §8.5).

---

## 7. Mesin SEO Otomatis (port pipeline sbdental, ganti "bahan bakar")

Komponen yang **sudah terbukti di sbdental** tinggal di-clone: `mine-keywords.mjs`, `facts/`, `angles.json`, `compose.mjs`, `generate.mjs`, `schedule.mjs`, `queue.mjs`, `lint.mjs` (10 gate), `publish.mjs`, `tick.mjs`, `indexnow.mjs`, `gen-llms.mjs`, `dashboard.mjs`.

Yang **diganti** = pustaka fakta & pilar (niche alat lab teknik sipil, bukan dental):

### Pilar konten (target seed 500–700 keyword)

| Pilar | Contoh angle | Sumber fakta |
|---|---|---|
| **Alat per produk** (88) | fungsi · cara pakai · standar SNI/ASTM · kalibrasi · perawatan · bandingan tipe | `products.json` (deskripsi WP lama + riset manual) |
| **Kategori** (7) | daftar alat wajib lab tanah/aspal/beton · setup lab lengkap · estimasi kebutuhan proyek | `categories.json` |
| **Metode pengujian** | sand cone vs core cutter · CBR lab vs lapangan · Marshall vs Superpave · slump vs flow | fakta teknis (tulis sekali, reuse) |
| **Proyek/use-case** | QC perkerasan jalan · soil investigation gedung · lab tambang · beton mutu K225–K500 | angle bisnis |
| **Lokal** | "alat uji tanah di Bandung/Surabaya/Malang…", "supplier alat lab dekat [kota]" + agen | `agents.json` — **wajib kutip fakta lokal** (gate #2 sbdental) |
| **Harga** | "harga sand cone test set", "biaya setup lab aspal" | ⚠️ **TAHAN sampai user kirim daftar harga resmi** (YMYL guard, sama seperti keputusan sbdental) |

### Loop harian (identik sbdental)

```
06:00 WIB  daily   : health check + GSC + generate 8 draft + email report
09–16 WIB  hourly  : publish 1 → lint dulu → push GH → CF Pages build → poll 200 → IndexNow → dashboard
Halt switch: SEO_HALT=1 · gate gagal 2× → stop + alert
```

Gate anti-thin ikut dipindah utuh: title ≤70, desc ≤160, body 900–1600 kata, FAQ 5 unik, H2 3–6, intro-hash, Jaccard ≤0.35, fakta lokal wajib, maks 2 non-lokal per (pilar×angle), related slug valid.

**Realistis soal indeks** (jujur, dari lesson sbdental): Google tidak punya push API — kecepatan indeks = sitemap + internal link + waktu; IndexNow hanya mempercepat Bing/Yandex.

---

## 8. Migrasi Konten

### 8.0 ✅ Konten SUDAH Diambil (7 Des, scraper Playwright — bahan dev siap pakai)

| File | Isi |
|---|---|
| `content/alatujiteknik/products.json` | **88/88 produk** (0 error): nama, slug, kategori (Soil 25 · General 19 · Aggregate 12 · Asphalt 14 · Concrete 11 · Cement 4 · Misc 3), **product code** (SO-400 dll), **longDesc lengkap** (dimensi, berat, standar ASTM/AASHTO/SNI, daftar komponen), URL gambar utama asli per produk |
| `content/alatujiteknik/pages.json` | 12 halaman (home, profil, katalog, kontak, mining, 7 kategori): title, headings, paragraf, gambar, internal links — bahan copywriting |
| `vision/alatujiteknik/` | report.json + screenshot desktop/mobile (baseline audit) |
| `content/scrape-alatu.mjs` | scraper (re-runnable bila data lama berubah) |

Tinggal transform: `products.json` → `src/data/products.ts` (+ normalisasi slug duplikat seperti `-2` yang ternyata produk berbeda), deskripsi mentah → copywriting terstruktur (intro, fitur, spesifikasi tabel, standar, komponen), gambar di-download → sharp WebP/AVIF.

### 8.1 Langkah migrasi lanjutan

1. **Scrape 88 produk** dari WP (`wp-sitemap-posts-product-1.xml`): nama, slug, kategori, deskripsi, gambar (download → optimasi WebP/AVIF via sharp), galeri.
2. **Slug produk baru** `/produk/[slug]` (turunan nama, bukan copy slug lama) + **rewrite deskripsi** — dua-duanya disengaja supaya tidak terdeteksi duplikat dengan situs lama (§8.5).
3. Media lama: `wp-content/uploads/*` → `/images/*` di repo (R2 bisa untuk backup aset, kredensial di `cloudflare.md`).
4. Kumpulkan dari pemilik: daftar harga (untuk pilar harga), foto asli gudang/aktivitas, testimoni + nama proyek, logo klien.
5. **Strategi 2 domain — SUDAH DIPUTUSKAN (7 Des, user): DUA-DUANYA JALAN BARENG. Tidak ada redirect, tidak ada cutover.**
   - `alatujiteknik.com` (WP lama) dibiarkan apa adanya — TIDAK disentuh.
   - `alatlabtekniksipil.id` = situs baru hasil redesign (produk & fakta sama, design + copy di-improve).
   - **Mitigasi wajib agar tidak saling kanibal (duplicate content):**
     a. **Rewrite copywriting** — judul produk, deskripsi, meta ditulis ulang (bukan copy-paste identik). Data teknis (kode produk, dimensi, ASTM) tetap sama karena itu fakta.
     b. **Canonical self-referential** di semua halaman baru + sitemap baru hanya berisi domain baru.
     c. **Struktur URL & desain beda** (`/produk/` vs `/product/`, template berbeda total) — sinyal entitas berbeda.
     d. Jangan pasang internal link antar dua domain; brand baru konsisten "Alat Lab Teknik Sipil".
   - Konsekuensi jujur: domain baru mulai dari nol (0 ekuitas) → mesin konten otomatis §7 yang akan mengejar; ranking lama situs tua tidak terganggu.
   - Selama dev, `robots.txt` domain baru = `Disallow: /` sampai siap go-live.
   - Logo: reuse logo MMM eksisting (sudah diunduh ke `content/alatujiteknik/brand/`); jika mau beda untuk brand baru → minta versi asli ke pemilik.

---

## 9. Fase & Urutan Eksekusi

| # | Fase | Isi | Estimasi |
|---|---|---|---|
| 0 | **Setup** | Scaffold Astro7+Svelte5+Tailwind4 (basis sariglass), repo GH, CF Pages project, domain; **project Coolify baru `alatlabtekniksipil` (butuh login user, §11.5)** | ½ hari |
| 1 | **Data & migrasi** | Transform 88 produk → `src/data/products.ts` + download/optimize media + agents/testimonials JSON + rewrite copy | 1 hari |
| 2 | **Design system & halaman inti** | Layout, home, katalog, kategori×7, produk×88 (template), profil, kontak, agen×3, pesan, 404 | 2–3 hari |
| 3 | **SEO fondasi** | Schema generator dari JSON, OG per halaman, sitemap bersih, robots, llms.txt, lint | 1 hari |
| 4 | **Mesin SEO otomatis** | Port seo/ + runner/ → deploy app `alatlab-seo-runner` di Coolify (volume, cron, env), tulis `facts/` per pilar, mine 500–700 keyword, schedule+tick+halt, dashboard domain sendiri | 2 hari |
| 5 | **Verifikasi & go-live** | Playwright 1440/390 semua route (0 error, 0 overflow), Lighthouse ≥95, uji loop publish nyata, DNS domain baru + submit GSC (situs lama tidak disentuh) | 1 hari |

Total ± 7–8 hari kerja. Blog mulai terbit otomatis H+1 setelah go-live.

### Status eksekusi (7 Des malam)

| # | Fase | Status |
|---|---|---|
| 0 | Setup | ✅ Astro 7.4 + Svelte 5 + Tailwind 4.3, repo git lokal, CF Pages `alatlabtekniksipil` (preview live) |
| 1 | Data & migrasi | ✅ 88 gambar → WebP lokal 2 rendisi, copywriting ID 88/88 (`src/data/copy-id.json`), banner kategori |
| 2 | Halaman inti | ✅ 107 halaman: home, katalog (fuse.js), 7 kategori, 88 PDP, profil, kontak (form→WA), agen×3+index, blog placeholder, 404, privasi, terms |
| 3 | SEO fondasi | ✅ schema (Org/LocalBusiness/Product/FAQ/Breadcrumb), sitemap 106 URL, llms.txt×3, `seo-audit` **0 temuan**, robots dev |
| 4 | Mesin SEO otomatis | ⏳ **menunggu login Coolify dari user** |
| 5 | Verifikasi & go-live | sebagian ✅ (Playwright QA 0 error/0 overflow desktop+mobile, astro check 0 error) · sisa: GitHub repo + CI, domain connect, GSC |

---

## 10. KPI & Monitoring

- GSC: impressions/klik mingguan, halaman terindeks (`site:`), rich result Product/FAQ valid
- Konversi: event `whatsapp_click` di GA4 per halaman (baseline = nol sekarang, jadi semua kenaikan = baru)
- Produksi: dashboard "dibuat hari ini / dipublish / runway queue" (pola Fase 0.2 sbdental)
- Core Web Vitals: LCP < 2s, CLS < 0.1 (CF Pages static harusnya hijau)

---

## 11. Risiko (jujur)

1. **2 domain, konten serupa = risiko duplicate/kanibal** → mitigasi §8.5 sudah WAJIB: rewrite copy, slug beda, canonical self, tanpa cross-link. Domain baru tetap mulai dari 0 ekuitas (ekspektasi ranking: bulan 2–4).
2. **Lint gagal saat build = deploy gagal** → gate lint jalan SEBELUM push (pola sbdental Fase 3).
3. **Konten B2B teknis tanpa sumber** → fakta alat ditulis dari deskripsi WP lama + review user; jangan karang spesifikasi (guard anti-halusinasi: tiap blok fakta ada field `source`).
4. **Pilar harga kosong** → tahan sampai daftar harga resmi (YMYL/akurasi).
5. **GTM** → domain baru pakai GA4/GTM sendiri (jangan pakai container lama milik situs lama — data dua situs tidak boleh campur).

---

## 11.5 Aturan Coolify — STRICT (perintah user 7 Des)

1. **HANYA buat project/app baru** (project `alatlabtekniksipil`, app `alatlab-seo-runner` + dashboard) — **DILARANG** menyentuh project/app lain di VPS: `wa-assistant`, `sbdental` (termasuk `sbdental-seo-runner`), dan app lain yang sudah ada. Tidak ada redeploy/stop/edit env app orang lain.
2. Token Coolify dari user: simpan di env lokal, **jangan commit**, jangan echo ke log/output.
3. Semua operasi API di-scope ke uuid project baru; sebelum aksi write apa pun, verifikasi uuid target (bukan nama).
4. Dashboard runner baru pakai domain sendiri (mis. `alatlabseo.beriklan.co.id` → A record DNS-only ke `167.114.184.98`, Traefik LE) — tidak menimpa route `sbdental.beriklan.co.id`.
5. Repo runner & situs = repo GitHub baru sendiri; publish via GH Contents API ke repo situs baru saja.

## 12. Yang Diambil dari Benchmark

### 12a. sariglassbangunan.com (stack, tooling, desain)

| Komponen | Port |
|---|---|
| Astro 7.3 + Svelte 5 runes + Tailwind 4 `@theme` + motion/gsap/lenis/embla/fuse.js/sharp | ✅ jadi basis project scaffold |
| `src/lib/seo/meta.ts` (title budget, builder per halaman) & `schema.ts` (Organization, LocalBusiness+Geo+OpeningHours, FAQ, Breadcrumb, HowTo, Speakable, ClaimReview, Product+Offer) | ✅ port + tambah Product schema untuk 88 produk |
| Build chain: gen-llms → build → strip-comments → generate-sitemaps → check-trailing-slash → check-budget → seo-audit | ✅ port utuh |
| Scripts: seo-audit, indexnow, gsc-inspect, bing-submit, verify-indexing, deploy | ✅ port |
| Design tokens merah+kuning safety+slate+teal, font Manrope/PJS/Inter/Geist Mono, shadow warm-tinted | ✅ jadi basis design system §5 |
| Pola data `products.ts/categories.ts/areas.ts/villages.json` + halaman `/area/`, `/cari/`, `/kalkulator/` | ✅ adaptasi (kalkulator → "estimasi kelengkapan lab" fase 2) |

### 12b. sbdental.co.id (mesin konten otomatis)

| Komponen | Status port |
|---|---|
| Build chain + gate lint | ✅ clone langsung |
| facts/angles/compose/mine/schedule/tick/publish | ✅ clone, ganti isi pilar |
| **`runner/` utuh** (Dockerfile, idle/daily/tick/weekly/watchdog, lib state/gsc/http/session/notify, assets dashboard) | ✅ **clone persis — tema & fitur dashboard sama** (login HMAC session, 8 route, Chart.js, drawer mobile), ganti env + repo target |
| gen-og, gen-llms, fix-sitemap, indexnow, bing-submit | ✅ clone |
| dashboard + email report | ✅ clone |
| Data-driven money pages (services/locations JSON) | ✅ jadi products/categories/agents |
| Pola desain section (Hero, ServicesSection, FAQ, Testimonials, CTA) | ✅ jadi basis design system baru |

---

## 13. Keputusan yang Menunggu Jawaban User

| # | Pertanyaan | Default |
|---|---|---|
| 1 | ~~Domain final & strategi~~ **SOLVED: dua domain jalan bareng tanpa redirect (§8.5) — dev `alatlabtekniksipil.id`, `alatujiteknik.com` tidak disentuh; copy wajib di-rewrite** | — |
| 1b | ~~Brand~~ **SOLVED: keduanya dipakai** — "Alat Lab Teknik Sipil" = brand domain/utama; PT. Mekanika Micasa Mesin + "Alat Uji Teknik Sipil" = entitas legal & nama lini produk (muncul di profil, schema Organization+LocalBusiness, footer, copy) | — |
| 2 | **Daftar harga resmi** untuk pilar harga + schema Offer? | tahan pilar harga |
| 3 | **Aset brand**: logo vektor, foto produk/gudang resolusi tinggi, testimoni + nama proyek? | pakai hasil scrape WP (kualitas seadanya) dulu |
| 4 | ~~Runner~~ **SOLVED: VPS Coolify seperti sbdental, tema+fitur dashboard sama** — tinggal **kirim login/API token Coolify** (aturan §11.5 berlaku) | — |
| 5 | Bahasa: 100% Indonesia, atau siapkan EN (kategori sekarang nama Inggris "Soil Equipment" dll)? | ID saja + slug Inggris dipertahankan (sudah terindeks) |
