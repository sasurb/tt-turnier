# TTVSH-Vereinsliste aktualisieren (einmal im Jahr)

Die App kennt alle Vereine des Tischtennis-Verbands Schleswig-Holstein (TTVSH) mit ihrer Nummer auf TischtennisLive.
Die Liste steckt in der Datei `app/src/lib/daten/ttvsh-vereine.json` und wird für zwei Dinge gebraucht:

- **Vorschläge beim Eintippen des Vereins** – im Spielerpool, bei Teilnehmern, in der Online-Anmeldung und bei Gruppenanmeldungen.
- **LivePZ-Abgleich** – je Verein öffnet die App die passende Vereins-Rangliste auf TischtennisLive.

Vereine kommen und gehen (Neugründungen, Spielgemeinschaften, Umbenennungen). Deshalb wird die Liste **einmal im Jahr** erneuert,
am besten **im August** (nach dem Saisonbeginn am 1. Juli und dem Stichtag 11.08.).

## Woran erinnert mich das?

- **GitHub** legt jedes Jahr am **15. August** automatisch einen Eintrag unter *Issues* an: „Vereinsliste TTVSH aktualisieren“.
  GitHub schickt dir dazu eine Benachrichtigung (je nach Einstellung auch per Mail). Der Eintrag enthält diese Checkliste.
- **In der App** zeigt *Verwaltung → Vereinsliste TTVSH* einen roten Hinweis, sobald die Liste älter als 365 Tage ist.

## Schritt für Schritt (ca. 10 Minuten, am PC)

### 1. Seitenquelltext der LivePZ-Seite kopieren

1. In der App als Administrator anmelden und oben im Konto-Menü **Verwaltung** öffnen.
2. Den Abschnitt **Vereinsliste TTVSH** aufklappen und **LivePZ-Seite öffnen** anklicken.
   (Oder direkt: <https://ttvsh.tischtennislive.de/default.aspx?L1=Ergebnisse&L2=LivePZ>)
3. Falls TischtennisLive fragt, bestätigen, dass du ein Mensch bist. Warten, bis die Seite „LivePZ – Ranglisten“ mit dem Filter (Verein, Geschlecht, Alter …) zu sehen ist.
4. Den **Seitenquelltext** anzeigen:
   - Chrome, Edge, Firefox: **Strg + U** (Mac: **Cmd + Option + U**),
   - oder Rechtsklick auf eine freie Stelle → **Seitenquelltext anzeigen**.
   Es öffnet sich ein neuer Tab mit viel HTML-Text.
5. In diesem Tab **alles markieren** (Strg + A) und **kopieren** (Strg + C).

### 2. In der App prüfen und die Datei erzeugen

6. Zurück zur App (Verwaltung → Vereinsliste TTVSH) in das Feld **Seitenquelltext hier einfügen** klicken und **einfügen** (Strg + V).
7. **Prüfen** anklicken. Die App liest die Vereinsauswahl und zeigt z. B. „3 neu · 1 entfallen · 2 umbenannt · 383 unverändert“.
   Mit den aufklappbaren Listen siehst du, was sich geändert hat.
   - Meldet die App „keine Vereinsauswahl gefunden“, war es nicht der komplette Quelltext – Schritt 4 und 5 wiederholen.
   - Steht dort „Keine Änderungen“, bist du fertig.
8. **Datei herunterladen** anklicken. Im Download-Ordner liegt jetzt `ttvsh-vereine.json`.

### 3. Datei auf GitHub hochladen

9. <https://github.com/Sasurb/tt-turnier/tree/main/app/src/lib/daten> öffnen (bei GitHub angemeldet).
10. Oben rechts **Add file → Upload files** wählen.
11. Die Datei `ttvsh-vereine.json` aus dem Download-Ordner in das Fenster ziehen (der Name muss genau so lauten – sie ersetzt die alte Datei).
12. Unten bei *Commit changes* als Text z. B. „Vereinsliste TTVSH aktualisiert“ eintragen, **Commit directly to the main branch** lassen und **Commit changes** anklicken.

### 4. Kontrollieren

13. Unter **Actions** laufen jetzt „Tests“ und „Veröffentlichen“ (dauert einige Minuten). Beide sollten grün werden.
    Die Tests prüfen die Datei (jede Nummer nur einmal, mindestens 350 Einträge, gültiger Stand).
14. Danach in der App die Seite neu laden: *Verwaltung → Vereinsliste TTVSH* zeigt das neue Datum.
15. Die **Zentrale-App (Android)** bekommt die Liste mit der nächsten APK: unter *Actions → Zentrale (Android) → Run workflow* starten und die neue APK installieren (docs/zentrale.md).
16. Den Issue „Vereinsliste TTVSH aktualisieren“ auf GitHub schließen.

## Alternative ohne Verwaltung

Den kopierten Seitenquelltext als Textdatei speichern und Claude im Projekt „Tischtennis“ geben („Vereinsliste aktualisieren“).
Claude erzeugt die Datei, prüft sie mit den Tests und lädt sie hoch.

## Hinweise

- Vereinsnamen und -nummern sind keine personenbezogenen Daten. Die App ruft TischtennisLive nie selbst ab (dort gibt es eine Bot-Prüfung).
- Sammelposten wie „Gastverein“, „anderer Verband“, „ATTV/DTTB“ und die Kreisverbände („KTTV …“) bleiben in der Liste, erscheinen aber nicht als Vorschlag beim Eintippen.
- Wer die App für einen anderen Verband betreibt, kann die Datei genauso ersetzen; das Format ist `{ "quelle", "stand": "JJJJ-MM-TT", "vereine": [{ "nr", "name" }] }`.
