# syntax=docker/dockerfile:1
# sbdental-seo-runner — runner SEO 24/7 untuk sbdental.co.id (F8).
#
# Prinsip (mengikuti runbook socio `COOLIFY_SEO_PROJECT.md`):
#  - ZERO npm dependency. Semua skrip di runner/ dan seo/ pakai built-in Node saja,
#    jadi `docker build` cepat dan tidak pernah gagal karena registry.
#  - CMD = idle, BUKAN pipeline. Coolify menganggap application = service; kalau
#    CMD exit, container restart-loop. Pipeline dipicu Scheduled Task
#    (`node runner/daily.mjs` / `node runner/weekly.mjs`) via `docker exec`.
#  - State (state.json + www/ + queue.json + content/) di named volume Coolify
#    `j3qjt7kqedl68mhilucgb7lg_data` → mount /app/data (lihat catatan di bawah).
#    BUKAN instruksi `VOLUME` — itu bikin anonymous volume baru tiap deploy.
FROM node:22-slim

LABEL org.opencontainers.image.title="sbdental-seo-runner" \
      org.opencontainers.image.description="SEO health + dashboard generator + IndexNow/Bing submit untuk sbdental.co.id"

WORKDIR /app

ENV NODE_ENV=production \
    TZ=Asia/Jakarta \
    SEO_STATE_PATH=/app/data/state.json \
    SEO_WWW_PATH=/app/data/www \
    PORT=8080

# Hanya source yang dipakai runtime. JANGAN `COPY . .` — repo ini punya
# accountscf.md dan file env lokal yang tidak boleh masuk image.
COPY runner ./runner
COPY seo ./seo

# Artikel blog yang sudah LIVE dipakai sebagai rujukan gate di runner:
#   - `related:` harus menunjuk slug yang benar-benar ada
#   - intro-hash diadu dengan artikel live supaya tidak terbit duplikat
# Tanpa ini, gate `related` selalu gagal di container (src/ tidak ikut ter-copy)
# dan semua generate berujung status `outline`.
COPY src/content/blog ./src/content/blog

# Banner artikel (public/images/blog) — supaya `seo/backfill-image.mjs` bisa
# memverifikasi `bannerExists()` di dalam container. Tanpa ini semua banner
# dilaporkan "belum ada" walau sudah live (CF Pages mengambil dari git).
# Aman: hanya file gambar, bukan seluruh public/ (hindari file sensitif).
COPY public/images ./public/images

# Asset UI (CSS/JS/logo/font) — bagian dari runner/, bukan volume.
COPY runner/assets ./runner/assets

# Coolify menjalankan healthcheck DI DALAM container memakai curl/wget.
# node:22-slim tidak punya keduanya → tanpa ini container di-rollback.
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Chart library di-vendor ke image (runtime script tetap zero-dependency).
RUN mkdir -p /app/vendor \
 && npm i --prefix /tmp/chart --no-audit --no-fund --silent chart.js@4.4.9 \
 && cp /tmp/chart/node_modules/chart.js/dist/chart.umd.js /app/vendor/chart.umd.js \
 && rm -rf /tmp/chart \
 && test -s /app/vendor/chart.umd.js

ENV SEO_ASSETS_PATH=/app/runner/assets \
    SEO_VENDOR_PATH=/app/vendor

RUN mkdir -p /app/data/www

# JANGAN pakai `VOLUME ["/app/data"]`.
# Coolify 4.7.5 TIDAK punya API volume, dan instruksi VOLUME membuat Docker
# memakai *anonymous volume* baru di SETIAP container recreate → state.json,
# queue.json, content/ dan publish-out/ HILANG tiap deploy (bug 2026-11-12).
# Persistensi datang dari baris `local_persistent_volumes` (DB Coolify):
#   name=j3qjt7kqedl68mhilucgb7lg_data  mount_path=/app/data  resource_id=3
# yang di-mount Coolify sebagai named volume `j3qjt7kqedl68mhilucgb7lg_data`.

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "runner/idle.mjs"]
