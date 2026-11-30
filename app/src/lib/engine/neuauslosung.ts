import { klassenDerMeldungen, teilnehmerDaten } from './abfragen';
import { setzreihe } from './auslosung';
import type { KonkurrenzZustand } from './modell';
import { istRundenModus } from './runden';
import { zufallAus } from './zufall';
import { erstePhase, type TurnierZustand } from './zustand';

/**
 * Ab 0.24 (Wunsch 29.11.): Eine vorhandene Auslosung an geänderte Meldungen anpassen – etwa nach dem Check-in, wenn
 * einige fehlen und andere nachgemeldet haben. Wer fehlt, fällt heraus; Neue werden eingelost; alle anderen bleiben,
 * wo sie sind. Nur so viele wie nötig rücken um (Gruppen gleich groß halten, keine K.-o.-Paarung aus zwei Freilosen).
 * Passt das nicht (Baumgröße ändert sich, Gruppe zu klein, Klasse ohne Gruppe), kommt ein Grund zurück – dann bitte
 * ganz neu auslosen. Das Ergebnis geht wie jede Auslosung als „auslosung.gesetzt“ an alle Geräte.
 */
export interface Anpassung {
  daten: { konkurrenz: string; phase: 'gruppen' | 'ko'; zufall: number; gruppen?: string[][]; plaetze?: (string | null)[] };
  raus: string[];
  neu: string[];
  /** Bisher Ausgeloste, die ihren Platz wechseln mussten */
  verschoben: string[];
}

