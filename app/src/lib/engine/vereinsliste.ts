/**
 * TTVSH-Vereinsliste (ab 0.22): Vereine mit ihrer Nummer auf TischtennisLive (ttvsh.tischtennislive.de).
 * Dient für Vorschläge beim Eintippen des Vereins und für den LivePZ-Abgleich (Vereinsliste je Verein öffnen).
 * Vereinsnamen und -nummern sind keine personenbezogenen Daten.
 *
 * Aktualisieren: Seitenquelltext der LivePZ-Seite einfügen (Verwaltung → „Vereinsliste TTVSH“) oder
 * docs/vereinsliste.md – die Liste liegt in app/src/lib/daten/ttvsh-vereine.json und kommt mit jedem Release.
 */
import DATEI from '../daten/ttvsh-vereine.json';

export interface TtvshVerein {
  nr: number;
  name: string;
}

export interface Vereinsliste {
  quelle: string;
  /** Stand JJJJ-MM-TT */
  stand: string;
  vereine: TtvshVerein[];
}

export const TTVSH: Vereinsliste = DATEI as Vereinsliste;

/** Einträge der Auswahlliste, die keine Vereine sind (Sammelposten, Verbände, Kreisverbände) */
const SAMMEL = new Set([988, 990, 5139, 5143]);
export function istSammelposten(v: TtvshVerein): boolean {
  return SAMMEL.has(v.nr) || /^KTTV\b/.test(v.name);
}

/** Nach so vielen Tagen erinnert die App an die Aktualisierung */
export const VEREINSLISTE_ALT_TAGE = 365;

/** Für Vergleiche: klein, ohne Umlaute/Akzente/Satzzeichen, „e.V.“ entfernt */
export function vereinNormal(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\be\.?\s?v\.?(?=\s|$)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function woerter(s: string): string[] {
  return vereinNormal(s).split(' ').filter(Boolean);
}

/** Genau dieser Verein (Name wie in der Liste, Groß/klein und Satzzeichen egal) */
export function vereinNachName(name: string, liste: TtvshVerein[] = TTVSH.vereine): TtvshVerein | null {
  const n = vereinNormal(name);
  if (!n) return null;
  return liste.find((v) => vereinNormal(v.name) === n) ?? null;
}

export function vereinNachNr(nr: number, liste: TtvshVerein[] = TTVSH.vereine): TtvshVerein | null {
  return liste.find((v) => v.nr === nr) ?? null;
}

/**
 * Ähnlichkeit 0…1 zweier Vereinsnamen. TTLive kürzt Namen ab (z. B. „Poliz. SV Neumünster“, „BW Wittorf Neumünst.“),
 * deshalb zählt ein Wort auch, wenn eines mit dem anderen beginnt (ab 3 Zeichen).
 */
export function vereinAehnlich(a: string, b: string): number {
  const wa = woerter(a);
  const wb = woerter(b);
  if (!wa.length || !wb.length) return 0;
  const kuerzung = (x: string, y: string) => x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x));
  const frei = [...wb];
  let treffer = 0;
  for (const x of wa) {
    // gleiche Wörter zählen voll, Abkürzungen etwas weniger (so gewinnt „Kieler MTV“ vor „DJK Kiel“ bei „Kieler“)
    let i = frei.indexOf(x);
    let w = 1;
    if (i < 0) {
      i = frei.findIndex((y) => kuerzung(x, y));
      w = 0.9;
    }
    if (i >= 0) {
      treffer += w;
      frei.splice(i, 1);
    }
  }
  return (2 * treffer) / (wa.length + wb.length);
}

/** Die ähnlichsten Vereine der Liste (beste zuerst, nur ab einer Mindestähnlichkeit) */
export function vereinVorschlaege(name: string, liste: TtvshVerein[] = TTVSH.vereine, anzahl = 5): TtvshVerein[] {
  const genau = vereinNachName(name, liste);
  const bewertet = liste
    .map((v) => ({ v, s: vereinAehnlich(name, v.name) }))
    .filter((x) => x.s >= 0.5 && x.v !== genau)
    .sort((a, b) => b.s - a.s || a.v.name.localeCompare(b.v.name, 'de'));
  return [...(genau ? [genau] : []), ...bewertet.map((x) => x.v)].slice(0, anzahl);
}

