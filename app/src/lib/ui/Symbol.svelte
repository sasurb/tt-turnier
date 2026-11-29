<script lang="ts">
  import { SYMBOLE } from '../bereiche';

  /** Strichsymbol in Schriftfarbe, rein schmückend (aria-hidden); Bedeutung steht immer als Text daneben */
  let { name, groesse = 20 }: { name: keyof typeof SYMBOLE; groesse?: number } = $props();
</script>

<svg class="symbol" viewBox="0 0 24 24" width={groesse} height={groesse} aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  {#each SYMBOLE[name] as t, i (i)}
    {#if 'd' in t}<path d={t.d} />{:else if 'c' in t}<circle cx={t.c[0]} cy={t.c[1]} r={t.c[2]} />{:else}<ellipse cx={t.e[0]} cy={t.e[1]} rx={t.e[2]} ry={t.e[3]} />{/if}
  {/each}
</svg>

<style>
  .symbol { flex: none; display: block; }
</style>
