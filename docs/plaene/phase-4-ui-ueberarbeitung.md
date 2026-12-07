# Phase 4 – UI-Überarbeitung

> **Stand:** 2026-12-01 · Entscheidungen E-88 bis E-90 in [00](../specs/00-vision-und-entscheidungen.md)

## Ziel
Die Oberfläche wirkt bisher „zusammengesetzt und chaotisch“ (Autor). Ziel ist eine ruhige, einheitliche Oberfläche, die beim Spielen sofort zeigt, was passiert. Vorbild ist das Gefühl klassischer Taktik-Rollenspiele: Befehlsmenü neben der Einheit, Vorhersagefenster, Phasenbanner, Bewegung, die man sieht.

## Entscheidungen (Autor, 2026-12-01)
- **E-88 Ruhiges Dunkel mit Gold:**
  - Die bisherige Farbwelt bleibt, wird aber einheitlich:
    - klare Knopfarten;
    - echte Symbole statt Emoji;
    - Karten und Abschnitte mit festen Abständen.
  - Rahmen und Goldakzente erinnern an klassische Spielmenüs, ohne schwere Verzierung.
  - Der helle Modus bleibt vollwertig.
- **E-89 Desktop und Tablet:**
  - Laptop und Desktop sind das Hauptziel. Tablet im Querformat ist per Touch spielbar.
  - Telefone nur zum Lesen (Protokoll, Bogen).
- **E-90 Rückmeldung durch Bewegung:**
  - Was passiert, soll man sehen:
    - Befehlsmenü neben der Einheit;
    - Vorhersage, die von der Seite hereingleitet;
    - Phasenbanner;
    - Hinweise am Rand für Handlungen anderer;
    - Einheiten, die über die Karte gleiten;
    - Treffer, die auf der Marke aufblitzen.
  - Alles respektiert „Bewegung reduzieren“ des Systems.

## Abweichungen und Ergebnis
- Das Befehlsmenü erscheint nicht direkt neben der Einheit, sondern auf der gegenüberliegenden Kartenseite auf ihrer Höhe: Direkt daneben verdeckte es im Test den Gegner, den man angreifen wollte.
- Der Charakterbogen behält das Layout aus 2b; er bekommt die neuen Bausteine über die gemeinsamen Stile mit. Die Erschaffung hat eine Fortschrittsleiste mit erledigten Schritten.
- Geprüft im Browser (Edge headless, SL und Spielerin getrennt): Banner, Zoom, Hinweiskarte, Befehlsmenü nach dem Ziehen, Zielwahl, Vorhersagefenster, Treffer auf der Karte, Esc, Nutzermenü, Gegnerphase, SL-Unterreiter, Werkstatt-Leiste mit Zoom und Tasten, heller Modus, 1024 × 768.

## Schritte
| # | Schritt | Inhalt | Stand |
|---|---|---|---|
| A | Grundlagen | Farb- und Abstandsstufen, Knopfarten (primär, normal, leise, Gefahr, Symbol), eigener Symbolsatz (SVG), Abschnitts- und Kartenbausteine, Fokus und Tastatur | erledigt |
| B | Kopfzeile | links Titel und Phase; Mitte Ansicht; rechts Musik (kompakt, Lautstärke im Aufklapper), Verbindung als Punkt, Nutzermenü (Abmelden darin); Einheiten-Chips und „Bedrohung“ wandern zur Karte | erledigt |
| C | Karte | Werkzeugleiste auf der Karte: Zoomen, Einpassen, Bedrohung; Mausrad-Zoom und Ziehen zum Verschieben (auch Touch); Hinweiskarte beim Überfahren (Gelände, Boni, Einheit); gleitende Bewegung der Marken; Porträts in den Marken, wenn ein Bild hinterlegt ist | erledigt |
| D | Spielablauf | Befehlsmenü neben der Einheit (Angreifen, Heilen, Gegenstand, Tauschen, Tragen, Öffnen, Fähigkeit, Warten); Ziele hervorheben; Vorhersagefenster gleitet ein; Seitenleiste nur noch Einheitenkarte, Protokoll, SL; SL-Reiter gegliedert (Runde · Begegnung · Spieler · Eingreifen) | erledigt |
| E | Rückmeldung | Phasenbanner, Randhinweise für Handlungen anderer, Treffer-Blitz auf Marken, Schadenszahl auf der Karte bei abgeschalteter Szene | erledigt |
| F | Werkstatt | Werkzeugleiste auf der Karte, aufklappbare Abschnitte, kompaktere Listen | erledigt |
| G | Figuren | Erschaffung mit Fortschrittsleiste und klareren Schritten, Bogen mit einheitlichen Karten | erledigt |
| H | Feinschliff | heller Modus (Abgrund u. a.), Anmelde- und Einladungsseite, Tablet-Prüfung (1024 × 768, Touch) | erledigt |
