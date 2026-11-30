import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import {
  abgleichAusZeile,
  abgleichLesen,
  geprueft,
  listeLesen,
  livePzFormular,
  livePzSpielerLink,
  nameNormal,
  spielerNrAusLink,
  standText,
  STANDARD_WERTUNG,
  stichtage,
  wertungLesen,
  zuordnen,
  type ListenZeile,
} from './livepz';
import {
  entitaeten,
  istSammelposten,
  standAlterTage,
  TTVSH,
  vereinAehnlich,
  vereinNachName,
  vereinNormal,
  vereinslisteDatei,
  vereinslisteLesen,
  vereinslistenVergleich,
  vereinVorschlaege,
  vereinZuordnen,
} from './vereinsliste';
import { ungeprueftIn } from './abfragen';
import { Baukasten, HELFER } from './test/baukasten';
import { vereinsVorschlaege } from '../vereine';
import { HANDBUCH } from '../handbuch';

/** Ausschnitt wie beim Kopieren der Vereins-Rangliste aus dem Browser (text/html) */
const HTML = `<html><body><!--StartFragment--><table class="tabelle">
<tr><th>#</th><th>Spieler</th><th class="breit">Geschlecht</th><th>Verein</th><th>LivePZ</th></tr>
<tr class="ZeileHell"><td>1</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=22496&amp;Page1=Bilanz&amp;SA=96&amp;Page=EntwicklungTTR">Jensen, Hans-Peter</a></td><td class="breit">m</td><td>TuS Collegia Jübek</td><td>1612</td></tr>
<tr class="ZeileDunkel"><td>2</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=71902&amp;Page1=Bilanz">M&uuml;ller, Anna</a></td><td class="breit">w</td><td>TuS Collegia Jübek</td><td><img src="Bilder/Stern.png" alt=""> 1388</td></tr>
<tr class="ZeileHell"><td>3</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=5555">Schmidt, Uwe</a></td><td class="breit">m</td><td>TuS Collegia Jübek</td><td>[829]</td></tr>
<tr class="ZeileDunkel"><td>4</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=6666">Schmidt, Uwe</a></td><td class="breit">m</td><td>TuS Collegia Jübek</td><td>1201</td></tr>
</table><!--EndFragment--></body></html>`;

const TEXT = '#\tSpieler\tVerein\tLivePZ\n1\tJensen, Hans-Peter\tTuS Collegia Jübek\t1612\n2\tMüller, Anna\tTuS Collegia Jübek\t1388\n3\tSchmidt, Uwe\tTuS Collegia Jübek\t[829]\n';

describe('Eingefügte LivePZ-Liste lesen', () => {
  it('liest HTML mit Spieler-Nummer, Stern und Klammern; Kopfzeile wird übersprungen', () => {
    const z = listeLesen({ html: HTML, text: 'egal' });
    expect(z).toHaveLength(4);
    expect(z[0]).toEqual({ name: 'Jensen, Hans-Peter', verein: 'TuS Collegia Jübek', wert: 1612, stern: false, klammer: false, nr: 22496 });
    expect(z[1]).toMatchObject({ name: 'Müller, Anna', wert: 1388, stern: true, klammer: false, nr: 71902 });
    expect(z[2]).toMatchObject({ name: 'Schmidt, Uwe', wert: 829, klammer: true, nr: 5555 });
  });
  it('liest Tabulator-Text (ohne Geschlechtsspalte) und eine Zeile ohne Tabulatoren', () => {
    const z = listeLesen({ text: TEXT });
    expect(z.map((x) => [x.name, x.verein, x.wert, x.klammer])).toEqual([
      ['Jensen, Hans-Peter', 'TuS Collegia Jübek', 1612, false],
      ['Müller, Anna', 'TuS Collegia Jübek', 1388, false],
      ['Schmidt, Uwe', 'TuS Collegia Jübek', 829, true],
    ]);
    const einfach = listeLesen({ text: '12 Petersen, Ole 1450' });
    expect(einfach).toEqual([{ name: 'Petersen, Ole', verein: '', wert: 1450, stern: false, klammer: false, nr: null }]);
    expect(listeLesen({ text: 'nur Text ohne Zahlen' })).toEqual([]);
    expect(listeLesen({ html: '<p>kein Tisch</p>', text: '' })).toEqual([]);
  });
  it('liest Stern aus dem Text („*1388“) und HTML als Text eingefügt', () => {
    expect(listeLesen({ text: '1\tMüller, Anna\tTuS Collegia Jübek\t* 1388' })[0]).toMatchObject({ stern: true, wert: 1388 });
    expect(listeLesen({ text: HTML })).toHaveLength(4);
  });
  it('erkennt Spielerlinks und baut Formular und Verlaufslink', () => {
    expect(spielerNrAusLink('https://ttvsh.tischtennislive.de/default.aspx?L1=Public&L2=Kontakt&L2P=22496&Page1=Bilanz')).toBe(22496);
    expect(spielerNrAusLink('L2P=abc')).toBeNull();
    expect(livePzSpielerLink(71902)).toBe('https://ttvsh.tischtennislive.de/default.aspx?L1=Public&L2=Kontakt&L2P=71902&Page1=Bilanz&SA=96&Page=EntwicklungTTR');
    expect(livePzFormular(368, 'aktuell')).toEqual({
      action: 'https://ttvsh.tischtennislive.de/default.aspx?L1=Ergebnisse&L2=LivePZ&Action=Filter',
      felder: { Typ: '1', Verein: '368', Geschlecht: '0', Alter: '0', Datum: '0', SpielBer: '1' },
    });
    expect(livePzFormular(368, '20260811').felder.Datum).toBe('20260811');
  });
  it('begrenzt sehr lange Eingaben', () => {
    const viele = Array.from({ length: 3000 }, (_, i) => `${i + 1}\tName${i}, Vor\tVerein\t${1000 + (i % 900)}`).join('\n');
    expect(listeLesen({ text: viele }).length).toBe(2000);
  });
});

