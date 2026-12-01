# Phase 4, Meilenstein 2b – Figuren und Stufenaufstieg

> **Stand:** 2026-12-01 · **fertig** · Entscheidungen E-69 bis E-74 in [00](../specs/00-vision-und-entscheidungen.md) · Grundlage: [02](../specs/02-klassen-und-progression.md) §2–8, [06](../specs/06-plattform-mvp.md) M2

## Ziel
Die Spieler erschaffen ihre Kampagnenfiguren im Browser. Die SL gibt sie frei. Danach sammeln die Figuren im Kampf automatisch EP, Waffen- und Klassen-EP. Stufenaufstiege würfelt der Server; alle sehen die Aufstiegsanzeige. Im Lager wechseln sie Klassen und tauschen Gegenstände.

## Entscheidungen
**Vom Autor (2026-12-01):**
- **E-69 Erschaffung durch die Spieler, Freigabe durch die SL:**
  - Der Spieler reicht einen Entwurf ein. Die SL kann ihn anpassen, kommentieren, zurückgeben oder freigeben.
  - Erst nach der Freigabe spielt die Figur mit, und ihre Werte sind fest.
- **E-70 Figuren in der Datenbank:**
  - Figuren sind Spielstand. Erschaffung, Freigabe, EP, Aufstiege, Klassenwechsel und Inventar sind **Ereignisse im selben Protokoll** wie die Kämpfe.
  - Deshalb ist alles nachvollziehbar, und „Letzten Schritt zurücknehmen“ wirkt auch hier.
  - Export als Markdown-Bogen, z. B. für den Vault.
- **E-71 Wachstum:**
  - Spieler verteilen 350 % frei (je 5–90 %, E-51). O-16 ist damit entschieden.
  - Die Erschaffung zeigt die erwarteten Werte auf Stufe 20, 35 und 45.
- **E-72 Hintergrund und Fertigkeiten:**
  - Kurze Listen: 12 Fertigkeiten (O-05), 8 Hintergründe mit je 2 Fertigkeiten, 2 Herkünfte.
  - Persönliche Fähigkeit aus der Liste **oder als freier Text**. Freitext gilt als „Eigene Fähigkeit“ ohne Regelwirkung, bis die SL ihr bei der Freigabe eine vorhandene Fähigkeit zuordnet.

**Von mir vorgeschlagen (bitte prüfen):**
- **E-73 Lager = keine laufende Begegnung:**
  - Klassenwechsel, Inventar zwischen Figur und Konvoi und Training (Rang-EP durch die SL) gehen nur im Lager.
  - EP und Aufstiege laufen im Kampf automatisch. Steigt eine Figur mitten im Kampf auf, steigen ihre max. HP sofort mit.
- **E-74 Teilnehmer einer Begegnung:**
  - Beim Start wählt die SL, welche Figuren mitkämpfen (Standard: alle freigegebenen Spielerfiguren, sonst die Erben).
  - Wer nicht mitkämpft, bekommt beim Beenden die Hälfte der durchschnittlichen EP (02 §7).
  - Wachstumsraten anderer Figuren blendet die Oberfläche aus. Die Daten erreichen zwar alle Browser, sind aber nicht geheim (kleine Runde unter Freunden).

## Umfang
1. **Daten** (`packages/content`):
   - `data/erschaffung.ts`: Herkünfte, Hintergründe, Fertigkeiten.
   - Fähigkeit `eigene` (Platzhalter).
   - `FigurSchema` bekommt optionale gewürfelte Werte (`werte`), sodass Spielerfiguren ihre echten Aufstiege tragen. Für die Erben gilt weiter der Erwartungswert.
2. **Spiel** (`packages/game`):
   - **Zustand:** `figuren` (Spielerfiguren mit Eigentümer, Status, Entwurf, EP, Rang-/Klassen-EP, Inventar) und `konvoi`.
   - **Ereignisse:** `figur/entwurf`, `figur/freigabe`, `figur/zurueck`, `figur/ep`, `figur/aufstieg`, `figur/rang`, `figur/klassen_ep`, `figur/klasse`, `figur/inventar`.
   - **Befehle:** einreichen, freigeben/zurückgeben (SL), Klasse wechseln, Inventar ordnen/tauschen, Gegenstand geben (SL), EP vergeben (SL), Training (SL).
   - **Automatisch nach jedem Schlagabtausch/Heilen:** EP nach 02 §7, Waffen-Rang-EP, Klassen-EP. Bei 100 EP würfelt ein Aufstieg (mit Mindestgewinn und Obergrenzen).
   - **Prüfung der Erschaffung:** alle Grenzen aus 02 §2 als reine Funktion, dieselbe im Browser und auf dem Server.
   - **Klassenwechsel:** Freischaltung nach Stufe + Rang (02 §3), Klassenboden.
   - **Begegnung starten** mit Teilnehmern.
3. **Web:**
   - Ansicht **Figuren** (Umschalter Spiel · Figuren · Werkstatt):
     - eigene Figuren und Bogen;
     - Erschaffung als geführter Ablauf mit Vorschau;
     - für die SL: Entwürfe prüfen und freigeben, EP/Training/Gegenstände vergeben.
   - **Aufstiegsanzeige** für alle (welche Werte steigen).
   - Klassenwechsel mit Vorher/Nachher.
   - Inventar und Konvoi.
   - Teilnehmer beim Begegnungsstart.
   - Bogen als Markdown herunterladen.

## Schritte
| # | Schritt | Fertig, wenn | Stand |
|---|---|---|---|
| A | Daten + Spiellogik | Tests: Erschaffung prüft alle Grenzen; Freigabe; EP/Aufstieg nach Kampf; Obergrenzen; Klassenwechsel nur freigeschaltet; Rückgängig | ✅ |
| B | Server | Willkommen/Stand enthält Figuren; Befehle über WebSocket getestet | ✅ |
| C | Erschaffung + Bogen + Freigabe | im Browser eine Figur erschaffen, freigeben, Bogen exportieren | ✅ |
| D | Im Kampf | Figur kämpft, bekommt EP, steigt auf; Aufstiegsanzeige; Klassenwechsel im Lager | ✅ (EP im Kampf per Test, Aufstieg/Klassenwechsel im Browser) |
| E | Doku | Anleitung, Spezifikation 02/06 abgehakt, O-05/O-16 geschlossen | ✅ |

## Bekannte Lücken
- Gegenstände sind bisher nur Waffen; Verbrauchsgüter (Tränke, Vulnerare) fehlen.
- Bewegungsränge (Reiten, Fliegen …) werden noch nicht gezählt; Klassen verlangen vorerst nur Waffenränge.
- Kampfkunst-Slots für Spielerfiguren fehlen noch.
- Tiergestalt als zweite Werteleiste fehlt noch.
- Lager ist vorläufig „keine laufende Begegnung“ (E-73), nicht der Kapitel/Lager-Ablauf aus E-33.

## Später
Unterstützungen (O-11), Gold und Händler, Tiergestalt als zweite Werteleiste für Spielerfiguren, Begleiter (Lio/Jorin).
