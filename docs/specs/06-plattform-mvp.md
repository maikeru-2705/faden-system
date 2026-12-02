# 06 – Plattform-MVP

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidungen: E-01, E-02, E-07, E-25, E-26 in [00](00-vision-und-entscheidungen.md)
>
> **MVP-Ziel:** Der One-Shot „Die letzte Seite“ lässt sich vollständig auf der Plattform spielen.

## 1. Rollen
- **SL:** erstellt Kampagne, lädt ein, baut Karten und Begegnungen, steuert Gegner und Begleiter, überstimmt alles.
- **Spieler:** steuert den eigenen Helden (+ zugewiesene Begleiter), sieht eigenen Bogen, Karte, Chat, Szenen.

## 2. Funktionsbereiche und Abnahmekriterien

### M1 – Konten, Kampagne, Lobby
- [ ] Erster Start legt einen Admin an; Login/Logout funktioniert; Passwörter gehasht.
- [ ] SL erstellt eine Kampagne und einen Einladungslink (Rolle Spieler); ein neuer Nutzer kann sich darüber registrieren und ist Mitglied.
- [ ] Lobby zeigt, wer online ist (Präsenz).
- [x] SL kann ein Backup der Datenbank herunterladen (E-101).

### M2 – Charakterbögen und Stufenaufstieg
- [x] Figurenerschaffung führt durch die Schritte aus [02](02-klassen-und-progression.md) §2 und prüft alle Grenzen.
- [ ] SL kann vorgefertigte Figuren (Erben) anlegen und Spielern zuweisen.
- [x] Bogen zeigt: Basiswerte (persönlich + Klasse), abgeleitete Kampfwerte, mentale Werte, Wachstum (nur Spieler/SL), Ränge mit Fortschritt, EP, Fähigkeiten, Kampfkünste, Inventar, Zustände (Erstarrung), Formen.
- [x] EP-Vergabe nach Kampf automatisch; Stufenaufstieg würfelt serverseitig, alle sehen die Aufstiegsanzeige.
- [x] Klassenwechsel im Lager-Modus mit Vorschau der Werte vorher/nachher.
- [x] Waffe ausrüsten, Gegenstände tauschen (Konvoi). *(Gegenstände sind bisher nur Waffen; Verbrauchsgüter fehlen noch.)*

### M3 – Kampfkern
- [x] Kachelkarte wird angezeigt; Einheiten mit Porträt/Token, HP-Balken, Zustandssymbolen.
- [x] Auswahl einer Einheit zeigt **Bewegungsbereich** (blau) und **Angriffsbereich** (rot) unter Beachtung von Geländekosten, Bewegungsart, Gegnern und Zonen.
- [x] Gegner-**Bedrohungsbereich** ein-/ausblendbar (alle Gegner oder einzelne).
- [x] Bewegen per Klick/Pfad; vor dem Angriff **Vorhersage** beider Seiten (Schaden, Treffer %, Krit %, ×2, Effektivität, „vorhersehbar“-Symbol aus [04](04-lore-mechaniken.md) §3).
- [x] Bestätigen → Server würfelt → Ereignisse → alle Clients zeigen denselben Ablauf (kurze Animation, Wurfprotokoll).
- [ ] Aktionen aus [01](01-kernregeln.md) §3.2: Angriff, Kampfkunst, Stab, Gegenstand, Interagieren, Retten/Absetzen, Stabilisieren, Wachrütteln, Warten; Tauschen frei. *(fast: Angriff, Kampfkunst, Stab, Gegenstand, Interagieren, Retten/Absetzen, Tauschen, Wachrütteln, Warten, Fähigkeiten als Knopf; Stabilisieren und Reden fehlen noch)*
- [x] **Phasen:** Spielerphase (alle Spieler gleichzeitig, jede Einheit einmal; Einheiten nach Zug ausgegraut), Gegnerphase, optional Drittpartei; Rundenzähler.
- [x] **Gegnerphase (E-07):** Engine schlägt pro Gegner Zug + Ziel vor (einfache KI: angreifen, was in Reichweite ist, mit bestem erwarteten Schaden; Verhalten `angreifen` / `halten` / `bereich_bewachen` / `ignoriert`); SL bestätigt, ändert oder lässt „automatisch auflösen“.
- [ ] 0 HP nach [01](01-kernregeln.md) §5: Am Boden mit sichtbarem Rettungs-Countdown, Rückzug + Wunden; am Todespunkt Todesproben (Gegner-KI markiert Ziele am Boden), Eingriff des Erben ([04](04-lore-mechaniken.md) §4). *(teilweise: Am Boden + Countdown, Rückzug bzw. Erstarrung 4 im One-Shot; Todesproben würfelt die SL über „Probe“)*
- [ ] Lore-Mechaniken im MVP: Erstarrung (Stufen, Proben, Entfernen), Kristallwolke, „Das Drehbuch kennt dich“, Benennen, Fäden-Zähler, Todespunkt-Markierung, Kaels Funke, Lioras Glut, Zeitverloren. *(teilweise: Erstarrung, „Das Drehbuch kennt dich“; Rest in 2c-3)*
- [ ] **SL-Override:** Wert ändern, Einheit versetzen, Wurf ersetzen, Zug zurücknehmen, Phase beenden, Einheit hinzufügen/entfernen – jeweils im Protokoll markiert. *(fast: alles außer „Wurf ersetzen“)*
- [ ] Siegbedingungen: alle Gegner besiegt / Boss besiegt / Feld erreichen / Runden überleben / SL beendet. *(erledigt bis auf „SL beendet“ als eigene Art, E-84)*
- [x] Verbindungsabbruch: Neu laden stellt den aktuellen Stand exakt wieder her.

