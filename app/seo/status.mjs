// seo/status.mjs — health check SEO live (sitemap, llms, robots, sample URL).
const SITE = process.env.SITE || 'https://alatlabtekniksipil.id';

const fetchText = async (url) => {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: '', error: String(e).slice(0, 80) };
  }
};

const checks = [];
const add = (name, ok, detail = '') => checks.push({ name, ok, detail });

const idx = await fetchText(`${SITE}/sitemap-index.xml`);
add('sitemap-index', idx.status === 200 && idx.text.includes('<sitemapindex'), `HTTP ${idx.status}`);

const sm = await fetchText(`${SITE}/sitemap-0.xml`);
const urls = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
add('sitemap-0', sm.status === 200 && urls.length > 50, `${urls.length} URL`);
add('sitemap lastmod', sm.text.includes('<lastmod>'), 'ada <lastmod>');
add('image sitemap', sm.text.includes('sitemap-image'), 'namespace image');

const robots = await fetchText(`${SITE}/robots.txt`);
add('robots', robots.status === 200 && robots.text.includes('Sitemap:'), robots.text.includes('GPTBot') ? 'AI crawler ok' : 'tanpa AI crawler');

const llms = await fetchText(`${SITE}/llms.txt`);
add('llms.txt', llms.status === 200 && llms.text.includes('## Produk'), `HTTP ${llms.status}`);
const llmsFull = await fetchText(`${SITE}/llms-full.txt`);
add('llms-full.txt', llmsFull.status === 200, `HTTP ${llmsFull.status}`);

const rss = await fetchText(`${SITE}/rss.xml`);
add('rss.xml', rss.status === 200 || rss.status === 404, rss.status === 404 ? 'belum ada artikel (ok)' : `HTTP ${rss.status}`);

const samples = ['/', '/katalog/', '/kategori/tanah/', '/kategori/pertambangan/', '/agen/jakarta/', '/produk/marshall-test-set/'];
for (const p of samples) {
  const r = await fetchText(SITE + p);
  add(`page ${p}`, r.status === 200, `HTTP ${r.status}`);
}

const bad = checks.filter((c) => !c.ok);
for (const c of checks) console.log(`${c.ok ? ' ok ' : 'FAIL'} ${c.name.padEnd(22)} ${c.detail}`);
console.log(`\nstatus: ${checks.length - bad.length}/${checks.length} ok`);
if (bad.length) process.exit(1);