export function auslosungAnpassen(z: TurnierZustand, k: KonkurrenzZustand, zufall: number): Anpassung | string {
  const daten = teilnehmerDaten(z, k);
  const reihe = setzreihe(k.meldungen, daten, k.einst, k.setzliste);
  const rang = (id: string) => reihe.indexOf(id);
  const zf = zufallAus(zufall);
  const verein = (id: string) => (daten[id]?.verein ?? '').trim().toLowerCase();

  if (erstePhase(k) === 'ko') {
    const alt = k.auslosungKo?.plaetze;
    if (!alt) return 'Es gibt noch keine Auslosung.';
    const raus = alt.filter((x): x is string => !!x && !k.meldungen.includes(x));
    const neu = reihe.filter((id) => !alt.includes(id));
    const groesse = alt.length;
    if (k.meldungen.length > groesse || k.meldungen.length <= groesse / 2) return 'Die Größe des K.-o.-Baums würde sich ändern.';
    const p = alt.map((x) => (x && k.meldungen.includes(x) ? x : null));
    // Neue (nach Setzung) auf Freilos-Plätze – bevorzugt gegen die am schwächsten Gesetzten, damit Gesetzte ihr Freilos behalten
    for (const id of neu) {
      const frei = p.map((x, i) => (x === null ? i : -1)).filter((i) => i >= 0);
      const wert = (i: number) => {
        const g = p[i ^ 1];
        return g ? rang(g) : -1; // Platz neben einem anderen Freilos zuletzt
      };
      const best = Math.max(...frei.map(wert));
      const kandidaten = frei.filter((i) => wert(i) === best);
      p[kandidaten[Math.floor(zf() * kandidaten.length)]!] = id;
    }
    // Keine Paarung „Freilos gegen Freilos“: den schwächsten Spieler einer vollen Paarung hinüberziehen
    const verschoben: string[] = [];
    for (let i = 0; i < groesse; i += 2) {
      if (p[i] !== null || p[i + 1] !== null) continue;
      let quelle = -1;
      for (let j = 0; j < groesse; j += 2) {
        if (p[j] === null || p[j + 1] === null) continue;
        for (const x of [j, j + 1]) if (quelle < 0 || rang(p[x]!) > rang(p[quelle]!)) quelle = x;
      }
      if (quelle < 0) return 'Die Plätze lassen sich nicht ohne Paarung „Freilos gegen Freilos“ verteilen.';
      p[i] = p[quelle]!;
      p[quelle] = null;
      if (!neu.includes(p[i]!)) verschoben.push(p[i]!);
    }
    return { daten: { konkurrenz: k.id, phase: 'ko', zufall, plaetze: p }, raus, neu, verschoben };
  }

  const alt = k.auslosungGruppen?.gruppen;
  if (!alt) return 'Es gibt noch keine Auslosung.';
  const bisher = alt.flat();
  const raus = bisher.filter((x) => !k.meldungen.includes(x));
  const neu = reihe.filter((id) => !bisher.includes(id));
  const g = alt.map((x) => x.filter((id) => k.meldungen.includes(id)));

  if (istRundenModus(k.einst.modus)) {
    // Startliste: Neue an ihre Stelle in der Setzung (ohne Setzung hinten anhängen)
    const liste = [...g[0]!];
    for (const id of neu) {
      const nach = k.einst.setzung === 'keine' ? -1 : liste.findIndex((x) => rang(x) > rang(id));
      if (nach < 0) liste.push(id);
      else liste.splice(nach, 0, id);
    }
    if (liste.length < 2) return 'Es bleiben weniger als zwei Teilnehmer.';
    return { daten: { konkurrenz: k.id, phase: 'gruppen', zufall, gruppen: [liste] }, raus, neu, verschoben: [] };
  }

  // Klassentrennung: Neue nur in Gruppen ihrer Klasse; Ausgleich nur innerhalb einer Klasse
  const trennung = k.einst.modus !== 'jgj' && k.einst.klassenTrennung !== 'keine';
  const klassen = trennung ? klassenDerMeldungen(z, k) : [];
  const klasseVon = (id: string) => (trennung ? (klassen.find((kl) => kl.mitglieder.includes(id))?.schluessel ?? '') : '');
  const gruppenKlasse = alt.map((m) => {
    const bleiben = m.filter((id) => k.meldungen.includes(id));
    return trennung && bleiben.length ? klasseVon(bleiben[0]!) : '';
  });
  for (const id of neu) {
    const kl = klasseVon(id);
    const kandidaten = g.map((_, i) => i).filter((i) => !trennung || gruppenKlasse[i] === kl);
    if (!kandidaten.length) {
      const name = klassen.find((x) => x.schluessel === kl)?.name ?? kl;
      return `Für die Klasse „${name}“ gibt es noch keine Gruppe.`;
    }
    const groesse = (i: number) => g[i]!.length;
    const gleich = (i: number) => (k.einst.vereinstrennung && verein(id) ? g[i]!.filter((x) => verein(x) === verein(id)).length : 0);
    const min = Math.min(...kandidaten.map(groesse));
    let beste = kandidaten.filter((i) => groesse(i) === min);
    const minV = Math.min(...beste.map(gleich));
    beste = beste.filter((i) => gleich(i) === minV);
    g[beste[Math.floor(zf() * beste.length)]!]!.push(id);
  }
  // Ausgleich: Unterscheiden sich Gruppen (derselben Klasse) um mehr als einen, zieht der am schwächsten Gesetzte um
  const verschoben: string[] = [];
  for (const kl of new Set(gruppenKlasse)) {
    const idx = g.map((_, i) => i).filter((i) => gruppenKlasse[i] === kl);
    for (let schritt = 0; schritt < 64; schritt++) {
      const gross = idx.reduce((a, b) => (g[b]!.length > g[a]!.length ? b : a));
      const klein = idx.reduce((a, b) => (g[b]!.length < g[a]!.length ? b : a));
      if (g[gross]!.length - g[klein]!.length <= 1) break;
      const kandidaten = [...g[gross]!].sort((a, b) => rang(b) - rang(a));
      // möglichst niemand aus einem Verein, der in der Zielgruppe schon vertreten ist
      const wer = (k.einst.vereinstrennung ? kandidaten.find((x) => !verein(x) || !g[klein]!.some((y) => verein(y) === verein(x))) : undefined) ?? kandidaten[0]!;
      g[gross] = g[gross]!.filter((x) => x !== wer);
      g[klein]!.push(wer);
      if (!neu.includes(wer)) verschoben.push(wer);
    }
  }
  if (g.some((m) => m.length < 2)) return 'Eine Gruppe hätte weniger als zwei Teilnehmer.';
  return {
    daten: { konkurrenz: k.id, phase: 'gruppen', zufall, gruppen: g.map((m) => [...m].sort((a, b) => rang(a) - rang(b))) },
    raus,
    neu,
    verschoben,
  };
}
