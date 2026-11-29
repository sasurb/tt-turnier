<script lang="ts">
  import { ART, PAUSE_MAX_SPIELER, PAUSE_WAHL } from '@shared/protokoll';
  import { T } from '../../texte';
  import {
    anstehendeSpiele,
    beendeteSpiele,
    ergebnisFehlt,
    name,
    rundeVon,
    spielErgebnisText,
    tischKonkurrenzVon,
    tische,
    tischVon,
    verliererAmTisch,
    wartezeiten,
    type Anstehend,
  } from '../../engine/abfragen';
  import { gruppenName, kuerzelVon, spielerName, uhrzeitText, type KonkurrenzZustand, type Spiel } from '../../engine/modell';
  import { alleOffenenAufgerufenen, inPause, spielerVon, type TurnierZustand } from '../../engine/zustand';
  import { automatik, geraetAendern, geraetVon } from '../../automatik.svelte';
  import { alsEineAktion } from '../../aktion';
  import Hilfe from '../Hilfe.svelte';

  /**
   * Leitstand (ab 0.19) für Turnierleitung und Helfer mit „Spielaufruf“, vor allem am PC: Tische in Hallenanordnung,
   * offene Spiele je Konkurrenz (Ziehen auf einen Tisch oder Auswahl „Auf Tisch …“), Spielerliste mit Sortierung,
   * Farbfiltern und Pausen, Spielzettel-Ablauf (Start, Spielende) und fehlende Ergebnisse. Am Handy und Tablet
   * stehen die Bereiche untereinander, die Spielerliste ist aufklappbar.
   */
  let {
    z,
    turnierId,
    leitung = false,
    ich = null,
    eintragen,
    oeffnen,
  }: {
    z: TurnierZustand;
    turnierId: string;
    leitung?: boolean;
    /** Spieler mit Helfer-Recht: eigene Spiele ruft die Leitung auf */
    ich?: string | null;
    eintragen: (art: string, d: Record<string, unknown>, opt?: { still?: boolean }) => Promise<unknown>;
    oeffnen: (s: Spiel) => void;
  } = $props();

  let jetzt = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (jetzt = Date.now()), 15_000);
    return () => clearInterval(t);
  });

  /* ---------- Ansicht (je Gerät gemerkt) ---------- */
  type Sortierung = 'gruppe' | 'klasse' | 'verein' | 'name';
  interface Ansicht {
    seite: 'links' | 'rechts';
    liste: boolean;
    reihen: number;
    sort: Sortierung;
    nachVorname: boolean;
    pauseMin: number;
    tab: 'offen' | 'ergebnisse';
  }
  const ANSICHT_SCHLUESSEL = 'tt-leitstand';
  const breitAnfang = typeof matchMedia === 'function' ? matchMedia('(min-width: 1100px)').matches : true;
  function ansichtLesen(): Ansicht {
    const std: Ansicht = { seite: 'links', liste: breitAnfang, reihen: 2, sort: 'verein', nachVorname: true, pauseMin: 15, tab: 'offen' };
    try {
      const x = JSON.parse(localStorage.getItem(ANSICHT_SCHLUESSEL) ?? 'null') as Partial<Ansicht> | null;
      if (!x || typeof x !== 'object') return std;
      return {
        seite: x.seite === 'rechts' ? 'rechts' : 'links',
        liste: breitAnfang ? x.liste !== false : false,
        reihen: [1, 2, 3, 4].includes(x.reihen as number) ? (x.reihen as number) : 2,
        sort: (['gruppe', 'klasse', 'verein', 'name'] as const).includes(x.sort as Sortierung) ? (x.sort as Sortierung) : 'verein',
        nachVorname: x.nachVorname !== false,
        pauseMin: (PAUSE_WAHL as readonly number[]).includes(x.pauseMin as number) ? (x.pauseMin as number) : 15,
        tab: x.tab === 'ergebnisse' ? 'ergebnisse' : 'offen',
      };
    } catch {
      return std;
    }
  }
  let ansicht = $state<Ansicht>(ansichtLesen());
  function ansichtSetzen(neu: Partial<Ansicht>) {
    ansicht = { ...ansicht, ...neu };
    try {
      localStorage.setItem(ANSICHT_SCHLUESSEL, JSON.stringify(ansicht));
    } catch {
      /* ohne Speicher gilt die Ansicht nur bis zum Neuladen */
    }
  }

  /* ---------- Meldungen ---------- */
  let meldung = $state('');
  let meldungTimer: ReturnType<typeof setTimeout> | undefined;
  function melden(text: string) {
    meldung = text;
    clearTimeout(meldungTimer);
    if (text) meldungTimer = setTimeout(() => (meldung = ''), 15_000);
  }
  async function senden(art: string, d: Record<string, unknown>): Promise<boolean> {
    try {
      await eintragen(art, d);
      return true;
    } catch (x) {
      melden(x instanceof Error ? x.message : String(x));
      return false;
    }
  }

  /* ---------- Automatik (nur Leitung schaltet hier) ---------- */
  const geraet = $derived(geraetVon(turnierId));
  function automatikUmschalten() {
    const an = !geraet.automatisch;
    geraetAendern(turnierId, { automatisch: an });
    melden(an ? '' : T.leitstand.automatikAusgeschaltet);
  }

  /* ---------- Hilfsdaten ---------- */
  const FARBEN = ['#1d4ed8', '#6d28d9', '#0f766e', '#be185d', '#92400e', '#334155', '#0e7490', '#a21caf'];
  const laufend = $derived(alleOffenenAufgerufenen(z));
  /** Spieler → Spiel am Tisch (aufgerufen oder laufend) */
  const amTisch = $derived.by(() => {
    const m = new Map<string, Spiel>();
    for (const s of laufend) {
      const k = z.konkurrenzen[s.konkurrenz]!;
      for (const id of [...spielerVon(k, s.a), ...spielerVon(k, s.b)]) m.set(id, s);
    }
    return m;
  });
  const warten = $derived(wartezeiten(z, jetzt));

  /** Verein → Kürzel (z. B. „TTC Husum“ → „HUS“), eindeutig je Turnier */
  const vereine = $derived.by(() => {
    const namen = [...new Set(z.spielerReihe.map((id) => (z.spieler[id]?.verein ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
    const aus = new Map<string, { kurz: string; farbe: string }>();
    const vergeben = new Set<string>();
    namen.forEach((v, i) => {
      const wort = v.split(/[\s.\-/]+/).filter((w) => /\p{L}/u.test(w)).sort((a, b) => b.length - a.length)[0] ?? v;
      let kurz = wort.slice(0, 3).toUpperCase();
      for (let n = 2; vergeben.has(kurz); n++) kurz = `${wort.slice(0, 3).toUpperCase()}${n}`;
      vergeben.add(kurz);
      aus.set(v, { kurz, farbe: FARBEN[i % FARBEN.length]! });
    });
    return aus;
  });
  function vereinVon(id: string | undefined): { name: string; kurz: string; farbe: string } {
    const v = (id ? z.spieler[id]?.verein : '')?.trim() ?? '';
    const x = vereine.get(v);
    return { name: v, kurz: x?.kurz ?? '', farbe: x?.farbe ?? '#94a3b8' };
  }

  /** Erste Gruppe (bzw. Konkurrenz) je Spieler, für Sortierung „Gruppe“ */
  const gruppeVon = $derived.by(() => {
    const m = new Map<string, { schluessel: string; titel: string; kurz: string; rang: number }>();
    z.konkurrenzReihe.forEach((kid, ki) => {
      const k = z.konkurrenzen[kid]!;
      const kurz = kuerzelVon(k.einst);
      const eintragen = (tn: string, schluessel: string, titel: string, kurzG: string, rang: number) => {
        for (const id of spielerVon(k, tn)) if (!m.has(id)) m.set(id, { schluessel, titel, kurz: kurzG, rang });
      };
      if (k.gruppen.length) {
        k.gruppen.forEach((g, gi) => {
          const mehr = k.gruppen.length > 1;
          for (const tn of g.mitglieder) eintragen(tn, `${kid}#${gi}`, T.leitstand.gruppeTitel(k.einst.name, mehr ? `Gruppe ${gruppenName(gi)}` : null), mehr ? `${kurz} ${gruppenName(gi)}` : kurz, ki * 1000 + gi);
        });
      }
      for (const tn of k.meldungen) eintragen(tn, kid, k.einst.name, kurz, ki * 1000 + 999);
    });
    return m;
  });

  /* ---------- Spielerliste ---------- */
  let suche = $state('');
  let filter = $state<string | null>(null);
  let auswahl = $state<Record<string, boolean>>({});
  const listeSpieler = $derived(z.spielerReihe.filter((id) => z.spieler[id] && !z.spieler[id]!.begleitung));
  function anzeigeName(id: string): string {
    const s = z.spieler[id]!;
    return ansicht.nachVorname ? spielerName(s) : s.nachname ? `${s.nachname}, ${s.vorname}` : s.vorname;
  }
  interface Kategorie {
    schluessel: string;
    titel: string;
    kurz: string;
    rang: number | string;
    farbe: string;
  }
  function kategorieVon(id: string): Omit<Kategorie, 'farbe'> {
    const s = z.spieler[id]!;
    switch (ansicht.sort) {
      case 'gruppe': {
        const g = gruppeVon.get(id);
        return g ? { schluessel: g.schluessel, titel: g.titel, kurz: g.kurz, rang: g.rang } : { schluessel: '~', titel: T.leitstand.ohneGruppe, kurz: '–', rang: 1e9 };
      }
      case 'klasse': {
        const k = (s.klasse ?? '').trim();
        return k ? { schluessel: k.toLowerCase(), titel: k, kurz: k.slice(0, 4), rang: k.toLowerCase() } : { schluessel: '~', titel: T.leitstand.ohneKlasse, kurz: '–', rang: '￿' };
      }
      case 'verein': {
        const v = vereinVon(id);
        return v.name ? { schluessel: v.name, titel: v.name, kurz: v.kurz, rang: v.name.toLowerCase() } : { schluessel: '~', titel: T.leitstand.ohneVerein, kurz: '–', rang: '￿' };
      }
      default: {
        const b = ((ansicht.nachVorname ? s.vorname : s.nachname || s.vorname)[0] ?? '?').toUpperCase();
        return { schluessel: b, titel: T.leitstand.anfang(ansicht.nachVorname, b), kurz: b, rang: b };
      }
    }
  }
  const kategorien = $derived.by(() => {
    const m = new Map<string, Omit<Kategorie, 'farbe'> & { anzahl: number }>();
    for (const id of listeSpieler) {
      const k = kategorieVon(id);
      const x = m.get(k.schluessel);
      if (x) x.anzahl++;
      else m.set(k.schluessel, { ...k, anzahl: 1 });
    }
    const l = [...m.values()].sort((a, b) => (typeof a.rang === 'number' && typeof b.rang === 'number' ? a.rang - b.rang : String(a.rang).localeCompare(String(b.rang), 'de')));
    return l.map((k, i) => ({ ...k, farbe: ansicht.sort === 'verein' ? vereinVon(listeSpieler.find((id) => kategorieVon(id).schluessel === k.schluessel)).farbe : FARBEN[i % FARBEN.length]! }));
  });
  const aktiverFilter = $derived(filter && kategorien.some((k) => k.schluessel === filter) ? filter : null);
  const gezeigt = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    return listeSpieler.filter((id) => (!q || spielerName(z.spieler[id]).toLowerCase().includes(q)) && (!aktiverFilter || kategorieVon(id).schluessel === aktiverFilter));
  });
  const zeilen = $derived(
    kategorien
      .map((k) => ({ k, ids: gezeigt.filter((id) => kategorieVon(id).schluessel === k.schluessel).sort((a, b) => anzeigeName(a).localeCompare(anzeigeName(b), 'de')) }))
      .filter((x) => x.ids.length),
  );
  const ausgewaehlt = $derived(Object.keys(auswahl).filter((id) => auswahl[id] && z.spieler[id]));
  function waehlen(id: string) {
    auswahl = { ...auswahl, [id]: !auswahl[id] };
  }
  function alleGezeigten() {
    const neu = { ...auswahl };
    for (const id of gezeigt) neu[id] = true;
    auswahl = neu;
  }

  /* ---------- Pause ---------- */
  async function pauseVergeben() {
    const ids = ausgewaehlt;
    if (!ids.length) return melden(T.leitstand.pauseNiemand);
    const frei = ids.filter((id) => !amTisch.has(id) && id !== ich);
    if (!frei.length) return melden(T.leitstand.pauseAlleAmTisch);
    const bis = Date.now() + ansicht.pauseMin * 60_000;
    let ok = true;
    await alsEineAktion(async () => {
      for (let i = 0; i < frei.length; i += PAUSE_MAX_SPIELER) ok = (await senden(ART.spielerPause, { spieler: frei.slice(i, i + PAUSE_MAX_SPIELER), bis: new Date(bis).toISOString() })) && ok;
    });
    if (!ok) return;
    auswahl = {};
    melden(T.leitstand.pauseVergeben(frei.length, uhrzeitText(bis), ids.length - frei.length));
  }
  async function pauseBeenden(ids: string[], einzeln: string | null = null) {
    const betroffen = ids.filter((id) => inPause(z, id, Date.now()) && id !== ich);
    if (!betroffen.length) return melden(einzeln ? '' : T.leitstand.pauseEndeNiemand);
    if (!(await senden(ART.spielerPauseEnde, { spieler: betroffen.slice(0, PAUSE_MAX_SPIELER) }))) return;
    if (!einzeln) auswahl = {};
    melden(einzeln ? T.leitstand.pauseEndeVonFertig(einzeln) : T.leitstand.pauseEndeFertig);
  }

  /* ---------- Tische ---------- */
  const tischListe = $derived(tische(z));
  const spalten = $derived(Math.max(1, Math.ceil(tischListe.length / ansicht.reihen)));
  const nurNachname = $derived(spalten >= 6);
  const mitVerein = $derived(spalten <= 4);
  const zaehlung = $derived({
    frei: tischListe.filter((t) => !t.spiel && !t.gesperrt).length,
    auf: tischListe.filter((t) => t.spiel && !t.spiel.gestartet).length,
    lauf: tischListe.filter((t) => t.spiel?.gestartet).length,
  });
  function minutenSeit(iso: string | null | undefined): number {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(t) ? Math.max(0, Math.floor((jetzt - t) / 60_000)) : 0;
  }
  function seiteText(s: Spiel, seite: 'a' | 'b'): { name: string; verein: string; farbe: string; titel: string } {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const tn = seite === 'a' ? s.a : s.b;
    const ids = spielerVon(k, tn);
    const v = vereinVon(ids[0]);
    const einzel = ids.length === 1 && tn === ids[0];
    const voll = name(z, tn, k);
    return {
      name: einzel && nurNachname ? z.spieler[ids[0]!]?.nachname || voll : voll,
      verein: einzel ? v.kurz : '',
      farbe: v.farbe,
      titel: einzel && v.name ? `${voll} · ${v.name}` : voll,
    };
  }
  function paarText(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    return `${name(z, s.a, k)} – ${name(z, s.b, k)}`;
  }
  function ortKurz(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const g = s.phase === 'gruppen' && s.gruppe !== null && k.gruppen.length > 1 ? ` ${gruppenName(s.gruppe)}` : '';
    return `${kuerzelVon(k.einst)}${g}`;
  }
  async function tischKonkurrenzSetzen(nr: number, kid: string) {
    await senden(ART.tischKonkurrenz, { tisch: nr, konkurrenz: kid || null });
  }
  async function starten(s: Spiel) {
    await senden(ART.spielGestartet, { konkurrenz: s.konkurrenz, spiel: s.id });
    melden('');
  }
  async function spielende(s: Spiel) {
    const nr = s.tisch;
    if (await senden(ART.spielZettelZurueck, { konkurrenz: s.konkurrenz, spiel: s.id })) melden(T.leitstand.endeMeldung(nr ?? 0));
  }
  async function aufrufZurueck(s: Spiel) {
    const nr = s.tisch;
    automatik(turnierId).zurueckstellen(s);
    if (await senden(ART.spielAufrufZurueck, { konkurrenz: s.konkurrenz, spiel: s.id })) melden(T.leitstand.zurueckMeldung(nr ?? 0));
  }
  async function freigeben(nr: number) {
    await senden(ART.tischGesperrt, { nr, gesperrt: false });
  }

  /* ---------- Offene Spiele ---------- */
  const anstehend = $derived(anstehendeSpiele(z, jetzt));
  const konkurrenzSpalten = $derived(
    z.konkurrenzReihe
      .map((kid) => z.konkurrenzen[kid]!)
      .filter((k) => k.gestartet.gruppen || k.gestartet.ko || Object.keys(k.spiele).length > 0)
      .map((k) => {
        const spiele = Object.values(k.spiele);
        return {
          k,
          liste: anstehend.filter((a) => a.spiel.konkurrenz === k.id),
          amTisch: spiele.filter((s) => s.status === 'offen' && s.tisch !== null).length,
          fertig: spiele.filter((s) => s.status === 'gespielt' || (s.status === 'offen' && !!s.ende)).length,
        };
      }),
  );
  function namen(ids: string[]): string {
    return ids.map((id) => spielerName(z.spieler[id])).join(', ');
  }
  type Grund = { text: string; art: 'pause' | 'tisch' | 'zurueck' | 'hinweis' } | null;
  function grundVon(a: Anstehend): Grund {
    if (a.pausiert.length) {
      const id = a.pausiert[0]!;
      return { text: T.leitstand.grundPause(spielerName(z.spieler[id]), uhrzeitText(Date.parse(z.pausen[id]!))), art: 'pause' };
    }
    if (a.wartetAuf.length) {
      const id = a.wartetAuf[0]!;
      const s = amTisch.get(id);
      if (s) return { text: s.gestartet ? T.leitstand.grundSpielt(spielerName(z.spieler[id]), s.tisch!) : T.leitstand.grundAufgerufen(spielerName(z.spieler[id]), s.tisch!), art: 'tisch' };
      return { text: T.tische.wartetAuf(namen(a.wartetAuf)), art: 'tisch' };
    }
    if (automatik(turnierId).istZurueckgestellt(a.spiel)) return { text: T.leitstand.grundZurueck, art: 'zurueck' };
    if (a.inPause.length) return { text: T.leitstand.grundMindestpause(namen(a.inPause)), art: 'hinweis' };
    if (a.ab) return { text: T.leitstand.grundAb(a.ab), art: 'hinweis' };
    return null;
  }
  const gesperrtFuerAufruf = (a: Anstehend) => a.pausiert.length > 0 || a.wartetAuf.length > 0 || (!!ich && [...spielerVon(z.konkurrenzen[a.spiel.konkurrenz]!, a.spiel.a), ...spielerVon(z.konkurrenzen[a.spiel.konkurrenz]!, a.spiel.b)].includes(ich));
  function tischOptionen(k: KonkurrenzZustand): { wert: number; text: string }[] {
    const aus: { wert: number; text: string }[] = [];
    for (const t of tischListe) {
      if (t.gesperrt) continue;
      const eigen = tischKonkurrenzVon(z, t.nr);
      if (!t.spiel) aus.push({ wert: t.nr, text: eigen && eigen !== k.id ? T.leitstand.tischOptionFremd(t.nr, z.konkurrenzen[eigen]!.einst.name) : T.leitstand.tischOption(t.nr) });
    }
    for (const t of tischListe) if (t.spiel && !t.spiel.gestartet && !t.gesperrt) aus.push({ wert: t.nr, text: T.leitstand.tischOptionErsetzen(t.nr) });
    return aus;
  }

  /** Spiel an einen Tisch: frei → aufrufen; aufgerufen (nicht gestartet) → Aufruf ersetzen; läuft → Hinweis */
  async function zuweisen(s: Spiel, nr: number) {
    const t = tischListe.find((x) => x.nr === nr);
    if (!t) return;
    if (t.gesperrt) return melden(T.leitstand.tischGesperrt(nr));
    const alt = t.spiel;
    if (alt && alt.id === s.id && alt.konkurrenz === s.konkurrenz) return;
    if (alt?.gestartet) return melden(T.leitstand.laeuftSchon(nr));
    const k = z.konkurrenzen[s.konkurrenz]!;
    const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
    if (beteiligt.some((id) => inPause(z, id, Date.now()))) return melden(T.leitstand.spielerInPause);
    const altBeteiligt = alt ? [...spielerVon(z.konkurrenzen[alt.konkurrenz]!, alt.a), ...spielerVon(z.konkurrenzen[alt.konkurrenz]!, alt.b)] : [];
    if (beteiligt.some((id) => amTisch.has(id) && !altBeteiligt.includes(id))) return melden(T.leitstand.spielerAmTisch);
    const v = geraet.schiriVerlierer ? verliererAmTisch(z, nr, beteiligt) : null;
    const zweiter = k.einst.art === 'mannschaft' && k.einst.zweiTische ? tischListe.find((x) => x.nr !== nr && !x.spiel && !x.gesperrt)?.nr : undefined;
    let ok = true;
    await alsEineAktion(async () => {
      if (alt) {
        automatik(turnierId).zurueckstellen(alt);
        ok = await senden(ART.spielAufrufZurueck, { konkurrenz: alt.konkurrenz, spiel: alt.id });
      }
      if (ok) ok = await senden(ART.spielAufgerufen, { konkurrenz: s.konkurrenz, spiel: s.id, tisch: nr, ...(zweiter ? { tisch2: zweiter } : {}), ...(v ? { schiri: { spieler: v } } : {}) });
    });
    if (!ok) return;
    const eigen = tischKonkurrenzVon(z, nr);
    melden(T.leitstand.aufgerufenMeldung(nr, paarText(s)) + (alt ? T.leitstand.ersetztMeldung : '') + (eigen && eigen !== s.konkurrenz ? T.leitstand.fremdeKonkurrenz(z.konkurrenzen[eigen]!.einst.name) : ''));
  }

  /* ---------- Ziehen (Finger, Maus, Stift) wie im Reiter „Tische“ ---------- */
  let ziehen = $state<{ spiel: Spiel; x: number; y: number; ziel: number | null } | null>(null);
  function zielUnter(x: number, y: number): number | null {
    const el = document.elementFromPoint(x, y)?.closest('[data-ls-tisch]') as HTMLElement | null;
    return el ? Number(el.dataset.lsTisch) : null;
  }
  function griffRunter(e: PointerEvent, s: Spiel) {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* ohne Capture geht es auch */
    }
    ziehen = { spiel: s, x: e.clientX, y: e.clientY, ziel: null };
  }
  function griffBewegen(e: PointerEvent) {
    if (!ziehen) return;
    ziehen.x = e.clientX;
    ziehen.y = e.clientY;
    ziehen.ziel = zielUnter(e.clientX, e.clientY);
    if (e.clientY < 90) scrollBy(0, -14);
    else if (e.clientY > innerHeight - 70) scrollBy(0, 14);
  }
  async function griffHoch(e: PointerEvent) {
    if (!ziehen) return;
    const z0 = ziehen;
    ziehen = null;
    const nr = zielUnter(e.clientX, e.clientY) ?? z0.ziel;
    if (nr !== null) await zuweisen(z0.spiel, nr);
  }

  const SEITEN = ['a', 'b'] as const;

  /* ---------- Ergebnisse ---------- */
  const fehlt = $derived(ergebnisFehlt(z));
  const beendet = $derived(beendeteSpiele(z));
  const MAX_BEENDETE = 40;
  function beendetKopf(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    return T.leitstand.beendetKopf(k.einst.name, rundeVon(k, s), tischVon(s), uhrzeitText(Date.parse(s.ende?.zeit ?? s.eintrag?.zeit ?? '')));
  }
</script>

<section class="ls" data-testid="leitstand" aria-label={T.leitstand.titel}>
  <header class="kopf">
    <div class="titel">
      <span class="ueber">{T.leitstand.titel.toUpperCase()}<Hilfe text={T.leitstand.hilfe} /></span>
      <span class="name">{z.name}</span>
    </div>
    {#if leitung}
      <div class="auto">
        <button class="schalter" class:an={geraet.automatisch} aria-pressed={geraet.automatisch} onclick={automatikUmschalten} data-testid="ls-automatik">
          <span class="spur" aria-hidden="true"><span class="knopf-rund"></span></span>
          {T.leitstand.automatik}: {geraet.automatisch ? T.leitstand.automatikAn : T.leitstand.automatikAus}
        </button>
        <Hilfe text={T.leitstand.automatikHilfe} />
      </div>
    {:else if geraet.automatisch}
      <span class="marke-auto">{T.leitstand.automatik}: {T.leitstand.automatikAn}</span>
    {/if}
    <span class="uhr" aria-label={T.leitstand.uhr}>{uhrzeitText(jetzt)}</span>
  </header>

  <div class="leiste">
    <div class="gruppe">
      <span class="fett">{T.leitstand.spielerliste}</span>
      <div class="seg-reihe nur-breit" role="group" aria-label={T.leitstand.spielerliste}>
        <button class="seg" aria-pressed={ansicht.seite === 'links'} onclick={() => ansichtSetzen({ seite: 'links', liste: true })}>{T.leitstand.links}</button>
        <button class="seg" aria-pressed={ansicht.seite === 'rechts'} onclick={() => ansichtSetzen({ seite: 'rechts', liste: true })}>{T.leitstand.rechts}</button>
      </div>
      <button class="zweit klein" aria-expanded={ansicht.liste} onclick={() => ansichtSetzen({ liste: !ansicht.liste })} data-testid="ls-liste-umschalten">{ansicht.liste ? T.leitstand.ausblenden : T.leitstand.einblenden}</button>
    </div>
    <div class="gruppe">
      <span class="fett">{T.leitstand.reihen}</span>
      <div class="seg-reihe" role="group" aria-label={T.leitstand.reihen}>
        {#each [1, 2, 3, 4] as n (n)}
          <button class="seg" aria-pressed={ansicht.reihen === n} aria-label={T.leitstand.reihenLabel(n)} onclick={() => ansichtSetzen({ reihen: n })}>{n}</button>
        {/each}
      </div>
      <Hilfe text={T.leitstand.reihenHilfe} />
    </div>
    <div class="legende" aria-hidden="true">
      <span><i class="lg frei"></i>{T.leitstand.legende.frei}</span>
      <span><i class="lg auf"></i>{T.leitstand.legende.aufgerufen}</span>
      <span><i class="lg lauf"></i>{T.leitstand.legende.laeuft}</span>
      <span><i class="lg pause"></i>{T.leitstand.legende.pause}</span>
    </div>
  </div>

  {#if meldung}
    <div class="meldungsband" role="status" data-testid="ls-meldung">
      <span>{meldung}</span>
      <button class="zu" aria-label={T.leitstand.meldungSchliessen} onclick={() => melden('')}>×</button>
    </div>
  {/if}

  <div class="flaeche" class:rechts={ansicht.seite === 'rechts'}>
    {#if ansicht.liste}
      <aside class="liste" aria-label={T.leitstand.spielerliste} data-testid="ls-spielerliste">
        <div class="liste-inhalt">
          {#if !ich}
          <div class="pause-kopf">
            <h2>{T.leitstand.pause}<Hilfe text={T.leitstand.pauseHilfe} /></h2>
            <div class="seg-reihe drei" role="group" aria-label={T.leitstand.pause}>
              {#each PAUSE_WAHL as m (m)}
                <button class="seg" aria-pressed={ansicht.pauseMin === m} onclick={() => ansichtSetzen({ pauseMin: m })}>{T.leitstand.pauseMin(m)}</button>
              {/each}
            </div>
            <div class="reihe">
              <button class="wachsen warn" onclick={pauseVergeben} data-testid="ls-pause">{T.leitstand.inPauseSchicken(ausgewaehlt.length)}</button>
              <button class="zweit warn" onclick={() => pauseBeenden(ausgewaehlt)}>{T.leitstand.pauseBeenden}</button>
            </div>
          </div>
          {/if}
          <div class="sortierung">
            <span class="klein-titel">{T.leitstand.sortieren}</span>
            <div class="seg-reihe vier" role="group" aria-label={T.leitstand.sortieren}>
              {#each [['gruppe', T.leitstand.sortGruppe], ['klasse', T.leitstand.sortKlasse], ['verein', T.leitstand.sortVerein], ['name', T.leitstand.sortName]] as [w, l] (w)}
                <button class="seg" aria-pressed={ansicht.sort === w} onclick={() => { ansichtSetzen({ sort: w as Sortierung }); filter = null; }}>{l}</button>
              {/each}
            </div>
            <div class="reihe">
              <span class="klein-titel">{T.leitstand.nameNach}</span>
              <div class="seg-reihe" role="group" aria-label={T.leitstand.nameNach}>
                <button class="seg" aria-pressed={ansicht.nachVorname} onclick={() => { ansichtSetzen({ nachVorname: true }); filter = null; }}>{T.leitstand.vorname}</button>
                <button class="seg" aria-pressed={!ansicht.nachVorname} onclick={() => { ansichtSetzen({ nachVorname: false }); filter = null; }}>{T.leitstand.nachname}</button>
              </div>
            </div>
            <label class="suche">{T.leitstand.suchen}<input type="search" bind:value={suche} placeholder={T.leitstand.suchenPlatzhalter} autocomplete="off" /></label>
            <div class="reihe">
              <span class="fett wachsen" aria-live="polite">{T.leitstand.ausgewaehlt(ausgewaehlt.length)}</span>
              <button class="zweit klein" onclick={alleGezeigten}>{T.leitstand.alleGezeigten}</button>
              <button class="zweit klein" onclick={() => (auswahl = {})}>{T.leitstand.keine}</button>
            </div>
          </div>
          <ul class="spieler" data-testid="ls-spieler">
            {#each zeilen as zeile (zeile.k.schluessel)}
              <li class="kopfzeile"><i style="background:{zeile.k.farbe}"></i>{zeile.k.titel} <span class="leise">({zeile.ids.length})</span></li>
              {#each zeile.ids as id (id)}
                {@const sp = amTisch.get(id)}
                {@const pause = !sp && inPause(z, id, jetzt)}
                {@const w = warten.get(id)}
                <li class="sp" class:gewaehlt={auswahl[id]} style="border-left-color:{zeile.k.farbe}">
                  <label>
                    <input type="checkbox" checked={!!auswahl[id]} onchange={() => waehlen(id)} />
                    <span class="sp-text">
                      <span class="sp-name">{anzeigeName(id)}</span>
                      <span class="sp-meta">{[z.spieler[id]!.verein, gruppeVon.get(id)?.kurz, z.spieler[id]!.klasse].filter(Boolean).join(' · ')}</span>
                      {#if sp}
                        <span class="chip" class:lauf={!!sp.gestartet} class:auf={!sp.gestartet}>{sp.gestartet ? T.leitstand.chipSpielt(sp.tisch!) : T.leitstand.chipAufgerufen(sp.tisch!)}</span>
                      {:else if pause}
                        <span class="chip pause">{T.leitstand.chipPause(uhrzeitText(Date.parse(z.pausen[id]!)), Math.max(1, Math.ceil((Date.parse(z.pausen[id]!) - jetzt) / 60_000)))}</span>
                      {:else if w !== undefined}
                        <span class="chip leise-chip">{T.leitstand.chipWartet(w)}</span>
                      {/if}
                    </span>
                  </label>
                  {#if pause && !ich}
                    <button class="x" aria-label={T.leitstand.pauseEndeVon(spielerName(z.spieler[id]))} title={T.leitstand.pauseEndeVon(spielerName(z.spieler[id]))} onclick={() => pauseBeenden([id], spielerName(z.spieler[id]))}>×</button>
                  {/if}
                </li>
              {/each}
            {:else}
              <li class="leer">{T.leitstand.keineSpieler}</li>
            {/each}
          </ul>
        </div>
        <nav class="schiene" aria-label={T.leitstand.schnellfilter}>
          <button class="alle" aria-pressed={!aktiverFilter} onclick={() => (filter = null)}>{T.leitstand.filterAlle}</button>
          {#each kategorien as k (k.schluessel)}
            <button class="farbe" style="background:{k.farbe}" aria-pressed={aktiverFilter === k.schluessel} title={T.leitstand.filterNur(k.titel)} aria-label={T.leitstand.filterNur(k.titel)} onclick={() => (filter = aktiverFilter === k.schluessel ? null : k.schluessel)}>
              <span>{k.kurz}</span><small>{k.anzahl}</small>
            </button>
          {/each}
        </nav>
      </aside>
    {:else}
      <button class="zweit einblenden nur-breit" onclick={() => ansichtSetzen({ liste: true })}>{T.leitstand.listeEinblenden}</button>
    {/if}

    <div class="mitte">
      <section class="tische-karte" aria-label={T.leitstand.tische}>
        <div class="reihe">
          <h2>{T.leitstand.tische}</h2>
          <span class="fett leise wachsen" data-testid="ls-tischzahlen">{T.leitstand.tischZahlen(zaehlung.frei, zaehlung.auf, zaehlung.lauf)}</span>
          <Hilfe text={T.leitstand.tischeHilfe} />
        </div>
        <ul class="kacheln" style="--spalten:{spalten}" data-testid="ls-tische">
          {#each tischListe as t (t.nr)}
            {@const s = t.spiel}
            {@const zst = t.gesperrt ? 'gesperrt' : !s ? 'frei' : s.gestartet ? 'lauf' : 'auf'}
            {@const eigen = tischKonkurrenzVon(z, t.nr)}
            {@const eigenK = eigen ? z.konkurrenzen[eigen]! : null}
            <li
              class="kachel {zst}"
              class:ziel={ziehen?.ziel === t.nr && zst !== 'lauf' && zst !== 'gesperrt'}
              data-ls-tisch={t.nr}
              data-testid="ls-tisch-{t.nr}"
              aria-label={T.leitstand.tischAria(t.nr, zst === 'frei' ? T.leitstand.zustandFrei : zst === 'auf' ? T.leitstand.zustandAufgerufen(minutenSeit(s?.aufgerufen)) : zst === 'lauf' ? T.leitstand.zustandLaeuft(minutenSeit(s?.gestartet)) : T.leitstand.zustandGesperrt, s ? paarText(s) : '', eigenK?.einst.name ?? null)}
            >
              <div class="band">
                <span class="nr">{t.nr}</span>
                {#if leitung}
                  <label class="kwahl" title={T.leitstand.konkurrenzAnTisch(t.nr, eigenK?.einst.name ?? null)}>
                    <span aria-hidden="true">{eigenK ? kuerzelVon(eigenK.einst) : T.leitstand.alle}</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
                    <select value={eigen ?? ''} onchange={(e) => tischKonkurrenzSetzen(t.nr, e.currentTarget.value)} aria-label={T.leitstand.konkurrenzAnTisch(t.nr, eigenK?.einst.name ?? null)} data-testid="ls-tisch-konkurrenz-{t.nr}">
                      <option value="">{T.leitstand.alleKonkurrenzen}</option>
                      {#each z.konkurrenzReihe as kid (kid)}<option value={kid}>{z.konkurrenzen[kid]!.einst.name}</option>{/each}
                    </select>
                  </label>
                {:else}
                  <span class="kkurz" title={T.leitstand.konkurrenzAnTisch(t.nr, eigenK?.einst.name ?? null)}>{eigenK ? kuerzelVon(eigenK.einst) : T.leitstand.alle}</span>
                {/if}
              </div>
              <div class="koerper">
                <div class="status">
                  {#if zst === 'frei'}<span aria-hidden="true">○</span>{:else if zst === 'auf'}<span aria-hidden="true">🔔</span>{:else if zst === 'lauf'}<span aria-hidden="true">▶</span>{:else}<span aria-hidden="true">🔒</span>{/if}
                  <span>{zst === 'frei' ? T.leitstand.frei : zst === 'auf' ? T.leitstand.aufruf : zst === 'lauf' ? T.leitstand.laeuft : T.leitstand.gesperrt}</span>
                  {#if s}<span class="zusatz">{ortKurz(s)} · {minutenSeit(s.gestartet ?? s.aufgerufen)}′</span>{/if}
                </div>
                {#if s}
                  {#each SEITEN as seite (seite)}
                    {@const x = seiteText(s, seite)}
                    <span class="seite" title={x.titel}><i style="background:{x.farbe}"></i><span class="nm">{x.name}</span>{#if mitVerein && x.verein}<small>{x.verein}</small>{/if}</span>
                  {/each}
                  {#if s.tisch2}<span class="klein-hinweis">{T.tische.mitTisch(s.tisch === t.nr ? s.tisch2 : s.tisch!)}</span>{/if}
                  {#if s.tisch === t.nr}
                    {#if !s.gestartet}
                      <div class="knoepfe">
                        <button class="start" aria-label={T.leitstand.startLabel(t.nr)} onclick={() => starten(s)} data-testid="ls-start-{t.nr}">{T.leitstand.start}</button>
                        <button class="zweit warn" aria-label={T.leitstand.zurueckLabel(t.nr)} title={T.leitstand.zurueckLabel(t.nr)} onclick={() => aufrufZurueck(s)} data-testid="ls-zurueck-{t.nr}">{T.leitstand.zurueck}</button>
                      </div>
                    {:else}
                      <button class="ende" aria-label={T.leitstand.endeLabel(t.nr)} onclick={() => spielende(s)} data-testid="ls-ende-{t.nr}">{T.leitstand.spielende}</button>
                    {/if}
                  {/if}
                {:else if zst === 'frei'}
                  <span class="frei-text">{T.leitstand.wartetAuf(eigenK?.einst.name ?? null)}</span>
                  <span class="klein-hinweis">{T.leitstand.hierherZiehen}</span>
                {:else if leitung}
                  <button class="zweit" onclick={() => freigeben(t.nr)}>{T.leitstand.freigeben}</button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>

      <section class="spiele-karte" aria-label={T.leitstand.offeneSpiele}>
        <div class="reihe zwischen">
          <div class="seg-reihe tabs" role="group" aria-label={T.leitstand.offeneSpiele}>
            <button class="seg" aria-pressed={ansicht.tab === 'offen'} onclick={() => ansichtSetzen({ tab: 'offen' })} data-testid="ls-tab-offen">{T.leitstand.offeneSpiele}</button>
            <button class="seg" aria-pressed={ansicht.tab === 'ergebnisse'} onclick={() => ansichtSetzen({ tab: 'ergebnisse' })} data-testid="ls-tab-ergebnisse">{T.leitstand.ergebnisseTab(fehlt.length)}</button>
          </div>
          <span class="reihe hinweis-zeile"><span class="leise">{ansicht.tab === 'offen' ? T.leitstand.offenHinweis : T.leitstand.ergebnisHinweis}</span><Hilfe text={T.leitstand.spieleHilfe} /></span>
        </div>

        {#if ansicht.tab === 'offen'}
          {#if !konkurrenzSpalten.length}
            <p class="leise">{T.leitstand.keineKonkurrenz}</p>
          {/if}
          <div class="spalten">
            {#each konkurrenzSpalten as sp (sp.k.id)}
              {@const optionen = tischOptionen(sp.k)}
              <div class="spalte" data-testid="ls-spalte-{sp.k.id}">
                <div class="spalte-kopf">
                  <h3>{sp.k.einst.name} <span class="leise">({kuerzelVon(sp.k.einst)})</span></h3>
                  <span class="leise fett">{T.leitstand.spaltenZahlen(sp.liste.length, sp.amTisch, sp.fertig)}</span>
                </div>
                <ul>
                  {#each sp.liste as a (a.spiel.id)}
                    {@const grund = grundVon(a)}
                    {@const gesperrt = gesperrtFuerAufruf(a)}
                    {@const xa = seiteText(a.spiel, 'a')}
                    {@const xb = seiteText(a.spiel, 'b')}
                    <li class="spiel" class:pause={grund?.art === 'pause'} class:belegt={grund?.art === 'tisch'} class:gezogen={ziehen?.spiel === a.spiel} data-testid="ls-spiel">
                      <div class="spiel-oben">
                        {#if !gesperrt}
                          <button
                            class="griff zweit"
                            aria-label={T.leitstand.griff(paarText(a.spiel))}
                            onpointerdown={(e) => griffRunter(e, a.spiel)}
                            onpointermove={griffBewegen}
                            onpointerup={griffHoch}
                            onpointercancel={() => (ziehen = null)}
                            data-testid="ls-griff">⠿</button
                          >
                        {/if}
                        <div class="spiel-text">
                          <span class="klein-titel">{rundeVon(sp.k, a.spiel)} · {T.leitstand.wartet(a.wartet)}</span>
                          <span class="seite"><i style="background:{xa.farbe}"></i><span class="nm">{name(z, a.spiel.a, sp.k)}</span>{#if xa.verein}<small>{xa.verein}</small>{/if}</span>
                          <span class="seite"><i style="background:{xb.farbe}"></i><span class="nm">{name(z, a.spiel.b, sp.k)}</span>{#if xb.verein}<small>{xb.verein}</small>{/if}</span>
                        </div>
                      </div>
                      {#if grund}<span class="grund {grund.art}">{grund.text}</span>{/if}
                      <select
                        value=""
                        disabled={gesperrt || !optionen.length}
                        aria-label={T.leitstand.tischWahl(paarText(a.spiel))}
                        onchange={(e) => { const v = Number(e.currentTarget.value); e.currentTarget.value = ''; if (v) void zuweisen(a.spiel, v); }}
                        data-testid="ls-auf-tisch"
                      >
                        <option value="">{gesperrt ? T.leitstand.nichtSpielbar : optionen.length ? T.leitstand.aufTisch : T.leitstand.keinTischFrei}</option>
                        {#each optionen as o (o.wert)}<option value={o.wert}>{o.text}</option>{/each}
                      </select>
                    </li>
                  {:else}
                    <li class="leer">{T.leitstand.keineOffenen}</li>
                  {/each}
                </ul>
              </div>
            {/each}
          </div>
        {:else}
          <ul class="ergebnisse" data-testid="ls-ergebnisse">
            {#each fehlt as s (s.konkurrenz + s.id)}
              <li class="erg offen" data-testid="ls-fehlt">
                <div class="wachsen">
                  <span class="klein-titel">{beendetKopf(s)}</span>
                  <strong>{paarText(s)}</strong>
                  <span class="chip fehlt">{T.leitstand.ergebnisFehlt}</span>
                </div>
                <button onclick={() => oeffnen(s)}>{T.leitstand.eintragen}</button>
              </li>
            {/each}
            {#each beendet.slice(0, MAX_BEENDETE) as s (s.konkurrenz + s.id)}
              <li class="erg">
                <div class="wachsen">
                  <span class="klein-titel">{beendetKopf(s)}</span>
                  <strong>{paarText(s)}</strong>
                  <span class="chip ok">{T.leitstand.eingetragen}</span>
                </div>
                <span class="erg-text">{s.ergebnis ? spielErgebnisText(z, s, s.ergebnis) : ''}</span>
                <button class="zweit ok" onclick={() => oeffnen(s)}>{T.leitstand.aendern}</button>
              </li>
            {/each}
            {#if !fehlt.length && !beendet.length}<li class="leer">{T.leitstand.keineBeendeten}</li>{/if}
          </ul>
          {#if beendet.length > MAX_BEENDETE}<p class="leise">{T.leitstand.mehrBeendete(beendet.length - MAX_BEENDETE)}</p>{/if}
        {/if}
      </section>
    </div>
  </div>
</section>

{#if ziehen}
  <div class="geist" style="left:{ziehen.x}px; top:{ziehen.y}px" aria-hidden="true">{paarText(ziehen.spiel)}</div>
{/if}

<style>
  /* Feste Farben (auch im dunklen Modus): Status muss auf jedem Bildschirm und bei Sonnenlicht eindeutig sein */
  .ls { --ls-text: #0f172a; --ls-leise: #334155; --ls-linie: #cbd5e1; color: var(--ls-text); background: #e2e8f0; border-radius: var(--radius); overflow: hidden; margin-bottom: var(--abstand); }
  .ls :global(.hilfe-knopf) { color: inherit; }
  .fett { font-weight: 700; }
  .leise { color: var(--ls-leise); font-size: 0.9rem; }
  .klein-titel { font-size: 0.78rem; font-weight: 800; color: #475569; letter-spacing: 0.02em; }
  .reihe { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .reihe.zwischen { justify-content: space-between; }
  .wachsen { flex: 1 1 auto; min-width: 0; }
  h2 { margin: 0; font-size: 1.05rem; display: flex; align-items: center; gap: 4px; }
  h3 { margin: 0; font-size: 1rem; }

  .kopf { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; padding: 10px 16px; background: #0f172a; color: #fff; }
  .titel { display: flex; flex-direction: column; flex: 1 1 14rem; min-width: 0; }
  .ueber { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; color: #cbd5e1; display: flex; align-items: center; }
  .name { font-size: 1.2rem; font-weight: 800; overflow-wrap: anywhere; }
  .auto { display: flex; align-items: center; gap: 2px; color: #cbd5e1; }
  .schalter { min-height: 44px; display: flex; align-items: center; gap: 10px; padding: 0 14px 0 8px; border-radius: 999px; border: 2px solid #cbd5e1; background: #334155; color: #fff; font-size: 0.9rem; }
  .schalter.an { background: #15803d; }
  .spur { width: 40px; height: 24px; border-radius: 999px; background: #fff; display: flex; align-items: center; padding: 0 3px; box-sizing: border-box; justify-content: flex-start; }
  .schalter.an .spur { justify-content: flex-end; }
  .knopf-rund { width: 18px; height: 18px; border-radius: 50%; background: #0f172a; }
  .marke-auto { font-size: 0.85rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: #15803d; }
  .uhr { font-size: 1.5rem; font-weight: 800; font-variant-numeric: tabular-nums; }

  .leiste { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 24px; padding: 8px 16px; background: #fff; border-bottom: 2px solid var(--ls-linie); }
  .gruppe { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .seg-reihe { display: inline-flex; flex-wrap: wrap; padding-left: 2px; }
  .seg-reihe.drei { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .seg-reihe.vier { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .seg { min-height: 44px; min-width: 44px; padding: 0 12px; margin-left: -2px; border: 2px solid #94a3b8; border-radius: 0; background: #fff; color: #0f172a; font-size: 0.88rem; font-weight: 700; }
  .seg:first-child { border-radius: 10px 0 0 10px; }
  .seg:last-child { border-radius: 0 10px 10px 0; }
  .seg:hover { background: #f1f5f9; }
  .seg[aria-pressed='true'] { background: #0f172a; color: #fff; border-color: #0f172a; position: relative; }
  .legende { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-left: auto; font-size: 0.8rem; font-weight: 700; }
  .legende span { display: flex; align-items: center; gap: 6px; }
  .lg { width: 18px; height: 18px; border-radius: 5px; box-sizing: border-box; display: inline-block; }
  .lg.frei { border: 4px solid #15803d; background: #f0fdf4; }
  .lg.auf { border: 4px solid #ca8a04; background: #facc15; }
  .lg.lauf { border: 4px solid #b91c1c; background: #fef2f2; }
  .lg.pause { border: 2px dashed #b91c1c; background: #fef2f2; }

  .meldungsband { display: flex; align-items: center; gap: 12px; padding: 4px 16px; background: #1e3a8a; color: #fff; font-weight: 600; }
  .meldungsband span { flex: 1; }
  .zu { width: 44px; height: 44px; min-height: 44px; padding: 0; background: transparent; color: #fff; font-size: 1.5rem; }

  .flaeche { display: flex; flex-wrap: wrap; gap: 14px; padding: 14px; align-items: flex-start; }
  .flaeche.rechts .liste, .flaeche.rechts .einblenden { order: 2; }
  .mitte { order: 1; flex: 999 1 36rem; min-width: 0; display: flex; flex-direction: column; gap: 14px; }

  /* Spielerliste */
  .liste { flex: 1 1 22rem; max-width: 26rem; min-width: 0; display: flex; background: #fff; border: 2px solid var(--ls-linie); border-radius: 14px; overflow: hidden; }
  .liste-inhalt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .schiene { order: 2; width: 76px; flex: none; background: #f1f5f9; border-left: 2px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; padding: 10px 8px; overflow-y: auto; max-height: 64rem; box-sizing: border-box; }
  .flaeche.rechts .schiene { order: 0; border-left: 0; border-right: 2px solid #e2e8f0; }
  .schiene button { min-height: 48px; min-width: 0; padding: 4px 2px; border-radius: 10px; font-size: 0.85rem; font-weight: 800; display: flex; flex-direction: column; line-height: 1.15; gap: 0; }
  .schiene .alle { border: 2px solid #0f172a; background: #fff; color: #0f172a; }
  .schiene .alle[aria-pressed='true'] { background: #0f172a; color: #fff; }
  .schiene .farbe { border: 0; color: #fff; outline: 3px solid transparent; outline-offset: 2px; overflow-wrap: anywhere; }
  .schiene .farbe[aria-pressed='true'] { outline-color: #0f172a; }
  .schiene small { font-size: 0.7rem; font-weight: 600; }
  .pause-kopf { padding: 12px; border-bottom: 2px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; background: #f8fafc; }
  .pause-kopf .reihe button { min-height: 44px; }
  .sortierung { padding: 12px 12px 6px; display: flex; flex-direction: column; gap: 8px; }
  .sortierung .seg { padding: 0 4px; }
  .suche { margin: 0; font-size: 0.82rem; color: #475569; display: flex; flex-direction: column; gap: 4px; }
  .suche input { min-height: 44px; padding: 8px 12px; background: #fff; color: #0f172a; border: 2px solid #94a3b8; }
  .spieler { list-style: none; margin: 0; padding: 0 0 12px; overflow-y: auto; max-height: 40rem; }
  .kopfzeile { position: sticky; top: 0; z-index: 1; padding: 10px 12px 6px; display: flex; align-items: center; gap: 8px; font-size: 0.82rem; font-weight: 800; background: #fff; }
  .kopfzeile i, .seite i { width: 12px; height: 12px; border-radius: 3px; flex: none; display: inline-block; }
  .sp { display: flex; align-items: center; gap: 4px; margin: 3px 8px; border-left: 6px solid; border-radius: 8px; background: #fff; }
  .sp.gewaehlt { background: #dbeafe; }
  .sp label { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; min-height: 48px; margin: 0; padding: 4px 0 4px 8px; font-weight: 400; cursor: pointer; }
  .sp input { width: 22px; height: 22px; min-height: 0; flex: none; accent-color: #0f172a; }
  .sp-text { display: flex; flex-direction: column; min-width: 0; gap: 2px; }
  .sp-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sp-meta { font-size: 0.76rem; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chip { align-self: flex-start; font-size: 0.76rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #334155; color: #fff; }
  .chip.lauf { background: #b91c1c; }
  .chip.auf { background: #facc15; color: #1c1917; }
  .chip.pause { background: #334155; }
  .chip.leise-chip { background: #e2e8f0; color: #334155; }
  .chip.fehlt { background: #c2410c; }
  .chip.ok { background: #475569; }
  .x { width: 44px; height: 44px; min-height: 44px; padding: 0; flex: none; background: transparent; color: #0f172a; font-size: 1.4rem; border-radius: 50%; }
  .x:hover { background: #e2e8f0; }
  .leer { padding: 12px; color: #475569; font-size: 0.9rem; list-style: none; }
  .einblenden { writing-mode: vertical-rl; min-height: 12rem; min-width: 48px; padding: 12px 0; background: #fff; }

  /* Tische */
  .tische-karte, .spiele-karte { background: #fff; border: 2px solid var(--ls-linie); border-radius: 14px; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .kacheln { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--spalten), minmax(0, 1fr)); gap: 10px; }
  .kachel { min-width: 0; border: 3px solid; border-radius: 12px; overflow: hidden; display: flex; outline: 4px solid transparent; outline-offset: 3px; }
  .kachel.ziel { outline: 4px dashed #1d4ed8; }
  .kachel.frei { border-color: #15803d; background: #f0fdf4; --band: #15803d; --band-text: #fff; --status: #166534; }
  .kachel.auf { border-color: #ca8a04; background: #fefce8; --band: #facc15; --band-text: #1c1917; --status: #713f12; }
  .kachel.lauf { border-color: #b91c1c; background: #fef2f2; --band: #b91c1c; --band-text: #fff; --status: #991b1b; }
  .kachel.gesperrt { border-color: #64748b; background: #f1f5f9; --band: #64748b; --band-text: #fff; --status: #334155; }
  .band { flex: none; width: 64px; box-sizing: border-box; background: var(--band); color: var(--band-text); display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 6px; padding: 6px 5px; }
  .nr { font-size: 2rem; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; padding-top: 2px; }
  .kwahl { position: relative; display: flex; align-items: center; justify-content: center; gap: 3px; width: 100%; min-height: 44px; margin: 0; border-radius: 8px; background: #fff; color: #0f172a; font-weight: 800; font-size: 0.82rem; cursor: pointer; overflow: hidden; }
  .kwahl:focus-within { outline: 3px solid #1d4ed8; outline-offset: 2px; }
  .kwahl select { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; padding: 0; opacity: 0; cursor: pointer; }
  .kkurz { min-height: 28px; display: flex; align-items: center; font-size: 0.8rem; font-weight: 800; padding: 0 6px; border-radius: 6px; border: 2px solid currentColor; }
  .koerper { flex: 1; min-width: 0; padding: 6px 8px 8px; display: flex; flex-direction: column; gap: 3px; }
  .status { display: flex; align-items: center; gap: 5px; min-height: 20px; font-size: 0.8rem; font-weight: 800; color: var(--status); }
  .zusatz { margin-left: auto; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .seite { display: flex; align-items: center; gap: 5px; min-width: 0; font-weight: 700; font-size: 0.9rem; line-height: 1.3; }
  .seite .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seite small { flex: none; font-size: 0.68rem; font-weight: 700; color: #475569; }
  .frei-text { font-size: 0.8rem; font-weight: 700; color: #166534; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .klein-hinweis { font-size: 0.75rem; color: #334155; }
  .knoepfe { display: flex; gap: 6px; margin-top: auto; padding-top: 3px; }
  .knoepfe button, .koerper > button { flex: 1; min-width: 0; min-height: 44px; padding: 0 6px; font-size: 0.88rem; }
  .koerper > button { margin-top: auto; }
  button.start { background: #b91c1c; border-color: #b91c1c; }
  button.start:hover { background: #991b1b; }
  button.ende { background: #15803d; border-color: #15803d; }
  button.ende:hover { background: #166534; }
  .kachel button.zweit { background: #fff; color: #0f172a; border: 2px solid #94a3b8; }

  /* Offene Spiele */
  .hinweis-zeile { gap: 2px; }
  .spalten { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
  .spalte { flex: 1 1 17rem; min-width: 0; border: 2px solid #e2e8f0; border-radius: 12px; background: #f8fafc; display: flex; flex-direction: column; }
  .spalte-kopf { padding: 10px 12px; border-bottom: 2px solid #e2e8f0; display: flex; flex-direction: column; gap: 2px; }
  .spalte ul { list-style: none; margin: 0; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
  .spiel { background: #fff; border: 2px solid var(--ls-linie); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .spiel.pause { background: #fef2f2; border: 2px dashed #b91c1c; }
  .spiel.belegt { background: #f1f5f9; }
  .spiel.gezogen { opacity: 0.5; }
  .spiel-oben { display: flex; align-items: flex-start; gap: 8px; }
  .spiel-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .griff { min-width: 44px; min-height: 44px; padding: 0; font-size: 1.3rem; touch-action: none; cursor: grab; flex: none; background: #fff; color: #475569; border: 2px solid #94a3b8; }
  .grund { align-self: flex-start; font-size: 0.76rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; color: #fff; background: #475569; }
  .grund.pause { background: #b91c1c; }
  .grund.zurueck { background: #92400e; }
  .grund.hinweis { background: #e2e8f0; color: #334155; }
  .spiel select { min-height: 44px; padding: 0 8px; border: 2px solid #94a3b8; background: #fff; color: #0f172a; font-size: 0.9rem; font-weight: 600; }

  /* Ergebnisse */
  .ergebnisse { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .erg { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 10px 12px; border: 2px solid #475569; border-radius: 12px; background: #fff; }
  .erg.offen { border-color: #c2410c; background: #fff7ed; }
  .erg .wachsen { display: flex; flex-direction: column; gap: 2px; flex: 1 1 16rem; }
  .erg-text { font-size: 1.2rem; font-weight: 800; font-variant-numeric: tabular-nums; }

  .geist { position: fixed; z-index: 40; transform: translate(-50%, -130%); pointer-events: none; padding: 8px 12px; border-radius: 10px; background: #1d4ed8; color: #fff; font-weight: 700; box-shadow: 0 6px 20px rgb(0 0 0 / 30%); max-width: 80vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* Tablet und Handy: Bereiche untereinander, Liste über die volle Breite, Kacheln 3 bzw. 2 Spalten */
  @media (max-width: 1099px) {
    .nur-breit { display: none; }
    .liste { max-width: none; flex-basis: 100%; order: 0 !important; }
    .schiene { max-height: 40rem; }
    .kacheln { grid-template-columns: repeat(min(var(--spalten), 3), minmax(0, 1fr)); }
  }
  @media (max-width: 699px) {
    .flaeche { padding: 8px; gap: 10px; }
    .leiste, .kopf { padding-left: 10px; padding-right: 10px; }
    .legende { margin-left: 0; }
    .kacheln { grid-template-columns: repeat(min(var(--spalten), 2), minmax(0, 1fr)); gap: 8px; }
    .band { width: 54px; }
    .nr { font-size: 1.6rem; }
    .liste { flex-direction: column; }
    .schiene { order: -1; width: auto; max-height: none; flex-direction: row; flex-wrap: wrap; border-left: 0; border-bottom: 2px solid #e2e8f0; }
    .flaeche.rechts .schiene { order: -1; border-right: 0; }
    .seg-reihe.tabs { display: grid; grid-template-columns: 1fr; width: 100%; padding-left: 0; }
    .seg-reihe.tabs .seg { margin: -2px 0 0; border-radius: 0; }
    .seg-reihe.tabs .seg:first-child { border-radius: 10px 10px 0 0; margin-top: 0; }
    .seg-reihe.tabs .seg:last-child { border-radius: 0 0 10px 10px; }
    .schiene button { min-width: 48px; flex: 0 0 auto; padding: 4px 8px; }
    .spalte { flex-basis: 100%; }
    .seg-reihe.vier .seg { font-size: 0.8rem; }
  }
</style>
