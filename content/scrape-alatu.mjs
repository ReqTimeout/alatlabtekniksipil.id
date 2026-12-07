import { chromium } from 'playwright-core';
import fs from 'node:fs';

const OUT = '/Volumes/miniex/Users/maabook/web-project/alatlabtekniksipil.id/content/alatujiteknik';
fs.mkdirSync(OUT + '/products', { recursive: true });
const exeA = '/Volumes/miniex/Users/maabook/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const exe = '/Volumes/miniex/Users/maabook/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-x64/chrome-headless-shell';
let launch = { headless: true, args: ['--no-sandbox'] };
if (fs.existsSync(exeA)) launch.executablePath = exeA; else if (fs.existsSync(exe)) launch.executablePath = exe;
const base = 'https://alatujiteknik.com';

const b = await chromium.launch(launch);
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });

// 1. product URLs from sitemap
const sm = await (await p.request.get(base + '/wp-sitemap-posts-product-1.xml')).text();
const urls = [...sm.matchAll(/<loc>(https:\/\/alatujiteknik\.com\/product\/[^<]+)<\/loc>/g)].map(m => m[1]);
console.log('products found:', urls.length);

const products = [];
for (let i = 0; i < urls.length; i++) {
  const u = urls[i];
  const slug = u.split('/product/')[1].replace(/\/$/, '');
  try {
    await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await p.waitForTimeout(1200);
    const d = await p.evaluate(() => {
      const t = (s) => document.querySelector(s);
      const txt = (e) => (e?.textContent || '').replace(/\s+/g, ' ').trim();
      const bc = [...document.querySelectorAll('.elementor-widget-woocommerce-breadcrumb a')].map(a => txt(a)); const cat = bc[1] || null;
      const shortW = t('.elementor-widget-woocommerce-product-short-description, .woocommerce-product-details__short-description');
      const longW = t('.elementor-widget-woocommerce-product-content, #tab-description, .woocommerce-product-details__description');
      const specs = [...document.querySelectorAll('table.shop_attributes tr, .woocommerce-product-attributes tr')].map(tr => txt(tr));
      const imgs = [...new Set([...document.querySelectorAll('.elementor-widget-the7-woocommerce-product-images img, .woocommerce-product-gallery img')]
        .map(im => im.getAttribute('data-lazy-src') || im.getAttribute('data-src') || im.currentSrc || im.src)
        .filter(s => s && s.startsWith('http') && !/logo|icon/.test(s)))];
      const terms = [...document.querySelectorAll('.posted_in a')].map(a => txt(a));
      return {
        name: txt(t('.product_title, h1')) || document.title.split(' – ')[0],
        title: document.title,
        metaDesc: txt(t('meta[name="description"]')),
        category: cat, terms,
        shortDesc: txt(shortW),
        longDescHtml: (longW?.innerHTML || '').slice(0, 20000),
        longDesc: txt(longW).slice(0, 8000),
        specs, imgs,
        price: txt(t('.price')),
        sku: txt(t('.sku')),
        waLinks: [...new Set([...document.querySelectorAll('a[href*="wa.me"],a[href*="whatsapp"]')].map(a => a.href))].slice(0, 3),
      };
    });
    products.push({ slug, url: u, ...d });
    process.stdout.write(`\r[${i + 1}/${urls.length}] ${slug.slice(0, 40).padEnd(42)}`);
  } catch (e) {
    products.push({ slug, url: u, error: String(e).slice(0, 120) });
    console.log(`\nERR ${slug}: ${String(e).slice(0, 90)}`);
  }
}
fs.writeFileSync(OUT + '/products.json', JSON.stringify(products, null, 2));
console.log('\nproducts saved:', products.length, 'errors:', products.filter(x => x.error).length);

// 2. static pages copy
const pages = ['/', '/profil/', '/katalog/', '/kontak/', '/mining-equipment/',
  '/product-category/soil-equipment/', '/product-category/aggregate-equipment/',
  '/product-category/asphalt-equipment/', '/product-category/concrete-equipment/',
  '/product-category/cement-equipment/', '/product-category/general-equipment/',
  '/product-category/misc-equipment/'];
const pageData = [];
for (const path of pages) {
  try {
    await p.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await p.waitForTimeout(1500);
    const d = await p.evaluate(() => {
      const clean = (s) => s.replace(/\s+/g, ' ').trim();
      const heads = [...document.querySelectorAll('h1,h2,h3,h4')].map(h => ({ tag: h.tagName, text: clean(h.textContent) })).filter(h => h.text);
      const paras = [...document.querySelectorAll('p')].map(x => clean(x.textContent)).filter(x => x.length > 40).slice(0, 40);
      const imgs = [...document.querySelectorAll('img')].map(i => ({ src: i.currentSrc || i.src, alt: i.alt || '' })).filter(i => /upload/.test(i.src)).slice(0, 40);
      const links = [...new Set([...document.querySelectorAll('main a, .elementor a')].map(a => a.getAttribute('href')).filter(h => h && h.startsWith('http') && h.includes('alatujiteknik')))];
      return { title: document.title, desc: clean(document.querySelector('meta[name=description]')?.content || ''), heads, paras, imgs, links };
    });
    pageData.push({ path, ...d });
    console.log('page ok:', path, 'heads=' + d.heads.length, 'paras=' + d.paras.length);
  } catch (e) { console.log('page ERR:', path, String(e).slice(0, 80)); }
}
fs.writeFileSync(OUT + '/pages.json', JSON.stringify(pageData, null, 2));

// 3. category → product counts from katalog page terms
await b.close();
console.log('DONE');
