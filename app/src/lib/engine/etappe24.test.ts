import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten, saetze } from './test/baukasten';
import { kampflosBegegnung, standardMannschaft, SYSTEME, teileVon, teilId } from './mannschaft';
import { standardEinstellungen } from './modell';
import { auslosungAnpassen } from './neuauslosung';
import { teamKlassenBilden, TTT_VORGABE, grenzenLesen } from './teamklassen';
import { auslosungAktuell } from './zustand';

const sieg = saetze(5, 5, 5);
const niederlage = saetze(-5, -5, -5);

function zweierTeams(system: 'zweier_kreuz' | 'zweier3' = 'zweier_kreuz') {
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
  return { t, s, teile, spiel, tragen };
}

describe('0.24: Zweier-System mit gekreuzten Einzeln', () => {
  it('Spielfolge A1–B1, A2–B2, A1–B2, A2–B1, Doppel; Stufen 2 und 4', () => {
    expect(SYSTEME.zweier_kreuz.folge.map((f) => `${f.art[0]}${f.a}-${f.b}`)).toEqual(['e1-1', 'e2-2', 'e1-2', 'e2-1', 'd1-1']);
    expect(SYSTEME.zweier_kreuz.stufen).toEqual([2, 4]);
  });

  it('2:0 nach den ersten Einzeln: entschieden, Rest entfällt', () => {
    const { teile, spiel, tragen } = zweierTeams();
    expect(teile().map((x) => x.status)).toEqual(['offen', 'offen', 'wartet', 'wartet', 'wartet']);
    expect(teile()[2]!.stufeWartet).toBe(true);
    tragen(1, true);
    tragen(2, true);
    expect(teile().slice(2).every((x) => x.status === 'entfallen')).toBe(true);
    expect(spiel().status).toBe('gespielt');
    expect(spiel().ergebnis!.spiele).toEqual([2, 0]);
  });

  it('1:1 → gekreuzte Einzel; 3:1 entscheidet ohne Doppel', () => {
    const { t, s, teile, spiel, tragen } = zweierTeams();
    tragen(1, true);
    // Gekreuztes Einzel vor dem Ende der ersten Stufe: abgelehnt
    tragen(3, true);
    expect(t.z.warnungen.at(-1)!.text).toMatch(/erst dran/);
    tragen(2, false);
    expect(teile().map((x) => x.status)).toEqual(['gespielt', 'gespielt', 'offen', 'offen', 'wartet']);
    tragen(3, true);
    tragen(4, true);
    expect(teile()[4]!.status).toBe('entfallen');
    expect(spiel().ergebnis!.spiele).toEqual([3, 1]);
    expect(spiel().gewinner).toBe('a');
    expect(s.id).toBeTruthy();
  });

  it('2:2 → Doppel entscheidet 3:2', () => {
    const { teile, spiel, tragen } = zweierTeams();
    tragen(1, true);
    tragen(2, false);
    tragen(3, true);
    tragen(4, false);
    expect(teile()[4]!.status).toBe('offen');
    expect(spiel().status).toBe('offen');
    tragen(5, false);
    expect(spiel().ergebnis!.spiele).toEqual([2, 3]);
    expect(spiel().gewinner).toBe('b');
  });

  it('Zweier-System (Doppel bei 1:1) bleibt unverändert; kampflos = 2:0', () => {
    const { teile, spiel, tragen } = zweierTeams('zweier3');
    tragen(1, true);
    tragen(2, false);
    expect(teile()[2]!.status).toBe('offen');
    tragen(3, true);
    expect(spiel().ergebnis!.spiele).toEqual([2, 1]);
    expect(kampflosBegegnung('a', { ...standardEinstellungen(), art: 'mannschaft', mannschaft: { ...standardMannschaft(), system: 'zweier_kreuz' } }).spiele).toEqual([0, 2]);
  });
});

