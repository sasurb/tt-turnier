/**
 * LivePZ-/TTR-Abgleich vor Turnierbeginn (ab 0.22).
 *
 * Schleswig-Holstein (TTVSH) führt die Punktspiele in TischtennisLive; maßgeblich ist dort die LivePZ.
 * TischtennisLive hat eine Bot-Prüfung – die App liest deshalb nichts selbst aus. Die Turnierleitung öffnet je
 * Verein die Vereins-Rangliste (Formular per POST, wie auf der Seite selbst), markiert die Tabelle, kopiert sie
 * und fügt sie in der App ein. Die App liest die eingefügte Tabelle nur im Browser, ordnet die Zeilen den
 * Teilnehmenden zu und verwirft alles andere (Namen anderer Vereinsmitglieder werden nicht gespeichert).
 */
import { htmlText } from './vereinsliste';

export const TTLIVE_BASIS = 'https://ttvsh.tischtennislive.de';
export const TTLIVE_HERKUNFT = TTLIVE_BASIS;
/** Seite „LivePZ – Ranglisten“ (ohne Filter) */
export const LIVEPZ_SEITE = `${TTLIVE_BASIS}/default.aspx?L1=Ergebnisse&L2=LivePZ`;
/** Ziel des Filterformulars der Seite */
export const LIVEPZ_FILTER = `${TTLIVE_BASIS}/default.aspx?L1=Ergebnisse&L2=LivePZ&Action=Filter`;
export const MYTT_SEITE = 'https://www.mytischtennis.de';

export type WertungsQuelle = 'livepz' | 'qttr' | 'eigen';

/** Turnier-Einstellung „Wertung für Klassen und Setzung“ (turnier.daten wertung) */
export interface WertungsEinstellung {
  quelle: WertungsQuelle;
  /** 'aktuell' oder Stichtag JJJJMMTT */
  stand: string;
}

export const STANDARD_WERTUNG: WertungsEinstellung = { quelle: 'livepz', stand: 'aktuell' };

/** Vermerk am Spieler (SpielerDaten.abgleich): geprüfter Wert mit Quelle und Stand */
export interface WertungsAbgleich {
  quelle: 'livepz' | 'qttr';
  stand: string;
  /** Tag der Prüfung JJJJ-MM-TT */
  am: string;
  /** Übernommener Wert (zur Erkennung späterer Änderungen von Hand) */
  wert: number | null;
  /** Weniger als 10 Spielwertungen (Stern) */
  stern?: boolean;
  /** Seit 24 Monaten keine Spiele (Wert in eckigen Klammern) */
  klammer?: boolean;
  /** Spieler-Nummer auf TischtennisLive (L2P) */
  nr?: number | null;
}

const STAND_MUSTER = /^(aktuell|\d{8})$/;
const TAG_MUSTER = /^\d{4}-\d{2}-\d{2}$/;

export function wertungLesen(d: unknown, alt: WertungsEinstellung): WertungsEinstellung {
  if (d === null) return { ...STANDARD_WERTUNG };
  if (!d || typeof d !== 'object') return alt;
  const x = d as Record<string, unknown>;
  const quelle = x.quelle === 'livepz' || x.quelle === 'qttr' || x.quelle === 'eigen' ? x.quelle : alt.quelle;
  const stand = typeof x.stand === 'string' && STAND_MUSTER.test(x.stand) ? x.stand : alt.stand;
  return { quelle, stand };
}

/** Vermerk aus einem Eintrag lesen (undefined = Feld fehlt bzw. ungültig, null = Vermerk entfernen) */
export function abgleichLesen(d: unknown): WertungsAbgleich | null | undefined {
  if (d === null) return null;
  if (!d || typeof d !== 'object') return undefined;
  const x = d as Record<string, unknown>;
  if (x.quelle !== 'livepz' && x.quelle !== 'qttr') return undefined;
  if (typeof x.stand !== 'string' || !STAND_MUSTER.test(x.stand)) return undefined;
  if (typeof x.am !== 'string' || !TAG_MUSTER.test(x.am)) return undefined;
  const wert = x.wert === null ? null : typeof x.wert === 'number' && Number.isInteger(x.wert) && x.wert >= 0 && x.wert <= 4000 ? x.wert : undefined;
  if (wert === undefined) return undefined;
  const r: WertungsAbgleich = { quelle: x.quelle, stand: x.stand, am: x.am, wert };
  if (x.stern === true) r.stern = true;
  if (x.klammer === true) r.klammer = true;
  if (typeof x.nr === 'number' && Number.isInteger(x.nr) && x.nr > 0 && x.nr < 1e9) r.nr = x.nr;
  return r;
}

