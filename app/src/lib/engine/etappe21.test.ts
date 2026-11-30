import { describe, expect, it } from 'vitest';
import { ART, type Autor } from '@shared/protokoll';
import { Baukasten, HELFER, LEITUNG, saetze } from './test/baukasten';
import { name, tische } from './abfragen';
import { appWertungen } from './appwertung';
import { berechnen, ersetzenPruefen, gruppenTabelleVon, spielerVon, teilnehmerVon } from './zustand';
import { rueckgaengigPruefen } from './verlauf';
import type { Spiel } from './modell';

/** 0.21: Spieler in laufender Konkurrenz ersetzen, Tischzahl im laufenden Turnier ändern */

const START = Date.UTC(2026, 10, 30, 9, 0, 0);
const MIN = 60_000;
const warnungen = (t: Baukasten) => t.z.warnungen.map((w) => w.text);
const spielVon = (t: Baukasten, k: string, a: string, b: string): Spiel =>
  Object.values(t.z.konkurrenzen[k]!.spiele).find((s) => [s.a, s.b].sort().join() === [a, b].sort().join())!;

function jgj(n: number, extra: string[] = []) {
  const t = new Baukasten(START);
  t.e(ART.turnierDaten, { tische: 4 }, LEITUNG, START);
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
  for (const s of [...ids, ...extra]) t.spieler(s, 1200);
  t.konkurrenz('k', { modus: 'jgj', name: 'Herren' }, ids);
  t.auslosen('k');
  t.starten('k', 'gruppen');
  return t;
}