describe('0.24: Klassen nach Team-Wertung', () => {
  function teams() {
    const t = new Baukasten();
    t.e(ART.turnierDaten, { angaben: ['ttr'], wertung: { quelle: 'eigen', stand: 'aktuell' } });
    const werte: Record<string, [number, number, boolean?]> = { a: [1600, 1500], b: [1300, 1200], c: [1000, 900, true], d: [1700, 1600], e: [1500, 1400] };
    t.e(ART.konkurrenzAngelegt, { id: 'm', einst: { ...standardEinstellungen('2er'), art: 'mannschaft', modus: 'gruppen_platz', mannschaft: { ...standardMannschaft(), system: 'zweier_kreuz' } } });
    for (const [x, [w1, w2, hobby]] of Object.entries(werte)) {
      t.spieler(`${x}1`, w1);
      t.e(ART.spielerAngelegt, { id: `${x}2`, vorname: `${x}2`, nachname: 'N', verein: '', ttr: w2, ...(hobby ? { ttrGeschaetzt: true } : {}) });
      t.e(ART.mannschaftGemeldet, { konkurrenz: 'm', id: `m-${x}${x}${x}${x}`, name: x.toUpperCase(), spieler: [`${x}1`, `${x}2`], fuehrer: `${x}1` });
    }
    return t;
  }

  it('Summe der Stammspieler; Hobby nach unten; über der Obergrenze getrennt', () => {
    const t = teams();
    const e = teamKlassenBilden(t.z, t.z.konkurrenzen.m!, TTT_VORGABE);
    const namen = e.klassen.map((kl) => `${kl.name}:${kl.teams.map((x) => x.id.slice(2, 3)).join('')}`);
    // a 3100 → A, b 2500 → B, c Hobby → D, d 3300 → zu stark, e 2900 → A
    expect(namen).toEqual(['D:c', 'C:', 'B:b', 'A:ae']);
    expect(e.zuStark.map((x) => x.summe)).toEqual([3300]);
    const ohneHobby = teamKlassenBilden(t.z, t.z.konkurrenzen.m!, { ...TTT_VORGABE, hobbyUnten: false });
    expect(ohneHobby.klassen[0]!.teams.map((x) => x.summe)).toEqual([1900]);
    expect(grenzenLesen('3100; 2100 2400,2400 x')).toEqual([2100, 2400, 3100]);
  });

  it('Stichtag: nicht abgeglichene Spieler werden gemeldet', () => {
    const t = teams();
    t.e(ART.turnierDaten, { wertung: { quelle: 'livepz', stand: '20270331' } });
    t.e(ART.spielerGeaendert, { id: 'a1', abgleich: { quelle: 'livepz', stand: '20270331', am: '2027-04-01', wert: 1600 } });
    const e = teamKlassenBilden(t.z, t.z.konkurrenzen.m!, TTT_VORGABE);
    const a = e.klassen.flatMap((kl) => kl.teams).find((x) => x.id === 'm-aaaa')!;
    expect(a.ungeprueft).toEqual(['a2']);
    // Hobbyspieler (geschätzt) müssen nicht abgeglichen werden
    expect(e.klassen[0]!.teams[0]!.ungeprueft).toEqual(['c1']);
    expect(t.z.wertung.stand).toBe('20270331');
  });
});

