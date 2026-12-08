import productsRaw from '../data/products.json';
import categoriesRaw from '../data/categories.json';
import copyIdRaw from '../data/copy-id.json';

export interface ProductCopy {
  /** Label pendek Indonesia (SEO) */
  t: string;
  /** Deskripsi marketing Indonesia */
  d: string;
  /** Acuan metode dalam bahasa Indonesia */
  purpose: string;
  /** 3 bullet kegunaan */
  useCases: string[];
  /** Deskripsi komponen dalam bahasa Indonesia, keyed by kode komponen */
  comp: Record<string, string>;
}

export interface Product {
  slug: string;
  name: string;
  code: string | null;
  category: string | null;
  standards: string[];
  purpose: string;
  specs: Record<string, string>;
  components: { code: string; name: string; desc: string; qty: string }[];
  descRaw: string;
  image: string | null;
  oldUrl: string;
  idTag?: string;
  idDesc?: string;
  useCases: string[];
}

export interface Category {
  slug: string;
  id: string;
  name: string;
  en: string;
  /** Kategori tanpa daftar produk — ditampilkan sebagai galeri foto. */
  gallery?: boolean;
}

const copyId = copyIdRaw as Record<string, ProductCopy>;

/* Label spesifikasi dari katalog lama berbahasa Inggris → bahasa Indonesia. */
const SPEC_LABEL: Record<string, string> = {
  'Dimension (l x w x h)': 'Dimensi (p × l × t)',
  'Gross Weight': 'Berat Kotor',
  'Automatic Counter': 'Penghitung Otomatis',
  'Compressive Platen': 'Pelat Tekan',
  'Clearance': 'Ruang Bebas',
  'Specification : Tensile Capacity': 'Spesifikasi: Kapasitas Tarik',
  'Horizontal Clearance': 'Ruang Bebas Horizontal',
  'Grip Travel': 'Jarak Gerak Jepitan',
  'Grip System': 'Sistem Jepitan',
  'Tensile Speed': 'Kecepatan Uji Tarik',
  'Power Consumption': 'Konsumsi Daya',
};

/* copy-id.json adalah layer copy Indonesia: deskripsi, acuan metode, kegunaan,
   dan terjemahan deskripsi kelengkapan. Field di bawah lama (purpose/components)
   tetap dipakai sebagai fallback kalau produk belum punya terjemahan. */
export const products: Product[] = (productsRaw as Product[]).map((p) => {
  const c = copyId[p.slug];
  return {
    ...p,
    image: `/images/produk/${p.slug}.webp`,
    idTag: c?.t,
    idDesc: c?.d,
    purpose: c?.purpose || p.purpose,
    useCases: c?.useCases ?? [],
    specs: Object.fromEntries(
      Object.entries(p.specs).map(([k, v]) => [SPEC_LABEL[k] ?? k, v])
    ),
    components: p.components.map((k) => ({
      ...k,
      desc: c?.comp?.[k.code] || k.desc,
    })),
  };
});

export const categories = categoriesRaw as Category[];

export const byCategory = (id: string) => products.filter((p) => p.category === id);
export const findProduct = (slug: string) => products.find((p) => p.slug === slug);
export const findCategory = (slug: string) => categories.find((c) => c.slug === slug);

export const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? 'Alat Laboratorium';
