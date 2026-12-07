<script lang="ts">
  import { MessageCircle, BookOpenText } from '@lucide/svelte';
  import { waLink } from '../../data/site';
  let show = $state(false);

  $effect(() => {
    const onScroll = () => {
      const pastHero = window.scrollY > 480;
      const footer = document.querySelector('footer');
      const nearFooter = footer ? footer.getBoundingClientRect().top < window.innerHeight - 40 : false;
      show = pastHero && !nearFooter;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  });
</script>

<div
  class="lg:hidden fixed bottom-0 inset-x-0 z-40 transition-all duration-300"
  class:translate-y-0={show}
  class:translate-y-full={!show}
  aria-hidden={!show}
>
  <div class="bg-paper/95 backdrop-blur border-t border-border px-3 py-2.5 flex gap-2.5 safe-bottom">
    <a
      href="/katalog/"
      class="flex-1 flex items-center justify-center gap-2 border-2 border-ink/15 rounded-pill py-2.5 font-bold text-[14px]"
    >
      <BookOpenText size={17} /> Katalog
    </a>
    <a
      href={waLink('Halo Alat Lab Teknik Sipil, saya ingin bertanya tentang alat uji…')}
      class="flex-1 flex items-center justify-center gap-2 bg-wa text-white rounded-pill py-2.5 font-bold text-[14px] shadow-wa"
      data-wa-cta="mobile-dock"
    >
      <MessageCircle size={17} /> WhatsApp
    </a>
  </div>
</div>

<style>
  .safe-bottom { padding-bottom: max(0.625rem, env(safe-area-inset-bottom)); }
</style>
