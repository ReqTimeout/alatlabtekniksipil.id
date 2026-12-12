# seo-cron-alatlab (Cloudflare Worker)

Pengganti GitHub Actions (akun Actions diblok karena billing).

- **Cron harian 02:00 UTC**: health check sitemap/robots/llms/halaman + submit IndexNow (Bing/Yandex).
- **Manual**: `GET /?token=$CRON_SECRET` → jalankan sekarang, hasil JSON.
- Secret: `INDEXNOW_KEY` (dari `app/public/indexnow.txt`), `CRON_SECRET` (string acak).

Deploy:
```bash
cd workers/seo-cron
CLOUDFLARE_API_TOKEN=... npx wrangler deploy
npx wrangler secret put INDEXNOW_KEY   # isi: isi public/indexnow.txt
npx wrangler secret put CRON_SECRET
```
