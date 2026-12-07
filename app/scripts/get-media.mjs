import fs from 'node:fs';
import sharp from 'sharp';

const OUT = 'public/images/produk';
fs.mkdirSync(OUT, { recursive: true });
const products = JSON.parse(fs.readFileSync('src/data/products.json', 'utf8'));

const queue = products.filter((p) => p.image && !fs.existsSync(`${OUT}/${p.slug}.webp`));
console.log('download target:', queue.length);

let ok = 0, fail = 0;
for (let i = 0; i < queue.length; i++) {
  const p = queue[i];
  try {
    const res = await fetch(p.image, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    await sharp(buf).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 82 }).toFile(`${OUT}/${p.slug}.webp`);
    await sharp(buf).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 80 }).toFile(`${OUT}/${p.slug}-400.webp`);
    ok++;
  } catch (e) {
    fail++;
    console.log('FAIL', p.slug, String(e).slice(0, 60));
  }
  if ((i + 1) % 10 === 0) process.stdout.write(`\r${i + 1}/${queue.length} ok=${ok} fail=${fail}   `);
}
console.log(`\ndone ok=${ok} fail=${fail}`);

// banners kategori
const banners = { tanah: 'tanah-1', agregat: null, aspal: 'aspal-1', beton: 'beton-1', semen: null, 'alat-umum': null, lainnya: null };
fs.mkdirSync('public/images/kategori', { recursive: true });
for (const [slug, file] of Object.entries(banners)) {
  if (!file) continue;
  try {
    const res = await fetch(`https://alatujiteknik.com/wp-content/uploads/2026/05/${file}.jpg`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 80 }).toFile(`public/images/kategori/${slug}.webp`);
    console.log('banner ok:', slug);
  } catch (e) { console.log('banner FAIL:', slug, String(e).slice(0, 50)); }
}
