# 07 – Karten und Kachel-Editor

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidung: E-24 (kachelbasiert) in [00](00-vision-und-entscheidungen.md)
>
> **Quelle im Vault:** `Handouts/Kampfkarten.md` (Maße, Bauanleitungen, Marker, Ebenen) und `Art/Karten/Kampfkarten/*.svg` (23 Karten + 1 Spielerfassung).

## 1. Datenmodell einer Karte

```ts
Karte {
  id, name, breite, hoehe,          // in Feldern
  art: 'kampf' | 'erkundung',       // E-132, Standard kampf (siehe §7)
  feldMeter: 3 | 1.5,               // Maßstab, Standard 3 (siehe §5)
  kacheln: Kachel[hoehe][breite],   // Gelände je Feld
  objekte: Objekt[],                // Türen, Truhen, Hebel, Säulen, Statuen …
  zonen: Zone[],                    // benannte Feldmengen
  beschriftungen: Beschriftung[],   // Text auf der Karte (SL / alle)
  vorlage?: { bild, x, y, skalierung, deckkraft }  // SVG/PNG als Pausvorlage, nur im Editor
  varianten: Variante[]             // Zustände der Karte je Session (siehe §3)
}

Kachel  { gelaende: GelaendeId, hoehe?: number, dekor?: DekorId, drehung?: 0|90|180|270 }
Objekt  { id, art, felder, zustand (offen/zu, voll/leer …), interaktion?, sichtbarFuer: 'alle'|'sl' }
Zone    { id, name, felder, art: 'start'|'verstaerkung'|'ausloeser'|'stille'|'kristallwolke'|'riss'|'ziel'|'notiz'|'bereich', daten }
```

- **Geländetypen** sind Daten in `packages/content` (Name, Bewegungskosten je Bewegungsart, Boni, Effekte, Kachelgrafik). Startwerte: [01](01-kernregeln.md) §4.
- **Große Einheiten** (2 × 2) belegen mehrere Felder; Pfadsuche berücksichtigt das.
- **Höhe** (optional, nicht im MVP-Regelwerk): nur Darstellung, später ggf. Boni.

## 2. Editor (SL-Werkstatt)

**MVP**
- [x] Neue Karte mit Breite/Höhe/Maßstab; Größe nachträglich ändern (Rand hinzufügen/abschneiden).
- [x] **Pinsel:** Gelände malen (Einzelfeld, Rechteck, Füllen); Radierer; Pipette. *(Linie fehlt noch.)*
- [x] **Kachelpalette** nach Kategorie (Boden, Wand, Wasser/Abgrund, Deckung, Lore: Stillstaub, Kristall, Riss).
- [x] **Objekte** setzen/löschen; Interaktion: Tür geschlossen/verschlossen, Truhe mit Inhalt, Hebel (E-86). *(Drehen fehlt.)* (Tür öffnet Feld, Truhe gibt Gegenstand, Hebel schaltet Zone).
- [x] **Zonen** zeichnen und benennen (Startzonen, Verstärkung, Auslöser, Ziel, Kristallwolke mit Zentrum/Wachstum).
- [x] **Vorlagebild** (E-67: lokal gewählt, verlässt den Browser nicht): bestehendes SVG/PNG unterlegen, verschieben/skalieren, Deckkraft regeln → Karte „abpausen“. Das Vorlagebild ist im Spiel nicht sichtbar.
- [ ] *(später)* **Varianten** anlegen (Kopie mit Änderungen), z. B. „Session 1“, „ab Session 11“, „One-Shot“.
- [x] Rückgängig/Wiederholen. *(Automatisches Speichern: bewusst nicht. Gespeichert wird per Knopf, damit nur geprüfte Stände in die Dateien kommen.)*
- [ ] *(später)* Vorschau „Als Spieler ansehen“ (blendet SL-Objekte/Beschriftungen aus).

**Später**
- Automatische Kachelübergänge (Autotiling), Licht/Sichtlinien, Nebel des Krieges, Höhenstufen mit Regeln, Import einfacher Bauanleitungen, eigene Kachelgrafiken hochladen.

## 3. Varianten statt Inkscape-Ebenen

Die SVGs nutzen Ebenen wie „Immer“, „Startpositionen Session N“, „Mit Thessas Warnung (−2 Knights)“, „Spielleitung (Geheimnisse)“. Im neuen System:

