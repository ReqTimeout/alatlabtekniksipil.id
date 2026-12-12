#!/usr/bin/env node
/**
 * enrich-facts-from-products.mjs — tambah pool fakta dari katalog 88 produk.
 *
 * Setiap produk jadi 1 section unik berisi data NYATA dari products.json +
 * copy-id.json (standar, dimensi/berat, daftar kelengkapan). Tidak menambah
 * klaim baru — hanya merangkai ulang data katalog menjadi paragraf.
 *
 * Efek: kapasitas artikel per pilar naik (section unik bertambah), sehingga
 * ribuan keyword bisa jadi draft tanpa mendaur ulang paragraf terus-menerus.
 *
 * Usage: node seo/enrich-facts-from-products.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const products = JSON.parse(readFileSync('src/data/products.json', 'utf8'));
const copy = JSON.parse(readFileSync('src/data/copy-id.json', 'utf8'));
const FACTS = 'seo/facts';

const PILLARS = ['tanah', 'aspal', 'beton', 'semen', 'agregat', 'pertambangan', 'umum'];
const CAT = {
  tanah: ['soil'], aspal: ['asphalt'], beton: ['concrete'], semen: ['cement'],
  agregat: ['aggregate'], pertambangan: [], umum: ['general', 'misc'],
};
const stats = {};

for (const pillar of PILLARS) {
  const file = `${FACTS}/${pillar}.json`;
  if (!existsSync(file)) continue;
  const d = JSON.parse(readFileSync(file, 'utf8'));
  const pool = d.pool[pillar];
  const secs = pool.sections || (pool.sections = []);
  const ids = new Set(secs.map((s) => s.id));

  const cats = CAT[pillar] || [];
  const list = products.filter((p) => cats.includes(p.category));
  for (const p of list) {
    const id = `prod-${p.slug}`;
    const existing = secs.find((x) => x.id === id);

    const c = copy[p.slug] || {};
    const name = p.name;
    const standards = (p.standards || []).join(', ');
    const specs = Object.entries(p.specs || {}).map(([k, v]) => `${k}: ${v}`).join('; ');
    const comps = (p.components || [])
      .slice(0, 8)
      .map((x) => `${x.name}${x.qty ? ` (${x.qty})` : ''}${x.desc ? ` — ${x.desc}` : ''}`)
      .join('; ');

    const paras = [];
    if (c.d) paras.push(String(c.d).trim());
    paras.push(
      `Unit ${name}${p.code ? ` (kode ${p.code})` : ''} dipakai sesuai metode uji yang dirujuk.` +
        (standards ? ` Acuan standar yang tercantum: ${standards}.` : '') +
        (specs ? ` Data teknis yang tersedia: ${specs}.` : '')
    );
    if (comps) {
      paras.push(
        `Kelengkapan yang tercatat untuk set ini antara lain: ${comps}. Daftar ini dipakai untuk memastikan set bisa langsung dioperasikan setelah tiba di laboratorium.`
      );
    } else {
      paras.push(
        `Produk ini dikirim sesuai konfigurasi yang disepakati. Konfirmasi daftar kelengkapan dan aksesoris pendukung ke tim teknis sebelum memesan agar tidak ada komponen yang terlewat.`
      );
    }
    paras.push(
      `Sebelum meninggalkan workshop, unit ${name} diperiksa fungsi dan kelengkapannya. Pemeriksaan ini penting karena satu aksesoris yang kurang dapat membuat jadwal pengujian tertunda meski alat utama sudah tersedia di laboratorium.`
    );
    paras.push(
      `Agar hasil pengujian konsisten, instrumen ukur pada set ini perlu dijadwalkan kalibrasi secara berkala. Simpan sertifikat kalibrasi bersama dokumen mutu laboratorium supaya siap saat audit atau verifikasi dari pemilik proyek.`
    );

    const section = {
      id,
      h2: `Kelengkapan dan data teknis ${name}`,
      tags: ['praktik', 'spesifikasi', 'katalog'],
      paras,
    };
    if (existing) Object.assign(existing, section);
    else secs.push(section);
    ids.add(id);
  }

  writeFileSync(file, JSON.stringify(d, null, 1));
  stats[pillar] = { produk: list.length, totalSection: secs.length };
}

for (const [p, s] of Object.entries(stats)) console.log(`  ${p.padEnd(13)} produk=${s.produk} section=${s.totalSection}`);
console.log('[enrich] selesai');