/** Stichtage der LivePZ/Q-TTR: 11.02., 11.05., 11.08., 11.12. */
const STICHTAGE = [
  [2, 11],
  [5, 11],
  [8, 11],
  [12, 11],
] as const;

/** Die letzten Stichtage bis heute (neuester zuerst) als JJJJMMTT */
export function stichtage(heute: Date = new Date(), anzahl = 4): string[] {
  const aus: string[] = [];
  const tag = heute.getFullYear() * 10000 + (heute.getMonth() + 1) * 100 + heute.getDate();
  for (let j = heute.getFullYear(); aus.length < anzahl && j > heute.getFullYear() - 3; j--) {
    for (let i = STICHTAGE.length - 1; i >= 0 && aus.length < anzahl; i--) {
      const [m, t] = STICHTAGE[i]!;
      const s = j * 10000 + m * 100 + t;
      if (s <= tag) aus.push(String(s));
    }
  }
  return aus;
}

export function standText(stand: string): string {
  return /^\d{8}$/.test(stand) ? `${stand.slice(6, 8)}.${stand.slice(4, 6)}.${stand.slice(0, 4)}` : 'aktuell';
}

/** Felder für das Filterformular „Vereins-Rangliste“ (wie auf der Seite; alle Geschlechter und Altersklassen) */
export function livePzFormular(vereinNr: number, stand: string): { action: string; felder: Record<string, string> } {
  return {
    action: LIVEPZ_FILTER,
    felder: { Typ: '1', Verein: String(vereinNr), Geschlecht: '0', Alter: '0', Datum: /^\d{8}$/.test(stand) ? stand : '0', SpielBer: '1' },
  };
}

/** Fester Link zum LivePZ-Verlauf einer Person */
export function livePzSpielerLink(nr: number): string {
  return `${TTLIVE_BASIS}/default.aspx?L1=Public&L2=Kontakt&L2P=${nr}&Page1=Bilanz&SA=96&Page=EntwicklungTTR`;
}

/** Spieler-Nummer aus einem eingefügten Spielerlink (L2P=…) */
export function spielerNrAusLink(text: string): number | null {
  const m = /[?&]L2P=(\d{1,9})(?!\d)/i.exec(text);
  return m ? Number(m[1]) : null;
}

/* ---------------- Eingefügte Rangliste lesen ---------------- */

export interface ListenZeile {
  /** Name wie in der Liste (z. B. „Müller, Hans“) */
  name: string;
  verein: string;
  wert: number | null;
  stern: boolean;
  klammer: boolean;
  nr: number | null;
}

export const MAX_ZEILEN = 2000;
const WERT = /^(?:[*★☆]\s*)?(\[)?\s*(\d{2,4})\s*(\])?$/;
const GESCHLECHT = /^(m|w|d|männlich|weiblich|divers|herren|damen)$/i;

function wertLesen(s: string): { wert: number; klammer: boolean; stern: boolean } | null {
  const t = s.trim();
  const m = WERT.exec(t);
  if (!m) return null;
  const wert = Number(m[2]);
  if (wert < 0 || wert > 4000) return null;
  return { wert, klammer: !!m[1] && !!m[3], stern: /^[*★☆]/.test(t) };
}

const hatBuchstaben = (s: string) => /\p{L}/u.test(s);
const istRang = (s: string) => /^\d{1,5}\.?$/.test(s.trim());

