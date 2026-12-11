# Phase 4, Meilenstein 2a – Werkstatt: Karten- und Begegnungs-Editor

> **Stand:** 2026-12-01 · **fertig** · Entscheidungen E-66 bis E-68 in [00](../specs/00-vision-und-entscheidungen.md) · Grundlage: [07](../specs/07-karten-tile-editor.md) §2, [06](../specs/06-plattform-mvp.md) M4

## Ziel
Die SL baut Karten und Begegnungen **im Browser**, ohne Code anzufassen, und startet sie direkt im Spiel. Damit werden später die 23 Kampfkarten der Kampagne umgebaut (Phase 6).

## Entscheidungen (Autor, 2026-12-01)
- **E-66 Inhalte als Dateien im Repo:** Karten und Begegnungen liegen als lesbare JSON-Dateien in `inhalte/karten/` und `inhalte/begegnungen/` (eine Datei je ID, Zeilen des Rasters je eine Textzeile). Der Server liest sie beim Start und schreibt sie beim Speichern; versioniert wird mit git. Die vier Karten und vier Begegnungen des One-Shots ziehen aus den TS-Dateien dorthin um.
- **E-67 Schlanker Editor mit Vorlagebild:** Gelände malen (Pinsel, Rechteck, Füllen), Radierer, Pipette, Zonen, einfache Objekte, Größe ändern, Rückgängig/Wiederholen, Vorlagebild unterlegen. Das Vorlagebild wählt die SL **lokal** aus (z. B. das SVG aus dem Vault); es verlässt den Browser nicht, gespeichert wird nur seine Ausrichtung. Objekt-Interaktionen, Varianten und „Als Spieler ansehen“ folgen später.
- **E-68 Spieler sehen keine SL-Notizen:** Spieler erhalten Karten und Begegnungen ohne Sonderregeln, Gegner-Notizen und 5e-Bezug.

## Umfang
1. **Inhalte laden und speichern** (`packages/content`):
   - `kernDaten()` (browser-tauglich, ohne Karten/Begegnungen) und `@faden/content/dateien` (nur Node): Ordner lesen, eine Datei atomar schreiben, löschen. IDs nur `[a-z0-9_]`, also keine Pfade.
   - Prüfung wie bisher über `loadContent` (Legende, Zonen, Gegner auf betretbaren Feldern …).
2. **Server:**
   - `willkommen` enthält die Inhalte (SL voll, Spieler ohne Notizen).
   - `PUT`/`DELETE /api/sl/karten/:id` und `/api/sl/begegnungen/:id`: nur SL, Origin-Prüfung, Prüfung gegen alle anderen Inhalte, Fehlermeldungen als Liste.
   - Danach `{typ:'inhalt'}` an alle Verbindungen.
   - Löschen einer Karte, die eine Begegnung nutzt, oder der laufenden Begegnung wird abgelehnt.
3. **Web:**
   - Der Spielbildschirm bezieht Karten/Begegnungen live vom Server.
   - Neue SL-Ansicht **Werkstatt** (Umschalter in der Kopfzeile) mit Karten- und Begegnungs-Editor.
   - **Karten-Editor:**
     - Liste, neu, umbenennen, Größe ändern an allen vier Rändern (verschiebt Zonen, Objekte und die Gegner aller Begegnungen dieser Karte).
     - Palette aus den Geländearten.
     - Werkzeuge Pinsel / Rechteck / Füllen / Pipette / Radierer.
     - Zonen anlegen und Felder per Klick zuordnen.
     - Objekte setzen und löschen.
     - Vorlagebild mit Verschieben, Skalieren, Deckkraft.
     - Rückgängig/Wiederholen.
     - Speichern mit Prüfergebnis.
   - **Begegnungs-Editor:**
     - Karte wählen; Name, Ort, Schwierigkeit, Siegbedingung, Sonderregeln.
     - Startzonen ankreuzen.
     - Gegner aus Vorlage + Stufe + Verhalten per Klick setzen, versetzen, löschen.
     - Verstärkungen (Runde, Vorlage, Stufe, Anzahl, Zone).
     - **Budget live** (Gegnerkraft ÷ Gruppenkraft gegen das Ziel der Schwierigkeit, 08 §5).
     - „Im Spiel starten“.
4. **Rechner** (`apps/calculator`) bekommt die Begegnungen beim Bauen aus `inhalte/`.

## Schritte
| # | Schritt | Fertig, wenn | Stand |
|---|---|---|---|
| A | Inhalte als Dateien | One-Shot-Daten in `inhalte/`, alle Skripte/Tests laufen unverändert, Tests für Laden/Schreiben | ✅ |
| B | Server-API + Live-Inhalte | Tests: SL speichert, Spieler 403, ungültige ID/Karte 400 mit Meldung, Löschen in Benutzung 409, Broadcast, Spieler ohne Notizen | ✅ (dazu `POST /api/sl/inhalte` für mehrere Änderungen auf einmal) |
| C | Karten-Editor | Werkzeuge als reine Funktionen getestet (Füllen, Rechteck, Größe ändern); im Browser eine Karte gebaut und gespeichert | ✅ |
| D | Begegnungs-Editor | im Browser eine Begegnung gebaut, Budget angezeigt, gestartet und gespielt | ✅ |
| E | Doku | Anleitung „Werkstatt“, Spezifikation 07 abgehakt, README | ✅ |

## Später (Meilenstein 2b+)
Objekt-Interaktionen (Tür, Truhe, Hebel), Kartenvarianten, „Als Spieler ansehen“, Kristallwolke mit Wachstum, Einheiten-Editor (Werte überschreiben), Figurenerschaffung und Stufenaufstieg, Gegner-Vorschläge, Auren.
