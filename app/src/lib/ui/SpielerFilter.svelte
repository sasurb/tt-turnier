<script lang="ts">
  /**
   * Sortierung, Namensform, Suche und (optional) Farbfilter einer Spielerliste – ab 0.21 gemeinsam für den
   * Leitstand und den Reiter „Teilnehmer“. Sortierung und Namensform sind anklickbare Schrift, die gewählte
   * ist unterstrichen (Ziel trotzdem 44 px hoch).
   */
  import { T } from '../texte';
  import { SORTIERUNGEN, type KategorieMitFarbe, type Sortierung } from '../spielerliste';

  let {
    sort,
    nachVorname,
    suche = $bindable(''),
    filter = null,
    kategorien = [],
    chips = false,
    mitNamensform = true,
    id,
    sortSetzen,
    nameSetzen,
    filterSetzen,
  }: {
    sort: Sortierung;
    nachVorname: boolean;
    suche?: string;
    filter?: string | null;
    kategorien?: KategorieMitFarbe[];
    /** Farbfilter als Reihe unter den Einstellungen (Leitstand: eigene Schiene neben der Liste) */
    chips?: boolean;
    /** Namensform hier wählbar (ab 0.23 im Leitstand im Zahnrad statt hier) */
    mitNamensform?: boolean;
    /** eindeutiger Teil für die ID des Suchfelds */
    id: string;
    sortSetzen: (s: Sortierung) => void;
    nameSetzen: (vorname: boolean) => void;
    filterSetzen?: (f: string | null) => void;
  } = $props();

  const SORT_TEXT: Record<Sortierung, string> = { gruppe: T.leitstand.sortGruppe, klasse: T.leitstand.sortKlasse, verein: T.leitstand.sortVerein, name: T.leitstand.sortName };
</script>

<div class="filter">
  <div class="zeile" role="group" aria-label={T.leitstand.sortieren}>
    <span class="klein-titel">{T.leitstand.sortierenKurz}</span>
    {#each SORTIERUNGEN as w (w)}
      <button type="button" class="textwahl" aria-pressed={sort === w} onclick={() => sortSetzen(w)}>{SORT_TEXT[w]}</button>
    {/each}
  </div>
  {#if mitNamensform}
  <div class="zeile" role="group" aria-label={T.leitstand.nameNach}>
    <span class="klein-titel">{T.leitstand.nameNach}</span>
    <button type="button" class="textwahl" aria-pressed={nachVorname} onclick={() => nameSetzen(true)}>{T.leitstand.vorname}</button>
    <button type="button" class="textwahl" aria-pressed={!nachVorname} onclick={() => nameSetzen(false)}>{T.leitstand.nachname}</button>
  </div>
  {/if}
  <div class="zeile suche">
    <label class="klein-titel" for="suche-{id}">{T.leitstand.suchen}</label>
    <input id="suche-{id}" type="search" bind:value={suche} placeholder={T.leitstand.suchenPlatzhalter} autocomplete="off" />
  </div>
  {#if chips && kategorien.length > 1}
    <div class="chips" role="group" aria-label={T.leitstand.schnellfilter}>
      <button type="button" class="chip-filter alle" aria-pressed={!filter} onclick={() => filterSetzen?.(null)}>{T.leitstand.filterAlle}</button>
      {#each kategorien as k (k.schluessel)}
        <button type="button" class="chip-filter" style="--farbe:{k.farbe}" aria-pressed={filter === k.schluessel} title={T.leitstand.filterNur(k.titel)} aria-label={T.leitstand.filterNur(k.titel)} onclick={() => filterSetzen?.(filter === k.schluessel ? null : k.schluessel)}>
          <i aria-hidden="true"></i>{k.titel} <small>{k.anzahl}</small>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .filter { display: flex; flex-direction: column; gap: 0; }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: 0 2px; }
  .klein-titel { font-size: 0.78rem; font-weight: 800; color: var(--ls-leise, var(--leise)); letter-spacing: 0; margin: 0 2px 0 0; }
  .textwahl { min-height: 44px; min-width: 0; padding: 0 4px; border: 0; border-radius: 6px; background: transparent; color: var(--ls-text, var(--text)); font-size: 0.87rem; font-weight: 600; text-decoration: none; }
  .textwahl:hover { background: rgb(15 23 42 / 6%); }
  .textwahl[aria-pressed='true'] { color: var(--ls-akzent, var(--blau)); font-weight: 800; text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 6px; }
  .textwahl:focus-visible { outline: 3px solid var(--blau); outline-offset: 1px; }
  .suche { flex-wrap: nowrap; gap: 6px; }
  .suche label { flex: none; margin: 0 4px 0 0; }
  .suche input { flex: 1 1 auto; min-width: 0; max-width: 14rem; min-height: 44px; padding: 6px 10px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .chip-filter { min-height: 44px; padding: 0 12px; border-radius: 999px; border: 2px solid var(--farbe, var(--text)); background: var(--flaeche); color: var(--text); font-size: 0.88rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; }
  .chip-filter i { width: 12px; height: 12px; border-radius: 3px; background: var(--farbe); }
  .chip-filter small { font-weight: 600; opacity: 0.8; }
  .chip-filter[aria-pressed='true'] { background: var(--farbe, var(--text)); color: #fff; }
  .chip-filter.alle[aria-pressed='true'] { background: var(--text); color: var(--flaeche); }
</style>
