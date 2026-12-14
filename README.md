# Faden-System (Arbeitsname)

Ein taktisches Rollenspiel nach dem Vorbild klassischer Taktik-Rollenspiele für eine Gruppe am Tisch oder online – und die selbst gehostete Plattform, auf der man es spielt. Entstanden für die Kampagne **„Wunsch und Wille“** und ihren One-Shot **„Die letzte Seite“**.

> **Stand 2026-12-01:** Regelkern mit Spieldaten, One-Shot umgebaut, **Plattform**: Kämpfe gemeinsam im Browser, jeder von zu Hause (Meilenstein 1); Karten und Begegnungen baut die SL in der **Werkstatt** (Meilenstein 2a); Spieler erschaffen ihre **Figuren** im Browser, sammeln EP und steigen auf (2b); die SL spielt **Musik** für alle im Gleichlauf. Einstieg: [`docs/specs/00-vision-und-entscheidungen.md`](docs/specs/00-vision-und-entscheidungen.md) · Einrichten und spielen: [`docs/anleitung-plattform.md`](docs/anleitung-plattform.md).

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
| 10 | [Einklang](docs/specs/10-einklang.md) | Gemeinsamer Angriff von Erbe und Schützling: Kernüberzeugungen, Einklang-Leiste, Leitmotive | Entwurf |

## Fahrplan

| Phase | Inhalt | Stand |
|---|---|---|
| 1 | Spezifikationen | ✅ Entwurf fertig |
| 2a | Regelkern + Daten: Klassen, Waffen, Gelände, Gegnervorlagen; Balance-Bericht, generiertes Regelwerk | ✅ erster Stand |
| 2b | Einklang (Erbe + Schützling), Fähigkeiten und Kampfkünste | ✅ erster Stand |
| 3 | One-Shot umbauen: Erben, Gegner, Karten, Begegnungen, Vault-Texte, Vorhersage-Rechner | ✅ fertig – Papier-Playtest steht aus |
| 4 | Plattform-MVP ([06](docs/specs/06-plattform-mvp.md)): Meilenstein 1 = gemeinsam kämpfen ([Plan](docs/plaene/phase-4-meilenstein-1.md)), 2a = Werkstatt für Karten und Begegnungen ([Plan](docs/plaene/phase-4-meilenstein-2a-werkstatt.md)), 2b = Figuren und Stufenaufstieg ([Plan](docs/plaene/phase-4-meilenstein-2b-figuren.md)), Musik ([Plan](docs/plaene/phase-4-musik.md)), 2c = Gegnerphase und Kampfszene ([Plan](docs/plaene/phase-4-meilenstein-2c-kampf.md)), UI-Überarbeitung ([Plan](docs/plaene/phase-4-ui-ueberarbeitung.md)), Fähigkeiten ([Plan](docs/plaene/phase-4-faehigkeiten-ueberarbeitung.md)), 2d = Kampagnenrahmen ([Plan](docs/plaene/phase-4-meilenstein-2d-kampagnenrahmen.md)); [Anleitung](docs/anleitung-plattform.md) | 🟡 1, 2a, 2b, Musik, 2c-1, 2c-2, 2c-3a, UI-Überarbeitung fertig; Fähigkeiten-Überarbeitung (E-95 bis E-99) fertig; 2d Kampagnenrahmen fertig; offen: 2c-3b Lore (Fäden, Benennen, Omnis), Umbau des One-Shots |
| 5 | Plattform-Playtest mit dem One-Shot | offen |
| 6 | Kampagne umbauen, Arc 1 → 3 | offen |

## Code

npm-Workspaces (E-39), TypeScript strict, Node 22+.

| Paket | Inhalt |
|---|---|
| `packages/shared` | Zufall (seedbar, aus Aldgrove), Hilfsfunktionen |
| `packages/rules` | Regelkern: Kampfwerte, Vorhersage, Schlagabtausch, Fähigkeiten-Effekte, Kampfkünste, Proben, Stufenaufstieg, EP, Bewegung, Am Boden / Todesproben |
| `packages/content` | Spieldaten (Zod-geprüft): Klassen, Waffen, Gelände, Fähigkeiten, Kampfkünste; Schemas und Prüfung für Karten, Begegnungen, Figuren, Gegner; `fixtures/` (One-Shot, nur für Tests); `starters/fantasy/` (Vorlage für neue Kampagnen) |
| `packages/game` | Live-Spiel: Spielstand, Ereignisse + Reducer, Befehle mit Regelprüfung (Bewegung, Angriff, Heilen, Phasen, SL-Eingriffe), Spielerfiguren (Erschaffung, EP, Aufstieg, Klassen, Inventar) |
| `apps/server` | Fastify + WebSocket, `node:sqlite`; Plattform (Konten, Kampagnen, Einladungen, `data/platform.db`), je Kampagne eigene Datenbank und Medien, Ereignisspeicher, Musik (Hochladen, Range, Gleichlauf), liefert die Web-App aus |
| `apps/calculator` | Vorhersage-Rechner für den Papier-Playtest: eine einzelne HTML-Seite mit eingebauten Inhalten (`npm run calculator`) |
| `apps/web` | React + Vite: Anmeldung, Übersicht und Assistent für neue Kampagnen; SVG-Karte, Einheiten-Panel mit Vorhersage, Protokoll/Chat/Proben, SL-Reiter, **Werkstatt** (Karten, Begegnungen, Szenen, Fähigkeiten, Bilder, Austausch) |

