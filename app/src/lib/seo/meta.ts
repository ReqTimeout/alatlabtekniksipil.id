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
  const budget = 41;
  const t = clean.length > budget ? clean.slice(0, budget).replace(/\s+\S*$/, '') : clean;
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
