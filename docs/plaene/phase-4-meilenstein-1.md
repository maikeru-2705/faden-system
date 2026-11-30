# Phase 4, Meilenstein 1 – Gemeinsam kämpfen (remote)

> **Stand:** 2026-11-30 · **fertig** · Entscheidungen E-61 bis E-65 in [00](../specs/00-vision-und-entscheidungen.md) · Grundlage: Spezifikationen [05](../specs/05-plattform-architektur.md), [06](../specs/06-plattform-mvp.md)

## Ziel
Die Gruppe spielt die Kämpfe des One-Shots **gemeinsam im Browser**, jeder von zu Hause. Die SL leitet, die Spieler steuern ihre Erben. Alles, was gewürfelt wird, würfelt der Server; alle sehen dasselbe.

## Umfang
**Drin**
1. **Zugang:** SL meldet sich mit Passwort an und erstellt für jeden Spieler einen persönlichen Einladungslink; Spieler öffnen ihn, geben einen Namen ein, fertig. Links lassen sich widerrufen.
2. **Lobby:** wer ist online; SL ordnet Spielern Erben zu.
3. **Begegnung starten:** SL wählt eine der Begegnungen aus den Daten; Karte, Gegner und Startzonen werden geladen; Erben stehen in der Startzone.
4. **Karte:** schlichte Kachelkarte (SVG) in der Farbsprache der Kampfkarten, Einheiten als Marken mit Porträt bzw. Kürzel, HP-Balken, Erstarrung, Countdown am Boden.
5. **Zug:** Einheit wählen → Bewegungsbereich (blau) und Angriffsbereich (rot); bewegen; dann Aktion: Angriff (mit Vorhersage und Waffen-/Kunstwahl), Stab heilen, Wachrütteln, Warten. Bedrohungsbereich der Gegner einblendbar. „Vorhersehbar“ wird automatisch verfolgt.
6. **Phasen:** Spielerphase → Gegnerphase (die SL zieht Gegner mit denselben Werkzeugen) → nächste Runde. Countdown und Erstarrung laufen automatisch; im One-Shot kein Rückzug.
7. **SL-Werkzeuge:** jede Einheit versetzen, HP und Erstarrung setzen, Zug zurückgeben, letztes Ereignis rückgängig, Phase beenden.
8. **Chat und Protokoll:** Nachrichten, jeder Wurf im Protokoll; Probe anfordern (SL) und würfeln (Spieler) mit angezeigter Chance.
9. **Wiederverbinden:** Neu laden stellt den Stand exakt wieder her.
10. **Hosting:** läuft auf dem PC der SL; Spieler erreichen es über Tailscale Funnel (Anleitung).

**Später (Meilenstein 2+):** Karteneditor, Figurenerschaffung und Stufenaufstieg, Auren und Phasen-Effekte automatisch, Omnis' Seiten als Knöpfe, Gegner-KI-Vorschläge, Nebel, Telefon-Layout.

## Technik (E-62 bis E-64)
- `packages/game` – **Spielzustand** (Einheiten auf der Karte, Phase, Runde), **Ereignisse** und ein reiner Reducer, **Befehle** mit Regelprüfung (Bewegung, Reichweite, Phase, Kontrolle). Nutzt `rules` und `content`. Voll getestet.
- `apps/server` – Fastify, WebSocket, `node:sqlite` (eingebaut, keine nativen Pakete), Sitzungs-Cookies, scrypt, Rate-Limit. Speichert Ereignisse und Stand; spielt beim Verbinden den Stand aus.
- `apps/web` – React + Vite, Karte als SVG (für Karten bis ~30 × 20 Felder schnell genug und einfacher als PixiJS).
- Entwicklung: `npm run server` + `npm run web:dev` (Vite leitet `/api` und `/ws` weiter); `npm start` baut die Seite und liefert sie über den Server aus.

## Schritte
| # | Schritt | Fertig, wenn | Stand |
|---|---|---|---|
| A | `packages/game` | Tests: Bewegung, Angriff, Phasen, Countdown, Rückgängig | ✅ |
| B | `apps/server` | Tests: Login, Einladung, Widerruf, WebSocket-Befehl → Ereignis | ✅ |
| C | `apps/web` | SL kann einladen, Begegnung starten; Spieler sieht Karte, bewegt, greift an | ✅ |
| D | Durchstich | lokaler Test mit zwei Browserfenstern (SL + Spieler), Anleitung Tailscale Funnel | ✅ ([Anleitung](../anleitung-plattform.md)) |

## Sicherheit (E-61)
- SL-Passwort als scrypt-Hash; Einladungs-Token 32 Byte Zufall, nur als SHA-256-Hash gespeichert; Sitzungs-ID ebenso.
- Cookies `httpOnly`, `SameSite=Lax`, `Secure` hinter HTTPS (Funnel).
- Änderungen nur per JSON mit Origin-Prüfung; WebSocket prüft Cookie und Origin.
- Rate-Limit auf Login und Einladung. Keine Fremdinhalte, keine externen Skripte.
