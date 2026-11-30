<script lang="ts" module>
  /** Eingefügte Listen bleiben nur für diese Sitzung im Speicher (nie im Browser-Speicher), je Turnier */
  const sitzungsListen = new Map<string, Map<string, import('../../engine/livepz').ListenZeile[]>>();
</script>

<script lang="ts">
  /**
   * Reiter „Teilnehmer“ (ab 0.22): angegebene TTR-Werte mit der LivePZ (TTVSH, TischtennisLive) bzw. dem Q-TTR abgleichen.
   * Die Leitung öffnet je Verein die Vereinsliste, kopiert die Tabelle und fügt sie hier ein; die App ordnet zu.
   */
  import { onMount, tick } from 'svelte';
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { alsEineAktion } from '../../aktion';
  import { linkZu } from '../../router.svelte';
  import { nativ } from '../../nativ';
  import { istZentrale } from '../../zentrale.svelte';
  import { spielerName, type TurnierSpieler } from '../../engine/modell';
  import { teilnehmerVon, type TurnierZustand } from '../../engine/zustand';
  import { zulassungsHinweise } from '../../engine/abfragen';
  import {
    abgleichAusZeile,
    abzugleichen,
    geprueft,
    LIVEPZ_SEITE,
    listeLesen,
    livePzFormular,
    livePzSpielerLink,
    MYTT_SEITE,
    spielerNrAusLink,
    standText,
    zuordnen,
    type ListenZeile,
    type Zuordnung,
  } from '../../engine/livepz';
  import { TTVSH, vereinAehnlich, vereinNachName, vereinNachNr, vereinNormal, vereinZuordnen, type TtvshVerein } from '../../engine/vereinsliste';
  import { pool, poolLaden, poolSpeichern } from '../../pool.svelte';
  import Hilfe from '../Hilfe.svelte';

  let {
    z,
    turnierId,
    offen = false,
    eintragen,
  }: {
    z: TurnierZustand;
    turnierId: string;
    /** Über #/t/<id>/teilnehmer/abgleich geöffnet: aufklappen und hinscrollen */
    offen?: boolean;
    eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>;
  } = $props();

  const W = $derived(z.wertung);
  const livepz = $derived(W.quelle === 'livepz');
  const quelleKurz = $derived(T.livepz.quellenKurz[W.quelle]);

  /* ---------- Vereine: Zuordnung zu TTLive (auf dem Gerät gemerkt, nur Vereinsnamen) ---------- */
  const WAHL = 'tt-ttvsh-zuordnung';
  function wahlLesen(): Record<string, number> {
    try {
      const v = JSON.parse(localStorage.getItem(WAHL) ?? '{}') as unknown;
      return v && typeof v === 'object' ? (v as Record<string, number>) : {};
    } catch {
      return {};
    }
  }
  let vereinWahl = $state<Record<string, number>>(wahlLesen());
  function vereinSetzen(schluessel: string, nr: number) {
    vereinWahl = { ...vereinWahl, [schluessel]: nr };
    try {
      localStorage.setItem(WAHL, JSON.stringify(vereinWahl));
    } catch {
      /* Speicher gesperrt */
    }
  }

  /** Alle Personen außer Begleitpersonen; Hobbyspieler (geschätzt) nur, wenn sie in einer Liste auftauchen */
  const personen = $derived(z.spielerReihe.map((id) => z.spieler[id]!).filter((s) => !s.begleitung));
  const pflicht = $derived(personen.filter((s) => abzugleichen(s)));
  const offeneAnzahl = $derived(W.quelle === 'eigen' ? 0 : pflicht.filter((s) => !geprueft(s, W)).length);

  interface VereinsGruppe {
    schluessel: string;
    name: string;
    anzahl: number;
    ttvsh: TtvshVerein | null;
  }
  const gruppen = $derived.by<VereinsGruppe[]>(() => {
    const m = new Map<string, VereinsGruppe>();
    for (const s of personen) {
      const key = vereinNormal(s.verein) || '-';
      const g = m.get(key);
      if (g) g.anzahl++;
      else {
        const nr = vereinWahl[key];
        const ttvsh = nr === 0 ? null : nr ? vereinNachNr(nr) : s.verein ? vereinZuordnen(s.verein) : null;
        m.set(key, { schluessel: key, name: s.verein || '–', anzahl: 1, ttvsh });
      }
    }
    return [...m.values()].sort((a, b) => b.anzahl - a.anzahl || a.name.localeCompare(b.name, 'de'));
  });
  const vereinsAuswahl = [...TTVSH.vereine].sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));

  /* ---------- Eingefügte Listen (nur im Speicher) ---------- */
  // svelte-ignore state_referenced_locally
  const ablage = sitzungsListen.get(turnierId) ?? new Map<string, ListenZeile[]>();
  // svelte-ignore state_referenced_locally
  sitzungsListen.set(turnierId, ablage);
  let listen = $state(new Map(ablage));
  let hinweis = $state<Record<string, string>>({});
  function listeSetzen(schluessel: string, zeilen: ListenZeile[]) {
    const n = new Map(listen);
    n.set(schluessel, zeilen);
    listen = n;
    ablage.set(schluessel, zeilen);
  }
  function verwerfen() {
    listen = new Map();
    ablage.clear();
    hinweis = {};
    wahl = {};
  }
  const alleZeilen = $derived([...listen.values()].flat());

  function verarbeiten(schluessel: string, html: string, text: string) {
    const zeilen = listeLesen({ html, text });
    if (zeilen.length) {
      listeSetzen(schluessel, zeilen);
      hinweis = { ...hinweis, [schluessel]: T.livepz.gelesen(zeilen.length) };
    } else {
      hinweis = { ...hinweis, [schluessel]: T.livepz.nichtsGelesen };
    }
  }
  function beimEinfuegen(e: ClipboardEvent, schluessel: string) {
    const html = e.clipboardData?.getData('text/html') ?? '';
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!html && !text) return; // Browser ohne Zugriff: Text landet im Feld, dann greift beimTippen
    e.preventDefault();
    verarbeiten(schluessel, html, text);
  }
  function beimTippen(e: Event, schluessel: string) {
    const feld = e.currentTarget as HTMLTextAreaElement;
    const text = feld.value;
    if (text.length < 8 && !/\n|\t/.test(text)) return;
    feld.value = ''; // Namen nicht im Feld stehen lassen
    verarbeiten(schluessel, '', text);
  }

  /* ---------- Vereinsliste auf TischtennisLive öffnen ---------- */
  /**
   * Auf der Zentrale (Android-WebView oder kern.jar) nie per Formular senden: Android meldet POST-Navigationen nicht an
   * shouldOverrideUrlLoading, die fremde Seite liefe sonst in der WebView. Dort gibt es nur einen Link (externer Browser);
   * die CSP der Zentrale bleibt bei form-action 'self'.
   */
  const amNativ = nativ() !== null || istZentrale();
  function vereinslisteOeffnen(nr: number) {
    const { action, felder } = livePzFormular(nr, W.stand);
    const f = document.createElement('form');
    f.method = 'post';
    f.action = action;
    f.target = '_blank';
    f.rel = 'noopener';
    for (const [k, v] of Object.entries(felder)) {
      const i = document.createElement('input');
      i.type = 'hidden';
      i.name = k;
      i.value = v;
      f.append(i);
    }
    document.body.append(f);
    f.submit();
    f.remove();
  }

  /* ---------- Zuordnung ---------- */
  function vereinPasst(personVerein: string, zeilenVerein: string): boolean {
    if (vereinAehnlich(personVerein, zeilenVerein) >= 0.75) return true;
    const nr = vereinWahl[vereinNormal(personVerein)];
    const v = nr ? vereinNachNr(nr) : vereinZuordnen(personVerein);
    const zv = vereinNachName(zeilenVerein);
    return !!v && !!zv && v.nr === zv.nr;
  }
  const zuordnungen = $derived.by(() => {
    const m: Record<string, Zuordnung> = {};
    if (!alleZeilen.length) return m;
    for (const s of personen) m[s.id] = zuordnen(s, alleZeilen, vereinPasst);
    return m;
  });
  /** Gewählter Treffer je Person: Index in zuordnung.treffer oder 'hand' */
  let wahl = $state<Record<string, number | 'hand'>>({});
  let hand = $state<Record<string, string>>({});
  let handNr = $state<Record<string, number>>({});

  function zeileVon(id: string): ListenZeile | null {
    const zu = zuordnungen[id];
    const w = wahl[id];
    if (w === 'hand') return null;
    if (typeof w === 'number') return zu?.treffer[w]?.zeile ?? null;
    return zu?.vorschlag ?? null;
  }
  function handWert(id: string): number | null | undefined {
    const t = (hand[id] ?? '').trim();
    if (!t) return undefined;
    const n = Number(t.replace(/[^\d]/g, ''));
    return /^\[?\*?\d{1,4}\]?$/.test(t.replace(/\s/g, '')) && n <= 4000 ? n : undefined;
  }
  /** Zu übernehmender Wert: aus der Zeile, sonst von Hand (undefined = nichts zu übernehmen) */
  function neuerWert(id: string): { wert: number | null; zeile: ListenZeile | null } | undefined {
    const zeile = zeileVon(id);
    if (zeile) return { wert: zeile.wert, zeile };
    const h = handWert(id);
    if (h !== undefined) return { wert: h, zeile: handNr[id] ? { name: '', verein: '', wert: h, stern: false, klammer: false, nr: handNr[id]! } : null };
    return undefined;
  }
  function handEingabe(id: string, text: string) {
    const nr = spielerNrAusLink(text);
    if (nr) {
      handNr = { ...handNr, [id]: nr };
      hand = { ...hand, [id]: '' };
    } else hand = { ...hand, [id]: text };
  }

  /** Personen in der Liste: offene zuerst; Hobbyspieler nur mit Treffer */
  let nurOffene = $state(false);
  const zeigen = $derived(
    personen
      .filter((s) => abzugleichen(s) || (zuordnungen[s.id]?.treffer.length ?? 0) > 0)
      .filter((s) => !nurOffene || !geprueft(s, W) || !!neuAbweichend(s))
      .sort((a, b) => Number(geprueft(a, W)) - Number(geprueft(b, W))),
  );
  /** Geprüft, aber die eingefügte Liste zeigt einen anderen Wert */
  function neuAbweichend(s: TurnierSpieler): boolean {
    const n = neuerWert(s.id);
    return !!n && n.wert !== (s.ttr ?? null);
  }
  const uebernehmbar = $derived(zeigen.filter((s) => {
    const n = neuerWert(s.id);
    return !!n && (!geprueft(s, W) || n.wert !== (s.ttr ?? null));
  }));

  function konkurrenzHinweise(s: TurnierSpieler, wert: number | null): string[] {
    const aus: string[] = [];
    for (const kid of z.konkurrenzReihe) {
      const k = z.konkurrenzen[kid]!;
      if (!teilnehmerVon(k, s.id)) continue;
      const vorher = zulassungsHinweise(s, k.einst.zulassung).length;
      const nachher = zulassungsHinweise({ ...s, ttr: wert, ttrGeschaetzt: false }, k.einst.zulassung);
      if (nachher.length > vorher) aus.push(T.livepz.passtNicht(k.einst.name, nachher.join(', ')));
    }
    return aus;
  }

  const poolNachId = $derived(new Map(pool.liste.map((p) => [p.id, p])));
  function spielerNr(s: TurnierSpieler): number | null {
    return zeileVon(s.id)?.nr ?? handNr[s.id] ?? s.abgleich?.nr ?? poolNachId.get(s.pool ?? '')?.ttlive ?? null;
  }

  let laeuft = $state(false);
  let meldung = $state<{ ok: boolean; text: string } | null>(null);
  async function uebernehmen(ids: string[]) {
    laeuft = true;
    meldung = null;
    const heute = new Date();
    const poolNeu: typeof pool.liste = [];
    let n = 0;
    try {
      await alsEineAktion(async () => {
        for (const id of ids) {
          const s = z.spieler[id];
          const nw = neuerWert(id);
          if (!s || !nw) continue;
          const abgleich = abgleichAusZeile(nw.zeile, W, heute, nw.wert);
          const daten: Record<string, unknown> = { id, ttr: nw.wert, abgleich };
          if (s.ttrGeschaetzt && nw.wert !== null) daten.ttrGeschaetzt = false;
          await eintragen(ART.spielerGeaendert, daten);
          n++;
          const p = s.pool ? poolNachId.get(s.pool) : undefined;
          if (p && nw.wert !== null) poolNeu.push({ ...p, ttr: nw.wert, ttrGeschaetzt: false, ttlive: abgleich.nr ?? p.ttlive ?? null });
        }
      });
      meldung = { ok: true, text: T.livepz.uebernommen(n) };
      for (const id of ids) delete hand[id];
    } catch (x) {
      meldung = { ok: false, text: x instanceof Error ? x.message : String(x) };
      laeuft = false;
      return;
    }
    if (poolNeu.length && pool.quelle === 'konto') {
      try {
        await poolSpeichern(poolNeu);
      } catch (x) {
        meldung = { ok: false, text: `${T.livepz.uebernommen(n)} ${T.livepz.poolFehler} ${x instanceof Error ? x.message : String(x)}` };
      }
    } else if (poolNeu.length) {
      await poolSpeichern(poolNeu).catch(() => undefined);
    }
    laeuft = false;
  }

  function tag(t: string) {
    return `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;
  }
  function wertText(w: number | null | undefined, geschaetzt = false) {
    return w === null || w === undefined ? T.livepz.ohneWert : geschaetzt ? `≈ ${w}` : String(w);
  }

  let auf = $state<boolean | null>(null);
  let element = $state<HTMLElement | null>(null);
  onMount(() => {
    void poolLaden();
    // Fremde Namen nicht über das Turnier hinaus im Speicher halten (geteilter Turnier-PC)
    for (const id of [...sitzungsListen.keys()]) if (id !== turnierId) sitzungsListen.delete(id);
    if (offen) void tick().then(() => element?.scrollIntoView({ block: 'start' }));
  });
</script>

{#if z.angaben.includes('ttr')}
  <details class="karte abschnitt" id="abgleich" data-testid="abschnitt-abgleich" bind:this={element} open={auf ?? offen} ontoggle={(e) => (auf = e.currentTarget.open)}>
    <summary>
      <span class="kopf"><h2 class="titel">{T.livepz.titel}</h2><Hilfe text={T.livepz.hilfe} /></span>
      {#if W.quelle !== 'eigen' && pflicht.length}
        <span class="tag" class:warn={offeneAnzahl > 0} class:ok={offeneAnzahl === 0} data-testid="abgleich-offen">{offeneAnzahl ? T.livepz.offen(offeneAnzahl) : T.livepz.alleGeprueft}</span>
      {/if}
    </summary>

    {#if auf ?? offen}
    <p class="leise">
      {T.livepz.quelle(T.livepz.quellen[W.quelle], standText(W.stand))}
      <a href={linkZu(`t/${turnierId}/einstellungen/wertung`)}>{T.livepz.quelleAendern}</a>
    </p>

    {#if W.quelle === 'eigen'}
      <p class="meldung info">{T.livepz.eigenText}</p>
    {:else if !personen.length}
      <p class="leise">{T.livepz.keineTeilnehmer}</p>
    {:else}
      <ol class="schritte">
        {#each livepz ? T.livepz.schritte : T.livepz.schritteQttr as t (t)}<li>{t}</li>{/each}
      </ol>
      {#if amNativ && livepz}<p class="meldung info">{T.livepz.nativHinweis}</p>{/if}

      {#if livepz}
        <h3>{T.livepz.vereineTitel}</h3>
        <ul class="vereine liste-pc">
          {#each gruppen as g (g.schluessel)}
            <li class="verein" data-testid="abgleich-verein">
              <div class="verein-kopf">
                <strong>{g.name}</strong> <span class="leise">{T.livepz.personen(g.anzahl)}</span>
              </div>
              <div class="label-zeile"><label for="vw-{g.schluessel}">{T.livepz.vereinWaehlen}</label><Hilfe text={T.livepz.vereinWaehlenHilfe} /></div>
              <select id="vw-{g.schluessel}" value={g.ttvsh?.nr ?? 0} onchange={(e) => vereinSetzen(g.schluessel, Number(e.currentTarget.value))} data-testid="abgleich-vereinwahl">
                <option value={0}>{T.livepz.keinVerein}</option>
                {#each vereinsAuswahl as v (v.nr)}<option value={v.nr}>{v.name}</option>{/each}
              </select>
              {#if g.ttvsh}
                {#if amNativ}
                  <a class="knopf zweit" href={LIVEPZ_SEITE} target="_blank" rel="noopener">{T.livepz.oeffnenSeite} ↗</a>
                  <p class="leise">{T.livepz.oeffnenHinweis(g.ttvsh.name)}</p>
                {:else}
                  <button type="button" class="zweit" onclick={() => vereinslisteOeffnen(g.ttvsh!.nr)} data-testid="abgleich-oeffnen">{T.livepz.oeffnen} ↗</button>
                {/if}
              {/if}
              <textarea class="einfuegen" rows="2" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder={T.livepz.einfuegen} aria-label="{T.livepz.einfuegen}: {g.name}" onpaste={(e) => beimEinfuegen(e, g.schluessel)} oninput={(e) => beimTippen(e, g.schluessel)} data-testid="abgleich-einfuegen"></textarea>
              {#if hinweis[g.schluessel]}<p class="leise" role="status" data-testid="abgleich-gelesen">{hinweis[g.schluessel]}</p>{/if}
            </li>
          {/each}
        </ul>
      {:else}
        <div class="reihe"><a class="knopf zweit" href={MYTT_SEITE} target="_blank" rel="noopener">{T.livepz.oeffnenMytt} ↗</a></div>
        <textarea class="einfuegen" rows="2" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder={T.livepz.einfuegenAllgemein} aria-label={T.livepz.einfuegenAllgemein} onpaste={(e) => beimEinfuegen(e, '*')} oninput={(e) => beimTippen(e, '*')} data-testid="abgleich-einfuegen"></textarea>
        {#if hinweis['*']}<p class="leise" role="status">{hinweis['*']}</p>{/if}
      {/if}
      <p class="leise klein-text">{T.livepz.datenschutz}</p>

      <div class="reihe kopfzeile">
        <h3 class="wachsen">{T.livepz.teilnehmerTitel}</h3>
        <label class="haken"><input type="checkbox" bind:checked={nurOffene} /> {T.livepz.filterOffen}</label>
      </div>
      {#if meldung}<p class="meldung" class:ok={meldung.ok} class:fehler={!meldung.ok} role="status">{meldung.text}</p>{/if}
      {#if uebernehmbar.length > 1}
        <button class="ok" disabled={laeuft} onclick={() => uebernehmen(uebernehmbar.map((s) => s.id))} data-testid="abgleich-alle">{T.livepz.alleUebernehmen(uebernehmbar.length)}</button>
      {/if}
      <ul class="personen liste-pc">
        {#each zeigen as s (s.id)}
          {@const zu = zuordnungen[s.id]}
          {@const ok = geprueft(s, W)}
          {@const nw = neuerWert(s.id)}
          {@const nr = spielerNr(s)}
          {@const zeile = zeileVon(s.id)}
          {@const fertig = ok && !neuAbweichend(s)}
          <li class="person" class:geprueft={ok && !neuAbweichend(s)} data-testid="abgleich-person">
            <div class="name-zeile">
              <strong>{spielerName(s)}</strong>
              <span class="leise">{s.verein}</span>
            </div>
            <div class="werte">
              <span>{T.livepz.angegeben}: <strong>{wertText(s.ttr, s.ttrGeschaetzt)}</strong></span>
              {#if ok && s.abgleich}<span class="ok-text" data-testid="abgleich-geprueft">{T.livepz.geprueftAm(T.livepz.quellenKurz[s.abgleich.quelle], tag(s.abgleich.am))}</span>{/if}
              {#if s.abgleich?.stern}<span class="tag warn">{T.livepz.stern}<Hilfe text={T.livepz.sternHilfe} /></span>{/if}
              {#if s.abgleich?.klammer}<span class="tag warn">{T.livepz.klammer}<Hilfe text={T.livepz.klammerHilfe} /></span>{/if}
            </div>
            {#if !fertig && zu && (zu.treffer.length > 1 || (zu.treffer.length === 1 && !zu.vorschlag))}
              <select value={wahl[s.id] ?? (zu.vorschlag ? zu.treffer.findIndex((t) => t.zeile === zu.vorschlag) : '')} onchange={(e) => (wahl = { ...wahl, [s.id]: e.currentTarget.value === 'hand' ? 'hand' : Number(e.currentTarget.value) })} aria-label="{T.livepz.mehrere}: {spielerName(s)}" data-testid="abgleich-wahl">
                <option value="" disabled>{T.livepz.mehrere}</option>
                {#each zu.treffer as t, i (i)}<option value={i}>{t.zeile.name} · {t.zeile.verein || '–'} · {t.zeile.klammer ? `[${t.zeile.wert}]` : t.zeile.wert}{t.zeile.stern ? ' ★' : ''}</option>{/each}
                <option value="hand">{T.livepz.vonHand}</option>
              </select>
            {/if}
            {#if fertig}
              <!-- geprüft und unverändert: nichts weiter anzeigen -->
            {:else if zeile}
              <div class="werte">
                <span>{quelleKurz} {T.livepz.gefunden}: <strong data-testid="abgleich-gefunden">{zeile.klammer ? `[${zeile.wert}]` : zeile.wert}</strong></span>
                {#if zeile.wert !== null && typeof s.ttr === 'number'}<span class="tag" class:warn={zeile.wert !== s.ttr} data-testid="abgleich-abweichung">{T.livepz.abweichung(zeile.wert - s.ttr)}</span>{/if}
                {#if zeile.stern}<span class="tag warn">{T.livepz.stern}<Hilfe text={T.livepz.sternHilfe} /></span>{/if}
                {#if zeile.klammer}<span class="tag warn">{T.livepz.klammer}<Hilfe text={T.livepz.klammerHilfe} /></span>{/if}
                {#if s.ttrGeschaetzt}<span class="tag warn">{T.livepz.warAuchGeschaetzt}</span>{/if}
              </div>
            {:else if wahl[s.id] === 'hand' || (!ok && !zu?.treffer.length)}
              <div class="hand">
                {#if alleZeilen.length && !zu?.treffer.length}<span class="leise">{T.livepz.keinTreffer}</span>{/if}
                <input class="hand-feld" inputmode="numeric" maxlength="200" placeholder={T.livepz.vonHand} value={hand[s.id] ?? ''} oninput={(e) => handEingabe(s.id, e.currentTarget.value)} aria-label="{T.livepz.vonHand}: {spielerName(s)}" data-testid="abgleich-hand" />
              </div>
            {/if}
            {#if nw}
              {#each konkurrenzHinweise(s, nw.wert) as h (h)}<p class="tag-warn klein-text">{h}</p>{/each}
            {/if}
            <div class="reihe knoepfe">
              {#if nr}<a class="knopf zweit klein" href={livePzSpielerLink(nr)} target="_blank" rel="noopener">{T.livepz.verlauf} ↗</a>{/if}
              {#if nw && (!ok || nw.wert !== (s.ttr ?? null))}
                <button class="ok klein" disabled={laeuft} onclick={() => uebernehmen([s.id])} data-testid="abgleich-uebernehmen">{T.livepz.uebernehmen}</button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
      {#if listen.size}<button class="zweit neutral klein" onclick={verwerfen}>{T.livepz.verwerfen}</button>{/if}
      <p class="leise klein-text quelle-fuss">
        {#if livepz}<a href={LIVEPZ_SEITE} target="_blank" rel="noopener">{T.livepz.quelleFuss}</a>{:else}<a href={MYTT_SEITE} target="_blank" rel="noopener">{T.livepz.quelleFussQttr}</a>{/if}
      </p>
    {/if}
    {/if}
  </details>
{/if}

<style>
  .kopf { flex: 1; display: flex; align-items: center; gap: 6px; }
  .abschnitt > summary { display: flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; flex-wrap: wrap; }
  .abschnitt > summary .titel { font-size: 1.1rem; margin: 0; }
  .schritte { margin: 8px 0 12px; padding-left: 1.4rem; }
  .schritte li { margin: 4px 0; }
  ul.vereine, ul.personen { list-style: none; padding: 0; margin: 8px 0 12px; }
  .verein, .person { border: 1px solid var(--linie); border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .person.geprueft { border-color: var(--gruen); }
  .verein select, .person select { width: 100%; min-height: 44px; }
  .einfuegen { width: 100%; min-height: 44px; resize: vertical; }
  .name-zeile { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
  .werte { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
  .hand { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
  .hand-feld { max-width: 12rem; }
  .knoepfe { gap: 8px; }
  .kopfzeile { align-items: center; margin-top: 12px; }
  .kopfzeile h3 { margin: 0; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; }
  .klein-text { font-size: 0.9rem; }
  .ok-text { color: var(--t-ok); font-weight: 600; }
  .quelle-fuss a { overflow-wrap: anywhere; }
  .label-zeile { display: flex; align-items: center; gap: 4px; }
  .tag { display: inline-flex; align-items: center; gap: 2px; padding: 2px 8px; border: 1px solid var(--linie); border-radius: 999px; font-size: 0.9rem; font-weight: 600; }
  .tag.warn { border-color: var(--k-warn); color: var(--t-warn); background: color-mix(in srgb, var(--k-warn) 14%, var(--flaeche)); }
  .tag.ok { border-color: var(--t-ok); color: var(--t-ok); }
  .tag-warn { margin: 0; color: var(--t-warn); }
</style>