describe('0.21 Spieler ersetzen (Einzel)', () => {
  it('Ersatz übernimmt den Startplatz mit bisherigen Ergebnissen; gespielte Spiele merken sich, wer gespielt hat', () => {
    const t = jgj(4, ['x']);
    const ab = spielVon(t, 'k', 'a', 'b');
    t.ergebnis('k', ab.id, saetze(5, 5, 5));
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    const k = t.z.konkurrenzen.k!;
    expect(warnungen(t)).toEqual([]);
    expect(k.meldungen).toContain('x');
    expect(k.meldungen).not.toContain('a');
    expect(k.gruppen[0]!.mitglieder).toContain('x');
    expect(teilnehmerVon(k, 'x')).toBe('x');
    expect(teilnehmerVon(k, 'a')).toBeNull();
    // Spiel-ID bleibt, die Seite heißt jetzt x; das gespielte Spiel weiß, dass a gespielt hat
    const s = k.spiele[ab.id]!;
    expect([s.a, s.b]).toContain('x');
    expect(s.vorher?.[s.a === 'x' ? 'a' : 'b']).toEqual(['a']);
    // Offene Spiele spielt x
    const xc = spielVon(t, 'k', 'x', 'c');
    expect(xc.vorher ?? null).toBeNull();
    expect(name(t.z, xc.a, k)).toMatch(/^[XC] Test$/);
    // Tabelle: x mit dem Sieg aus dem Spiel von a
    const tab = gruppenTabelleVon(k, 0);
    expect(tab.zeilen.find((r) => r.id === 'x')!.siege).toBe(1);
    expect(tab.zeilen.some((r) => r.id === 'a')).toBe(false);
    expect(k.ersetzungen).toEqual([{ alt: 'a', neu: 'x', teilnehmer: 'x', zeit: expect.any(String) }]);
  });

  it('Ergebnis mit den neuen Namen eintragen; Spieler x darf eigene Spiele eintragen, a nicht mehr', () => {
    const t = jgj(3, ['x']);
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    const s = spielVon(t, 'k', 'x', 'b');
    const altA: Autor = { rolle: 'spieler', name: 'A', spieler: 'a' };
    const neuX: Autor = { rolle: 'spieler', name: 'X', spieler: 'x' };
    t.e(ART.spielErgebnis, { konkurrenz: 'k', spiel: s.id, a: s.a, b: s.b, ergebnis: saetze(3, 3, 3) }, altA);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.ergebnis).toBeNull();
    t.e(ART.spielErgebnis, { konkurrenz: 'k', spiel: s.id, a: s.a, b: s.b, ergebnis: saetze(3, 3, 3) }, neuX);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.ergebnis).not.toBeNull();
  });

  it('Prüfungen: nur Leitung, nicht am Tisch, nicht vor dem Start, nicht doppelt, keine Mannschaft', () => {
    const t = jgj(4, ['x', 'y']);
    const k = () => t.z.konkurrenzen.k!;
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' }, HELFER);
    expect(warnungen(t).at(-1)).toMatch(/Nur die Turnierleitung/);
    expect(ersetzenPruefen(t.z, k(), { alt: 'a', neu: 'b' })).toMatch(/schon gemeldet/);
    expect(ersetzenPruefen(t.z, k(), { alt: 'x', neu: 'y' })).toMatch(/nicht \(mehr\) mit/);
    expect(ersetzenPruefen(t.z, k(), { alt: 'a', neu: 'a' })).toMatch(/nicht gefunden/);
    expect(ersetzenPruefen(t.z, k(), { alt: 'a', neu: 'zz' })).toMatch(/nicht gefunden/);
    // am Tisch
    const ab = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ab.id, tisch: 1 }, LEITUNG, START + 5 * MIN);
    expect(ersetzenPruefen(t.z, k(), { alt: 'a', neu: 'x' })).toMatch(/an einem Tisch/);
    // Spielende ohne Ergebnis
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: ab.id }, LEITUNG, START + 6 * MIN);
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: ab.id }, LEITUNG, START + 20 * MIN);
    expect(ersetzenPruefen(t.z, k(), { alt: 'a', neu: 'x' })).toMatch(/Ergebnis des beendeten Spiels/);
    t.ergebnis('k', ab.id, saetze(1, 1, 1));
    expect(typeof ersetzenPruefen(t.z, k(), { alt: 'a', neu: 'x' })).toBe('object');
    // vor dem Start
    const v = new Baukasten(START);
    for (const s of ['a', 'b', 'x']) v.spieler(s);
    v.konkurrenz('k', { modus: 'jgj' }, ['a', 'b']);
    expect(ersetzenPruefen(v.z, v.z.konkurrenzen.k!, { alt: 'a', neu: 'x' })).toMatch(/Vor dem Start/);
    // Mannschaft
    const m = new Baukasten(START);
    for (const s of ['a', 'b']) m.spieler(s);
    m.e(ART.konkurrenzAngelegt, { id: 'm', einst: { name: 'M', art: 'mannschaft', modus: 'jgj', mannschaft: { system: 'corbillon2' } } });
    expect(ersetzenPruefen(m.z, m.z.konkurrenzen.m!, { alt: 'a', neu: 'b' })).toMatch(/Mannschaft bearbeiten/);
  });

  it('Zurückgezogene lassen sich nicht ersetzen; ersetzter Spieler kann später zurückkehren', () => {
    const t = jgj(4, ['x']);
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'x', neu: 'a' });
    expect(warnungen(t)).toEqual([]);
    expect(t.z.konkurrenzen.k!.meldungen).toContain('a');
    expect(t.z.konkurrenzen.k!.ersetzungen).toHaveLength(2);
    t.e(ART.teilnehmerAbgemeldet, { konkurrenz: 'k', id: 'b' });
    expect(ersetzenPruefen(t.z, t.z.konkurrenzen.k!, { alt: 'b', neu: 'x' })).toMatch(/zurückgezogen/);
  });

  it('Rückgängig ist möglich, solange kein Ergebnis daran hängt', () => {
    const t = jgj(3, ['x']);
    const id = t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    expect(rueckgaengigPruefen(t.liste, [id], true, LEITUNG).ok).toBe(true);
    const s = spielVon(t, 'k', 'x', 'b');
    t.ergebnis('k', s.id, saetze(1, 1, 1));
    expect(rueckgaengigPruefen(t.liste, [id], true, LEITUNG).ok).toBe(false);
  });

  it('Gruppen + K.-o.: Nachmelden nach Ersetzung legt keine doppelten Spiele an; Ersetzung im K.-o.-Baum', () => {
    const t = new Baukasten(START);
    for (const s of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'x', 'n']) t.spieler(s, 1000);
    t.konkurrenz('k', { modus: 'gruppen_ko', gruppenGroesse: 4, aufsteiger: 2 }, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    const k0 = t.z.konkurrenzen.k!;
    const g = k0.gruppen.findIndex((x) => x.mitglieder.includes('a'));
    const vorher = Object.keys(k0.spiele).length;
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    t.e(ART.teilnehmerGemeldet, { konkurrenz: 'k', id: 'n', gruppe: g });
    const k = t.z.konkurrenzen.k!;
    expect(warnungen(t)).toEqual([]);
    // n spielt gegen alle 4 der Gruppe (auch gegen x), es entstehen genau 4 neue Spiele
    expect(Object.keys(k.spiele).length).toBe(vorher + 4);
    const xs = Object.values(k.spiele).filter((s) => s.a === 'x' || s.b === 'x');
    expect(xs).toHaveLength(4);
    expect(new Set(Object.values(k.spiele).map((s) => [s.a, s.b].sort().join('|'))).size).toBe(Object.keys(k.spiele).length);
  });

  it('App-Wertung zählt das Spiel für den, der es gespielt hat', () => {
    const t = new Baukasten(START);
    for (const s of ['a', 'b', 'x']) t.e(ART.spielerAngelegt, { id: s, vorname: s, nachname: 'T', verein: '', ttr: 1000, ttrGeschaetzt: true });
    t.e(ART.turnierDaten, { angaben: ['ttr'] });
    t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    const s = Object.values(t.z.konkurrenzen.k!.spiele)[0]!;
    t.ergebnis('k', s.id, s.a === 'a' ? saetze(1, 1, 1) : saetze(-1, -1, -1));
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    const w = appWertungen(t.z);
    expect(w.a!.aktuell).toBeGreaterThan(1000);
    expect(w.a!.spiele).toBe(1);
    expect(w.x!.spiele).toBe(0);
  });
});

