<script lang="ts">
  import { spring } from 'svelte/motion';
  import { Home, Grid2x2, BookOpenText, MapPin, X } from '@lucide/svelte';
  import { waLink } from '../../data/site';

  interface Cat { slug: string; name: string }
  let { cats = [] }: { cats: Cat[] } = $props();

  let activeId = $state('home');
  let sheetOpen = $state(false);
  let reduceMotion = $state(false);

  // Auto-hide: sembunyi saat scroll down, muncul saat scroll up (pola sariglass)
  const navY = spring(0, { stiffness: 0.42, damping: 0.74, precision: 0.01 });
  let lastY = $state(0);
  let hidden = $state(false);

  const waHref = waLink('Halo, saya butuh konsultasi alat uji untuk laboratorium saya.');

  $effect(() => {
    reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const path = window.location.pathname;
    if (path === '/' || path === '') activeId = 'home';
    else if (path.startsWith('/katalog')) activeId = 'katalog';
    else if (path.startsWith('/kategori')) activeId = 'kategori';
    else if (path.startsWith('/agen')) activeId = 'agen';
    else if (path.startsWith('/kontak')) activeId = 'kontak';

    let raf = 0;
    const setHidden = (next: boolean) => {
      if (next === hidden) return;
      hidden = next;
      if (reduceMotion) navY.set(next ? 130 : 0, { hard: true });
      else navY.set(next ? 130 : 0);
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        const dy = y - lastY;
        lastY = y;
        if (y < 120) { setHidden(false); return; }
        if (dy > 5) setHidden(true);
        else if (dy < -5) setHidden(false);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  });

  function tap(id: string) {
    activeId = id;
    try { navigator.vibrate?.(8); } catch { /* no-op */ }
  }

  function openSheet() {
    tap('kategori');
    sheetOpen = true;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    sheetOpen = false;
    document.body.style.overflow = '';
  }
</script>

<nav class="bottom-nav" aria-label="Navigasi utama mobile" style:transform={`translateY(${$navY}%)`}>
  <div class="bottom-nav-bar">
    <a href="/" class="nav-item" class:active={activeId === 'home'} aria-label="Beranda" aria-current={activeId === 'home' ? 'page' : undefined} onclick={() => tap('home')}>
      <span class="nav-icon"><Home size={21} strokeWidth={activeId === 'home' ? 2.4 : 1.8} /></span>
      <span class="nav-label">Beranda</span>
    </a>

    <button type="button" class="nav-item" class:active={activeId === 'kategori'} aria-label="Kategori produk" onclick={openSheet}>
      <span class="nav-icon"><Grid2x2 size={21} strokeWidth={activeId === 'kategori' ? 2.4 : 1.8} /></span>
      <span class="nav-label">Kategori</span>
    </button>

    <span class="nav-fab-slot">
      <a href={waHref} class="nav-fab" aria-label="Tanya via WhatsApp" target="_blank" rel="noopener noreferrer" onclick={() => tap('wa')}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15s-.77.96-.94 1.16c-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.75-1.65-2.05-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.01-1.04 2.47s1.06 2.86 1.21 3.06c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.28.17-1.41-.07-.13-.27-.2-.57-.35Z"/><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.11.82.83-3.04-.2-.31a8.17 8.17 0 0 1-1.26-4.36c0-4.54 3.7-8.23 8.24-8.23 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.69 8.21-8.25 8.21Z"/></svg>
      </a>
      <span class="nav-label nav-label-fab">Tanya</span>
    </span>

    <a href="/katalog/" class="nav-item" class:active={activeId === 'katalog'} aria-label="Katalog produk" onclick={() => tap('katalog')}>
      <span class="nav-icon"><BookOpenText size={21} strokeWidth={activeId === 'katalog' ? 2.4 : 1.8} /></span>
      <span class="nav-label">Katalog</span>
    </a>

    <a href="/agen/" class="nav-item" class:active={activeId === 'agen'} aria-label="Kantor dan agen" onclick={() => tap('agen')}>
      <span class="nav-icon"><MapPin size={21} strokeWidth={activeId === 'agen' ? 2.4 : 1.8} /></span>
      <span class="nav-label">Agen</span>
    </a>
  </div>
</nav>

{#if sheetOpen}
  <div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Pilih kategori">
    <button class="sheet-scrim" aria-label="Tutup" onclick={closeSheet}></button>
    <div class="sheet-panel">
      <div class="flex items-center justify-between mb-3">
        <h2 class="font-heading font-extrabold text-[16px]">Pilih Kategori</h2>
        <button class="sheet-close" aria-label="Tutup" onclick={closeSheet}><X size={18} /></button>
      </div>
      <div class="grid grid-cols-2 gap-2 pb-4">
        {#each cats as c}
          <a href={`/kategori/${c.slug}/`} class="sheet-cat" onclick={closeSheet}>{c.name}</a>
        {/each}
      </div>
      <a href="/katalog/" class="sheet-all" onclick={closeSheet}>Lihat semua {cats.length ? '' : ''}produk</a>
    </div>
  </div>
{/if}

<style>
  .bottom-nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 60;
    will-change: transform;
    transition: transform 220ms var(--ease-out-quint);
  }

  .bottom-nav-bar {
    position: relative;
    display: flex;
    align-items: stretch;
    justify-content: space-around;
    height: calc(62px + env(safe-area-inset-bottom));
    padding: 5px 2px env(safe-area-inset-bottom);
    background: linear-gradient(180deg, #EF4444 0%, #DC2626 46%, #B91C1C 100%);
    border-top: 2px solid #FACC15;
    box-shadow: 0 -8px 26px rgba(127, 29, 29, 0.32);
  }

  .nav-item {
    flex: 1 1 0;
    min-width: 0;
    border: 0;
    background: transparent;
    color: rgba(255, 255, 255, 0.74);
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    cursor: pointer;
    padding: 4px 1px 2px;
    text-decoration: none;
    font-family: inherit;
    transition: color 180ms var(--ease-out-quint);
  }
  .nav-item.active { color: #FFFFFF; }
  .nav-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 240ms var(--ease-spring);
  }
  .nav-item.active .nav-icon { transform: translateY(-1px) scale(1.1); }
  .nav-label {
    font-family: var(--font-mono);
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    line-height: 1;
    white-space: nowrap;
  }
  .nav-item.active .nav-label { font-weight: 700; }

  /* Slot tengah — FAB naik, gaya marketplace */
  .nav-fab-slot {
    flex: 1 1 0;
    min-width: 0;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 2px;
    padding: 0 1px 2px;
  }
  .nav-fab {
    margin-top: -24px;
    width: 54px;
    height: 54px;
    border-radius: 50%;
    background: #FFFFFF;
    color: #DC2626;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow:
      0 6px 16px rgba(127, 29, 29, 0.45),
      inset 0 0 0 2px rgba(37, 211, 102, 0.9),
      inset 0 0 0 4px rgba(255, 255, 255, 1);
    transition: transform 240ms var(--ease-spring);
  }
  .nav-fab:active { transform: scale(0.92); }
  .nav-label-fab { color: #FFFFFF; font-weight: 700; }

  /* Bottom sheet kategori */
  .sheet-backdrop { position: fixed; inset: 0; z-index: 70; }
  .sheet-scrim { position: absolute; inset: 0; border: 0; background: rgba(15, 23, 42, 0.55); }
  .sheet-panel {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    background: var(--color-paper);
    border-radius: 20px 20px 0 0;
    padding: 16px 16px calc(16px + env(safe-area-inset-bottom));
    box-shadow: 0 -12px 36px rgba(15, 23, 42, 0.25);
    animation: sheet-up 260ms var(--ease-out-quint);
  }
  .sheet-close {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--color-ink-700);
  }
  .sheet-cat {
    display: block;
    padding: 11px 12px;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    font-size: 13px;
    font-weight: 700;
    color: var(--color-ink-700);
    text-decoration: none;
    background: var(--color-surface);
  }
  .sheet-all {
    display: block;
    text-align: center;
    background: var(--color-merah-600);
    color: #fff;
    font-weight: 800;
    font-size: 14px;
    padding: 12px;
    border-radius: 999px;
    text-decoration: none;
  }
  @keyframes sheet-up {
    from { transform: translateY(28px); opacity: 0; }
    to { transform: none; opacity: 1; }
  }

  @media (min-width: 768px) {
    .bottom-nav { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .nav-item, .nav-icon, .nav-fab { transition: none !important; }
    .sheet-panel { animation: none; }
  }
</style>
