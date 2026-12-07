import fs from 'node:fs';

const SRC = '/Volumes/miniex/Users/maabook/web-project/alatlabtekniksipil.id/content/alatujiteknik/products.json';
const OUT = '/Volumes/miniex/Users/maabook/web-project/alatlabtekniksipil.id/app/src/data';

const CATS = {
  'Soil Equipment': { slug: 'tanah', id: 'soil', name: 'Alat Uji Tanah', en: 'Soil Equipment' },
  'Aggregate Equipment': { slug: 'agregat', id: 'aggregate', name: 'Alat Uji Agregat', en: 'Aggregate Equipment' },
  'Asphalt Equipment': { slug: 'aspal', id: 'asphalt', name: 'Alat Uji Aspal', en: 'Asphalt Equipment' },
  'Concrete Equipment': { slug: 'beton', id: 'concrete', name: 'Alat Uji Beton', en: 'Concrete Equipment' },
  'Cement Equipment': { slug: 'semen', id: 'cement', name: 'Alat Uji Semen', en: 'Cement Equipment' },
  'General Equipment': { slug: 'alat-umum', id: 'general', name: 'Alat Umum Laboratorium', en: 'General Equipment' },
  'Misc Equipment': { slug: 'lainnya', id: 'misc', name: 'Alat Lainnya', en: 'Misc Equipment' },
};

const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#8243;|&quot;|&#34;/g, '"').replace(/&#8242;|&#039;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

function rows(html) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => strip(c[1])));
}

const raw = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const out = [];
const issues = [];

for (const p of raw) {
  const cat = CATS[p.category] || null;
  const codeM = /Product code:\s*([A-Z0-9\-\/ ]+)/i.exec(p.shortDesc || '');
  const html = p.longDescHtml || '';
  const allRows = rows(html);
  const specs = {};
  const standards = [];
  const components = [];
  let purpose = '';
  for (const r of allRows) {
    if (r.length === 2 && /:/.test(r[1]) && !/^(ASTM|AASHTO|SNI|BS|ISO|DIN)/.test(r[0])) {
      specs[r[0].replace(/\s+/g, ' ').trim()] = r[1].replace(/^:\s*/, '').trim();
    } else if (/^(ASTM|AASHTO|SNI|BS|ISO|DIN)/.test(r[0])) {
      r.forEach((c) => { if (/^(ASTM|AASHTO|SNI|BS|ISO|DIN)/.test(c)) standards.push(c); });
    } else if (/^For\s/i.test(r[0]) && !purpose) {
      purpose = r[0];
    } else if (r.length >= 3 && /^[A-Z]{2,3}-?\d{2,4}[A-Z]?$/.test(r[0])) {
      components.push({ code: r[0], name: r[1], desc: r[2] || '', qty: r[3] || '' });
    }
  }
  const img = (p.imgs || []).find((u) => u.startsWith('https'));
  if (!cat) issues.push(`kategori tak dikenal: ${p.slug} (${p.category})`);
  if (!codeM) issues.push(`tanpa product code: ${p.slug}`);
  if (!standards.length) issues.push(`tanpa standar: ${p.slug}`);
  if (!img) issues.push(`tanpa gambar: ${p.slug}`);
  out.push({
    slug: p.slug,
    name: p.name,
    code: codeM ? codeM[1].trim() : null,
    category: cat ? cat.id : null,
    standards: [...new Set(standards)],
    purpose,
    specs,
    components,
    descRaw: (p.longDesc || '').slice(0, 1500),
    image: img || null,
    oldUrl: p.url,
  });
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(OUT + '/products.json', JSON.stringify(out, null, 1));
fs.writeFileSync(OUT + '/categories.json', JSON.stringify(Object.values(CATS), null, 1));

const stats = {
  total: out.length,
  withCode: out.filter((x) => x.code).length,
  withStandards: out.filter((x) => x.standards.length).length,
  withPurpose: out.filter((x) => x.purpose).length,
  withComponents: out.filter((x) => x.components.length).length,
  withSpecs: out.filter((x) => Object.keys(x.specs).length).length,
  withImage: out.filter((x) => x.image).length,
};
console.log(stats);
console.log('issues (' + issues.length + '):');
issues.slice(0, 30).forEach((i) => console.log(' -', i));
