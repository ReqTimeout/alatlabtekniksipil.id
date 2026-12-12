/**
 * SEO Cron Worker — pengganti GitHub Actions (akun Actions diblok billing).
 *
 * Cron harian:
 *   1. health check: sitemap-index, sitemap-0, robots, llms, sample pages
 *   2. IndexNow submit (Bing/Yandex/Naver) untuk semua URL di sitemap
 *   3. ringkasan di console (Cloudflare Workers Logs)
 *
 * Endpoint manual: GET /?token=<CRON_SECRET> → jalankan sekarang.
 */
const SITE = 'https://alatlabtekniksipil.id';
const INDEXNOW_ENDPOINTS = ['https://api.indexnow.org/indexnow', 'https://yandex.com/indexnow'];
const BATCH = 100;

async function fetchText(url) {
  try {
    const r = await fetch(url, { cf: { cacheTtl: 0 } });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: '', error: String(e) };
  }
}

async function health() {
  const out = [];
  const add = (name, ok, detail) => out.push(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail ?? ''}`);

  const idx = await fetchText(`${SITE}/sitemap-index.xml`);
  add('sitemap-index', idx.status === 200 && idx.text.includes('<sitemapindex'), `HTTP ${idx.status}`);

  const sm = await fetchText(`${SITE}/sitemap-0.xml`);
  const urls = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  add('sitemap-0', sm.status === 200 && urls.length > 50, `${urls.length} URL`);

  const robots = await fetchText(`${SITE}/robots.txt`);
  add('robots', robots.status === 200 && robots.text.includes('Sitemap:'), '');

  const llms = await fetchText(`${SITE}/llms.txt`);
  add('llms.txt', llms.status === 200 && llms.text.includes('## Produk'), `HTTP ${llms.status}`);

  for (const p of ['/', '/katalog/', '/kategori/tanah/', '/agen/jakarta/', '/produk/marshall-test-set/']) {
    const r = await fetchText(SITE + p);
    add(`page ${p}`, r.status === 200, `HTTP ${r.status}`);
  }

  return { lines: out, urls: urls.filter((u) => !/\.(webp|jpe?g|png)$/.test(u)) };
}

async function submitIndexNow(urls, key) {
  const list = urls.filter((u) => u.startsWith(SITE));
  const results = [];
  for (let i = 0; i < list.length; i += BATCH) {
    const batch = list.slice(i, i + BATCH);
    for (const ep of INDEXNOW_ENDPOINTS) {
      try {
        const r = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            host: new URL(SITE).host,
            key,
            keyLocation: `${SITE}/indexnow.txt`,
            urlList: batch,
          }),
        });
        results.push(`${new URL(ep).host}:${r.status}(${batch.length})`);
      } catch (e) {
        results.push(`${new URL(ep).host}:ERR`);
      }
    }
  }
  return results;
}

async function run(env, reason) {
  const started = Date.now();
  console.log(`[seo-cron] start (${reason})`);
  const h = await health();
  for (const line of h.lines) console.log('[seo-cron] ' + line);

  if (!env.INDEXNOW_KEY) {
    console.log('[seo-cron] INDEXNOW_KEY belum di-set — submit dilewati');
    return { checked: h.lines.length, urls: h.urls.length, indexnow: 'skipped' };
  }
  const res = await submitIndexNow(h.urls, env.INDEXNOW_KEY);
  console.log('[seo-cron] indexnow ' + res.join(' '));
  console.log(`[seo-cron] selesai ${Date.now() - started}ms`);
  return { checked: h.lines.length, urls: h.urls.length, indexnow: res.join(' ') };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env, 'cron'));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ ok: true });
    const token = url.searchParams.get('token');
    if (!token || token !== env.CRON_SECRET) {
      return new Response('forbidden', { status: 403 });
    }
    const r = await run(env, 'manual');
    return Response.json(r);
  },
};
