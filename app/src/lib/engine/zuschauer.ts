import { begonnen, type TurnierZustand } from './zustand';

/**
 * Ab 0.24 (Wunsch 26.11., Datensparsamkeit): Zuschauer ohne eigene Kennung sehen nur, solange das Turnier läuft,
 * die Live-Anzeige. Vor dem Start und ab 7 Tagen nach dem Ende gibt es nur einen Hinweis; die Server liefern ihnen
 * dann auch keine Namen und Ergebnisse (Api::zuschauerFenster, Zentrale.zuschauerFenster – gleiche Regel).
 */
export type ZuschauerFenster = 'vor' | 'offen' | 'nach';
export const ZUSCHAUER_TAGE_NACH_ENDE = 7;
const TAG_MS = 86_400_000;

/** Ende des Turniers in ms: Abschluss, sonst Ende des (letzten) Turniertags; null = unbekannt */
export function turnierEnde(z: Pick<TurnierZustand, 'abgeschlossenAm' | 'enddatum' | 'datum'>): number | null {
  if (z.abgeschlossenAm) {
    const t = Date.parse(z.abgeschlossenAm);
    if (Number.isFinite(t)) return t;
  }
  const tag = z.enddatum ?? z.datum;
  if (!tag || !/^\d{4}-\d{2}-\d{2}$/.test(tag)) return null;
  const t = Date.parse(`${tag}T23:59:59+01:00`);
  return Number.isFinite(t) ? t : null;
}

export function zuschauerFenster(z: TurnierZustand, jetzt = Date.now()): ZuschauerFenster {
  const ende = turnierEnde(z);
  if (ende !== null && jetzt > ende + ZUSCHAUER_TAGE_NACH_ENDE * TAG_MS) return 'nach';
  return Object.values(z.konkurrenzen).some(begonnen) ? 'offen' : 'vor';
}
