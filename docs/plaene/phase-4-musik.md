# Phase 4 – Musik am Tisch

> **Stand:** 2026-12-01 · **fertig** · Entscheidungen E-75 bis E-77 in [00](../specs/00-vision-und-entscheidungen.md)

## Ziel
Die SL lädt eigene Musikdateien hoch, ordnet sie in Listen („Kampf“, „Boss“, „Erkundung“, „Lager“ …) und spielt sie ab. Alle hören dasselbe zur selben Zeit, auch wer später dazukommt. Jeder stellt seine Lautstärke selbst ein.

## Entscheidungen
- **E-75 Dateien auf dem PC der SL, nicht im Repo:**
  - Die Dateien liegen in `daten/musik/` (wie die Datenbank, nicht in git). Die Titelliste steht in der Datenbank.
  - Formate: MP3, OGG, M4A/AAC, WAV, Opus. Höchstens 60 MB pro Datei. Geprüft wird am Dateianfang, nicht an der Endung.
  - Nur angemeldete Personen können die Dateien abrufen, nur die SL lädt hoch.
  - YouTube- oder Spotify-Links gibt es nicht (nicht synchronisierbar, Nutzungsbedingungen).
- **E-76 Abspielen außerhalb des Spielprotokolls:**
  - Musik ist kein Spielstand: Sie steht nicht im Protokoll, und „Rückgängig“ betrifft sie nicht.
  - Der Server hält den Zustand: Titel, Startzeitpunkt bzw. Pause-Position, Liste, Wiederholen, Zufall. Er schickt ihn an alle und speichert ihn, damit ein Neustart nichts verliert.
- **E-77 Gleichlauf:**
  - Jeder Browser rechnet die Position aus der Serverzeit. Weicht sie um mehr als 0,75 s ab, springt er nach.
  - Der nächste Titel kommt vom Server: Die Länge wird beim Hochladen gemessen.
  - Beim Titelwechsel wird 1,5 s übergeblendet.
  - Lautstärke und Stumm speichert jeder Browser für sich.
  - Browser spielen Ton erst nach einem Klick, deshalb gibt es einmal pro Sitzung „Ton an“.

## Umfang
- **Server:**
  - Tabelle `musik`.
  - Hochladen: `PUT /api/sl/musik?name=…&liste=…&dauer=…`, Rohdaten, Typ `audio/*`.
  - Umbenennen, verschieben und löschen.
  - Abruf `GET /api/musik/:id` mit Range (Springen im Titel).
  - Steuerung über die Verbindung (`{typ:'musik', aktion}`): spielen, pause, weiter, nächster, stopp, wiederholen, zufall.
- **Web:**
  - Musikleiste in der Kopfzeile für alle: Titel, Lautstärke, Stumm, „Ton an“; für die SL zusätzlich ⏯ ⏭.
  - Musik-Fenster für die SL: Hochladen (mehrere Dateien), Listen mit Titeln, abspielen, umbenennen, Liste ändern, löschen.

## Schritte
| # | Schritt | Fertig, wenn | Stand |
|---|---|---|---|
| A | Server | Tests: Hochladen (nur SL, Formatprüfung, Größe), Abruf mit Range, Zustand an alle, automatischer nächster Titel, Löschen | ✅ |
| B | Web | im Browser hochgeladen, abgespielt; zweiter Browser hört mit, springt richtig | ✅ (±0,02 s) |
| C | Doku | Anleitung, README | ✅ |