| Inkscape-Ebene | Neu |
|---|---|
| Immer | Grundkarte |
| Beschriftung | Beschriftungen (Sichtbarkeit alle/SL) |
| Startpositionen Session N | **Begegnung** (Startzonen + Gegnerpositionen gehören zur Begegnung, nicht zur Karte) |
| Zustand je Session (z. B. Loch statt Sockel ab S11) | **Variante** der Karte |
| Gegnerauswahl je Option (Thessas Warnung) | zwei Begegnungen auf derselben Karte oder Verstärkungswellen mit Bedingung |
| Spielleitung (Geheimnisse) | Objekte/Beschriftungen mit `sichtbarFuer: 'sl'` |
| Kristallwolken-Ringe | Zone `kristallwolke` mit Wachstum (Engine zeichnet Ringe) |

## 4. Darstellung
- Kachelgrafik: zunächst **schlichte, klare Flächen mit Mustern** in der Bildsprache von `Kampfkarten.md` (Schraffur = Deckung, gepunktet = schwieriges Gelände, orange = Gefahr). Ein einheitliches Kachelset (Pixel- oder Illustrationsstil) ist [09](09-offene-fragen.md) O-07.
- Einheiten: runde Token mit Porträt (vorhandene Art aus `Art/Erben`, `Art/NPCs`) oder Kürzel wie in den Markern (SC, E, T, H …), Farbe nach Fraktion.
- Hervorhebungen: blau Bewegung, rot Angriff, violett Bedrohung, gelb Auslöser-Zone, grau ausgegraut nach Zug.

## 5. Maßstab – wichtig fürs Tempo

Die vorhandenen Karten sind für 5e gebaut: 1 Feld = 1,5 m, Flächen von **24 × 22** bis **54 × 26** Feldern (z. B. Mittelbogen 54 × 26, Momentinseln 40 × 30, Schlachtfeld vor dem Kerker 50 × 38, Thronsaal 36 × 30).

Karten in Taktik-Rollenspielen sind meist **etwa 15 × 10 bis 30 × 20 Felder** bei Mov 4–7. Mit Mov 5 bräuchte eine Infanterie auf einer 54-Felder-Brücke über 10 Züge von Ende zu Ende.

**Entschieden (E-31):** Beim Umbau gilt **1 Feld = 3 m**. Jede Kante wird halbiert, die Karte hat also nur noch ein Viertel der Felder. Dann wird der Mittelbogen ≈ 27 × 13, die Momentinseln ≈ 20 × 15, der Thronsaal ≈ 18 × 15 – genretypische Größen. Reichweiten aus dem alten Text (Meter) werden durch 3 geteilt und gerundet; z. B. Aldeons Auren 6 m / 18 m → 2 / 6 Felder.

- **Taktik-Gefühl prüfen:** Nach dem Umbau jeder Karte nachrechnen, wie viele Züge eine Infanterie (Mov 5) und ein Reiter (Mov 7) bis zum Ziel/Gegner brauchen. Richtwert: Erstkontakt in Runde 1–2, Karte in 4–6 Runden durchquerbar.
- **Bewegungsarten bewusst einsetzen:** Jede Karte soll Gelände bieten, das die Bewegungsarten unterscheidet ([01](01-kernregeln.md) §4.2): Wald/Geröll bremst Reiter, Abgründe/Wasser lassen Flieger glänzen, Engstellen sind für Gepanzerte gemacht.
- Der Editor kann pro Karte auch 1,5 m einstellen, für Sonderfälle (enge Innenräume). Standard ist 3 m.

## 5b. Textformat (E-56)

Bis der Editor existiert, sind Karten **Textraster** in `packages/content/src/data/karten.ts`: eine Zeile pro Kartenzeile, ein Zeichen pro Feld, dazu eine Legende (Zeichen → Gelände-ID), Objekte und Zonen mit Koordinaten `[x, y]` (x = Spalte, y = Zeile, ab 0). Die Standard-Legende:

| Zeichen | Gelände | Zeichen | Gelände |
|---|---|---|---|
| `.` | Ebene | `F` | Festung, Tor |
| `,` | Beet, Gestrüpp | `T` | Treppe |
| `:` | Trümmer | `-` | Hängesteg |
| `s` | Sand | `~` | Abgrund, Leere |
| `W` | Wald | `#` | Mauer, Fels |
| `S` | Deckung (Säule, Statue, Kisten) | `x` | Stillstaub |
| `w` | Flaches Wasser | `r` | Riss-Rand, Klippe |

