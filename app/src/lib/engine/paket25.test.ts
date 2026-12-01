import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten } from './test/baukasten';
import { kassenSumme, kassenZeile, postenVon, startgeldAngegeben, startgeldKassiert } from './kasse';

/**
 * Paket 0.25: „Startgeld kassieren“ je Turnier. Ohne Haken (oder ohne Startgeld an den Konkurrenzen) ist ein Startgeld nur
 * ein Hinweis – niemand schuldet etwas, es bleibt der Check-in.
 */
describe('Paket 0.25: Startgeld kassieren oder nur Hinweis', () => {
  function turnier(startgeld: number | null) {
    const t = new Baukasten();
    for (const s of ['a', 'b']) t.spieler(s);
    t.konkurrenz('h', { modus: 'jgj', startgeld }, ['a', 'b']);
    return t;
  }

  it('Standard: neues Turnier kassiert kein Startgeld', () => {
    const t = turnier(800);
    expect(t.z.startgeldKassieren).toBe(false);
    expect(startgeldAngegeben(t.z)).toBe(true);
    expect(startgeldKassiert(t.z)).toBe(false);
    expect(postenVon(t.z, 'a')).toEqual([]);
    expect(kassenZeile(t.z, 'a')).toMatchObject({ soll: 0, offen: 0 });
    expect(kassenSumme(t.z)).toMatchObject({ soll: 0, offen: 0, gemeldet: 2 });
  });

  it('Schalter an: Startgeld wird aus den Konkurrenzen berechnet; wieder aus = nur Hinweis', () => {
    const t = turnier(800);
    t.e(ART.turnierDaten, { startgeldKassieren: true });
    expect(startgeldKassiert(t.z)).toBe(true);
    expect(kassenZeile(t.z, 'a')).toMatchObject({ soll: 800, offen: 800 });
    t.e(ART.startgeldGebucht, { id: 'b0001', spieler: 'a', betrag: 800, art: 'bar' });
    expect(kassenZeile(t.z, 'a').offen).toBe(0);
    t.e(ART.turnierDaten, { startgeldKassieren: false });
    expect(startgeldKassiert(t.z)).toBe(false);
    expect(kassenZeile(t.z, 'b').soll).toBe(0);
    // Buchungen bleiben gespeichert und sind nach dem Wiedereinschalten wieder da
    expect(t.z.buchungen).toHaveLength(1);
    t.e(ART.turnierDaten, { startgeldKassieren: true });
    expect(kassenZeile(t.z, 'a')).toMatchObject({ bezahlt: 800, offen: 0 });
  });

  it('Schalter an, aber keine Konkurrenz mit Startgeld: es wird nichts kassiert', () => {
    const t = turnier(null);
    t.e(ART.turnierDaten, { startgeldKassieren: true });
    expect(startgeldAngegeben(t.z)).toBe(false);
    expect(startgeldKassiert(t.z)).toBe(false);
  });

  it('Nur die Turnierleitung schaltet um, ungültige Werte werden ignoriert', () => {
    const t = turnier(800);
    t.e(ART.turnierDaten, { startgeldKassieren: 'ja' });
    expect(t.z.startgeldKassieren).toBe(false);
    t.e(ART.turnierDaten, { startgeldKassieren: true }, { rolle: 'helfer', name: 'Kasse', aufgaben: ['kasse'] });
    expect(t.z.startgeldKassieren).toBe(false);
    t.e(ART.turnierDaten, { startgeldKassieren: true });
    expect(t.z.startgeldKassieren).toBe(true);
  });
});
