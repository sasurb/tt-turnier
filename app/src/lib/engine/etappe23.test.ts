import { afterEach, describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten, HELFER, LEITUNG } from './test/baukasten';
import { tischAnordnung, tische, tischeNachPlan } from './abfragen';
import { tischplanLesen } from './zustand';
import { kassenListeAlphabetisch, spaltenweise } from './kasse';
import { aktiveSkala, einstufen, hobbyStufe, istStandardSkala, skalaPruefen, skalaSetzen, standardSkala, vereinsKlasse, vorlageErkennen, vorlageGrenzen } from './stufen';

/** 0.23: Hallenplan, Kasse alphabetisch/spaltenweise, anpassbare Wertungsskala */

describe('0.23 Hallenplan (turnier.daten.tischplan)', () => {
  it('liest nur gültige Pläne: Spalten 1–20, Felder Nummer oder Lücke, keine Doppelten; Lücken am Ende entfallen', () => {
    expect(tischplanLesen(null)).toBeNull();
    expect(tischplanLesen({ spalten: 3, felder: [1, null, 2, null, null] })).toEqual({ spalten: 3, felder: [1, null, 2] });
    expect(tischplanLesen({ spalten: 0, felder: [1] })).toBeUndefined();
    expect(tischplanLesen({ spalten: 21, felder: [1] })).toBeUndefined();
    expect(tischplanLesen({ spalten: 2, felder: [1, 1] })).toBeUndefined();
    expect(tischplanLesen({ spalten: 2, felder: [1, 201] })).toBeUndefined();
    expect(tischplanLesen({ spalten: 2, felder: [1, '2'] })).toBeUndefined();
    expect(tischplanLesen({ spalten: 2, felder: Array.from({ length: 401 }, () => null) })).toBeUndefined();
    expect(tischplanLesen('x')).toBeUndefined();
  });

  it('nur die Leitung setzt den Plan; ungültige Pläne ändern nichts, null entfernt ihn', () => {
    const t = new Baukasten();
    t.e(ART.turnierDaten, { tische: 6 }, LEITUNG);
    t.e(ART.turnierDaten, { tischplan: { spalten: 3, felder: [3, 2, 1, null, 4, 5] } }, HELFER);
    expect(t.z.tischplan).toBeNull();
    t.e(ART.turnierDaten, { tischplan: { spalten: 3, felder: [3, 2, 1, null, 4, 5] } }, LEITUNG);
    expect(t.z.tischplan).toEqual({ spalten: 3, felder: [3, 2, 1, null, 4, 5] });
    t.e(ART.turnierDaten, { tischplan: { spalten: 3, felder: [3, 3] } }, LEITUNG);
    expect(t.z.tischplan).toEqual({ spalten: 3, felder: [3, 2, 1, null, 4, 5] });
    t.e(ART.turnierDaten, { tischplan: null }, LEITUNG);
    expect(t.z.tischplan).toBeNull();
  });

  it('Anordnung: Lücken bleiben, fehlende Tische hinten, Nummern über der Tischzahl werden Lücken', () => {
    const t = new Baukasten();
    t.e(ART.turnierDaten, { tische: 6 }, LEITUNG);
    t.e(ART.turnierDaten, { tischplan: { spalten: 3, felder: [3, 2, 1, null, 9, 5] } }, LEITUNG);
    const a = tischAnordnung(t.z.tischplan, tische(t.z), 2);
    expect(a.spalten).toBe(3);
    expect(a.zellen.map((x) => x?.nr ?? null)).toEqual([3, 2, 1, null, null, 5, 4, 6]);
    expect(tischeNachPlan(t.z).map((x) => x.nr)).toEqual([3, 2, 1, 5, 4, 6]);
    // ohne Plan der Reihe nach mit der gewünschten Spaltenzahl
    const ohne = tischAnordnung(null, tische(t.z), 2);
    expect(ohne).toEqual({ spalten: 2, zellen: tische(t.z) });
  });
});