describe('Zuordnung zu Teilnehmenden', () => {
  const zeilen = listeLesen({ html: HTML });
  const passt = (a: string, b: string) => vereinAehnlich(a, b) >= 0.75;
  it('ordnet „Nachname, Vorname“ tolerant zu (Umlaute, Bindestrich, Groß/klein)', () => {
    expect(nameNormal('Hans-Peter Müller')).toBe('hans peter mueller');
    const a = zuordnen({ id: 'a', vorname: 'hans peter', nachname: 'JENSEN', verein: 'Collegia Jübek' }, zeilen, passt);
    expect(a.vorschlag?.nr).toBe(22496);
    const b = zuordnen({ id: 'b', vorname: 'Anna', nachname: 'Mueller', verein: '' }, zeilen, passt);
    expect(b.vorschlag?.wert).toBe(1388);
  });
  it('zwei gleichnamige Personen: kein Vorschlag, beide zur Auswahl', () => {
    const c = zuordnen({ id: 'c', vorname: 'Uwe', nachname: 'Schmidt', verein: 'TuS Collegia Jübek' }, zeilen, passt);
    expect(c.vorschlag).toBeNull();
    expect(c.treffer).toHaveLength(2);
  });
  it('kein Treffer, Teiltreffer nur mit passendem Verein als Vorschlag', () => {
    expect(zuordnen({ id: 'd', vorname: 'Ole', nachname: 'Petersen', verein: '' }, zeilen, passt).treffer).toEqual([]);
    const zw: ListenZeile[] = [{ name: 'Meier, Jan Ole', verein: 'TSV Kropp', wert: 1500, stern: false, klammer: false, nr: null }];
    expect(zuordnen({ id: 'e', vorname: 'Jan', nachname: 'Meier', verein: 'TSV Kropp' }, zw, passt).vorschlag?.wert).toBe(1500);
    expect(zuordnen({ id: 'e', vorname: 'Jan', nachname: 'Meier', verein: 'SV Hagen' }, zw, passt).vorschlag).toBeNull();
  });
  it('dieselbe Zeile aus zwei eingefügten Listen zählt einmal', () => {
    const doppelt = [...zeilen, ...zeilen];
    expect(zuordnen({ id: 'a', vorname: 'Hans-Peter', nachname: 'Jensen', verein: '' }, doppelt, passt).vorschlag?.nr).toBe(22496);
  });
});

