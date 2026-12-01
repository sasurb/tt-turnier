import { describe, expect, it } from 'vitest';
import { baumModell, baumVorlage } from './baumansicht';
import { Baukasten, saetze } from './test/baukasten';

/**
 * Paket 0.28: Turnierbaum wie auf dem Papier – Setzplätze 1…P, Spalten je Runde, Sieger-Zeile, Vorlage vor der Auslosung.
 */
describe('Paket 0.28: Turnierbaum-Ansicht', () => {
  function ko(n: number, einst: Record<string, unknown> = {}) {
    const t = new Baukasten();
    const ids = Array.from({ length: n }, (_, i) => `s${i + 1}`);
    ids.forEach((id, i) => t.spieler(id, 2000 - i * 10));
    t.konkurrenz('k', { name: 'Herren A', modus: 'ko', ...einst }, ids);
    t.auslosen('k');
    t.starten('k', 'ko');
    return t;
  }

  it('Acht Spieler: drei Runden, Plätze 1–8 nummeriert, 1 und 8 gesetzt', () => {
    const t = ko(8);
    const m = baumModell(t.z, t.z.konkurrenzen['k']!)!;
    expect(m.plaetze).toBe(8);
    expect(m.runden.map((r) => [r.name, r.spiele.length])).toEqual([['Viertelfinale', 4], ['Halbfinale', 2], ['Endspiel', 1]]);
    const erste = m.runden[0]!.spiele.flatMap((s) => [s.a, s.b]);
    expect(erste.map((x) => x.nr)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(erste.filter((x) => x.gesetzt).map((x) => x.nr)).toEqual([1, 8]);
    // spätere Runden haben keine Nummern
    expect(m.runden[1]!.spiele.every((s) => s.a.nr === null && s.b.nr === null)).toBe(true);
    expect(m.sieger).toBe('');
    expect(m.vorlage).toBe(false);
  });

  it('Ohne Setzung ist niemand rot markiert', () => {
    const t = ko(8, { setzung: 'keine' });
    const m = baumModell(t.z, t.z.konkurrenzen['k']!)!;
    expect(m.runden[0]!.spiele.flatMap((s) => [s.a, s.b]).some((x) => x.gesetzt)).toBe(false);
  });

  it('Ergebnisse: Sieger rückt nach, Satzstand und Sieger-Zeile füllen sich', () => {
    const t = ko(4);
    const k = () => t.z.konkurrenzen['k']!;
    const s1 = k().spiele['ko-1-0']!;
    t.ergebnis('k', 'ko-1-0', saetze(5, 5, 5));
    let m = baumModell(t.z, k())!;
    const sp = m.runden[0]!.spiele[0]!;
    expect(sp.a.satz).toBe('3');
    expect(sp.b.satz).toBe('0');
    expect(sp.a.sieger).toBe(true);
    expect(m.runden[1]!.spiele[0]!.a.text).toContain(s1.a ? t.z.spieler[s1.a]!.vorname : '?');
    t.ergebnis('k', 'ko-1-1', saetze(5, 5, 5));
    t.ergebnis('k', 'ko-2-0', saetze(5, 5, 5));
    m = baumModell(t.z, k())!;
    expect(m.sieger).not.toBe('');
    expect(m.runden[1]!.spiele[0]!.a.sieger).toBe(true);
  });

  it('Freilose: sechs Spieler im Achterbaum zeigen „frei“, ohne Namen', () => {
    const t = ko(6);
    const m = baumModell(t.z, t.z.konkurrenzen['k']!)!;
    expect(m.plaetze).toBe(8);
    const seiten = m.runden[0]!.spiele.flatMap((s) => [s.a, s.b]);
    expect(seiten.filter((x) => x.frei)).toHaveLength(2);
    expect(seiten.filter((x) => x.frei).every((x) => x.text === '')).toBe(true);
  });

  it('Spiel um Platz 3 erscheint getrennt vom Baum', () => {
    const t = ko(4, { platz3: true });
    const m = baumModell(t.z, t.z.konkurrenzen['k']!)!;
    expect(m.platz3).not.toBeNull();
    expect(m.runden.flatMap((r) => r.spiele)).toHaveLength(3);
  });

  it('Ohne K.-o.-Teil gibt es keinen Baum', () => {
    const t = new Baukasten();
    ['a', 'b', 'c'].forEach((s) => t.spieler(s));
    t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b', 'c']);
    expect(baumModell(t.z, t.z.konkurrenzen['k']!)).toBeNull();
  });

  it('Vorlage: leere Plätze, Rundennamen, Belegung wird übernommen', () => {
    const v = baumVorlage(8, ['Anna', 'Bernd'])!;
    expect(v.vorlage).toBe(true);
    expect(v.runden.map((r) => r.name)).toEqual(['Viertelfinale', 'Halbfinale', 'Endspiel']);
    expect(v.runden[0]!.spiele[0]!.a).toMatchObject({ nr: 1, text: 'Anna', gesetzt: true });
    expect(v.runden[0]!.spiele[0]!.b).toMatchObject({ nr: 2, text: 'Bernd', gesetzt: false });
    expect(v.runden[0]!.spiele[3]!.b).toMatchObject({ nr: 8, text: '', gesetzt: true });
    expect(baumVorlage(6)).toBeNull();
    expect(baumVorlage(1)).toBeNull();
    expect(baumVorlage(2)!.runden).toHaveLength(1);
  });
});