describe('0.23 Kasse alphabetisch und spaltenweise', () => {
  it('sortiert nach Nachname, Vorname; zeigt „Nachname, Vorname“', () => {
    const t = new Baukasten();
    t.e(ART.spielerAngelegt, { id: 'a', vorname: 'Zoe', nachname: 'Albers', verein: '' });
    t.e(ART.spielerAngelegt, { id: 'b', vorname: 'Anna', nachname: 'Zander', verein: '' });
    t.e(ART.spielerAngelegt, { id: 'c', vorname: 'Max', nachname: 'Müller', verein: '' });
    t.e(ART.spielerAngelegt, { id: 'd', vorname: 'Ben', nachname: 'Müller', verein: '' });
    expect(kassenListeAlphabetisch(t.z).map((x) => x.sortName)).toEqual(['Albers, Zoe', 'Müller, Ben', 'Müller, Max', 'Zander, Anna']);
  });

  it('verteilt von oben nach unten, dann nach rechts', () => {
    expect(spaltenweise([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    expect(spaltenweise([1, 2, 3], 5)).toEqual([[1], [2], [3]]);
    expect(spaltenweise([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]);
    expect(spaltenweise([], 3)).toEqual([[]]);
  });
});

describe('0.23 anpassbare Wertungsskala', () => {
  afterEach(() => skalaSetzen(null));

  const eigene = () => {
    const s = standardSkala();
    s[0] = { id: 'H1', name: 'Anfänger', bis: 1000, start: 950 };
    s[1] = { id: 'H2', name: 'Fortgeschritten', bis: 1150, start: 1080 };
    s[4] = { id: 'E', name: 'Kreisliga', bis: 1300 };
    return s;
  };

  it('prüft Reihenfolge, Grenzen und Startwerte wie die Server', () => {
    expect(skalaPruefen(standardSkala()).ok).toBe(true);
    expect(skalaPruefen(eigene()).ok).toBe(true);
    const fehler = (f: (s: ReturnType<typeof standardSkala>) => void) => {
      const s = standardSkala();
      f(s);
      return skalaPruefen(s).ok;
    };
    expect(fehler((s) => (s[1]!.bis = 900))).toBe(false); // H2 unter H1
    expect(fehler((s) => (s[1]!.start = 950))).toBe(false); // Start nicht über H1
    expect(fehler((s) => (s[0]!.start = 1000))).toBe(false); // Start über der Obergrenze
    expect(fehler((s) => (s[5]!.bis = 1200))).toBe(false); // D unter E
    expect(fehler((s) => (s[8]!.bis = 2000))).toBe(false); // A ohne Obergrenze
    expect(fehler((s) => (s[0]!.name = ' '))).toBe(false);
    expect(fehler((s) => (s[0]!.bis = 799))).toBe(false);
    expect(fehler((s) => s.reverse())).toBe(false);
    expect(skalaPruefen(standardSkala().slice(0, 8)).ok).toBe(false);
    // Länge in Zeichen wie die Server (30 Emojis = 60 UTF-16-Einheiten, aber 30 Zeichen)
    expect(fehler((s) => (s[0]!.name = '🏓'.repeat(30)))).toBe(true);
    expect(fehler((s) => (s[0]!.name = '🏓'.repeat(41)))).toBe(false);
    expect(istStandardSkala(standardSkala())).toBe(true);
    expect(istStandardSkala(eigene())).toBe(false);
  });

  it('gilt für Einstufung, Stufen, Klassen und Vorlagen; null stellt den Standard wieder her', () => {
    expect(einstufen([0, 0, 0, 0]).wert).toBe(900);
    expect(skalaSetzen(eigene())).toBe(true);
    expect(einstufen([0, 0, 0, 0])).toMatchObject({ wert: 950, stufe: { id: 'H1', name: 'Anfänger' } });
    expect(hobbyStufe(1000)?.id).toBe('H1');
    expect(hobbyStufe(1001)?.id).toBe('H2');
    expect(vereinsKlasse(1300).name).toBe('Kreisliga');
    expect(vorlageGrenzen('hobby').grenzen).toEqual([1001, 1151, 1251, 1451]);
    expect(vorlageGrenzen('gemischt').namen.slice(0, 3)).toEqual(['Anfänger', 'Fortgeschritten', 'H3 / Kreisliga']);
    expect(vorlageErkennen([1001, 1151, 1251, 1451])?.vorlage).toBe('hobby');
    expect(aktiveSkala()[0]!.name).toBe('Anfänger');
    // ungültige Skala → Standard
    expect(skalaSetzen([{ id: 'H1' }] as never)).toBe(false);
    expect(einstufen([0, 0, 0, 0]).wert).toBe(900);
    skalaSetzen(eigene());
    skalaSetzen(null);
    expect(vorlageGrenzen('hobby').grenzen).toEqual([951, 1101, 1251, 1451]);
  });
});
