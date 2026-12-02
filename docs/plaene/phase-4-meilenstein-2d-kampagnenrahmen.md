# Phase 4 – Meilenstein 2d: Kampagnenrahmen

> **Stand:** 2026-12-02 · Entscheidungen E-100 bis E-105 in [00](../specs/00-vision-und-entscheidungen.md) · offene Punkte aus [06](../specs/06-plattform-mvp.md) M1, M2, M5

## Entscheidungen (Autor, 2026-12-02)
- **E-100 Kapitel und Lager (E-33, 01 §7) mit Wunden (01 §5.3):**
  - **Was bleibt:** HP, Haltbarkeit und Erstarrung der Spielerfiguren bleiben zwischen den Begegnungen erhalten.
  - **Am Boden bei Kampfende:** Wer am Kampfende am Boden liegt, steht mit 1 HP auf, ohne Wunde.
  - **Rückzug:** 1 Wunde, und die Figur kommt mit 1 HP zurück.
  - **Wunde:** −20 % max HP je Wunde. Mit 2 Wunden kann die Figur bis zum Lager nicht eingesetzt werden.
  - **Lager:** Die SL schlägt es auf, außerhalb einer Begegnung. Danach ist alles wieder voll, Wunden und Erstarrung sind weg.
  - **Erben (One-Shot):** Sie beginnen jede Begegnung frisch. Das wird beim Umbau des One-Shots entschieden.
- **E-101 Sicherung:** Die SL lädt mit einem Klick eine Kopie der Datenbank herunter (Stand, Protokoll, Figuren, Spieler). Musik, Bilder und Klänge liegen als Dateien in `daten/` und werden wie bisher mitkopiert.
- **E-102 Szenen-Bibliothek:**
  - In der Werkstatt gibt es einen eigenen Reiter „Szenen“: Titel, Text, Bild und optional ein Musiktitel.
  - Die Daten liegen in `inhalte/szenen/`, die Bilder in `daten/bilder/`.
  - Im Spiel zeigt die SL eine Szene allen oder einzelnen Spielern und beendet sie wieder.
  - Spieler bekommen den Text erst, wenn die Szene ihnen gezeigt wird.
- **E-103 Flüstern und Proben anfordern:**
  - **Flüstern:** Der Chat kann an einzelne Spieler gehen; nur sie und die SL sehen es.
  - **Proben anfordern:** Die SL fordert eine Probe an (Figur, Wert, Schwierigkeit). Der Spieler sieht die Chance und würfelt selbst; das Ergebnis steht im Protokoll.
- **E-104 Aufstellung (FE-Vorbereitung):** Nach dem Start einer Begegnung stellen die Spieler ihre Einheiten innerhalb der Startzone um (Tauschen erlaubt). Die SL beginnt dann den Kampf, und das Phasenbanner läuft.
- **E-105 Kartenbild:**
  - Eine Karte kann ein gemaltes Bild (PNG, JPEG, WebP) als Hintergrund bekommen. Es wird im Karten-Editor hochgeladen und liegt in `daten/bilder/` als `karte_<id>`.
  - Im Spiel liegt das Bild unter dem Raster, das Gelände wird dann nur noch angedeutet; Deckkraft einstellbar.
  - Das ist etwas anderes als das Vorlagebild zum Abpausen.

## Schritte
| # | Schritt | Stand |
|---|---|---|
| 1 | Kapitel, Lager, Wunden | erledigt |
| 2 | Sicherung | erledigt |
| 3 | Kartenbild | erledigt |
| 4 | Szenen-Bibliothek | erledigt |
| 5 | Flüstern, Proben anfordern, Aufstellung | erledigt |
| 6 | Doku (00, 01, 06, Anleitung) | erledigt |
