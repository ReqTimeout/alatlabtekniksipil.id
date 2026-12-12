import { site } from '../../data/site';

export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.legalName,
    alternateName: [site.brand, site.productLine],
    url: site.domain,
    logo: {
      '@type': 'ImageObject',
      url: site.domain + '/emblem.png',
      width: 253,
      height: 253,
    },
    foundingDate: String(site.since),
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+62-813-8877-677',
      contactType: 'sales',
      areaServed: 'ID',
      availableLanguage: ['id'],
    },
    sameAs: site.sameAs,
  };
}

export function websiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: site.brand,
    alternateName: site.legalName,
    url: site.domain,
    inLanguage: 'id-ID',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${site.domain}/katalog/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function localBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'HardwareStore',
    name: site.brand,
    legalName: site.legalName,
    url: site.domain,
    telephone: '+62-813-8877-677',
    image: site.domain + '/og-image.jpg',
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address.street,
      addressLocality: site.address.city,
      addressRegion: site.address.province,
      postalCode: site.address.zip,
      addressCountry: site.address.country,
    },
    geo: { '@type': 'GeoCoordinates', latitude: site.geo.lat, longitude: site.geo.lng },
    areaServed: 'ID',
    openingHoursSpecification: [
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '08:00', closes: '17:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Saturday'], opens: '08:00', closes: '15:00' },
    ],
  };
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: new URL(it.path, site.domain).href,
    })),
  };
}

export function faqSchema(faqs: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function productSchema(p: {
  name: string; slug: string; desc: string; image: string[];
  category?: string; brand?: string; code?: string; standards?: string[];
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    sku: p.code ?? undefined,
    description: p.desc,
    image: p.image,
    brand: { '@type': 'Brand', name: site.productLine, parentOrganization: site.legalName },
    category: p.category,
    url: new URL(`/produk/${p.slug}/`, site.domain).href,
    /* Harga B2B via penawaran — sengaja tanpa `offers` palsu (price 0)
       agar tidak bertentangan dengan panduan structured data Google. */
    additionalProperty: (p.standards ?? []).map((std) => ({
      '@type': 'PropertyValue',
      name: 'Standar acuan',
      value: std,
    })),
  };
}

export function articleSchema(p: {
  title: string; description: string; slug: string;
  pubDate: Date; updated?: Date; image: string; category?: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: p.title,
    description: p.description,
    image: [new URL(p.image, site.domain).href],
    datePublished: new Date(p.pubDate).toISOString(),
    dateModified: new Date(p.updated ?? p.pubDate).toISOString(),
    inLanguage: 'id-ID',
    articleSection: p.category,
    author: { '@type': 'Organization', name: site.legalName, url: site.domain },
    publisher: {
      '@type': 'Organization',
      name: site.legalName,
      logo: { '@type': 'ImageObject', url: site.domain + '/emblem.png', width: 253, height: 253 },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': new URL(`/blog/${p.slug}/`, site.domain).href },
  };
}

export function collectionSchema(name: string, path: string, products: { name: string; slug: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    url: new URL(path, site.domain).href,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: products.length,
      itemListElement: products.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: new URL(`/produk/${p.slug}/`, site.domain).href,
        name: p.name,
      })),
    },
  };
}

export function itemSchema(items: Record<string, unknown>[]) {
  return { '@context': 'https://schema.org', '@graph': items };
}
