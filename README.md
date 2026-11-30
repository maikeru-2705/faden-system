# Faden-System (Arbeitsname)

Ein taktisches Rollenspiel nach dem Vorbild moderner Fire-Emblem-Spiele (Referenz: *Fire Emblem: Fortune's Weave*) für eine Gruppe am Tisch oder online – und die selbst gehostete Plattform, auf der man es spielt. Entstanden für die Kampagne **„Wunsch und Wille“** und ihren One-Shot **„Die letzte Seite“** (Obsidian-Vault: `C:\Repos\Obsidian\campaign-wish-and-will`).

> **Stand 2026-11-30:** Nur Spezifikationen, noch kein Code. Einstieg: [`docs/specs/00-vision-und-entscheidungen.md`](docs/specs/00-vision-und-entscheidungen.md).

## Spezifikationen

| Nr. | Dokument | Inhalt | Status |
|---|---|---|---|
| 00 | [Vision und Entscheidungen](docs/specs/00-vision-und-entscheidungen.md) | Ziele, alle Grundsatzentscheidungen (E-xx), Glossar, Änderungsprotokoll | Entwurf |
| 01 | [Kernregeln](docs/specs/01-kernregeln.md) | Werte, Formeln, Vorhersage, Phasen, Gelände, 0 HP, Proben | Entwurf |
| 02 | [Klassen und Progression](docs/specs/02-klassen-und-progression.md) | Erschaffung, Klassenstufen, Wachstum, Ränge, EP | Entwurf |
| 03 | [Waffen, Gegenstände, Fähigkeiten](docs/specs/03-waffen-gegenstaende-faehigkeiten.md) | Waffen, Effektivität, Haltbarkeit, Kampfkünste, Gegnervorlagen | Entwurf |
| 04 | [Lore-Mechaniken](docs/specs/04-lore-mechaniken.md) | Erstarrung, Kristallwolke, Drehbuch, Todespunkte, Fäden, Benennen, Tiergestalten | Entwurf |
| 05 | [Plattform-Architektur](docs/specs/05-plattform-architektur.md) | Technik, Repo-Aufbau, Echtzeit, Hosting, Übernahme aus Aldgrove | Entwurf |
| 06 | [Plattform-MVP](docs/specs/06-plattform-mvp.md) | Funktionsumfang mit Abnahmekriterien | Entwurf |
| 07 | [Karten und Kachel-Editor](docs/specs/07-karten-tile-editor.md) | Kartenmodell, Editor, Maßstab, Umbau der 23 Karten | Entwurf |
| 08 | [Umbau von Kampagne und One-Shot](docs/specs/08-umbau-kampagne.md) | betroffene Vault-Dateien, Umrechnung 5e → neu, Erben | Entwurf |
| 09 | [Offene Fragen](docs/specs/09-offene-fragen.md) | alles, was noch entschieden werden muss | lebend |

## Fahrplan

| Phase | Inhalt | Stand |
|---|---|---|
| 1 | Spezifikationen | ✅ Entwurf fertig |
| 2 | Regeln ausarbeiten: Klassen, Waffen, Gegnervorlagen als Daten; Balance | offen |
| 3 | One-Shot umbauen (Erben, Gegner, Omnis-Kampf, Karten); Papier-Playtest | offen |
| 4 | Plattform-MVP ([06](docs/specs/06-plattform-mvp.md)) | offen |
| 5 | Plattform-Playtest mit dem One-Shot | offen |
| 6 | Kampagne umbauen, Arc 1 → 3 | offen |

## Arbeitsweise
- Sprache: Deutsch (Regeln, UI, Doku).
- Jede neue Grundsatzentscheidung → Zeile in `00` (E-xx) + Änderungsprotokoll.
- Offene Punkte → `09`; erledigt → nach `00` übertragen.
