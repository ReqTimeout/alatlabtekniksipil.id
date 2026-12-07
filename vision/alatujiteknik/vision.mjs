import { chromium } from 'playwright-core';
import fs from 'node:fs';

const OUT = '/Volumes/miniex/Users/maabook/web-project/alatlabtekniksipil.id/vision/alatujiteknik';
const exe = '/Volumes/miniex/Users/maabook/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-x64/chrome-headless-shell';
const exeA = '/Volumes/miniex/Users/maabook/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
let launch = { headless: true, args: ['--no-sandbox'] };
if (fs.existsSync(exeA)) launch.executablePath = exeA;
else if (fs.existsSync(exe)) launch.executablePath = exe;

const base = 'https://alatujiteknik.com';

async function probePage(p, url) {
  const r = { url };
  try {
    const resp = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    r.status = resp?.status();
    r.redirect = resp?.url() !== url ? resp?.url() : null;
    await p.waitForTimeout(2500);
    r.html = await p.evaluate(() => {
      const q = (s) => [...document.querySelectorAll(s)];
      const txt = (e) => (e?.textContent || '').replace(/\s+/g, ' ').trim();
      const head = {};
      head.title = document.title;
      head.titleLen = document.title.length;
      head.desc = txt(document.querySelector('meta[name="description"]'));
      head.descLen = head.desc.length;
      head.canonical = document.querySelector('link[rel=canonical]')?.href || null;
      head.robots = txt(document.querySelector('meta[name=robots]')) || null;
      head.og = {};
      q('meta[property^="og:"]').forEach(m => head.og[m.getAttribute('property')] = m.getAttribute('content'));
      head.jsonld = q('script[type="application/ld+json"]').map(s => {
        try { const j = JSON.parse(s.textContent); return j['@type'] || (Array.isArray(j['@graph']) ? j['@graph'].map(g => g['@type']).join(',') : '?'); }
        catch { return 'PARSE_ERR'; }
      });
      head.h1 = q('h1').map(h => txt(h));
      head.h2 = q('h2').map(h => txt(h)).slice(0, 40);
      head.h3count = q('h3').length;
      head.imgs = q('img').length;
      head.imgNoAlt = q('img:not([alt]),img[alt=""]').length;
      head.links = q('a[href]').length;
      const path = (q('nav a,header a,footer a') || []).map(a => a.getAttribute('href'));
      head.nav = path.map(h => h).filter((v, i, s) => v && s.indexOf(v) === i).slice(0, 30);
      const body = document.body;
      head.text = txt(body).slice(0, 700);
      head.sections = q('section,main > div[class]').map(s => s.id || s.className?.toString().slice(0, 50)).slice(0, 25);
      head.viewport = { w: innerWidth, h: innerHeight };
      head.scrollW = document.documentElement.scrollWidth;
      return head;
    });
    return r;
  } catch (e) {
    r.error = String(e).slice(0, 140);
    return r;
  }
}

const b = await chromium.launch(launch);
const report = { probedAt: new Date().toISOString() };

// desktop
let p = await b.newPage({ viewport: { width: 1440, height: 900 } });
// robots + sitemap
for (const f of ['/robots.txt', '/sitemap.xml', '/sitemap_index.xml']) {
  try {
    const res = await p.request.get(base + f);
    report['file' + f] = { status: res.status(), body: (await res.text()).slice(0, 1200) };
  } catch (e) { report['file' + f] = { err: String(e).slice(0, 80) }; }
}
const home = await probePage(p, base + '/');
await p.screenshot({ path: OUT + '/home-desktop.png', fullPage: true });
report.home = home;

// tech detect on home page object
report.tech = await p.evaluate(() => {
  const out = {};
  out.generator = document.querySelector('meta[name=generator]')?.content || null;
  const scripts = [...document.querySelectorAll('script[src]')].map(s => s.src);
  out.wp = scripts.some(s => /wp-content|wp-includes/.test(s)) || !!document.querySelector('[class*=wp-]');
  out.elementor = scripts.some(s => /elementor/.test(s));
  out.gtm = scripts.some(s => /googletagmanager/.test(s));
  out.ga = !!window.dataLayer || !!window.gtag || scripts.some(s => /gtag|analytics/.test(s));
  out.fbq = !!window.fbq;
  out.jquery = !!window.jQuery;
  out.framework = window.__NUXT__ ? 'nuxt' : window.__NEXT_DATA__ ? 'next' : window.ng ? 'angular' : document.querySelector('#app,#__next') ? 'spa?' : 'classic';
  out.cssCount = document.querySelectorAll('link[rel=stylesheet]').length;
  out.jsCount = scripts.length;
  out.lazyImgs = document.querySelectorAll('img[loading=lazy]').length;
  return out;
});

// discover internal links
const links = await p.evaluate(() =>
  [...new Set([...document.querySelectorAll('a[href]')].map(a => {
    try { return new URL(a.href, location.href).origin === location.origin ? new URL(a.href, location.href).pathname : null; } catch { return null; }
  }).filter(Boolean))]);
report.internalLinks = links;
await p.close();

// mobile
p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const m = await probePage(p, base + '/');
m.overflowX = m.html.scrollW - 390;
await p.screenshot({ path: OUT + '/home-mobile.png', fullPage: true });
report.mobile = m;
await p.close();

// crawl up to 14 key pages
const priority = links.filter(l => !/\/(wp-|feed|xmlrpc|#)/.test(l))
  .sort((a, b2) => (a.split('/').length) - (b2.split('/').length))
  .slice(0, 15);
p = await b.newPage({ viewport: { width: 1440, height: 900 } });
report.pages = [];
for (const l of priority) {
  const pr = await probePage(p, base + l);
  report.pages.push({ url: pr.url, status: pr.status, error: pr.error, title: pr.html?.title, titleLen: pr.html?.titleLen, descLen: pr.html?.descLen, h1: pr.html?.h1, imgs: pr.html?.imgs, imgNoAlt: pr.html?.imgNoAlt, jsonld: pr.html?.jsonld, textStart: pr.html?.text?.slice(0, 220) });
  if (l === '/kontak' || l === '/kontak/') await p.screenshot({ path: OUT + '/kontak.png', fullPage: true }).catch(() => {});
  if (/produk|kategori/.test(l)) await p.screenshot({ path: OUT + '/produk' + l.replace(/\W+/g, '-') + '.png', fullPage: true }).catch(() => {});
}
await b.close();
fs.writeFileSync(OUT + '/report.json', JSON.stringify(report, null, 2));
console.log('DONE home status=' + home.status + ' pages=' + report.pages.length + ' links=' + links.length);
console.log('title:', home.html.title);
console.log('tech:', JSON.stringify(report.tech));
