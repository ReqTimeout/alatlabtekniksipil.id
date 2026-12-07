<script lang="ts">
  import Fuse from 'fuse.js';
  import { onMount } from 'svelte';
  import { Search, X, MessageCircle, ArrowRight } from '@lucide/svelte';
  import { waLink } from '../../data/site';
  const waFallback = waLink('Halo, saya mencari alat yang tidak ada di katalog:');

  interface P { slug: string; name: string; code: string | null; category: string | null; standards: string[]; image: string | null; idTag?: string }
  let { products = [], categories = [] }: { products: P[]; categories: { slug: string; id: string; name: string }[] } = $props();

  let query = $state('');
  let activeCat = $state<string | null>(null);
  let limit = $state(24);

  onMount(() => {
    const q = new URLSearchParams(location.search).get('q');
    if (q) query = q;
  });

  const fuse = new Fuse(products, { keys: ['name', 'code', 'standards', 'idTag'], threshold: 0.34, ignoreLocation: true });

  const matched = $derived(
    products.filter((p) => {
      if (activeCat && p.category !== activeCat) return false;
      if (!query.trim()) return true;
      return fuse.search(query.trim()).some((r) => r.item.slug === p.slug);
    })
  );

  const shown = $derived(matched.slice(0, limit));
  const hasMore = $derived(matched.length > limit);

  $effect(() => {
    // reset pagination saat filter berubah
    query;
    activeCat;
    limit = 24;
  });

  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? 'Alat Lab';
</script>

<!-- Search + filter -->
<div class="sticky top-[104px] lg:top-[72px] z-20 -mx-4 px-4 py-2.5 bg-paper/95 backdrop-blur border-b border-border">
  <div class="mx-auto max-w-6xl">
    <div class="flex flex-col sm:flex-row gap-2.5 sm:items-center">
      <label class="relative block w-full sm:w-72 shrink-0">
        <Search size={16} class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="search"
          placeholder="Cari alat… (sand cone, marshall, CBR)"
          class="w-full rounded-pill border border-border bg-surface pl-10 pr-9 py-2.5 text-[14px] focus:outline-none focus:border-merah-600 focus:bg-paper"
          bind:value={query}
          aria-label="Cari produk"
        />
        {#if query}
          <button class="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" onclick={() => (query = '')} aria-label="Bersihkan pencarian"><X size={15} /></button>
        {/if}
      </label>
      <p class="text-[13px] text-muted font-semibold shrink-0">{matched.length} produk</p>
    </div>

    <div class="rail flex gap-2 mt-2.5 overflow-x-auto" role="group" aria-label="Filter kategori">
      <button class="shrink-0 rounded-pill px-3.5 py-1.5 text-[12.5px] font-bold border transition-colors {activeCat === null ? 'bg-merah-600 text-white border-merah-600' : 'bg-paper text-ink-700 border-border hover:border-ink'}" onclick={() => (activeCat = null)}>Semua</button>
      {#each categories as c}
        <button class="shrink-0 rounded-pill px-3.5 py-1.5 text-[12.5px] font-bold border transition-colors {activeCat === c.id ? 'bg-merah-600 text-white border-merah-600' : 'bg-paper text-ink-700 border-border hover:border-ink'}" onclick={() => (activeCat = activeCat === c.id ? null : c.id)}>{c.name}</button>
      {/each}
    </div>
  </div>
</div>

{#if matched.length === 0}
  <div class="text-center py-16">
    <p class="font-heading font-bold text-lg">Tidak ada produk yang cocok</p>
    <p class="text-muted text-sm mt-2">Coba kata kunci lain, atau <a class="text-wa font-bold" href={waFallback}>tanya via WhatsApp</a>.</p>
  </div>
{:else}
  <ul class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 list-none p-0 m-0">
    {#each shown as p (p.slug)}
      <li class="min-w-0">
        <div class="h-full flex flex-col rounded-xl border border-border bg-paper overflow-hidden hover:border-merah-600/40 hover:shadow-lg transition-all">
          <a href={`/produk/${p.slug}/`} class="block relative bg-surface">
            <div class="aspect-square overflow-hidden flex items-center justify-center">
              {#if p.image}
                <img src={p.image} alt={p.name} width="400" height="400" loading="lazy" class="w-full h-full object-contain p-2.5 hover:scale-[1.04] transition-transform duration-500" />
              {/if}
            </div>
            {#if p.standards[0]}
              <span class="absolute top-1.5 left-1.5 font-mono text-[9px] font-bold text-teal-800 bg-teal-50/95 border border-teal-100 rounded-pill px-1.5 py-0.5">{p.standards[0]}</span>
            {/if}
          </a>
          <div class="flex flex-col flex-1 p-2.5 sm:p-3.5">
            <span class="font-mono text-[9.5px] uppercase tracking-wide text-muted truncate">{catName(p.category)}</span>
            <h2 class="font-heading font-bold text-[12px] sm:text-[14px] leading-snug mt-0.5 hover:text-merah-700 transition-colors line-clamp-2">
              <a href={`/produk/${p.slug}/`}>{p.name}</a>
            </h2>
            <p class="font-mono text-[10.5px] text-muted mt-0.5 truncate">{p.code ?? '—'}</p>
            <div class="mt-auto pt-2.5">
              <a
                href={waLink(`Halo, saya ingin tanya harga & ketersediaan ${p.name}${p.code ? ` (${p.code})` : ''}.`)}
                target="_blank"
                rel="noopener noreferrer"
                class="press flex items-center justify-center gap-1 bg-wa/10 text-wa-dark border border-wa/35 rounded-pill py-1.5 text-[11.5px] font-bold hover:bg-wa hover:text-white hover:border-wa transition-colors"
                data-wa-cta="catalog-card"
              >
                <MessageCircle size={13} /> Tanya Harga
              </a>
            </div>
          </div>
        </div>
      </li>
    {/each}
  </ul>

  {#if hasMore}
    <div class="text-center mt-8">
      <button
        class="press inline-flex items-center gap-2 rounded-pill border-2 border-ink/15 font-bold text-[14px] px-6 py-3 hover:border-merah-600 hover:text-merah-600 transition-colors"
        onclick={() => (limit += 24)}
      >
        Muat {Math.min(24, matched.length - limit)} produk lagi <ArrowRight size={16} />
      </button>
      <p class="text-[12px] text-muted mt-2">Menampilkan {shown.length} dari {matched.length} produk</p>
    </div>
  {/if}
{/if}