describe('0.24: Auslosung bei Änderungen', () => {
  function gruppen(n = 8) {
    const t = new Baukasten();
    const ids = Array.from({ length: n }, (_, i) => `s${i + 1}`);
    ids.forEach((id, i) => t.spieler(id, 2000 - i * 10, i % 2 ? 'TSV' : 'SV'));
    t.konkurrenz('k', { modus: 'gruppen_ko', gruppenGroesse: 4 }, ids);
    t.auslosen('k');
    return { t, ids };
  }

  it('Geänderte Einstellungen verwerfen die Auslosung vor dem Start', () => {
    const { t } = gruppen();
    const k = () => t.z.konkurrenzen.k!;
    expect(auslosungAktuell(k())).toBe(true);
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { ...k().einst, name: 'Anders' } });
    expect(auslosungAktuell(k())).toBe(true);
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { ...k().einst, gruppenGroesse: 3 } });
    expect(k().auslosungGruppen).toBeNull();
    expect(k().auslosungVerworfen).toBe(true);
    t.auslosen('k');
    expect(k().auslosungVerworfen).toBeUndefined();
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { ...k().einst, modus: 'ko' } });
    expect(k().auslosungGruppen).toBeNull();
  });

  it('Gruppen anpassen: Fehlende raus, Neue in die kleinste Gruppe, Rest bleibt', () => {
    const { t, ids } = gruppen();
    const vorher = t.z.konkurrenzen.k!.auslosungGruppen!.gruppen.map((g) => [...g]);
    t.e(ART.teilnehmerAbgemeldet, { konkurrenz: 'k', id: vorher[0]![1]! });
    t.spieler('neu', 1000, 'Post');
    t.e(ART.teilnehmerGemeldet, { konkurrenz: 'k', id: 'neu' });
    expect(auslosungAktuell(t.z.konkurrenzen.k!)).toBe(false);
    const r = auslosungAnpassen(t.z, t.z.konkurrenzen.k!, 7);
    if (typeof r === 'string') throw new Error(r);
    expect(r.raus).toEqual([vorher[0]![1]]);
    expect(r.neu).toEqual(['neu']);
    expect(r.verschoben).toEqual([]);
    expect(r.daten.gruppen![0]).toContain('neu');
    expect(r.daten.gruppen![1]!.sort()).toEqual([...vorher[1]!].sort());
    t.e(ART.auslosung, r.daten);
    expect(auslosungAktuell(t.z.konkurrenzen.k!)).toBe(true);
    expect(ids.length).toBe(8);
  });

  it('Gruppen anpassen gleicht ungleiche Größen mit möglichst wenigen Umzügen aus', () => {
    const { t } = gruppen();
    const g = t.z.konkurrenzen.k!.auslosungGruppen!.gruppen;
    for (const id of g[0]!.slice(1)) t.e(ART.teilnehmerAbgemeldet, { konkurrenz: 'k', id }); // Gruppe A: 1 übrig
    const r = auslosungAnpassen(t.z, t.z.konkurrenzen.k!, 1);
    if (typeof r === 'string') throw new Error(r);
    expect(r.daten.gruppen!.map((x) => x.length).sort()).toEqual([2, 3]);
    expect(r.verschoben).toHaveLength(1);
  });

  it('K.-o. anpassen: Neue auf Freilos-Plätze, Baumgröße bleibt; sonst Grund', () => {
    const t = new Baukasten();
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    ids.forEach((id, i) => t.spieler(id, 2000 - i * 100));
    t.konkurrenz('k', { modus: 'ko' }, ids);
    t.auslosen('k');
    const alt = t.z.konkurrenzen.k!.auslosungKo!.plaetze;
    expect(alt).toHaveLength(8);
    t.spieler('g', 900);
    t.e(ART.teilnehmerGemeldet, { konkurrenz: 'k', id: 'g' });
    t.e(ART.teilnehmerAbgemeldet, { konkurrenz: 'k', id: 'c' });
    const r = auslosungAnpassen(t.z, t.z.konkurrenzen.k!, 3);
    if (typeof r === 'string') throw new Error(r);
    const p = r.daten.plaetze!;
    expect(p).toHaveLength(8);
    expect(p.filter(Boolean)).toHaveLength(6);
    // alle Bisherigen stehen am alten Platz
    for (const [i, x] of alt.entries()) if (x && x !== 'c') expect(p[i]).toBe(x);
    // Gesetzte Nr. 1 behält ihr Freilos
    const ia = p.indexOf('a');
    expect(p[ia ^ 1]).toBeNull();
    for (let i = 0; i < 8; i += 2) expect(p[i] !== null || p[i + 1] !== null).toBe(true);
    // Zu viele Neue: Baum müsste wachsen
    for (const id of ['h', 'i', 'j']) {
      t.spieler(id, 800);
      t.e(ART.teilnehmerGemeldet, { konkurrenz: 'k', id });
    }
    expect(auslosungAnpassen(t.z, t.z.konkurrenzen.k!, 3)).toMatch(/Größe/);
  });
});