/** Eine Zeile aus Zellen (Texte) zusammensetzen; null = keine Spielerzeile (Kopf, Leerzeile) */
function zeileAusZellen(zellen: string[], extra: { stern?: boolean; nr?: number | null; nameIndex?: number } = {}): ListenZeile | null {
  const z = zellen.map((c) => c.trim());
  let wi = -1;
  for (let i = z.length - 1; i >= 0; i--) {
    if (wertLesen(z[i]!)) {
      wi = i;
      break;
    }
  }
  if (wi < 0) return null;
  const w = wertLesen(z[wi]!)!;
  const textZellen = z.map((c, i) => ({ c, i })).filter((x) => x.i < wi && x.c && hatBuchstaben(x.c) && !GESCHLECHT.test(x.c) && !istRang(x.c));
  if (!textZellen.length) return null;
  const ni = extra.nameIndex !== undefined && textZellen.some((x) => x.i === extra.nameIndex) ? extra.nameIndex : textZellen[0]!.i;
  const name = z[ni]!;
  const vereinZelle = textZellen.filter((x) => x.i !== ni).pop();
  if (/^(spieler|name|verein)$/i.test(name)) return null;
  return {
    name: name.slice(0, 120),
    verein: (vereinZelle?.c ?? '').slice(0, 120),
    wert: w.wert,
    stern: w.stern || !!extra.stern,
    klammer: w.klammer,
    nr: extra.nr ?? null,
  };
}

/** Tabelle aus mitkopiertem HTML (Zwischenablage „text/html“) lesen */
function ausHtml(html: string): ListenZeile[] {
  const aus: ListenZeile[] = [];
  const zeilen = html.slice(0, 5_000_000).split(/<tr\b/i).slice(1);
  for (const roh of zeilen) {
    if (aus.length >= MAX_ZEILEN) break;
    const zeile = roh.split(/<\/tr>/i)[0]!;
    const zellenRoh = zeile.split(/<t[dh]\b/i).slice(1).map((c) => c.replace(/^[^<>]*>/, ''));
    if (!zellenRoh.length) continue;
    const nr = spielerNrAusLink(entfernt(zeile));
    const nameIndex = zellenRoh.findIndex((c) => /L2P=\d/i.test(c));
    const stern = /stern\.(png|gif|svg)/i.test(zeile);
    const z = zeileAusZellen(zellenRoh.map(htmlText), { stern, nr, nameIndex: nameIndex >= 0 ? nameIndex : undefined });
    if (z) aus.push(z);
  }
  return aus;
}

/** &amp; in Adressen auflösen, damit L2P gefunden wird */
function entfernt(s: string): string {
  return s.replace(/&amp;/gi, '&');
}

/** Tabelle als Text lesen (Tabulator-getrennt, beim Kopieren aus dem Browser üblich) */
function ausText(text: string): ListenZeile[] {
  const aus: ListenZeile[] = [];
  const zeilen = text.slice(0, 2_000_000).split(/\r?\n/);
  for (const roh of zeilen) {
    if (aus.length >= MAX_ZEILEN) break;
    if (!roh.trim()) continue;
    let zellen = roh.split('\t');
    if (zellen.length < 2) zellen = roh.split(/\s{2,}/);
    if (zellen.length < 2) {
      // „12 Müller, Hans TuS Collegia Jübek 1543“: Rang vorne, Wert hinten – dazwischen Name und Verein zusammen
      const m = /^\s*(?:\d{1,5}\.?\s+)?(.+?)\s+((?:[*★☆]\s*)?\[?\d{2,4}\]?)\s*$/.exec(roh);
      if (!m) continue;
      zellen = [m[1]!, m[2]!];
    }
    const z = zeileAusZellen(zellen, { nr: spielerNrAusLink(roh) });
    if (z) aus.push(z);
  }
  return aus;
}

/** Eingefügte Rangliste lesen: bevorzugt HTML (mit Spieler-Nummer und Stern), sonst Text */
export function listeLesen(eingabe: { html?: string | null; text?: string | null }): ListenZeile[] {
  const h = eingabe.html ?? '';
  if (/<tr\b/i.test(h)) {
    const z = ausHtml(h);
    if (z.length) return z;
  }
  const t = eingabe.text ?? '';
  if (/<tr\b/i.test(t)) {
    const z = ausHtml(t);
    if (z.length) return z;
  }
  return ausText(t || htmlText(h.slice(0, 2_000_000)));
}

/* ---------------- Zuordnung zu den Teilnehmenden ---------------- */