describe('Vermerk, Einstellung und Stichtage', () => {
  it('liest Einstellung und Vermerk streng', () => {
    expect(wertungLesen({ quelle: 'qttr', stand: '20260811' }, STANDARD_WERTUNG)).toEqual({ quelle: 'qttr', stand: '20260811' });
    expect(wertungLesen({ quelle: 'x', stand: '2026' }, STANDARD_WERTUNG)).toEqual(STANDARD_WERTUNG);
    expect(wertungLesen(null, { quelle: 'eigen', stand: 'aktuell' })).toEqual(STANDARD_WERTUNG);
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1500, stern: true, nr: 5 })).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1500, stern: true, nr: 5 });
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '30.11.2026', wert: 1500 })).toBeUndefined();
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 99999 })).toBeUndefined();
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1, nr: -1, klammer: 'ja', x: '<script>' })).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1 });
    expect(abgleichLesen(null)).toBeNull();
  });
  it('geprüft nur bei gleicher Quelle, passendem Stand und unverändertem Wert', () => {
    const a = abgleichAusZeile({ name: '', verein: '', wert: 1500, stern: false, klammer: true, nr: 7 }, STANDARD_WERTUNG, new Date(2026, 10, 30), 1500);
    expect(a).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1500, klammer: true, nr: 7 });
    expect(geprueft({ ttr: 1500, abgleich: a }, STANDARD_WERTUNG)).toBe(true);
    expect(geprueft({ ttr: 1520, abgleich: a }, STANDARD_WERTUNG)).toBe(false);
    expect(geprueft({ ttr: 1500, abgleich: a }, { quelle: 'qttr', stand: 'aktuell' })).toBe(false);
    expect(geprueft({ ttr: 1500, abgleich: a }, { quelle: 'livepz', stand: '20260811' })).toBe(false);
    expect(geprueft({ ttr: 1500, abgleich: a }, { quelle: 'eigen', stand: 'aktuell' })).toBe(false);
  });
  it('Stichtage 11.02./05./08./12., neuester zuerst', () => {
    expect(stichtage(new Date(2026, 10, 30))).toEqual(['20260811', '20260511', '20260211', '20251211']);
    expect(stichtage(new Date(2026, 11, 11))[0]).toBe('20261211');
    expect(stichtage(new Date(2027, 0, 5), 2)).toEqual(['20261211', '20260811']);
    expect(standText('20260811')).toBe('11.08.2026');
    expect(standText('aktuell')).toBe('aktuell');
  });
});

describe('Turnier: Einstellung, Übernahme, Hinweis vor der Auslosung', () => {
  function turnier() {
    const b = new Baukasten();
    b.e(ART.turnierAngelegt, { name: 'T', angaben: ['ttr'] });
    b.spieler('a', 1500, 'TuS Collegia Jübek');
    b.spieler('b', 1300, 'TuS Collegia Jübek');
    b.e(ART.spielerAngelegt, { id: 'h', vorname: 'H', nachname: 'Hobby', verein: '', ttr: 1025, ttrGeschaetzt: true });
    b.e(ART.spielerAngelegt, { id: 'l', vorname: 'L', nachname: 'Leitung', verein: '', begleitung: true });
    b.konkurrenz('k', {}, ['a', 'b', 'h']);
    return b;
  }
  it('Standard LivePZ aktuell, Leitung kann umstellen, Helfer nicht', () => {
    const b = turnier();
    expect(b.z.wertung).toEqual({ quelle: 'livepz', stand: 'aktuell' });
    b.e(ART.turnierDaten, { wertung: { quelle: 'qttr', stand: '20260811' } }, HELFER);
    expect(b.z.wertung.quelle).toBe('livepz');
    b.e(ART.turnierDaten, { wertung: { quelle: 'qttr', stand: '20260811' } });
    expect(b.z.wertung).toEqual({ quelle: 'qttr', stand: '20260811' });
  });
  it('zählt Ungeprüfte (ohne Hobby und Begleitung) und übernimmt Wert samt Vermerk', () => {
    const b = turnier();
    const k = () => b.z.konkurrenzen.k!;
    expect(ungeprueftIn(b.z, k())).toBe(2);
    b.e(ART.spielerGeaendert, { id: 'a', ttr: 1543, abgleich: { quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1543, nr: 22496 } });
    expect(b.z.spieler.a!.ttr).toBe(1543);
    expect(b.z.spieler.a!.abgleich?.nr).toBe(22496);
    expect(ungeprueftIn(b.z, k())).toBe(1);
    // Von Hand geändert → wieder ungeprüft
    b.e(ART.spielerGeaendert, { id: 'a', ttr: 1600 });
    expect(ungeprueftIn(b.z, k())).toBe(2);
    // Eigene Werte → kein Hinweis
    b.e(ART.turnierDaten, { wertung: { quelle: 'eigen', stand: 'aktuell' } });
    expect(ungeprueftIn(b.z, k())).toBe(0);
  });
  it('Hobbyspieler mit amtlichem Wert: geschätzt fällt weg', () => {
    const b = turnier();
    b.e(ART.spielerGeaendert, { id: 'h', ttr: 1180, ttrGeschaetzt: false, abgleich: { quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1180 } });
    expect(b.z.spieler.h!.ttrGeschaetzt).toBe(false);
    expect(ungeprueftIn(b.z, b.z.konkurrenzen.k!)).toBe(2);
  });
  it('ungültiger Vermerk wird ignoriert, null entfernt ihn', () => {
    const b = turnier();
    b.e(ART.spielerGeaendert, { id: 'b', abgleich: { quelle: 'livepz', stand: 'x', am: '2026-11-30', wert: 1 } });
    expect(b.z.spieler.b!.abgleich).toBeUndefined();
    b.e(ART.spielerGeaendert, { id: 'b', abgleich: { quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1300 } });
    expect(b.z.spieler.b!.abgleich?.wert).toBe(1300);
    b.e(ART.spielerGeaendert, { id: 'b', abgleich: null });
    expect(b.z.spieler.b!.abgleich).toBeNull();
  });
});

