// gen-llms.mjs — llms.txt, llms-full.txt, llms-keywords.txt untuk AI crawler (GEO)
import fs from 'node:fs';

const SITE = 'https://alatlabtekniksipil.id';
const products = JSON.parse(fs.readFileSync('src/data/products.json', 'utf8'));
const copy = JSON.parse(fs.readFileSync('src/data/copy-id.json', 'utf8'));
const cats = JSON.parse(fs.readFileSync('src/data/categories.json', 'utf8'));

const llms = [
  '# Alat Lab Teknik Sipil (PT. Mekanika Micasa Mesin)',
  '',
  '> Supplier alat uji teknik sipil sejak 1991: alat uji tanah, agregat, aspal, beton, semen & pertambangan. 88+ produk terstandar ASTM/AASHTO/SNI, dikirim ke seluruh Indonesia dari Bandung Barat. Harga via penawaran (B2B, hubungi WhatsApp 08138877677).',
  '',
  `## Katalog (${SITE}/katalog/)`,
  ...cats.map((c) => `- [${c.name}](${SITE}/kategori/${c.slug}/): ${c.en}`),
  '',
  '## Produk',
  ...products.map((p) => `- [${p.name}](${SITE}/produk/${p.slug}/)${p.code ? ` (${p.code})` : ''}${p.standards.length ? ` — ${p.standards.join(', ')}` : ''}`),
  '',
  '## Perusahaan',
  `- [Profil](${SITE}/profil/) — PT. Mekanika Micasa Mesin, berdiri 1991, 700+ klien, 3 agen resmi (Jakarta, Cianjur, Jawa Timur)`,
  `- [Kontak](${SITE}/kontak/) — Jl. Raya Cimareme No.140, Ngamprah, Bandung Barat 40552`,
  `- [Agen Jakarta](${SITE}/agen/jakarta/) — Global Teknik Pasundan, Jl. Klp. Hibrida Raya No.10, Duren Sawit, Jakarta Timur`,
  `- [Agen Cianjur](${SITE}/agen/cianjur/) — Blue Warehouse G-77, Karang Tengah, Cianjur`,
  `- [Agen Jawa Timur](${SITE}/agen/surabaya/) — Jl. Kalijudan No.164, Surabaya`,
].join('\n');

fs.writeFileSync('public/llms.txt', llms);

const full = [llms, '', '## Deskripsi Produk', ...products.map((p) => `### ${p.name}${p.code ? ` (${p.code})` : ''}\n${(copy[p.slug]?.d ?? p.descRaw).slice(0, 400)}\n`)].join('\n');
fs.writeFileSync('public/llms-full.txt', full);

const keywords = [...new Set(products.flatMap((p) => [p.name.toLowerCase(), ...(copy[p.slug]?.t ? [copy[p.slug].t.toLowerCase()] : []), ...p.standards.map((s) => `${s} ${p.name}`.toLowerCase())]))];
fs.writeFileSync('public/llms-keywords.txt', keywords.join('\n'));
console.log('llms.txt + llms-full.txt + llms-keywords.txt:', keywords.length, 'keywords');