describe('0.21 Spieler ersetzen: Befunde der Sicherheitsprüfung', () => {
  const sp = (id: string): Autor => ({ rolle: 'spieler', name: id, spieler: id });
  it('nicht bestätigte Spieler-Ergebnisse sperren die Ersetzung; alte Spiele ändert der Ersatz nicht', () => {
    const t = jgj(4, ['x']);
    const ab = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielErgebnis, { konkurrenz: 'k', spiel: ab.id, a: ab.a, b: ab.b, ergebnis: ab.a === 'a' ? saetze(1, 1, 1) : saetze(-1, -1, -1) }, sp('a'));
    expect(ersetzenPruefen(t.z, t.z.konkurrenzen.k!, { alt: 'a', neu: 'x' })).toMatch(/nicht bestätigten/);
    const eintrag = t.z.konkurrenzen.k!.spiele[ab.id]!.eintrag!.ereignis;
    t.e(ART.spielBestaetigt, { konkurrenz: 'k', spiel: ab.id, ereignis: eintrag }, sp('b'));
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    const s = t.z.konkurrenzen.k!.spiele[ab.id]!;
    const gewinner = s.gewinner;
    // X versucht, das Spiel von A umzudrehen
    t.e(ART.spielErgebnis, { konkurrenz: 'k', spiel: s.id, a: s.a, b: s.b, ergebnis: s.a === 'x' ? saetze(-1, -1, -1) : saetze(1, 1, 1) }, sp('x'));
    expect(warnungen(t).at(-1)).toMatch(/anderer Spieler gespielt/);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.gewinner).toBe(gewinner);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.stand).toBe('bestaetigt');
  });

  it('Begleitpersonen prüft nur die Oberfläche (alle Sichten rechnen gleich)', () => {
    const t = jgj(3);
    t.e(ART.spielerAngelegt, { id: 'x', vorname: 'X', nachname: 'T', verein: '', begleitung: true });
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    expect(t.z.konkurrenzen.k!.meldungen).toContain('x');
  });

  it('wer schon für einen Startplatz gespielt hat, übernimmt keinen zweiten', () => {
    const t = jgj(4, ['x']);
    t.ergebnis('k', spielVon(t, 'k', 'a', 'c').id, saetze(1, 1, 1));
    t.e(ART.spielerErsetzt, { konkurrenz: 'k', alt: 'a', neu: 'x' });
    expect(ersetzenPruefen(t.z, t.z.konkurrenzen.k!, { alt: 'b', neu: 'a' })).toMatch(/schon für einen Startplatz/);
    // zurück auf den eigenen Startplatz geht
    expect(typeof ersetzenPruefen(t.z, t.z.konkurrenzen.k!, { alt: 'x', neu: 'a' })).toBe('object');
  });

  it('weniger Tische: kein Aufruf an wegfallende Tische, leere wegfallende Tische verschwinden', () => {
    const t = jgj(6);
    const ab = spielVon(t, 'k', 'a', 'b');
    const cd = spielVon(t, 'k', 'c', 'd');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ab.id, tisch: 3 }, LEITUNG, START + 5 * MIN);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: cd.id, tisch: 4 }, LEITUNG, START + 5 * MIN);
    t.e(ART.turnierDaten, { tische: 2 });
    t.ergebnis('k', ab.id, saetze(1, 1, 1));
    expect(tische(t.z).map((x) => x.nr)).toEqual([1, 2, 4]);
    const ef = spielVon(t, 'k', 'e', 'f');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ef.id, tisch: 3 }, HELFER, START + 6 * MIN);
    expect(warnungen(t).at(-1)).toMatch(/gibt es nicht/);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ef.id, tisch: 199 }, HELFER, START + 6 * MIN);
    expect(tische(t.z)).toHaveLength(3);
  });
});

