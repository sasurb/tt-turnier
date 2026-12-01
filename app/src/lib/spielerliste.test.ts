import { describe, expect, it } from 'vitest';
import { kurzNameNach, kurzNamenVon, mindestpauseWahl, seitenWartezeit, wartezeitBei } from './spielerliste';

const p = (vorname: string, nachname: string) => ({ vorname, nachname });

describe('Leitstand-Namen nach Namensform (0.27)', () => {
  it('Vorname gewählt: Vorname und Anfangsbuchstabe des Nachnamens', () => {
    expect(kurzNameNach(p('Jörg', 'Hansen'), true)).toBe('Jörg H.');
  });
  it('Nachname gewählt: Nachname und Anfangsbuchstabe des Vornamens', () => {
    expect(kurzNameNach(p('Jörg', 'Hansen'), false)).toBe('Hansen J.');
    expect(kurzNameNach(p('ömer', 'özdemir'), false)).toBe('özdemir Ö.');
  });
  it('nur ein Name eingetragen: immer der volle Name', () => {
    expect(kurzNameNach(p('Ruth', ''), true)).toBe('Ruth');
    expect(kurzNameNach(p('Ruth', ''), false)).toBe('Ruth');
    expect(kurzNameNach(p('', 'Hansen'), true)).toBe('Hansen');
    expect(kurzNameNach(p('  ', '  '), true)).toBe('?');
    expect(kurzNameNach(undefined, true)).toBe('?');
  });
  it('gleiche Kurzform bei zwei Spielern: beide mit vollem Namen', () => {
    const sp = { a: p('Jan', 'Hansen'), b: p('Jörg', 'Hansen'), c: p('Ruth', ''), d: p('Dirk', 'Meyer') };
    const n = kurzNamenVon(sp, false);
    expect(n.get('a')).toBe('Hansen Jan');
    expect(n.get('b')).toBe('Hansen Jörg');
    expect(n.get('c')).toBe('Ruth');
    expect(n.get('d')).toBe('Meyer D.');
    const v = kurzNamenVon(sp, true);
    expect(v.get('a')).toBe('Jan H.');
    expect(v.get('b')).toBe('Jörg H.');
  });
});

describe('Wartezeit je Seite (0.27)', () => {
  const warten = new Map([['a1', 5], ['a2', 40], ['b1', 12]]);
  it('Seite wartet so lange wie ihr am längsten wartender Spieler; ohne Spiel = unendlich', () => {
    expect(seitenWartezeit(['a1', 'a2'], warten)).toBe(40);
    expect(seitenWartezeit(['b1'], warten)).toBe(12);
    expect(seitenWartezeit(['neu'], warten)).toBe(Infinity);
    expect(seitenWartezeit([], warten)).toBe(-1);
  });
  it('Zeit steht nur bei der Seite, die länger wartet', () => {
    expect(wartezeitBei(40, 12)).toEqual({ a: true, b: false });
    expect(wartezeitBei(3, 12)).toEqual({ a: false, b: true });
    expect(wartezeitBei(7, 7)).toEqual({ a: true, b: true });
    expect(wartezeitBei(Infinity, 12)).toEqual({ a: true, b: false });
    expect(wartezeitBei(Infinity, Infinity)).toEqual({ a: false, b: false });
    expect(wartezeitBei(-1, 12)).toEqual({ a: false, b: true });
  });
});

describe('Mindestpause-Auswahl (0.27)', () => {
  it('Standardwerte, abweichender Wert wird einsortiert', () => {
    expect(mindestpauseWahl(5)).toEqual([0, 2, 3, 5, 8, 10, 15]);
    expect(mindestpauseWahl(7)).toEqual([0, 2, 3, 5, 7, 8, 10, 15]);
  });
});
