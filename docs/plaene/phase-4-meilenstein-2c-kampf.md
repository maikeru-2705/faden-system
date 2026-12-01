# Phase 4, Meilenstein 2c – Kampf vervollständigen und Kampfszene

> **Stand:** 2026-12-01 · Entscheidungen E-78 bis E-83 in [00](../specs/00-vision-und-entscheidungen.md) · Grundlage: [06](../specs/06-plattform-mvp.md) M3, [04](../specs/04-lore-mechaniken.md)

## Reihenfolge (Autor, 2026-12-01)
1. **2c-1 Kampfablauf:** Gegnerzug-Vorschläge, Auren, Phasen-Effekte, Verstärkung, Sieg.
2. **2c-2 Kampfszene:** Fire-Emblem-artige Szene bei jedem Schlagabtausch.
3. **2c-3 Sonderaktionen:** Lied, Heilende Hand, Kristallwolke, Omnis' Seiten, Benennen … (eigene Runde mit Fragen).

## Entscheidungen
**Vom Autor:**
- **E-78 Gegnerphase: vorschlagen, SL bestätigt.**
  - Für jeden Gegner, der noch handeln kann, schlägt die Plattform Zug und Ziel nach seinem Verhalten vor und zeigt die Vorhersage.
  - Die SL klickt „Ausführen“ (einzeln) oder „Alle ausführen“. Sie kann stattdessen auch von Hand ziehen.
  - Jeder Schritt lässt sich zurücknehmen.
- **E-81 Bilder für die Kampfszene in der Werkstatt:**
  - Die SL ordnet Erben, Spielerfiguren und Gegnervorlagen je ein Bild zu (z. B. die PNGs aus dem Vault).
  - Bilder liegen in `daten/bilder/`, nicht im Repo, und gehen nur an Angemeldete.
  - Ohne Bild: gestaltete Silhouette mit Kürzel.
- **E-82 Kampfszene je Spieler:**
  - Standard „an“. Jeder stellt für sich „nur Bosse“ oder „aus“ ein.
  - Überspringen per Klick, Leertaste oder Esc.

**Von mir vorgeschlagen (bitte prüfen):**
- **E-79 Verhalten der Gegner:**
  - `angreifen`: bestes Ziel in Bewegungs- plus Waffenreichweite. Bewertung: erwarteter Schaden, Bonus für einen möglichen Sieg, minus halber erwarteter Gegenschaden; bei Gleichstand der kürzere Weg. Ist kein Ziel erreichbar, rückt er auf das nächste Ziel vor.
  - `halten`: bleibt stehen, greift an, wer in Reichweite ist.
  - `bereich_bewachen`: bewegt sich nur bis 3 Felder um seinen Startpunkt und greift an, wer dort hineinkommt.
  - `ignoriert`: wartet.
  - Gegner greifen niemanden am Boden an (01 §5).
- **E-80 Verstärkung und Sieg:**
  - Verstärkungswellen **ohne Bedingung** erscheinen zu Beginn der Gegnerphase ihrer Runde auf ihrem Feld. Ist es besetzt, nehmen sie das nächste freie, betretbare Feld.
  - Wellen **mit Bedingung** bleiben bei der SL (Knopf „aufs Feld“).
  - Sind alle Gegner besiegt und keine bedingungslose Verstärkung mehr ausstehend, zeigt die SL-Ansicht „Sieg?“ mit der Siegbedingung. Beenden bleibt Sache der SL.
- **E-83 Auren und Phasen-Effekte automatisch:**
  - Auren wirken auf Verbündete bzw. Gegner im Radius (nicht auf sich selbst). Sie zählen in der Vorhersage und im Kampf; eine Einheit am Boden strahlt nichts aus.
  - Phasen-Effekte wirken zu Beginn der eigenen Phase und stehen im Protokoll:
    - Heilen in %: ohne Radius nur sich selbst, mit Radius die Verbündeten darin.
    - Erstarrung −1: die Verbündeten im Radius.

## Schritte
| # | Schritt | Fertig, wenn | Stand |
|---|---|---|---|
| A | Spiellogik 2c-1 | Tests: Auren in der Vorhersage, Phasen-Heilung/Erstarrung, Verstärkung pünktlich und auf freiem Feld, Vorschläge je Verhalten, „Alle ausführen“, Rückgängig | ✅ |
| B | Oberfläche 2c-1 | im Browser: Gegnerphase mit Vorschlägen durchgespielt, Sieg-Hinweis | ✅ |
| C | Kampfszene 2c-2 | Bilder in der Werkstatt, Szene für alle, Einstellung je Spieler, Überspringen | ✅ |
| D | Doku | Anleitung, Spezifikation 06 M3 abgehakt | ✅ |
| E | 2c-3a FE-Grundlagen | Gegenstände, Tauschen, Retten/Absetzen, Türen/Truhen/Hebel, Fähigkeiten als Knopf; Tests und Browser | ✅ |
| F | 2c-3b Fähigkeiten | nach der Überarbeitung der Heldinnen- und Gegnerfähigkeiten: Wirkungen, Flächen, Proben, KI-Vorschläge; Omnis’ Seiten, Benennen, Fäden | offen |
