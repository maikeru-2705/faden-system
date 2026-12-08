# Inhalte: Karten, Begegnungen, Figuren und Gegner

Diese Dateien schreibt die Plattform (SL-Ansicht im Browser: **Werkstatt** bzw. **Figuren**). Man kann sie auch von Hand bearbeiten. Danach den Server neu starten. Geprüft wird beim Laden (`npm run check`).

- `karten/<id>.json`: Kampfkarten als Textraster (E-56; [07](../docs/specs/07-karten-tile-editor.md) §5b).
- `begegnungen/<id>.json`: Begegnungen auf diesen Karten (E-57).
- `szenen/<id>.json`: Szenen.
- `faehigkeiten/`, `kampfkuenste/`: eigene Fähigkeiten und Kampftechniken (zu den eingebauten hinzu).
- `figuren/<id>.json`: Erben, Begleiter, NSCs – einzelne Figuren mit fester Stufe (E-135).
- `gegner/<id>.json`: Gegnervorlagen, skalieren mit der Stufe (E-135).
- `kategorien/<id>.json`: Kategorien für Figuren und Gegnervorlagen (Name, Farbe, Reihenfolge, Art `figur` oder `vorlage`; E-136). Jede Figur und jede Vorlage nennt ihre `kategorie`.

Die ID ist zugleich der Dateiname. Erlaubt sind `a–z`, `0–9` und `_`.

## Karten
- Koordinaten `[x, y]`: x = Spalte von links, y = Zeile von oben, beide ab 0. 1 Feld = 3 m (E-31).
- **Standardlegende:**

  | Zeichen | Gelände |
  |---|---|
  | `.` | Ebene |
  | `,` | Beet |
  | `:` | Trümmer |
  | `s` | Sand |
  | `W` | Wald |
  | `S` | Deckung (Säule, Schläfer, Kristalltote, Kisten) |
  | `F` | Festung/Tor |
  | `T` | Treppe |
  | `-` | Hängesteg |
  | `~` | Abgrund/Leere |
  | `#` | Mauer/Fels |
  | `x` | Stillstaub |
  | `r` | Riss-Rand/Klippe |
  | `w` | Flachwasser |

  Die Geländewerte stehen in `packages/content/src/data/gelaende.ts`.
- `vorlage`: die alte SVG-Karte im Vault (`Art/Karten/Kampfkarten/…`). `vorlageAusrichtung` speichert, wie die Werkstatt sie unterlegt.

## Begegnungen
- One-Shot: 4 Erben auf Stufe 38. Das Budget steht in [08](../docs/specs/08-umbau-kampagne.md) §5 (`begegnungsBudget`) und wird in der Werkstatt live angezeigt.
- `regeln`, Gegner-`notiz` und `alt5e` sieht nur die SL (E-68).
