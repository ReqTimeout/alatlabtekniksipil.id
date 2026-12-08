export const site = {
  brand: 'Alat Lab Teknik Sipil',
  legalName: 'PT. Mekanika Micasa Mesin',
  productLine: 'Alat Uji Teknik Sipil',
  tagline: 'Supplier Alat Uji Tanah, Aspal, Beton & Pertambangan Sejak 1991',
  domain: 'https://alatlabtekniksipil.id',
  since: 1991,
  stats: { years: '35+', clients: '700+', orders: '5000+' },
  phone: ['08138877677', '0812 1477 7769'],
  waPrimary: '628138877677',
  address: {
    street: 'Jl. Raya Cimareme No.140, Gadobangkong',
    district: 'Kec. Ngamprah',
    city: 'Kabupaten Bandung Barat',
    province: 'Jawa Barat',
    zip: '40552',
    country: 'ID',
  },
  geo: { lat: -6.8235, lng: 107.5725 },
  hours: { weekday: '08:00–17:00', saturday: '08:00–15:00', sunday: 'Tutup (hubungi via WA)' },
  agents: [
    { slug: 'malang', city: 'Malang', label: 'Malang', province: 'Jawa Timur', address: 'Perumahan Asabri Bumiayu Indah Blok D9, Rt.06 Rw.02, Kec. Kedungkandang, Kel. Bumiayu, Kota Malang, Jawa Timur 65135', phone: '0851 0601 4499', wa: '6285106014499' },
    { slug: 'cianjur', city: 'Cianjur', label: 'Cianjur', province: 'Jawa Barat', address: 'BLUE WAREHOUSE G-77, Gunteng Karang Tengah, Cianjur, Jawa Barat', phone: '0812 2929 5573', wa: '6281229295573' },
    { slug: 'surabaya', city: 'Surabaya', label: 'Jawa Timur', province: 'Jawa Timur', address: 'Jl. Kalijudan No. 164, Surabaya, Jawa Timur', phone: '0852 3311 6678', wa: '6285233116678' },
  ],
  sameAs: ['https://alatujiteknik.com'],
};

export function waLink(text = 'Halo Alat Lab Teknik Sipil, saya ingin bertanya tentang alat uji…') {
  return `https://wa.me/${site.waPrimary}?text=${encodeURIComponent(text)}`;
}
