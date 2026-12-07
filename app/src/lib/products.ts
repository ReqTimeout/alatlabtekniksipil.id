import productsRaw from '../data/products.json';
import categoriesRaw from '../data/categories.json';
import copyIdRaw from '../data/copy-id.json';

export interface ProductCopy { t: string; d: string }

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
}

export interface Category {
  slug: string;
  id: string;
  name: string;
  en: string;
}

const copyId = copyIdRaw as Record<string, ProductCopy>;

export const products: Product[] = (productsRaw as Product[]).map((p) => {
  const c = copyId[p.slug];
  return {
    ...p,
    image: `/images/produk/${p.slug}.webp`,
    idTag: c?.t,
    idDesc: c?.d,
  };
});

export const categories = categoriesRaw as Category[];

export const byCategory = (id: string) => products.filter((p) => p.category === id);
export const findProduct = (slug: string) => products.find((p) => p.slug === slug);
export const findCategory = (slug: string) => categories.find((c) => c.slug === slug);

export const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? 'Alat Laboratorium';
