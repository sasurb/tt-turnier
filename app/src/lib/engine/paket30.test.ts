import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten, saetze } from './test/baukasten';
import { gesamtPlatzierung } from './abfragen';
import { SYSTEME, SYSTEM_REIHE, standardMannschaft, teilId, teileVon } from './mannschaft';
import { einstFuer, standardEinstellungen } from './modell';
import { teamTurnierVorlage } from './teamklassen';
import { platzGruppenBilden } from './zustand';

const sieg = saetze(5, 5, 5);
const niederlage = saetze(-5, -5, -5);

function paar(system: 'zweier3' | 'zweier_vertauscht') {
  const t = new Baukasten();
  for (const x of ['a', 'b']) for (let i = 1; i <= 2; i++) t.spieler(`${x}${i}`, 1500);
  t.e(ART.konkurrenzAngelegt, { id: 'm', einst: { ...standardEinstellungen('2er'), art: 'mannschaft', modus: 'jgj', mannschaft: { ...standardMannschaft(), system } } });
  for (const x of ['a', 'b']) t.e(ART.mannschaftGemeldet, { konkurrenz: 'm', id: `m-${x}${x}${x}${x}`, name: x.toUpperCase(), spieler: [`${x}1`, `${x}2`], fuehrer: `${x}1` });
  t.auslosen('m');
  t.starten('m', 'gruppen');
  const s = Object.values(t.z.konkurrenzen.m!.spiele)[0]!;
  for (const [team, gegner] of [[s.a!, s.b!], [s.b!, s.a!]]) {
    const x = team!.slice(2, 3);
    t.e(ART.mannschaftAufgestellt, { konkurrenz: 'm', spiel: s.id, mannschaft: team, gegner, einzel: [`${x}1`, `${x}2`], doppel: [[`${x}1`, `${x}2`]] });
  }
  const teile = () => teileVon(t.z.konkurrenzen.m!, t.z.konkurrenzen.m!.spiele[s.id]!);
  const spiel = () => t.z.konkurrenzen.m!.spiele[s.id]!;
  const tragen = (nr: number, aGewinnt: boolean) => t.e(ART.spielErgebnis, { konkurrenz: 'm', spiel: teilId(s.id, nr), a: s.a, b: s.b, ergebnis: aGewinnt ? sieg : niederlage });
  return { teile, spiel, tragen };
}

describe('0.30: Zweier-System mit vertauschten Einzeln', () => {
  it('Spielfolge A1–B2, A2–B1, Doppel; Doppel nur bei 1:1', () => {
    expect(SYSTEME.zweier_vertauscht.folge.map((f) => `${f.art[0]}${f.a}-${f.b}`)).toEqual(['e1-2', 'e2-1', 'd1-1']);
    expect(SYSTEME.zweier_vertauscht.stufen).toEqual([2]);
    expect(SYSTEME.zweier3.folge.map((f) => `${f.art[0]}${f.a}-${f.b}`)).toEqual(['e1-1', 'e2-2', 'd1-1']);
    expect(SYSTEM_REIHE).toContain('zweier_vertauscht');
  });

  it('2:0 entscheidet, das Doppel entfällt', () => {
    const { teile, spiel, tragen } = paar('zweier_vertauscht');
    expect(teile().map((x) => x.status)).toEqual(['offen', 'offen', 'wartet']);
    tragen(1, true);
    tragen(2, true);
    expect(teile()[2]!.status).toBe('entfallen');
    expect(spiel().ergebnis!.spiele).toEqual([2, 0]);
    expect(spiel().gewinner).toBe('a');
  });

  it('1:1 → Doppel entscheidet 2:1', () => {
    const { teile, spiel, tragen } = paar('zweier_vertauscht');
    tragen(1, true);
    tragen(2, false);
    expect(teile()[2]!.status).toBe('offen');
    tragen(3, false);
    expect(spiel().ergebnis!.spiele).toEqual([1, 2]);
    expect(spiel().gewinner).toBe('b');
  });

  it('Standard-Zweier-System bleibt unverändert (A1–B1, A2–B2)', () => {
    const { teile, spiel, tragen } = paar('zweier3');
    tragen(1, false);
    tragen(2, true);
    tragen(3, true);
    expect(teile()).toHaveLength(3);
    expect(spiel().ergebnis!.spiele).toEqual([2, 1]);
  });
});