describe('TTVSH-Vereinsliste', () => {
  it('Datei ist vollständig, eindeutig und sortiert lesbar', () => {
    expect(TTVSH.stand).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(TTVSH.vereine.length).toBeGreaterThan(350);
    expect(new Set(TTVSH.vereine.map((v) => v.nr)).size).toBe(TTVSH.vereine.length);
    for (const v of TTVSH.vereine) {
      expect(Number.isInteger(v.nr) && v.nr > 0).toBe(true);
      expect(v.name.trim()).toBe(v.name);
      expect(v.name.length).toBeGreaterThan(1);
    }
    expect(vereinNachName('tus collegia jübek')?.nr).toBe(368);
    expect(vereinNachName('ABC Wesseln')?.nr).toBe(434);
  });
  it('Sammelposten und Kreisverbände kommen nicht in die Vorschläge', () => {
    expect(istSammelposten({ nr: 5139, name: 'Gastverein' })).toBe(true);
    expect(istSammelposten({ nr: 2908, name: 'KTTV Kiel' })).toBe(true);
    expect(istSammelposten({ nr: 368, name: 'TuS Collegia Jübek' })).toBe(false);
    const v = vereinsVorschlaege(['Mein Verein']);
    expect(v[0]).toBe('Mein Verein');
    expect(v).toContain('TuS Collegia Jübek');
    expect(v).not.toContain('Gastverein');
    expect(v).not.toContain('KTTV Kiel');
    expect(vereinsVorschlaege([], false)).toEqual([]);
  });
  it('findet abgekürzte und frei getippte Vereinsnamen', () => {
    expect(vereinNormal('Blau Gelb Angeln e.V')).toBe('blau gelb angeln');
    expect(vereinZuordnen('Polizei SV Neumünster')?.nr).toBe(564);
    expect(vereinZuordnen('Collegia Jübek')?.nr).toBe(368);
    expect(vereinZuordnen('FC Bayern München')).toBeNull();
    expect(vereinVorschlaege('Kieler')[0]?.name).toMatch(/^Kieler/);
  });
  it('liest die Vereinsauswahl aus dem Seitenquelltext und vergleicht', () => {
    const quelltext = `<form><select name="Typ"><option value="0">Verband</option></select>
      <select name="Verein" id="x" class="y"><option value="0">bitte wählen</option><option value="434">ABC Wesseln</option>
      <option value="368" selected>TuS Collegia J&uuml;bek</option><option value="9999">Neuer &amp; Verein</option>
      <option value="2">ATSV Stockelsdorf</option></select></form>`;
    const liste = vereinslisteLesen(quelltext);
    expect(liste).toEqual([
      { nr: 434, name: 'ABC Wesseln' },
      { nr: 2, name: 'ATSV Stockelsdorf' },
      { nr: 9999, name: 'Neuer & Verein' },
      { nr: 368, name: 'TuS Collegia Jübek' },
    ]);
    const v = vereinslistenVergleich([{ nr: 434, name: 'ABC Wesseln' }, { nr: 2, name: 'ATSV Stockelsd.' }, { nr: 1, name: 'Weg' }], liste);
    expect(v.neu.map((x) => x.nr)).toEqual([9999, 368]);
    expect(v.entfallen.map((x) => x.nr)).toEqual([1]);
    expect(v.umbenannt).toEqual([{ nr: 2, alt: 'ATSV Stockelsd.', neu: 'ATSV Stockelsdorf' }]);
    expect(v.gleich).toBe(1);
    const datei = JSON.parse(vereinslisteDatei(liste, '2027-08-15'));
    expect(datei).toEqual({ quelle: TTVSH.quelle, stand: '2027-08-15', vereine: liste });
    expect(entitaeten('&#252;&#xFC;&unbekannt;')).toBe('üü&unbekannt;');
  });
  it('Alter der Liste', () => {
    expect(standAlterTage('2026-11-28', new Date(Date.UTC(2027, 10, 28)))).toBe(365);
    expect(standAlterTage('kaputt')).toBe(Infinity);
  });
});

describe('Handbuch', () => {
  it('hat das Kapitel zum Abgleich mit der jährlichen Aktualisierung', () => {
    const k = HANDBUCH.find((x) => x.id === 'abgleich');
    expect(k?.abschnitte.map((a) => a.titel)).toContain('Vereinsliste aktualisieren (einmal im Jahr)');
  });
});
