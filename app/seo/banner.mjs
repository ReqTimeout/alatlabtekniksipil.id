/** banner.mjs — gambar pendamping artikel (versi alatlabtekniksipil.id).
 *  Memakai aset kategori yang sudah ada; tidak ada lagi pemetaan dental.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const MAP = {
  tanah: '/images/kategori/tanah.webp',
  aspal: '/images/kategori/aspal.webp',
  beton: '/images/kategori/beton.webp',
  semen: '/images/foto/workshop-2.webp',
  agregat: '/images/kategori/tambang.webp',
  pertambangan: '/images/kategori/pertambangan.webp',
  umum: '/images/foto/workshop-2.webp',
};

const ALT = {
  tanah: 'alat uji tanah di laboratorium teknik sipil',
  aspal: 'alat uji aspal untuk pengujian campuran perkerasan',
  beton: 'alat uji beton dan pengujian kuat tekan',
  semen: 'alat uji semen dan mortar laboratorium',
  agregat: 'alat uji agregat dan analisis gradasi',
  pertambangan: 'alat uji pertambangan: crusher, mill, dan sample divider',
  umum: 'alat laboratorium teknik sipil di workshop Bandung Barat',
};

export const bannerPath = (item) => MAP[item?.pillar] ?? '/og-image.jpg';

export function bannerAlt(title, item) {
  const ctx = ALT[item?.pillar];
  const t = String(title || item?.keyword || '').trim();
  return ctx ? `${t} — ${ctx}` : t;
}

export function bannerFor(item) {
  return { path: bannerPath(item), alt: bannerAlt(item?.title || item?.keyword || '', item) };
}

export function bannerExists(name) {
  return existsSync(join('public', String(name).replace(/^\//, '')));
}

/** Backfill: sisipkan/perbarui image + imageAlt pada MDX. */
export function applyImage(mdx, item) {
  const path = bannerPath(item);
  const alt = bannerAlt(item.title || item.keyword || '', item).replace(/"/g, '\\"');
  const m = mdx.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return mdx;
  let fm = m[1];
  if (/^image:\s*/m.test(fm)) fm = fm.replace(/^image:.*$/m, `image: "${path}"`);
  else fm += `\nimage: "${path}"`;
  if (/^imageAlt:\s*/m.test(fm)) fm = fm.replace(/^imageAlt:.*$/m, `imageAlt: "${alt}"`);
  else fm += `\nimageAlt: "${alt}"`;
  return mdx.replace(m[1], fm);
}

export const slugOf = (f) => f.replace(/\.mdx$/, '');