```sh
npm install
npm run check      # Typprüfung, Lint, Formatprüfung, Tests (wie die CI)
npm run format     # Code mit Prettier formatieren
npm run balance    # schreibt docs/balance/bericht.md
npm run rulebook   # schreibt docs/regelwerk/*.md aus den Daten
npm run sheets     # schreibt docs/boegen/*.md (Werteblöcke für den Vault)
npm run calculator # baut docs/rechner/vorhersage.html (Vorhersage-Rechner)

npm start          # Web-App bauen + Server auf http://127.0.0.1:8080
                   # erster Start: im Browser ein Konto anlegen (Einrichtungscode steht im Serverfenster)
npm run reset-password -- "<Konto>" "<neues Passwort>"   # vergessenes Passwort neu setzen
npm run web:dev    # Entwicklung: Vite mit Hot Reload (Server separat: npm run server)
```

Hosting über Tailscale Funnel, Einladen und Spielablauf: [`docs/anleitung-plattform.md`](docs/anleitung-plattform.md).

**Eigene Daten neben dem Code** (alles in `data/`, nicht im Repo, beim Sichern mitkopieren; ein älteres `daten/` gilt weiter). Das Repo enthält keine Inhalte – eine frisch geklonte Plattform startet leer (E-141):
- `data/platform.db`: Konten, Kampagnen, wer wo mitspielt, Einladungen.
- `data/campaigns/<id>/`: jede neue Kampagne mit eigener `faden.db` und eigenen Ordnern für Musik, Bilder, Klänge und Krit-Animationen.
- `data/faden.db` und die Ordner daneben: die Runde von vor den Konten; sie ist die Kampagne „Erste Kampagne“ und bleibt, wo sie ist. Die Liste unten gilt für sie; neue Kampagnen haben dieselben Ordner in ihrem eigenen Verzeichnis.
- `data/faden.db`: Spielstand und alle Inhalte (Karten, Begegnungen, Szenen, Figuren, Gegner, Kategorien). Weitergeben über **Werkstatt → Austausch** (Export/Import als Datei).
- `data/music/`: Musik, hochgeladen im Spiel über „Musik …“ (SL).
- `data/images/`: Bilder für Kampfszene und Marken, hochgeladen in **Werkstatt → Bilder** (SL).
- `data/sounds/`: **eigene Klangeffekte**. Dateien einfach hineinlegen, z. B. `hit.ogg`, `crit-2.mp3`, `phase_enemy.wav`, dann Seite neu laden. Alle Namen und Tipps: [`docs/eigene-klaenge.md`](docs/eigene-klaenge.md).

**Erzeugte Dokumente** (nicht im Repo, weil sie von den Inhalten in `data/faden.db` abhängen; bei Bedarf lokal erzeugen):
- **Regelwerk:** `npm run rulebook` → `docs/regelwerk/` (Klassen, Waffen, Gelände, Gegner, Fähigkeiten, Kampfkünste)
- **Balance:** `npm run balance` → `docs/balance/bericht.md`
- **Werteblöcke für den Vault:** `npm run sheets` → `docs/boegen/`
- **Vorhersage-Rechner** für den Papier-Playtest: `npm run calculator` baut `apps/calculator/` → `docs/rechner/vorhersage.html`
- Karten, Begegnungen, Figuren und Gegner baut man in der Plattform (Werkstatt, Figuren). Die Skripte lesen sie aus `data/faden.db` (ohne Inhalte: die Testdaten). Regelzahlen stehen in `packages/content/src/data/*.ts`, danach `npm run rulebook` und `npm run balance` neu laufen lassen.

## Arbeitsweise
- Sprache: Deutsch (Regeln, UI, Doku).
- Jede neue Grundsatzentscheidung → Zeile in `00` (E-xx) + Änderungsprotokoll.
- Offene Punkte → `09`; erledigt → nach `00` übertragen.

## Lizenz

Eigener Code und eigene Texte: [MIT](LICENSE).