describe('0.24: Zeitfenster für Zuschauer', () => {
  it('vor dem Start, während, bis 7 Tage nach dem Ende', async () => {
    const { zuschauerFenster, turnierEnde } = await import('./zuschauer');
    const t = new Baukasten();
    t.e(ART.turnierUmbenannt, { name: 'Cup', datum: '2026-12-05' });
    t.spieler('a', 1500);
    t.spieler('b', 1400);
    t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b']);
    const tag = Date.parse('2026-12-05T10:00:00Z');
    expect(zuschauerFenster(t.z, tag)).toBe('vor');
    t.auslosen('k');
    t.starten('k', 'gruppen');
    expect(zuschauerFenster(t.z, tag)).toBe('offen');
    // ohne Abschluss: Ende des Turniertags + 7 Tage
    expect(zuschauerFenster(t.z, Date.parse('2026-12-12T20:00:00Z'))).toBe('offen');
    expect(zuschauerFenster(t.z, Date.parse('2026-12-13T12:00:00Z'))).toBe('nach');
    // Abschluss zählt vor dem Datum
    t.ergebnis('k', Object.keys(t.z.konkurrenzen.k!.spiele)[0]!, sieg);
    t.e(ART.turnierAbgeschlossen, {});
    expect(t.z.abgeschlossenAm).toBeTruthy();
    expect(turnierEnde(t.z)).toBe(Date.parse(t.z.abgeschlossenAm!));
    t.e(ART.turnierWiedereroeffnet, {});
    expect(t.z.abgeschlossenAm).toBeNull();
  });
});

describe('0.24: Namen eindeutig', () => {
  it('gleicher Vorname im selben Verein verlangt Nachnamen bzw. weitere Buchstaben', async () => {
    const { namensKonflikt } = await import('./namen');
    const da = [{ vorname: 'Hans', nachname: 'Müller', verein: 'TSV' }, { vorname: 'Eva', nachname: '', verein: 'TSV' }];
    expect(namensKonflikt({ vorname: 'Hans', nachname: '', verein: 'TSV' }, da)?.art).toBe('nachname');
    expect(namensKonflikt({ vorname: 'hans', nachname: 'M.', verein: ' tsv ' }, da)?.art).toBe('weiter');
    expect(namensKonflikt({ vorname: 'Hans', nachname: 'Mü', verein: 'TSV' }, da)?.art).toBe('weiter');
    expect(namensKonflikt({ vorname: 'Hans', nachname: 'Meier', verein: 'TSV' }, da)).toBeNull();
    expect(namensKonflikt({ vorname: 'Hans', nachname: 'Müller', verein: 'TSV' }, da)?.art).toBe('gleich');
    expect(namensKonflikt({ vorname: 'Hans', nachname: '', verein: 'SV' }, da)).toBeNull();
    expect(namensKonflikt({ vorname: 'Eva', nachname: 'K.', verein: 'TSV' }, da)).toBeNull();
  });
});

