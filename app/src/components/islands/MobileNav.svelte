<script lang="ts">
  import { Menu, X } from '@lucide/svelte';
  import { waLink } from '../../data/site';
  let { items = [] }: { items: { href: string; label: string }[] } = $props();
  let open = $state(false);
  $effect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => (document.body.style.overflow = '');
  });
</script>

<button
  class="lg:hidden p-2 rounded-md border border-border text-ink"
  onclick={() => (open = !open)}
  aria-expanded={open}
  aria-label={open ? 'Tutup menu' : 'Buka menu'}
>
  {#if open}<X size={22} />{:else}<Menu size={22} />{/if}
</button>

{#if open}
  <div class="fixed inset-0 z-50 lg:hidden">
    <button class="absolute inset-0 bg-ink/50" aria-label="Tutup menu" onclick={() => (open = false)}></button>
    <nav class="absolute right-0 top-0 h-full w-[82%] max-w-sm bg-paper shadow-lg p-6 flex flex-col gap-1 animate-[slidein_.25s_var(--ease-out-quint)]" aria-label="Navigasi mobile">
      <div class="flex justify-between items-center mb-4">
        <span class="font-heading font-extrabold">Menu</span>
        <button class="p-2" onclick={() => (open = false)} aria-label="Tutup"><X size={20} /></button>
      </div>
      {#each items as it}
        <a class="px-3 py-3 rounded-lg text-[15px] font-semibold hover:bg-surface-2" href={it.href} onclick={() => (open = false)}>{it.label}</a>
      {/each}
      <a class="mt-4 text-center bg-wa text-white font-bold rounded-pill px-4 py-3" href={waLink()} rel="external">Chat WhatsApp</a>
    </nav>
  </div>
  <style>
    @keyframes slidein { from { transform: translateX(60px); opacity: 0 } to { transform: none; opacity: 1 } }
  </style>
{/if}
