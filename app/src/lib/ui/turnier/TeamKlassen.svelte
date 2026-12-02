<script lang="ts">
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { kurzId } from '../../engine/ids';
  import { spielerName, type KonkurrenzZustand } from '../../engine/modell';
  import { grenzenLesen, teamKlassenBilden, TEAMS_JE_KLASSE, TTT_VORGABE, type TeamWertung } from '../../engine/teamklassen';
  import { standText } from '../../engine/livepz';
  import type { TurnierZustand } from '../../engine/zustand';
  import { alsEineAktion } from '../../aktion';
  import { linkZu, route } from '../../router.svelte';
  import Hilfe from '../Hilfe.svelte';

  /**
   * Ab 0.24: Mannschafts-Konkurrenz nach Team-Wertung (Summe LivePZ/TTR) in Klassen aufteilen – z. B. 2er-Teams
   * A bis 3100, B bis 2700, C bis 2400, D bis 2100 inkl. Hobby. Legt je Klasse eine Konkurrenz mit denselben
   * Einstellungen an und meldet die Teams dort; die Ausgangs-Konkurrenz entfällt, wenn sie leer wird.
   */
  let { z, k, eintragen }: { z: TurnierZustand; k: KonkurrenzZustand; eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown> } = $props();

  let auf = $state(false);
  let grenzenText = $state(TTT_VORGABE.grenzen.join(', '));
  let namenText = $state(TTT_VORGABE.namen.join(', '));
  let hobbyUnten = $state(true);
  let laeuft = $state(false);
  let fehler = $state('');

  const grenzen = $derived(grenzenLesen(grenzenText));
  const namen = $derived(namenText.split(',').map((x) => x.trim().slice(0, 30)));
  const einteilung = $derived(teamKlassenBilden(z, k, { grenzen, namen, hobbyUnten }));
  const belegt = $derived(einteilung.klassen.filter((kl) => kl.teams.length));
  const ungeprueft = $derived([...new Set(einteilung.klassen.flatMap((kl) => kl.teams.flatMap((t) => t.ungeprueft)).concat(einteilung.zuStark.flatMap((t) => t.ungeprueft)))]);
  const standTxt = $derived(z.wertung.quelle === 'eigen' ? T.livepz.quellenKurz.eigen : `${T.livepz.quellenKurz[z.wertung.quelle]} · ${z.wertung.stand === 'aktuell' ? T.livepz.standAktuell : T.livepz.standStichtag(standText(z.wertung.stand))}`);

  function teamText(t: TeamWertung): string {
    const m = k.mannschaften[t.id];
    return `${m?.name ?? t.id} (${t.summe ?? '–'}${t.hobby ? ', Hobby' : ''})`;
  }

  async function anlegen() {
    fehler = '';
    if (!belegt.length) return;
    if (!confirm(T.teamklassen.frage(belegt.length, k.einst.name))) return;
    laeuft = true;
    // vorab festhalten: Während der Aktion ändert sich k (Meldungen werden umgemeldet)
    const alle = k.meldungen.length;
    const quelle = k.id;
    const einst0 = JSON.parse(JSON.stringify($state.snapshot(k.einst)));
    const plan = belegt.map((kl) => ({ name: kl.name, teams: kl.teams.map((t) => $state.snapshot(k.mannschaften[t.id]!)) }));
    try {
      await alsEineAktion(async () => {
        let verschoben = 0;
        for (const kl of plan) {
          const id = kurzId();
          const einst = { ...einst0, name: `${einst0.name} – ${kl.name}`.slice(0, 80) };
          await eintragen(ART.konkurrenzAngelegt, { id, einst });
          for (const m of kl.teams) {
            await eintragen(ART.teilnehmerAbgemeldet, { konkurrenz: quelle, id: m.id });
            await eintragen(ART.mannschaftGemeldet, { konkurrenz: id, id: m.id, name: m.name, verein: m.verein, spieler: [...m.spieler], fuehrer: m.fuehrer, wechsler: [...(m.wechsler ?? [])] });
            verschoben++;
          }
        }
        if (verschoben === alle) await eintragen(ART.konkurrenzEntfernt, { id: quelle });
      });
      auf = false;
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    } finally {
      laeuft = false;
    }
  }