/** Bester Verein zu einem eingetippten Namen: genau gleich, sonst eindeutig ähnlichster (≥ 0,75) */
export function vereinZuordnen(name: string, liste: TtvshVerein[] = TTVSH.vereine): TtvshVerein | null {
  const genau = vereinNachName(name, liste);
  if (genau) return genau;
  const b = liste.map((v) => ({ v, s: vereinAehnlich(name, v.name) })).sort((x, y) => y.s - x.s);
  if (!b[0] || b[0].s < 0.75) return null;
  if (b[1] && b[1].s === b[0].s) return null;
  return b[0].v;
}

const ENTITAETEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è' };

/** HTML-Entitäten in Text umwandeln (nur Text, nie als HTML verwenden) */
export function entitaeten(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITAETEN[e] ?? m;
  });
}

/** Tags entfernen, Entitäten auflösen, Leerraum zusammenfassen */
export function htmlText(s: string): string {
  return entitaeten(s.replace(/<[^<>]*>?/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Vereinsauswahl aus dem Seitenquelltext der LivePZ-Seite lesen (Feld „Verein“ im Filterformular).
 * Findet sich kein solches Feld, werden alle <option>-Einträge mit Zahl genommen.
 */
export function vereinslisteLesen(quelltext: string): TtvshVerein[] {
  const q = quelltext.slice(0, 3_000_000);
  // Ohne Rückverfolgung über den ganzen Text: Start des Felds suchen, Ende per indexOf
  const start = /<select\b[^<>]*\bname\s*=\s*["']?Verein\b[^<>]*>/i.exec(q);
  let teil = q;
  if (start) {
    const ab = start.index + start[0].length;
    const ende = q.toLowerCase().indexOf('</select>', ab);
    teil = q.slice(ab, ende < 0 ? undefined : ende);
  }
  const aus = new Map<number, TtvshVerein>();
  const re = /<option\b([^<>]*)>([^<]*)/gi;
  for (let m = re.exec(teil); m && aus.size < 5000; m = re.exec(teil)) {
    const wert = /\bvalue\s*=\s*["']?(\d{1,6})\b/i.exec(m[1]!);
    if (!wert) continue;
    const nr = Number(wert[1]);
    const name = entitaeten(m[2]!).replace(/\s+/g, ' ').trim().slice(0, 60);
    if (nr <= 0 || !name || aus.has(nr)) continue;
    aus.set(nr, { nr, name });
  }
  return [...aus.values()].sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
}

export interface ListenVergleich {
  neu: TtvshVerein[];
  entfallen: TtvshVerein[];
  umbenannt: { nr: number; alt: string; neu: string }[];
  gleich: number;
}

export function vereinslistenVergleich(alt: TtvshVerein[], neu: TtvshVerein[]): ListenVergleich {
  const altNr = new Map(alt.map((v) => [v.nr, v]));
  const neuNr = new Map(neu.map((v) => [v.nr, v]));
  const r: ListenVergleich = { neu: [], entfallen: [], umbenannt: [], gleich: 0 };
  for (const v of neu) {
    const a = altNr.get(v.nr);
    if (!a) r.neu.push(v);
    else if (a.name !== v.name) r.umbenannt.push({ nr: v.nr, alt: a.name, neu: v.name });
    else r.gleich++;
  }
  for (const v of alt) if (!neuNr.has(v.nr)) r.entfallen.push(v);
  return r;
}

/** Datei app/src/lib/daten/ttvsh-vereine.json im Format der App */
export function vereinslisteDatei(vereine: TtvshVerein[], stand: string): string {
  const zeilen = vereine.map((v) => `    { "nr": ${v.nr}, "name": ${JSON.stringify(v.name)} }`);
  return `{\n  "quelle": ${JSON.stringify(TTVSH.quelle)},\n  "stand": ${JSON.stringify(stand)},\n  "vereine": [\n${zeilen.join(',\n')}\n  ]\n}\n`;
}

/** Wie viele Tage ist der Stand alt? */
export function standAlterTage(stand: string, heute: Date = new Date()): number {
  const t = Date.parse(stand + 'T00:00:00Z');
  if (!Number.isFinite(t)) return Infinity;
  return Math.floor((heute.getTime() - t) / 86_400_000);
}