describe('0.21 Spieler ersetzen (Doppel)', () => {
  it('Partner im Paar austauschen; Paar-ID bleibt, gespielte Spiele merken das alte Paar', () => {
    const t = new Baukasten(START);
    for (const s of ['a', 'b', 'c', 'd', 'e', 'f', 'x']) t.spieler(s);
    t.e(ART.konkurrenzAngelegt, { id: 'd', einst: { name: 'Doppel', art: 'doppel', modus: 'jgj', gruppenGroesse: 4, aufsteiger: 1, bestOf: 3, setzung: 'keine', wertung: 'dttb', rueckzug: 'wo', platz3: false, nurSatzstand: false, vereinsTrennung: false, spielerZulassung: null } });
    t.e(ART.paarGemeldet, { konkurrenz: 'd', id: 'p-aaaa', spieler: ['a', 'b'] });
    t.e(ART.paarGemeldet, { konkurrenz: 'd', id: 'p-cccc', spieler: ['c', 'd'] });
    t.e(ART.paarGemeldet, { konkurrenz: 'd', id: 'p-eeee', spieler: ['e', 'f'] });
    t.auslosen('d');
    t.starten('d', 'gruppen');
    const s = spielVon(t, 'd', 'p-aaaa', 'p-cccc');
    t.ergebnis('d', s.id, saetze(2, 2));
    t.e(ART.spielerErsetzt, { konkurrenz: 'd', alt: 'b', neu: 'x' });
    const k = t.z.konkurrenzen.d!;
    expect(warnungen(t)).toEqual([]);
    expect(spielerVon(k, 'p-aaaa')).toEqual(['a', 'x']);
    expect(teilnehmerVon(k, 'x')).toBe('p-aaaa');
    expect(teilnehmerVon(k, 'b')).toBeNull();
    const nach = k.spiele[s.id]!;
    expect(nach.vorher?.[nach.a === 'p-aaaa' ? 'a' : 'b']).toEqual(['a', 'b']);
    expect(k.ersetzungen?.[0]).toMatchObject({ alt: 'b', neu: 'x', teilnehmer: 'p-aaaa' });
  });
});

describe('0.21 Tischzahl im laufenden Turnier', () => {
  it('mehr Tische sofort; weniger: Tisch mit Spiel bleibt, bis es beendet ist', () => {
    const t = jgj(6);
    const ab = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ab.id, tisch: 4 }, LEITUNG, START + 5 * MIN);
    t.e(ART.turnierDaten, { tische: 6 });
    expect(tische(t.z)).toHaveLength(6);
    t.e(ART.turnierDaten, { tische: 2 });
    let l = tische(t.z);
    expect(l.map((x) => x.nr)).toEqual([1, 2, 4]);
    expect(l[2]).toMatchObject({ nr: 4, entfaellt: true });
    t.ergebnis('k', ab.id, saetze(1, 1, 1));
    l = tische(t.z);
    expect(l.map((x) => x.nr)).toEqual([1, 2]);
    expect(berechnen(t.liste).tische).toBe(2);
  });
});