Beim Laden wird geprüft: gleiche Zeilenlänge, jedes Zeichen in der Legende, Objekte und Zonen innerhalb der Karte, Gegner der Begegnungen auf betretbaren, freien Feldern.

**Fertig (Phase 3):** Träumergärten (21 × 16), Mittelbogen One-Shot (27 × 13), Kammer in der Unterbrücke (17 × 13), Momentinseln (20 × 15). Die Unterbrücke (Schleichweg, kein Kampf im One-Shot) folgt bei Bedarf.

## 6. Umbau der 23 Kampfkarten

Reihenfolge nach Bedarf (One-Shot zuerst, siehe [08](08-umbau-kampagne.md)):

| Priorität | Karte (SVG) | Genutzt in |
|---|---|---|
| 1 | 10 Träumergärten | One-Shot Akt 1 (Geschriebene), Session 10 |
| 1 | 1 Mittelbogen von Saumbrück (Variante One-Shot) | One-Shot Akt 2 (Herold), Sessions 1, 11, 21, 22, 24 |
| 1 | 4 Unterbrücke → 2 Kammer | One-Shot Akt 2 Weg 2, Sessions 2, 11–13, 24 |
| 1 | 3 Momentinseln (+ Spielerfassung) | One-Shot Akt 3 |
| 1 | 19 Spitze des Herzlichts (kein Kampf im One-Shot) | One-Shot Akt 1, Session 25 |
| 2 | 5 Waldlager, 6 erstarrte Insel, 7 Basar, 8 sinkende Insel, 9 Klarträumer-Werkstatt | Arc 1 (Sessions 3–8) |
| 3 | 11 Abstieg in den Riss, 12 Feste Varnholt, 13 Genesungshaus, 14 Haus der stillen Kinder, 15 versiegelte Stadt, 16 Konklavesaal, 17 Platz der Ewigen Flamme | Arc 2 (Sessions 13–20) |
| 4 | 18 Kesselpass, 20 weiße Wüste, 21 Schlachtfeld vor dem Kerker, 22 Lager im Sand, 23 Thronsaal im Kerker | Arc 3 (Sessions 21–30) |

**Vorgehen pro Karte:** Bauanleitung aus `Kampfkarten.md` lesen → Maßstab festlegen → SVG als Vorlage unterlegen → Gelände malen → Objekte/Zonen → Varianten je Session → Begegnungen aus dem Sessionplan anlegen. Für die Karten 5–9 und 11–16 fehlen in `Kampfkarten.md` noch die Bauanleitungen (nur das SVG existiert) – dort direkt vom SVG abpausen.

**Session → Karte:** Tabelle in `Handouts/Kampfkarten.md` (Abschnitt „Session → Karte“) bleibt die Quelle.

## 7. Erkundungskarten (E-132)

- **Art „erkundung“:** Die Karte trägt eine Erkundung (SL-Reiter „Erkundung“). Sie braucht mindestens eine Zone der Art *Start*. Begegnungen dürfen auf ihr liegen; sie werden im Spiel mit „Kampf hier beginnen“ ausgelöst und bringen dann nur ihre Gegner mit (Startzone und Aufstellung entfallen). Über die Werkstatt lassen sie sich weiter wie eine normale Begegnung starten.
- **Bereiche:** Zonen der Art *Bereich* sind verdeckt, bis die SL sie aufdeckt. Bereiche dürfen sich überlappen; ein Feld ist sichtbar, sobald einer seiner Bereiche aufgedeckt ist. Ein Hinweis am Bereich sieht nur die SL.
- **Für Spieler** maskiert der Server die Karte: verdeckte Felder als Gelände `unbekannt` (eigenes Legendenzeichen, meist `?`), Objekte darauf fallen weg, verdeckte Bereiche heißen „Verdeckt“, andere Zonen zeigen nur sichtbare Felder (Zonen, auf die Begegnungen verweisen, bleiben ganz). Beim Aufdecken schickt der Server die Karte neu. Die Begegnungsdaten (Gegnerfelder) gehen wie bei Kampfkarten mit; die Oberfläche zeigt keine Einheiten auf verdeckten Feldern.
- **Gelände „unbekannt“** kostet 1 Bewegungspunkt; gesperrt sind verdeckte Felder für Spieler über die Bereiche, nicht über die Kosten (so bleiben Begegnungen auf der maskierten Karte gültig).
- **Kampfkarten** bleiben, wie sie sind; Bereiche auf ihnen haben keine Wirkung.
