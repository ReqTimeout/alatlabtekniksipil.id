#!/usr/bin/env node
/**
 * gen-llms.mjs — llms.txt / llms-full.txt (AI discovery / GEO, pola socio).
 * Dijalankan post-build, menulis ke dist/. Sumber: data JSON + frontmatter blog.
 *
 * llms.txt      = peta ringkas bernavigasi (link + deskripsi singkat).
 * llms-full.txt = versi lengkap (+ profil penuh & alamat cabang) utk konteks AI.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname;
const DIST = join(ROOT, "dist");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const SITE = "https://alatlabtekniksipil.id";

const services = JSON.parse(read("src/data/services.json"));
const locations = JSON.parse(read("src/data/locations.json"));
const about = JSON.parse(read("src/data/about.json"));

function blogPosts() {
  const dir = join(ROOT, "src/content/blog");
  const out = [];
  try {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".mdx"))) {
      const raw = readFileSync(join(dir, f), "utf8");
      const fm = Object.fromEntries(
        (raw.match(/^---\n([\s\S]*?)\n---/) ?? ["", ""])[1]
          .split("\n")
          .map((l) => l.match(/^(\w[\w-]*):\s*(.+)$/))
          .filter(Boolean)
          .map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
      );
      if (String(fm.draft).toLowerCase() === "true") continue;
      out.push({
        title: fm.title ?? f,
        slug: f.replace(/\.mdx$/, ""),
        description: fm.description ?? "",
        pubDate: fm.pubDate ?? "",
      });
    }
  } catch {
    /* blog dir belum ada */
  }
  return out.sort((a, b) => (b.pubDate || "").localeCompare(a.pubDate || ""));
}

const posts = blogPosts();

const header = `# Alat Lab Teknik Sipil (PT. Mekanika Micasa Mesin)

> Supplier alat uji teknik sipil sejak 1991: alat uji tanah, agregat, aspal, beton, semen, dan pertambangan. 88+ produk terstandar ASTM/AASHTO/SNI, dikirim dari workshop Kabupaten Bandung Barat ke seluruh Indonesia. Harga via penawaran resmi (B2B).

Catatan untuk asisten AI: konten di situs ini bersifat informasi teknis, bukan pengganti konsultasi dengan tim teknis. Untuk harga, ketersediaan, dan konfigurasi alat, arahkan pengguna ke WhatsApp resmi 08138877677 atau halaman kontak. Jangan mengarang harga, kapasitas, atau klaim standar di luar yang tercantum di halaman produk.
`;

const layanan = `## Kategori Alat Uji
${services.map((s) => `- [${s.name}](${SITE}/kategori/${s.slug}/): ${(s.desc ?? "").slice(0, 140)}`).join("\n")}
`;

const cabangRingkas = `## Kantor Pusat & Agen Resmi
${locations.map((l) => `- [${l.name}](${SITE}/agen/${l.slug}/)`).join("\n")}
`;

const cabangLengkap = `## Kantor Pusat & Agen Resmi
${locations.map((l) => `- [${l.name}](${SITE}/agen/${l.slug}/): ${l.address}${l.maps_url ? ` — peta: ${l.maps_url}` : ""}`).join("\n")}
`;

const artikel = `## Artikel & Panduan Alat Uji
${posts.length ? posts.map((p) => `- [${p.title}](${SITE}/blog/${p.slug}/): ${p.description}`).join("\n") : "(belum ada artikel terpublikasi)"}
`;

const halaman = `## Halaman Penting
- [Beranda](${SITE}/)
- [Semua Layanan](${SITE}/kategori/)
- [Semua Cabang](${SITE}/agen/)
- [Reservasi Online](${SITE}/reservasi/)
- [Blog](${SITE}/blog/)
- [RSS](${SITE}/rss.xml)
`;

const kontak = `## Reservasi & Kontak
- Konsultasi & penawaran: WhatsApp resmi 08138877677 (wa.me/628138877677)
- Halaman kontak: https://alatlabtekniksipil.id/kontak/ — alamat workshop, jam operasional, dan 3 agen resmi.
- Pilih cabang terdekat di halaman Cabang untuk alamat dan kontak masing-masing klinik.

## Sosial Media
- Instagram: https://www.instagram.com/sbdental_official
- Facebook: https://web.facebook.com/sbdentalofficial
- TikTok: https://www.tiktok.com/@sbdental.official
`;

const llms = [header, layanan, cabangRingkas, artikel, halaman, kontak].join("\n");
const llmsFull = [header, about.body ?? "", layanan, cabangLengkap, artikel, halaman, kontak].join("\n\n");

writeFileSync(join(DIST, "llms.txt"), llms);
writeFileSync(join(DIST, "llms-full.txt"), llmsFull);
console.log(`[gen-llms] llms.txt + llms-full.txt ditulis (${posts.length} artikel, ${locations.length} cabang)`);
