# 05 – Plattform-Architektur

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidungen: E-21 bis E-23, E-26 in [00](00-vision-und-entscheidungen.md)

## 1. Ziele und Nicht-Ziele

**Ziele**
- Eine Gruppe (1 SL + 3–5 Spieler) spielt im Browser, gleichzeitig, synchron.
- **Server ist die Wahrheit:** Regeln werden serverseitig ausgewertet, Würfe serverseitig gezogen. Clients zeigen nur an und schlagen vor.
- **Dieselbe Regel-Engine** läuft auf Server (verbindlich) und Client (Vorschau: Reichweiten, Vorhersage).
- Läuft auf dem eigenen PC, Backup = eine Datei kopieren.

**Nicht-Ziele (vorerst)**
- Kein öffentlicher Dienst, keine Mandanten, kein Marktplatz.
- Keine Sprach-/Video-Funktion (Discord o. Ä. nebenher).
- Keine Mobile-App; Telefon-Unterstützung nicht im MVP (E-26).

## 2. Technik

| Bereich | Wahl | Warum |
|---|---|---|
| Sprache | **TypeScript** (strict) überall | Regel-Engine einmal schreiben, überall nutzen |
| Laufzeit | **Node.js 22 LTS** | |
| Paketverwaltung | **npm** Workspaces (E-39) | Monorepo; pnpm läuft auf dem Rechner nicht, ein Wechsel ist später möglich |
| Server | **Fastify** + `@fastify/websocket` | schlank, schnell, gute TS-Typen |
| Validierung | **Zod** | wie in Aldgrove; Schemas = Typen = Laufzeitprüfung |
| Datenbank | **SQLite** über **Drizzle ORM** (`better-sqlite3`) | eine Datei, null Wartung, für 6 Nutzer mehr als genug; Wechsel zu Postgres über Drizzle möglich |
| Web | **React** + **Vite** | wie in Aldgrove |
| Karte | **PixiJS** (WebGL) über `@pixi/react` | Kachelkarten mit vielen Feldern, Animationen, Hervorhebungen performant; Konva aus Aldgrove reicht für Kacheln weniger gut |
| Client-Zustand | **Zustand** (Sitzung), **TanStack Query** (REST-Daten) | |
| Styling | **Tailwind** + CSS-Variablen (hell/dunkel) | aus Aldgrove übernehmbar |
| Tests | **Vitest** (Unit/Komponenten), **Playwright** (End-to-End, mehrere Browser-Kontexte = mehrere Spieler) | |
| Lint | ESLint + `eslint-plugin-boundaries` | Schichtenregeln wie Aldgrove |

## 3. Repo-Aufbau

```
faden-system/
├─ apps/
│  ├─ server/        Fastify: REST (Konten, Kampagnen, Inhalte), WebSocket (Sitzung), Persistenz
│  └─ web/           React-Client: Lobby, Bögen, Karte, Editoren, Chat
├─ packages/
│  ├─ rules/         Reine Regel-Engine: Formeln, Kampfablauf, Bewegung/Pfadsuche, Stufenaufstieg,
│  │                 Lore-Mechaniken. Keine I/O, deterministisch, RNG injiziert.
│  ├─ content/       Spieldaten (Klassen, Waffen, Künste, Fähigkeiten, Gelände, Gegnervorlagen)
│  │                 als Zod-validierte Pakete + Generator für das lesbare Regelwerk
│  ├─ protocol/      Zod-Schemas für Befehle (Client → Server) und Ereignisse (Server → Client)
│  └─ shared/        IDs, Fehlerarten, Würfel/RNG, Gitter-Mathematik, Hilfsfunktionen
├─ docs/
│  ├─ specs/         diese Spezifikationen
│  └─ regelwerk/     aus packages/content erzeugtes Regelwerk (Markdown)
├─ docker/           Dockerfile, compose.yaml
└─ README.md
```

**Schichtenregel:** `rules` hängt nur von `shared` ab. `content` von `rules`-Typen + `shared`. `protocol` von `shared`. `apps/*` dürfen alles aus `packages/*`, aber nicht voneinander.