/** Für Namensvergleiche: klein, Umlaute/ß/Akzente aufgelöst, Bindestriche und Punkte als Trenner */
export function nameNormal(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function namensWoerter(s: string): string[] {
  return nameNormal(s).split(' ').filter((w) => w.length > 0);
}

export interface Person {
  id: string;
  vorname: string;
  nachname: string;
  verein: string;
}

export type TrefferArt = 'genau' | 'teil';

export interface Zuordnung {
  /** Passende Zeilen, beste zuerst */
  treffer: { zeile: ListenZeile; art: TrefferArt; vereinPasst: boolean }[];
  /** Eindeutiger Vorschlag (oder null: keiner bzw. mehrere gleich gute) */
  vorschlag: ListenZeile | null;
}

/** Name einer Zeile als Wörter; „Nachname, Vorname“ und „Vorname Nachname“ ergeben dieselbe Menge */
function zeilenWoerter(z: ListenZeile): string[] {
  return namensWoerter(z.name);
}

function gleicheMenge(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const x = [...a].sort();
  const y = [...b].sort();
  return x.every((w, i) => w === y[i]);
}

function enthaelt(gross: string[], klein: string[]): boolean {
  const frei = [...gross];
  for (const w of klein) {
    const i = frei.indexOf(w);
    if (i < 0) return false;
    frei.splice(i, 1);
  }
  return true;
}

/**
 * Zeilen einer Person zuordnen. Genau = gleiche Namenswörter; Teil = alle Wörter der Person stecken im Namen
 * der Zeile (z. B. zweiter Vorname). Gleich gute Treffer entscheidet der Verein.
 */
export function zuordnen(p: Person, zeilen: ListenZeile[], vereinPasst: (personVerein: string, zeilenVerein: string) => boolean): Zuordnung {
  const pw = namensWoerter(`${p.vorname} ${p.nachname}`);
  if (!pw.length) return { treffer: [], vorschlag: null };
  const treffer: Zuordnung['treffer'] = [];
  for (const z of zeilen) {
    const zw = zeilenWoerter(z);
    const art: TrefferArt | null = gleicheMenge(pw, zw) ? 'genau' : enthaelt(zw, pw) ? 'teil' : null;
    if (art) treffer.push({ zeile: z, art, vereinPasst: !!z.verein && !!p.verein && vereinPasst(p.verein, z.verein) });
  }
  const rang = (t: Zuordnung['treffer'][number]) => (t.art === 'genau' ? 2 : 0) + (t.vereinPasst ? 1 : 0);
  treffer.sort((a, b) => rang(b) - rang(a));
  // Dieselbe Person kann in mehreren eingefügten Listen stehen (gleiche Nummer bzw. gleicher Wert und Verein)
  const eindeutig = treffer.filter((t, i) => treffer.findIndex((u) => gleicheZeile(u.zeile, t.zeile)) === i);
  const beste = eindeutig.filter((t) => rang(t) === rang(eindeutig[0] ?? t));
  const vorschlag = eindeutig.length && beste.length === 1 && (beste[0]!.art === 'genau' || beste[0]!.vereinPasst) ? beste[0]!.zeile : null;
  return { treffer: eindeutig, vorschlag };
}

function gleicheZeile(a: ListenZeile, b: ListenZeile): boolean {
  if (a.nr && b.nr) return a.nr === b.nr;
  return nameNormal(a.name) === nameNormal(b.name) && nameNormal(a.verein) === nameNormal(b.verein) && a.wert === b.wert;
}

/** Ist der Vermerk für die aktuelle Turnier-Einstellung gültig (Quelle, Stand, Wert unverändert)? */
export function geprueft(s: { ttr?: number | null; abgleich?: WertungsAbgleich | null }, w: WertungsEinstellung): boolean {
  const a = s.abgleich;
  if (!a || w.quelle === 'eigen' || a.quelle !== w.quelle) return false;
  if (w.stand !== 'aktuell' && a.stand !== w.stand) return false;
  return (a.wert ?? null) === (s.ttr ?? null);
}

/** Muss diese Person abgeglichen werden? Begleitpersonen und Hobbyspieler mit geschätztem Wert nicht. */
export function abzugleichen(s: { begleitung?: boolean; ttrGeschaetzt?: boolean }): boolean {
  return !s.begleitung && !s.ttrGeschaetzt;
}

/** Vermerk für eine übernommene Zeile */
export function abgleichAusZeile(z: ListenZeile | null, w: WertungsEinstellung, heute: Date, wert: number | null): WertungsAbgleich {
  const a: WertungsAbgleich = { quelle: w.quelle === 'qttr' ? 'qttr' : 'livepz', stand: w.stand, am: tagText(heute), wert };
  if (z?.stern) a.stern = true;
  if (z?.klammer) a.klammer = true;
  if (z?.nr) a.nr = z.nr;
  return a;
}

export function tagText(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
