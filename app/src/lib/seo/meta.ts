import { site } from '../../data/site';

export interface MetaInput {
  title: string;
  description: string;
  path: string;
  ogImage?: string;
  type?: 'website' | 'article';
  noindex?: boolean;
}

export function clampDesc(s: string, max = 148): string {
  const clean = s.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > 80 ? cut.slice(0, sp) : cut).replace(/[,;:\-\s]+$/, '') + '…';
}

export function buildTitle(title: string): string {
  const suffix = 'Alat Lab Teknik Sipil';
  const clean = title.replace(/&/g, 'dan').replace(/["""]/g, '').replace(/\s+/g, ' ').trim();
  /* Kalau brand sudah ada di dalam title, jangan diulang — hasil SEARCH yang
     terpotong "Alat Uji Teknik Sipil – Alat Lab Teknik Sipil" jauh lebih buruk. */
  if (clean.includes(suffix)) return clean.length > 65 ? `${clean.slice(0, 62).trim()}…` : clean;
  const budget = 41;
  let t = clean;
  if (t.length > budget) {
    t = t.slice(0, budget).replace(/\s+\S*$/, '');
    /* Buang separator menggantung ("—", "-", ",") di ujung agar hasil potong
       tetap rapi: "Profil PT. Mekanika Micasa Mesin – Alat Lab Teknik Sipil". */
    t = t.replace(/[\s,;:.·—–-]+$/, '');
  }
  return `${t} – ${suffix}`;
}

export function buildMeta({ title, description, path, ogImage, type = 'website', noindex }: MetaInput) {
  const canonical = new URL(path, site.domain).href;
  return {
    title: buildTitle(title),
    description: clampDesc(description),
    canonical,
    ogImage: ogImage ?? '/og-image.jpg',
    type,
    noindex: !!noindex,
  };
}

export function titleBudget(t: string): boolean {
  return [...t].length <= 65;
}
