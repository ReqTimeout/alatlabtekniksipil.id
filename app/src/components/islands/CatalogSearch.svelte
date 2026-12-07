<script lang="ts">
  import Fuse from 'fuse.js';
  import { onMount } from 'svelte';
  import { Search, X, ArrowRight } from '@lucide/svelte';
  import { waLink } from '../../data/site';
  const waFallback = waLink('Halo, saya mencari alat yang tidak ada di katalog:');

  interface P { slug: string; name: string; code: string | null; category: string | null; standards: string[]; image: string | null; idTag?: string }
  let { products = [], categories = [] }: { products: P[]; categories: { slug: string; id: string; name: string }[] } = $props();

  let query = $state('');
  let activeCat = $state<string | null>(null);

  onMount(() => {
    const q = new URLSearchParams(location.search).get('q');
    if (q) query = q;
  });

  const fuse = new Fuse(products, { keys: ['name', 'code', 'standards', 'idTag'], threshold: 0.34, ignoreLocation: true });

  const shown = $derived(
    products.filter((p) => {
      if (activeCat && p.category !== activeCat) return false;
      if (!query.trim()) return true;
      return fuse.search(query.trim()).some((r) => r.item.slug === p.slug);
    })
  );
</script>

<div class="flex flex-col md:flex-row gap-4 md:items-center justify-between mb-6">
  <label class="relative block w-full md:w-80">
    <Search size={16} class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
    <input
      type="search"
      placeholder="Cari alat… (mis. sand cone, marshall, CBR)"
      class="w-full rounded-pill border border-border bg-paper pl-10 pr-9 py-2.5 text-[14px] focus:outline-none focus:border-merah-600"
      bind:value={query}
      aria-label="Cari produk"
    />
    {#if query}
      <button class="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" onclick={() => (query = '')} aria-label="Bersihkan pencarian"><X size={15} /></button>
    {/if}
  </label>
  <p class="text-[13px] text-muted font-semibold shrink-0">{shown.length} produk</p>
</div>

<div class="flex flex-wrap gap-2 mb-8" role="group" aria-label="Filter kategori">
  <button class="rounded-pill px-4 py-2 text-[13px] font-bold border transition-colors {activeCat === null ? 'bg-ink text-white border-ink' : 'bg-paper border-border hover:border-ink'}" onclick={() => (activeCat = null)}>Semua</button>
  {#each categories as c}
    <button class="rounded-pill px-4 py-2 text-[13px] font-bold border transition-colors {activeCat === c.id ? 'bg-ink text-white border-ink' : 'bg-paper border-border hover:border-ink'}" onclick={() => (activeCat = activeCat === c.id ? null : c.id)}>{c.name}</button>
  {/each}
</div>

{#if shown.length === 0}
  <div class="text-center py-16">
    <p class="font-heading font-bold text-lg">Tidak ada produk yang cocok</p>
    <p class="text-muted text-sm mt-2">Coba kata kunci lain, atau <a class="text-wa font-bold" href={waFallback}>tanya via WhatsApp</a>.</p>
  </div>
{:else}
  <ul class="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 list-none p-0 m-0">
    {#each shown as p (p.slug)}
      <li>
        <a href={`/produk/${p.slug}/`} class="group block rounded-xl border border-border bg-paper p-5 h-full hover:border-merah-600/40 hover:shadow-lg transition-all">
          {#if p.image}
            <div class="aspect-square rounded-lg bg-surface overflow-hidden mb-4 flex items-center justify-center">
              <img src={p.image} alt={p.name} width="400" height="400" loading="lazy" class="w-full h-full object-contain p-3 group-hover:scale-[1.03] transition-transform duration-500" />
            </div>
          {/if}
          <h3 class="font-heading font-bold text-[15px] leading-snug group-hover:text-merah-700">{p.name}</h3>
          <div class="flex items-center justify-between mt-2">
            <span class="font-mono text-[12px] text-muted">{p.code ?? '—'}</span>
            {#if p.standards[0]}<span class="font-mono text-[11px] font-bold text-teal-700 bg-teal-50 rounded-pill px-2 py-0.5">{p.standards[0]}</span>{/if}
          </div>
          <span class="inline-flex items-center gap-1 mt-3 text-[13px] font-bold text-merah-600">Detail <ArrowRight size={14} class="group-hover:translate-x-1 transition-transform" /></span>
        </a>
      </li>
    {/each}
  </ul>
{/if}