describe('0.24: Geänderte Gruppenanmeldung übernehmen', () => {
  it('Mannschaft anpassen, Gestrichenes abmelden, Ersatz anlegen', async () => {
    const { uebernahmePlanen } = await import('./anmeldung');
    const t = new Baukasten();
    t.e(ART.konkurrenzAngelegt, { id: 'm', einst: { ...standardEinstellungen('Team'), art: 'mannschaft', modus: 'jgj', mannschaft: { ...standardMannschaft(), system: 'zweier_kreuz' } } });
    t.e(ART.konkurrenzAngelegt, { id: 'e', einst: standardEinstellungen('Einzel') });
    const person = (pid: string, vorname: string) => ({ pid, vorname, nachname: 'X', ttr: null, ttrGeschaetzt: false, klasse: null, geschlecht: null, jahrgang: null });
    const a = {
      id: 'anm01', vorname: 'Mona', nachname: 'L', verein: 'TSV', email: '', ttr: null, ttrGeschaetzt: false, klasse: null, geschlecht: null, jahrgang: null,
      angelegt: '', bestaetigt: '2026-11-30T10:00:00Z', spieler: null, typ: 'gruppe' as const,
      personen: [person('p1', 'Tim'), person('p2', 'Tom'), person('p3', 'Ali')],
      konkurrenzen: [
        { id: 'm', status: 'platz' as 'platz' | 'abgemeldet', position: null, eintrag: 0, wer: ['p1', 'p2'], mannschaft: { name: 'TSV I', fuehrer: 'p1', wechsler: [] } },
        { id: 'e', status: 'platz' as 'platz' | 'abgemeldet', position: null, eintrag: 1, wer: ['p3'] },
      ],
    };
    const anwenden = (liste: unknown[]) => {
      const u = uebernahmePlanen(t.z, liste as never);
      for (const s of u.schritte) t.e(s.art, s.daten);
      return u;
    };
    anwenden([a]);
    expect(t.z.konkurrenzen.m!.mannschaften['m-anm010']!.spieler).toEqual(['anm01p1', 'anm01p2']);
    expect(t.z.konkurrenzen.e!.meldungen).toEqual(['anm01p3']);
    expect(uebernahmePlanen(t.z, [a] as never).schritte).toEqual([]);
    // Mannschaftsleitung ersetzt Tom durch Max (p4) und streicht Ali
    const b = {
      ...a,
      personen: [person('p1', 'Tim'), person('p4', 'Max'), person('p3', 'Ali')],
      konkurrenzen: [
        { ...a.konkurrenzen[0]!, wer: ['p1', 'p4'] },
        { ...a.konkurrenzen[1]!, status: 'abgemeldet' as const },
      ],
    };
    const u = anwenden([b]);
    expect(u.schritte.map((s) => s.art)).toEqual([ART.spielerAngelegt, ART.mannschaftGemeldet, ART.teilnehmerAbgemeldet]);
    expect(t.z.konkurrenzen.m!.mannschaften['m-anm010']!.spieler).toEqual(['anm01p1', 'anm01p4']);
    expect(t.z.konkurrenzen.e!.meldungen).toEqual([]);
    expect(t.z.warnungen).toEqual([]);
    // Ali neu gemeldet (neue Nummer), alte Meldung abgemeldet: einmal melden, danach stabil (kein Hin und Her)
    const c = { ...b, konkurrenzen: [...b.konkurrenzen, { id: 'e', status: 'platz' as 'platz' | 'abgemeldet', position: null, eintrag: 2, wer: ['p3'] }] };
    anwenden([c]);
    expect(t.z.konkurrenzen.e!.meldungen).toEqual(['anm01p3']);
    expect(uebernahmePlanen(t.z, [c] as never).schritte).toEqual([]);
    // Mannschaft in eine Klassen-Konkurrenz umgemeldet: kein erneutes Melden in der Ausgangs-Konkurrenz
    t.e(ART.konkurrenzAngelegt, { id: 'm2', einst: { ...standardEinstellungen('Team – A'), art: 'mannschaft', modus: 'jgj', mannschaft: { ...standardMannschaft(), system: 'zweier_kreuz' } } });
    const m = t.z.konkurrenzen.m!.mannschaften['m-anm010']!;
    t.e(ART.teilnehmerAbgemeldet, { konkurrenz: 'm', id: m.id });
    t.e(ART.mannschaftGemeldet, { konkurrenz: 'm2', id: m.id, name: m.name, verein: m.verein, spieler: [...m.spieler], fuehrer: m.fuehrer, wechsler: [] });
    expect(uebernahmePlanen(t.z, [c] as never).schritte).toEqual([]);
  });
});
