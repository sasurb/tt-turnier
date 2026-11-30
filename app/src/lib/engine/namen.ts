/**
 * Ab 0.24 (Wunsch 26.11.): Namen im selben Verein eindeutig halten. Wer nur mit Vornamen (oder abgekürztem
 * Nachnamen) gemeldet wird, braucht mindestens den Anfangsbuchstaben des Nachnamens, sobald es im selben Verein
 * denselben Vornamen gibt – und so viele Buchstaben, bis die Namen sich unterscheiden (oder einen Zusatz wie „jun.“).
 */
export interface NamensAngabe {
  vorname: string;
  nachname: string;
  verein?: string | null;
}

export type NamensKonflikt = { art: 'nachname' | 'weiter' | 'gleich'; mit: NamensAngabe } | null;

const norm = (s: string | null | undefined) => (s ?? '').trim().toLocaleLowerCase('de-DE').replace(/\s+/g, ' ');
const ohnePunkt = (s: string) => norm(s).replace(/\.$/, '').trim();

export function namensKonflikt(neu: NamensAngabe, andere: NamensAngabe[]): NamensKonflikt {
  const v = norm(neu.vorname);
  if (!v) return null;
  const n = ohnePunkt(neu.nachname);
  for (const o of andere) {
    if (norm(o.vorname) !== v || norm(o.verein) !== norm(neu.verein)) continue;
    const m = ohnePunkt(o.nachname);
    if (!n) return { art: 'nachname', mit: o };
    if (!m) continue; // der andere ist ohne Nachnamen gemeldet – der neue ist unterscheidbar
    if (n === m) return { art: 'gleich', mit: o };
    if (n.startsWith(m) || m.startsWith(n)) return { art: 'weiter', mit: o };
  }
  return null;
}
