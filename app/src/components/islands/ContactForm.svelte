<script lang="ts">
  import { site, waLink } from '../../data/site';
  import { products } from '../../lib/products';

  let nama = $state('');
  let asal = $state('');
  let alat = $state('');
  let pesan = $state('');

  const submit = () => {
    const text = [
      'Halo Alat Lab Teknik Sipil,',
      nama && `Nama: ${nama}`,
      asal && `Instansi/Lokasi: ${asal}`,
      alat && `Alat dicari: ${alat}`,
      pesan && `Pesan: ${pesan}`,
      'Mohon info harga & ketersediaannya. Terima kasih!',
    ].filter(Boolean).join('\n');
    window.open(waLink(text), '_blank');
  };

  const suggestions = products.slice(0, 200).map((p) => p.name);
</script>

<form class="space-y-4" onsubmit={(e) => { e.preventDefault(); submit(); }}>
  <div class="grid sm:grid-cols-2 gap-4">
    <label class="block">
      <span class="text-[13px] font-semibold text-ink-700">Nama *</span>
      <input required bind:value={nama} class="mt-1 w-full rounded-lg border border-border px-3.5 py-2.5 text-[14px] focus:border-merah-600 focus:outline-none" placeholder="Nama Anda / perusahaan" />
    </label>
    <label class="block">
      <span class="text-[13px] font-semibold text-ink-700">Instansi & Lokasi</span>
      <input bind:value={asal} class="mt-1 w-full rounded-lg border border-border px-3.5 py-2.5 text-[14px] focus:border-merah-600 focus:outline-none" placeholder="Kontraktor / lab / kampus — kota" />
    </label>
  </div>
  <label class="block">
    <span class="text-[13px] font-semibold text-ink-700">Alat yang dicari</span>
    <input bind:value={alat} list="alat-list" class="mt-1 w-full rounded-lg border border-border px-3.5 py-2.5 text-[14px] focus:border-merah-600 focus:outline-none" placeholder="Mis. Sand Cone Test Set, Marshall, CBR…" />
    <datalist id="alat-list">
      {#each suggestions as s}<option value={s} />{/each}
    </datalist>
  </label>
  <label class="block">
    <span class="text-[13px] font-semibold text-ink-700">Pesan</span>
    <textarea bind:value={pesan} rows="4" class="mt-1 w-full rounded-lg border border-border px-3.5 py-2.5 text-[14px] focus:border-merah-600 focus:outline-none" placeholder="Kebutuhan, jumlah, target waktu pengiriman…"></textarea>
  </label>
  <button type="submit" class="w-full press bg-wa text-white font-bold rounded-pill py-3 shadow-wa hover:bg-wa-dark transition-colors">
    Susun & Kirim via WhatsApp →
  </button>
  <p class="text-[12px] text-muted text-center">Data tidak disimpan di server — hanya disusun menjadi pesan WhatsApp.</p>
</form>
