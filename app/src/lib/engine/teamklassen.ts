import { abzugleichen, geprueft, type WertungsEinstellung } from './livepz';
import { standardMannschaft, systemVon, type Mannschaft } from './mannschaft';
import type { KonkurrenzEinstellungen, KonkurrenzZustand } from './modell';
import type { TurnierZustand } from './zustand';

/**
 * Ab 0.24: Klassen nach Team-Wertung (Turnierart „2er-Teams“, Wunsch 30.11.). Die Wertung einer Mannschaft ist die
 * Summe der LivePZ/TTR ihrer Stammspieler (je Einzelposition der beste). Klassen sind Obergrenzen (einschließlich),
 * z. B. D bis 2100, C bis 2400, B bis 2700, A bis 3100. Teams mit Hobbyspielern (geschätzter Wert) oder ohne Wert
 * kommen wahlweise in die unterste Klasse. Gezählt wird nur, was zum eingestellten Stichtag abgeglichen ist – sonst
 * gibt es einen Hinweis (sperrt nicht).
 */
export interface TeamKlassenVorgabe {
  /** Obergrenzen aufsteigend (einschließlich) */
  grenzen: number[];
  /** Namen je Klasse, passend zu den Grenzen (unterste zuerst) */
  namen: string[];
  /** Teams mit Hobbyspieler oder ohne Wert in die unterste Klasse */
  hobbyUnten: boolean;
}

export const TTT_VORGABE: TeamKlassenVorgabe = { grenzen: [2100, 2400, 2700, 3100], namen: ['D', 'C', 'B', 'A'], hobbyUnten: true };
/** Höchstzahl Teams je Klasse (2 Gruppen à 4) – mehr ergibt einen Hinweis */
export const TEAMS_JE_KLASSE = 8;

/**
 * Vorlage „2er-Teams in Klassen“ (ab 0.30): Je Klasse höchstens 8 Teams in 2 Gruppen à 4, Vorrunde mit 2 Gewinnsätzen
 * (Best of 3), danach Platzierungsgruppen (Plätze 1–2 der Vorrunde → Gruppe 1, Plätze 3–4 → Gruppe 2) mit 3 Gewinnsätzen
 * (Best of 5); die Rangfolge ergibt sich aus der Hauptrunde. Begegnung: 2 Einzel, nur bei 1:1 ein Doppel; auf Wunsch zuerst
 * die vertauschten Einzel (A1–B2, A2–B1). Die Hauptrunde spielt wie die Vorrunde (endrunde.mannschaft = null).
 */
export function teamTurnierVorlage(vertauscht: boolean): Pick<KonkurrenzEinstellungen, 'art' | 'modus' | 'bestOf' | 'gruppenGroesse' | 'aufsteiger' | 'endrunde' | 'mannschaft'> {
  return {
    art: 'mannschaft',
    modus: 'gruppen_platz',
    bestOf: 3,
    gruppenGroesse: 4,
    aufsteiger: 2,
    endrunde: { bestOf: 5, mannschaft: null },
    mannschaft: { ...standardMannschaft(), system: vertauscht ? 'zweier_vertauscht' : 'zweier3', min: 2, max: 4 },
  };
}

export interface TeamWertung {
  id: string;
  summe: number | null;
  /** Mindestens ein Spieler mit geschätztem Wert (Hobby) */
  hobby: boolean;
  /** Spieler ohne Wert */
  ohneWert: string[];
  /** Spieler, deren Wert nicht zum Stichtag abgeglichen ist */
  ungeprueft: string[];
}

export function teamWertung(z: TurnierZustand, k: KonkurrenzZustand, m: Mannschaft, w: WertungsEinstellung): TeamWertung {
  const n = Math.max(1, systemVon(k.einst).einzel);
  const stamm = m.spieler.filter((x) => !(m.wechsler ?? []).includes(x) && !z.spieler[x]?.begleitung);
  const ohneWert = stamm.filter((x) => typeof z.spieler[x]?.ttr !== 'number');
  const hobby = stamm.some((x) => z.spieler[x]?.ttrGeschaetzt === true);
  const ungeprueft = w.quelle === 'eigen' ? [] : stamm.filter((x) => z.spieler[x] && abzugleichen(z.spieler[x]!) && typeof z.spieler[x]!.ttr === 'number' && !geprueft(z.spieler[x]!, w));
  const werte = stamm
    .map((x) => z.spieler[x]?.ttr)
    .filter((t): t is number => typeof t === 'number')
    .sort((a, b) => b - a)
    .slice(0, n);
  const summe = werte.length > 0 && werte.length >= Math.min(n, stamm.length) ? werte.reduce((a, b) => a + b, 0) : null;
  return { id: m.id, summe, hobby, ohneWert, ungeprueft };
}

export interface TeamKlasse {
  name: string;
  /** Untergrenze (einschließlich) für die Anzeige; null = ohne */
  von: number | null;
  bis: number;
  teams: TeamWertung[];
}

export interface TeamEinteilung {
  klassen: TeamKlasse[];
  /** Über der obersten Grenze */
  zuStark: TeamWertung[];
  /** Ohne Wertung (nur ohne „hobbyUnten“) */
  ohne: TeamWertung[];
}

export function teamKlassenBilden(z: TurnierZustand, k: KonkurrenzZustand, v: TeamKlassenVorgabe): TeamEinteilung {
  const grenzen = [...v.grenzen].sort((a, b) => a - b);
  const klassen: TeamKlasse[] = grenzen.map((bis, i) => ({ name: v.namen[i]?.trim() || `Klasse ${i + 1}`, von: i === 0 ? null : grenzen[i - 1]! + 1, bis, teams: [] }));
  const zuStark: TeamWertung[] = [];
  const ohne: TeamWertung[] = [];
  for (const id of k.meldungen) {
    const m = k.mannschaften[id];
    if (!m) continue;
    const t = teamWertung(z, k, m, z.wertung);
    if ((t.hobby || t.summe === null) && v.hobbyUnten && klassen.length) {
      klassen[0]!.teams.push(t);
      continue;
    }
    if (t.summe === null) {
      ohne.push(t);
      continue;
    }
    const kl = klassen.find((x) => t.summe! <= x.bis);
    if (kl) kl.teams.push(t);
    else zuStark.push(t);
  }
  for (const kl of klassen) kl.teams.sort((a, b) => (b.summe ?? -1) - (a.summe ?? -1));
  return { klassen, zuStark, ohne };
}

/** Grenzen aus Text „2100, 2400, 2700, 3100“ (aufsteigend, ohne Doppelte, 1–12000) */
export function grenzenLesen(text: string): number[] {
  return [...new Set(text.split(/[,;\s]+/).map((t) => parseInt(t, 10)).filter((n) => Number.isInteger(n) && n > 0 && n <= 12000))].sort((a, b) => a - b).slice(0, 12);
}