describe('0.30: Vorlage 2er-Teams in Klassen', () => {
  it('Einstellungen: Gruppen à 4, Best of 3, Platzierungsgruppen mit Best of 5', () => {
    const v = teamTurnierVorlage(false);
    expect(v).toMatchObject({ art: 'mannschaft', modus: 'gruppen_platz', bestOf: 3, gruppenGroesse: 4, aufsteiger: 2 });
    expect(v.endrunde).toEqual({ bestOf: 5, mannschaft: null });
    expect(v.mannschaft!.system).toBe('zweier3');
    expect(teamTurnierVorlage(true).mannschaft!.system).toBe('zweier_vertauscht');
  });

  it('8 Teams: Vorrunde 2 Gruppen, Hauptrunde Plätze 1–2 / 3–4, 3 Gewinnsätze, Rangfolge aus der Hauptrunde', () => {
    const t = new Baukasten();
    const team = (g: number, n: number) => `m-team${g}${n}`;
    const kader = (id: string) => [id.slice(2) + 'a', id.slice(2) + 'b'];
    t.konkurrenz('k', { ...teamTurnierVorlage(true), name: 'Klasse A' }, []);
    const gruppen: string[][] = [[], []];
    for (const g of [1, 2]) for (const n of [1, 2, 3, 4]) {
      const id = team(g, n);
      const spieler = kader(id);
      for (const p of spieler) t.spieler(p);
      t.e(ART.mannschaftGemeldet, { konkurrenz: 'k', id, name: `T${g}${n}`, spieler, fuehrer: spieler[0] });
      gruppen[g - 1]!.push(id);
    }
    t.e(ART.auslosung, { konkurrenz: 'k', phase: 'gruppen', zufall: 1, gruppen });
    t.starten('k', 'gruppen');
    // Gewinner einer Begegnung: das Team mit der niedrigeren Nummer; Satzzahl = Gewinnsätze der Stufe
    const spielen = (gewinnsaetze: number) => {
      for (const s of Object.values(t.z.konkurrenzen.k!.spiele).filter((x) => x.status === 'offen')) {
        const { id, a, b } = s;
        expect(einstFuer(t.z.konkurrenzen.k!, s).bestOf).toBe(gewinnsaetze === 2 ? 3 : 5);
        for (const [mannschaft, gegner] of [[a!, b!], [b!, a!]]) t.e(ART.mannschaftAufgestellt, { konkurrenz: 'k', spiel: id, mannschaft, gegner, einzel: kader(mannschaft!), doppel: [kader(mannschaft!)] });
        const aGewinnt = a! < b!;
        for (let nr = 1; nr <= 2; nr++) t.e(ART.spielErgebnis, { konkurrenz: 'k', spiel: teilId(id, nr), a, b, ergebnis: aGewinnt ? (gewinnsaetze === 2 ? saetze(5, 5) : saetze(5, 5, 5)) : (gewinnsaetze === 2 ? saetze(-5, -5) : saetze(-5, -5, -5)) });
        expect(t.z.konkurrenzen.k!.spiele[id]!.status).toBe('gespielt');
      }
    };
    spielen(2);
    expect(Object.values(t.z.konkurrenzen.k!.spiele)).toHaveLength(12); // 2 × 6 Begegnungen
    const plan = platzGruppenBilden(t.z.konkurrenzen.k!, false);
    if (!plan.ok) throw new Error(plan.grund);
    expect(plan.gruppen.map((g) => [...g.mitglieder].sort())).toEqual([[team(1, 1), team(1, 2), team(2, 1), team(2, 2)], [team(1, 3), team(1, 4), team(2, 3), team(2, 4)]].map((g) => [...g].sort()));
    t.e(ART.phaseGestartet, { konkurrenz: 'k', phase: 'ko', rueckzugUebergang: 'vakanz', gruppen: plan.gruppen.map((g) => g.mitglieder) });
    expect(Object.values(t.z.konkurrenzen.k!.spiele).filter((x) => x.status === 'offen')).toHaveLength(12);
    spielen(3);
    const platz = gesamtPlatzierung(t.z.konkurrenzen.k!).map((x) => x.id);
    expect(platz).toHaveLength(8);
    // Gruppe 1 (Plätze 1–4) vor Gruppe 2 (Plätze 5–8)
    expect(new Set(platz.slice(0, 4))).toEqual(new Set([team(1, 1), team(1, 2), team(2, 1), team(2, 2)]));
    expect(platz[0]).toBe(team(1, 1));
  });
});