## 4. Datenmodell (Kern)

| Entität | Wichtige Felder |
|---|---|
| **Konto** | id, Anzeigename, Login-Name, Passwort-Hash (argon2id), Rolle (`admin`/`nutzer`) |
| **Kampagne** | id, Name, Besitzer, Inhaltspakete (Versionen), Kampagnen-Zähler (Versöhnung, Aldeons Zweifel …) |
| **Mitgliedschaft** | Konto × Kampagne, Rolle (`sl`/`spieler`) – Rolle gehört zur Mitgliedschaft (wie Aldgrove) |
| **Einladung** | Token, Kampagne, Rolle, Ablauf |
| **Figur** | Kampagne, Besitzer (Konto oder SL), persönliche Werte, Wachstum, Anlagen, Klasse(n) freigeschaltet/aktiv, Ränge + Rang-EP, EP, Stufe, Fähigkeiten, Inventar, Zustände, Formen (Mensch/Tier), Lore-Daten (Fäden, Erbe-Zuordnung) |
| **Karte** | Kampagne, Name, Breite × Höhe, Kachel-Ebenen, Objekte, Zonen, Vorlagebild (optional) – siehe [07](07-karten-tile-editor.md) |
| **Begegnung** | Karte, Gegner-Einheiten (Vorlage + Stufe + Position + KI-Verhalten), Startzonen, Siegbedingungen, Auslöser, Todespunkt-Markierungen |
| **Sitzung** | Kampagne, Status, aktuelle Szene/Begegnung, Ereignisprotokoll + Schnappschüsse |
| **Szene** | Bild/Handout, Text, Sichtbarkeit |
| **Inhaltspaket** | Version, Daten (Klassen, Waffen …), Quelle (`kern` / `kampagne`) |

## 5. Echtzeit: Befehle, Ereignisse, Projektionen

```
Client ──Befehl──► Server: Berechtigung prüfen → rules.anwenden(Zustand, Befehl, rng) ──► Ereignisse
                       │                                                               │
                       │                              Ereignisprotokoll (SQLite) ◄─────┘
                       ▼
               Projektion je Zuschauer (SL sieht alles, Spieler nur Sichtbares)
                       │
Client ◄──Ereignisse───┘   Client wendet dieselben Reducer aus packages/rules an
```

- **Befehle** (Beispiele): `einheit/bewegen`, `einheit/angreifen`, `einheit/warten`, `phase/beenden`, `probe/wuerfeln`, `sl/ueberschreiben`, `chat/senden`, `szene/zeigen`.
- **Ereignisse** sind Fakten mit allen Würfen: `kampf/aufgeloest {wuerfe:[…], schaden:[…]}`. Clients würfeln nie verbindlich.
- **Zufall:** pro Sitzung ein Server-Seed + Zähler; jeder Wurf steht im Ereignis → Replays und Nachvollziehbarkeit („Wurf-Protokoll“ für alle sichtbar).
- **Persistenz:** jedes Ereignis wird gespeichert; alle 100 Ereignisse und bei Kampfende ein **Schnappschuss**.
- **Später beitreten / Neu verbinden:** Server schickt letzten Schnappschuss + Ereignisse seitdem. (Behebt die Lücke aus Aldgrove.)
- **Verborgene Informationen:** Der Server filtert pro Empfänger (versteckte Gegner, SL-Notizen, Fäden, Todespunkt-Markierungen, Nebel). Geheimes verlässt den Server nie Richtung Spieler.
- **Vorschau ohne Server:** Der Client rechnet Bewegungsbereiche und Vorhersagen lokal mit `packages/rules` (sofortige Anzeige); der Server rechnet beim Bestätigen verbindlich nach.
- **Rückgängig:** Die SL kann die letzten Ereignisse zurücknehmen (Ereignis `sl/rueckgaengig` → Zustand aus Schnappschuss neu aufbauen).

## 6. Anmeldung und Rechte
- Login mit Name + Passwort (argon2id), Sitzungs-Cookie (`httpOnly`, `SameSite=Lax`).
- Der erste Nutzer wird Admin. Neue Spieler kommen nur über **Einladungslinks** der SL.
- Rechte pro Befehl: Spieler steuern nur eigene Einheiten (+ zugewiesene Begleiter); die SL alles.