</script>

<details class="teamklassen" bind:open={auf} data-testid="teamklassen">
  <summary>{T.teamklassen.titel}</summary>
  {#if auf}
    <p class="leise">{T.teamklassen.text}</p>
    <div class="raster">
      <div>
        <label for="tk-g-{k.id}">{T.teamklassen.grenzen}<Hilfe text={T.teamklassen.grenzenHilfe} /></label>
        <input id="tk-g-{k.id}" bind:value={grenzenText} inputmode="numeric" data-testid="teamklassen-grenzen" />
      </div>
      <div>
        <label for="tk-n-{k.id}">{T.teamklassen.namen}</label>
        <input id="tk-n-{k.id}" bind:value={namenText} data-testid="teamklassen-namen" />
      </div>
    </div>
    <label class="haken"><input type="checkbox" bind:checked={hobbyUnten} data-testid="teamklassen-hobby" /> {T.teamklassen.hobby(einteilung.klassen[0]?.name ?? '')}</label>
    <p class="leise">{T.teamklassen.stand(standTxt)} <a href={linkZu(`t/${route.param}/einstellungen/wertung`)}>{T.teamklassen.standAendern}</a></p>
    {#if ungeprueft.length}
      <p class="meldung warn" data-testid="teamklassen-ungeprueft">
        {T.teamklassen.ungeprueft(ungeprueft.map((id) => spielerName(z.spieler[id])))}
        <a href={linkZu(`t/${route.param}/teilnehmer/abgleich`)}>{T.livepz.zumAbgleich}</a>
      </p>
    {/if}
    <ul class="liste" data-testid="teamklassen-vorschau">
      {#each einteilung.klassen as kl (kl.name + kl.bis)}
        <li>
          <strong>{kl.name}</strong> <span class="leise">{kl.von === null ? T.teamklassen.bis(kl.bis) : `${kl.von}–${kl.bis}`} · {T.mannschaft.anzahl(kl.teams.length)}</span>
          {#if kl.teams.length}<div class="teams">{kl.teams.map(teamText).join(' · ')}</div>{/if}
          {#if kl.teams.length > TEAMS_JE_KLASSE}<div class="warn-text">{T.teamklassen.zuViele(TEAMS_JE_KLASSE)}</div>{/if}
        </li>
      {/each}
    </ul>
    {#if einteilung.zuStark.length}<p class="meldung warn">{T.teamklassen.zuStark(grenzen.at(-1) ?? 0, einteilung.zuStark.map(teamText))}</p>{/if}
    {#if einteilung.ohne.length}<p class="meldung info">{T.teamklassen.ohne(einteilung.ohne.map(teamText))}</p>{/if}
    {#if fehler}<p class="meldung fehler" role="alert">{fehler}</p>{/if}
    <button class="ok" disabled={laeuft || !belegt.length || grenzen.length === 0} onclick={anlegen} data-testid="teamklassen-anlegen">{T.teamklassen.anlegen(belegt.length)}</button>
  {/if}
</details>

<style>
  .teamklassen { margin-top: 16px; }
  .teamklassen summary { font-weight: 700; }
  .raster { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; align-items: end; }
  @media (max-width: 480px) {
    .raster { grid-template-columns: 1fr; row-gap: 12px; }
  }
  .teams { font-size: 0.92rem; overflow-wrap: anywhere; }
  .warn-text { color: var(--orange-text); font-size: 0.92rem; }
  label { display: flex; align-items: center; gap: 4px; }
  label.haken { margin: 10px 0; }
</style>