### M4 – SL-Vorbereitung
- [ ] **Karteneditor** nach [07](07-karten-tile-editor.md) (MVP-Umfang dort).
- [ ] **Einheiten-Editor:** Gegner aus Vorlage + Stufe erzeugen, Werte überschreiben, Fähigkeiten/Waffen zuweisen.
- [ ] **Begegnungs-Editor:** Karte wählen, Gegner platzieren, Startzonen der Spieler, Verstärkungswellen (Runde X, Zone Y), Siegbedingung, Todespunkt-Markierungen, Kristallwolke/Auslöser-Zonen.
- [x] Begegnung starten aus der Sitzung heraus; Spieler platzieren ihre Einheiten in den Startzonen (Kampfvorbereitung, E-104).

### M5 – Chat, Szenen, Proben
- [x] Chat (alle / nur SL / flüstern an Spieler, E-103).
- [x] **Szene zeigen:** SL schaltet ein Bild/Handout (Upload) mit Text für alle oder Einzelne (E-102).
- [x] **Probe:** SL fordert eine Probe an (Wert, Schwierigkeit, Ziel-Spieler) → Spieler sieht die Chance und würfelt → Ergebnis im Chat. Spieler können auch selbst Proben anfragen (E-103).
- [x] Wurfprotokoll für alle einsehbar.

## 3. Bildschirme (Desktop zuerst, E-26)
1. **Login / Einladung annehmen**
2. **Kampagnenübersicht** (Lobby, Figuren, Sitzung betreten, SL: Vorbereitung)
3. **Sitzung**
   - links: Karte (oder Szene, wenn kein Kampf)
   - rechts: Tabs Bogen · Chat/Protokoll · Einheiten-Info
   - unten: Aktionsleiste bzw. Vorhersage-Fenster
   - SL zusätzlich: Gegnerphase-Steuerung, Override-Menü, Zähler (Fäden, Tracker)
4. **Figur** (Bogen, Erschaffung, Stufenaufstieg, Klassenwechsel)
5. **SL-Werkstatt** (Karten, Einheiten, Begegnungen, Szenen, Inhaltspakete)

Tablet: Sitzungsansicht muss per Touch bedienbar sein (Tippen statt Hover für Vorhersage). Telefon: nicht im MVP.

## 4. Nicht im MVP
Bindungsangriffe (E-19), Unterstützungsgespräche, Nebel des Krieges mit Sichtlinien (MVP: SL blendet Einheiten manuell ein/aus), Audio, Telefon-Layout, Inhaltspaket-Editor im Browser (MVP: Daten im Repo), Mehrsprachigkeit.

## 5. Reihenfolge der Umsetzung (Vorschlag für Phase 4)
1. Monorepo-Gerüst, `shared`, Übernahmen aus Aldgrove, CI-Tests.
2. `packages/rules`: Formeln + Kampfablauf + Pfadsuche mit Tests (inkl. Rechenbeispiel aus [01](01-kernregeln.md) §2.3).
3. Server: Konten, Kampagnen, Ereignisprotokoll, WebSocket.
4. Web: Karte + Kampfkern (M3) gegen eine fest eingebaute Testkarte.
5. Editoren (M4), Bögen (M2), Chat/Szenen/Proben (M5).
6. One-Shot-Inhalte einpflegen und Ende-zu-Ende-Test mit 4 Browser-Kontexten.