## 7. Regelwerk aus Daten (E-21)
- `packages/content` enthält alle Spieldaten als TypeScript/JSON-Dateien, validiert durch Zod beim Build und beim Laden (Referenzprüfung wie in Aldgrove: unbekannte IDs → Fehler).
- Ein Skript `npm run regelwerk` erzeugt `docs/regelwerk/*.md` (Klassenliste, Waffentabellen, Fähigkeiten). Die Kernregeln (Prosa) liegen als Markdown daneben.
- **Versionierung:** Inhaltspakete tragen eine Version; eine Kampagne ist auf eine Version festgelegt, bis die SL aktualisiert.
- Der Obsidian-Vault verlinkt auf das Regelwerk, kopiert es aber nicht.

## 8. Selbst hosten (E-23)

**Leistungsbedarf:** Node-Server + SQLite für eine Gruppe: < 300 MB RAM, kaum CPU, wenige MB Speicher (plus hochgeladene Bilder). Jeder PC der letzten ~10 Jahre reicht. Der PC muss nur während der Sessions laufen.

**Variante A – Docker Compose (empfohlen für später):**
```yaml
# docker/compose.yaml (Skizze)
services:
  faden:
    build: ..
    ports: ["8080:8080"]
    volumes: ["./daten:/app/daten"]   # SQLite-Datei + Uploads
    restart: unless-stopped
```
Unter Windows braucht das Docker Desktop (mit WSL 2).

**Variante B – direkt mit Node:** `npm install && npm run build && npm start` – kein Docker nötig. Für den Anfang genügt das.

**Zugang für die Spieler (ohne Router-Freigaben):**
- **Tailscale Funnel** (empfohlen): Der PC bekommt eine feste `https://…ts.net`-Adresse; Spieler brauchen **nichts zu installieren**, nur den Link.
- Alternativ **Tailscale** (alle installieren den Client, privat im eigenen Netz) oder **Cloudflare Tunnel** (eigene Domain nötig).

**Backup:** Die SQLite-Datei (`daten/faden.db`) nach jeder Session kopieren; ein Knopf „Backup herunterladen“ für die SL ist im MVP.

## 9. Übernahme aus `ttrpg-aldgrove`

Pfade relativ zu `C:\Repos\VS Code\ttrpg-aldgrove\src\`.

| Was | Woher | Wohin | Anpassung |
|---|---|---|---|
| Würfel/RNG (Mulberry32, injizierbar) | `shared/lib/dice/` | `packages/shared/rng` | W100 statt W20-Fokus; Parser nur, falls nötig |
| Zod-Schema-Muster, gebrandete IDs, `Persisted`-Basis | `domain/schemas/` | `packages/shared`, `packages/protocol` | 5e-Felder entfernen |
| Inhaltspaket-Lader + Registry + Referenzprüfung | `content/` | `packages/content` | neue Entitätsarten |
| EventLog / Transport / Reducer-Muster | `services/realtime/`, `features/session/reducer.ts` | `apps/server`, `apps/web`, Reducer in `packages/rules` | WebSocket-Transport neu; Zod-Prüfung der Ereignisse (fehlte) |
| Gitter-Mathematik | `shared/lib/battleMap/grid.ts` | `packages/shared/grid` | + Pfadsuche/Reichweiten |
| Repository-Schnittstelle + Konformitätstests | `services/repository.ts`, `test/repositoryConformance.ts` | `apps/server` | SQLite-Adapter gegen dieselben Tests |
| ESLint-Boundaries, tsconfig strict, Theme | `.eslintrc.cjs`, `tsconfig.json`, `shared/lib/theme` | Root | |

**Nicht übernommen:** 5e-Domäne (Fähigkeiten, Zustände, Herleitungen, Begegnungs-XP), Mock-Auth, localStorage-Adapter (höchstens als Test-Double), Konva-Karte, ungenutzte Abhängigkeiten.
