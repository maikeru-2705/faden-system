# 01 – Kernregeln

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidungen: E-02 bis E-11 in [00](00-vision-und-entscheidungen.md)
>
> Alle Zahlen sind **Startwerte für Playtests**. Formeln sind fest gedacht, Konstanten (z. B. +4, ×3, Geländeboni) dürfen sich nach Tests ändern; Änderungen kommen ins Änderungsprotokoll von [00](00-vision-und-entscheidungen.md).

## 1. Werte

### 1.1 Basiswerte (wachsen mit Stufen)

| Kürzel | Name | Wofür |
|---|---|---|
| **HP** | Lebenspunkte | Schaden, den die Einheit verträgt. |
| **Str** | Stärke | Physischer Angriff; bestimmt Bld. |
| **Mag** | Magie | Magischer Angriff, Heilung. |
| **Spd** | Tempo | Angriffstempo, Ausweichen, Nachsetzen. |
| **Dex** | Geschick | Physischer Treffer; mit Lck: magischer Treffer, Krit. |
| **Def** | Verteidigung | Schutz gegen physischen Schaden. |
| **Res** | Widerstand | Schutz gegen magischen Schaden. |
| **Lck** | Glück | Krit-Ausweichen; die Hälfte zählt zum Ausweichen; mit Dex: magischer Treffer, Krit. |
| **Cha** | Charisma | Soziale Proben, Überzeugen, Führen; Grundlage für Wunsch. |

### 1.2 Feste Werte (Klasse, Ausrüstung)

| Kürzel | Name | Herkunft |
|---|---|---|
| **Mov** | Bewegung | Aus der Bewegungsart der Klasse (§4.1), dazu Boni/Mali durch Fähigkeiten, Gegenstände und Zustände. |
| **Bld** | Statur | **Abgeleitet:** `Bld = ⌊Str / 5⌋ + Bld-Boni` (Klasse, Gegenstände), mindestens 0. Wird im Bogen als eigener Wert angezeigt. |

> Entscheidung zu einem Quellenwiderspruch: In den Quellen ist Bld teils als eigener Wert, teils als abgeleitet beschrieben. **Wir leiten ab** und erlauben Boni – so bleibt er sichtbar, wächst aber von selbst mit Str.

### 1.3 Mentale Werte (für Proben außerhalb des Kampfs)

Abgeleitet aus **Anlage** (bei der Erschaffung gewählt, fest) + **Klassenbonus** + **Basiswerten**:

| Wert | Formel | Wofür |
|---|---|---|
| **Wissen** (Int) | `Anlage + Klasse + ⌊(Mag + Dex) / 3⌋` | Lore, Nachforschen, Rätsel, Erinnern |
| **Weisheit** (Wis) | `Anlage + Klasse + ⌊(Res + Lck) / 3⌋` | Wahrnehmung, Menschenkenntnis, **Widerstand gegen Erstarrung** |
| **Wille** | `Anlage + Klasse + ⌊(Def + Str) / 3⌋` | Standhalten, Durchhalten, Einschüchtern, Widerstand gegen Zwang (Willensbrecher) |
| **Wunsch** | `Anlage + Klasse + ⌊(Cha + Lck) / 3⌋` | Hoffnung, Inspiration, Vorstellungskraft, Widerstand gegen Leere (Wunschräuber) |

- **Anlagen:** Bei der Erschaffung verteilt der Spieler **16 Punkte** auf die vier Anlagen, je **2–8**.
- **Klassenbonus:** 0–3 je Wert, steht in der Klassendefinition ([02](02-klassen-und-progression.md)).
- Beispiel Stufe 1: Anlage 5 + Klasse 1 + ⌊(6+6)/3⌋ = 4 → **10**. Stufe 40: Anlage 5 + Klasse 3 + ⌊(28+26)/3⌋ = 18 → **26**. Damit liegen mentale Werte auf derselben Skala wie Basiswerte.

## 2. Abgeleitete Kampfwerte

`⌊ ⌋` = abrunden. „Boni“ = Fähigkeiten, Gelände, Unterstützung, Gegenstände.

| Wert | Formel |
|---|---|
| **Gewichtsüberschuss** | `max(0, Gesamtgewicht ausgerüstet − Bld)` (nur ausgerüstete Waffe + aktive Ausrüstung) |
| **Angriffstempo (AT)** | `max(0, Spd − Gewichtsüberschuss) + Boni` |
| **Physischer Angriff** | `Str + Mt × Effektivität + Boni` |
| **Magischer Angriff** | `Mag + Mt × Effektivität + Boni` |
| **Schutz** (phys.) | `Def + Boni` |
| **Abwehr** (mag.) | `Res + Boni` |
| **Treffer** (phys.) | `Waffen-Hit + Dex + Boni` |
| **Treffer** (mag.) | `Zauber-Hit + ⌊(Dex + Lck) / 2⌋ + Boni` |
| **Ausweichen** | `AT + ⌊Lck / 2⌋ + Geländebonus + Boni` (gilt gegen physisch und magisch; E-49) |
| **Krit** | `Waffen-Krit + ⌊(Dex + Lck) / 2⌋ + Boni` |
| **Krit-Ausweichen** | `Lck + Boni` |
| **Heilung** | `Stab-Basis + ⌊Mag / 3⌋ + Boni` |

### 2.1 Vorhersage

| Anzeige | Formel |
|---|---|
| **Trefferchance** | `Treffer(Angreifer) − Ausweichen(Verteidiger)`, begrenzt auf 0–100 |
| **Krit-Chance** | `Krit(Angreifer) − Krit-Ausweichen(Verteidiger)`, begrenzt auf 0–100 |
| **Schaden** | `max(0, Angriff − Schutz bzw. Abwehr)` |
| **Krit-Schaden** | `Schaden × 3` |
| **Angriffe** | 1, oder **×2**, wenn `AT(eigen) − AT(Gegner) ≥ 4` (Nachsetzen) |

- **Echter Treffer (E-04):** Die Engine zieht eine Zufallszahl 1–100; Treffer, wenn ≤ Trefferchance. Bei Treffer zweiter Wurf 1–100 für Krit, Krit wenn ≤ Krit-Chance. Keine Kurve.
- **Effektivität:** Mt wird ×2 genommen (×3 bei „super-effektiv“). Nicht stapelbar, der höchste gilt. Siehe [03](03-waffen-gegenstaende-faehigkeiten.md).
- **Schadensmultiplikatoren werden addiert** und auf den Schaden nach Abzug der Verteidigung angewendet, dann abgerundet: Krit +2 (also ×3), Schwert-Nachsetzen +0,2. Ein kritisches Schwert-Nachsetzen macht also ×3,2.
- **Mindestschaden:** Äxte machen bei Treffer mindestens 5 Schaden (vor Multiplikatoren). Der Mindestschaden gilt nach dem Halbieren durch *Körperlos*: auch gegen körperlose Gegner landen mindestens 5.
- **Grenzen:** Boni durch Verbündete auf einen Basiswert höchstens +10 (positive und negative Boni werden vorher verrechnet). Direkte Boni auf Kampfwerte (z. B. „+20 Ausweichen im Wald“) sind davon nicht betroffen.

> Entscheidung zu einem Quellenwiderspruch: In den Quellen werden +4 und +5 als Nachsetz-Schwelle genannt. **Wir nehmen +4.**

### 2.2 Ablauf eines Kampfes (Schlagabtausch)

1. **Angriff** des Angreifers.
2. **Gegenangriff** des Verteidigers – nur wenn er noch steht, die Entfernung in der Reichweite seiner Waffe liegt und er nicht durch einen Zustand daran gehindert ist (z. B. Erstarrung 3+).
3. **Nachsetzen** – wer mindestens 4 AT mehr hat, greift ein zweites Mal an. Das Nachsetzen kommt **nach** dem Gegenangriff, auch beim Angreifer.

Fällt eine Seite auf 0 HP, endet der Schlagabtausch sofort.

### 2.3 Rechenbeispiel (Prüfung der Formeln)

**Angreifer – Held A:** Str 20, Dex 15, Spd 14, Def 7, Lck 10. Eisenschwert: Mt 5, Hit 90, Krit 0, Wt 5, Rw 1.
- Bld = ⌊20/5⌋ = 4 → Überschuss = 5 − 4 = 1 → **AT 13**
- Treffer = 90 + 15 = **105** · Krit = 0 + ⌊(15+10)/2⌋ = **12** · Angriff = 20 + 5 = **25**

**Verteidiger – Soldat im Wald (+20 Ausweichen):** HP 30, Str 12, Dex 8, Spd 9, Def 8, Lck 6. Eisenlanze: Mt 6, Hit 80, Krit 0, Wt 7, Rw 1.
- Bld = ⌊12/5⌋ = 2 → Überschuss = 7 − 2 = 5 → **AT 4**
- Ausweichen = 4 + ⌊6/2⌋ + 20 = **27** · Krit-Ausweichen = **6** · Treffer = 80 + 8 = **88** · Krit = 0 + ⌊(8+6)/2⌋ = **7** · Angriff = 12 + 6 = **18**

**Vorhersage**

| | Held A | Soldat |
|---|---|---|
| Schaden | 25 − 8 = **17** | 18 − 7 = **11** |
| Treffer | 105 − 27 = **78 %** | 88 − 18 (A auf Ebene: AT 13 + ⌊10/2⌋) = **70 %** |
| Krit | 12 − 6 = **6 %** | 7 − 10 → **0 %** |
| Angriffe | 13 − 4 = 9 ≥ 4 → **×2** | ×1 |

Ablauf: A trifft (17, Soldat 13 HP) → Soldat kontert (11) → A setzt nach (Schwert: 17 × 1,2 = **20** → Soldat besiegt). Erwartung bei zwei Treffern: tot; Wahrscheinlichkeit dafür 78 % × 78 % ≈ 61 %.

> Dieses Beispiel ist als Test hinterlegt: `packages/rules/src/combat.test.ts`.

## 3. Runden, Phasen, Züge

### 3.1 Phasen (E-06)
Eine **Runde** besteht aus:
1. **Spielerphase:** Alle Helden und spielergeführten Begleiter handeln, **in beliebiger Reihenfolge**, die die Gruppe frei abspricht. Jede Einheit handelt einmal. Die Phase endet, wenn die SL sie beendet, sobald alle Einheiten gehandelt haben oder die Gruppe fertig ist. Nur die SL beendet Phasen, damit niemand den anderen versehentlich den Zug abschneidet.
2. **SL-Begleiter** (z. B. Lio und Jorin, wenn die SL sie führt) handeln am Ende der Spielerphase.
3. **Gegnerphase:** Alle Gegner handeln; die SL zieht, die Engine schlägt vor (E-07).
4. **Drittparteiphase** (optional): neutrale oder dritte Fraktionen, z. B. Willenlose, die gerade niemandem gehorchen.

Rundenbezogene Effekte („bis zum Ende der Runde“, Wachstum der Kristallwolke) prüft die Engine zu Rundenbeginn bzw. -ende.

### 3.2 Der Zug einer Einheit
Ein Zug besteht aus **Bewegung** und **einer Aktion**, in dieser Reihenfolge:

- **Bewegung:** bis Mov Bewegungspunkte, Geländekosten siehe §4. Nicht durch Gegner hindurch; durch Verbündete schon (nicht darauf stehen bleiben).
- **Eine Aktion:**
  - **Angriff** (mit ausgerüsteter Waffe/Zauber) oder **Kampfkunst**
  - **Stab** (Heilen, Unterstützen)
  - **Gegenstand** benutzen (Trank, Schlüssel …)
  - **Interagieren** (Tür, Truhe, Hebel, Gegenstand aufheben)
  - **Reden** (mit Einheit, die ein Gespräch auslöst)
  - **Retten** (benachbarte verbündete Einheit aufnehmen und tragen; der Retter hat halbe Spd/Dex, solange er trägt) / **Absetzen**
  - **Stabilisieren** (nur bei Einheit am Boden am Todespunkt, siehe §5.2)
  - **Wachrütteln** (−1 Erstarrung bei benachbarter Einheit, siehe [04](04-lore-mechaniken.md))
  - **Gestalt wechseln** (Tiergestalt ↔ Mensch, siehe [04](04-lore-mechaniken.md))
  - **Lore-Aktionen** (siehe [04](04-lore-mechaniken.md)): Benennen, „Der Name dringt durch“, Befehlen (Willenlose), Loslassen (Lioras Glut); klassenabhängig: **Lied** (Stimme, [02](02-klassen-und-progression.md) §4)
  - **Warten**
- **Frei** (vor der Aktion, beliebig oft): Waffe wechseln, **Tauschen** mit benachbarter Einheit.
- Nach der Aktion ist der Zug zu Ende. Ausnahme: **Restbewegung** bei Beritten/Flieger (§4.1) und Fähigkeiten, die sie gewähren.

### 3.3 SL-Override (E-02)
Die SL kann jederzeit: Werte ändern, Positionen setzen, Würfe ersetzen oder erzwingen, Züge zurücknehmen, Phasen springen, Einheiten hinzufügen/entfernen. Jeder Override wird im Protokoll sichtbar markiert.

## 4. Bewegungsarten und Gelände (Startwerte)

**Maßstab:** 1 Feld = **3 m** (E-31). Reichweiten aus alten 5e-Texten in Metern werden durch 3 geteilt und gerundet.

### 4.1 Bewegungsarten (E-32)
Die Bewegungsart gehört zur Klasse ([02](02-klassen-und-progression.md) §4). Sie bestimmt Grund-Mov, Geländekosten, Geländeboni und Schwächen. Das ist ein Kern des Taktik-Gefühls: Reiter sind schnell auf offenem Feld und langsam im Wald, Flieger ignorieren das Gelände, sind aber verwundbar.

| Bewegungsart | Grund-Mov | Restbewegung nach Aktion | Geländeboni | Schwäche (Effektivität) |
|---|---|---|---|---|
| **Infanterie** | 5 | nein | ja | – |
| **Gepanzert** | 4 | nein | ja | `gepanzert` (Rüstungsbrecher, Hammer, Blitzmagie …) |
| **Beritten** | 7 (Fortgeschritten/Meister 8) | **ja** (übrige Mov) | ja | `beritten` (Lanzen) |
| **Flieger** | 7 (Fortgeschritten/Meister 8) | **ja** (übrige Mov) | **nein** | `flieger` (Bögen, super-effektiv) |
| *Tier (Lore)* | je Tier ([04](04-lore-mechaniken.md) §7) | nein | ja | – |

- **Restbewegung:** Hat die Einheit nach ihrer Bewegung noch Mov übrig, darf sie diese nach der Aktion verbrauchen. Ausnahme: nach Retten/Absetzen.
- **Mov-Änderungen:** Fähigkeiten und Gegenstände (z. B. Stiefel +1, Mov +1 als Meisterungsfähigkeit), Zustände (Erstarrung 2: halbiert; Festgesetzt: 0), Auren von Gegnern und Lore-Zonen (z. B. „Gewicht der Gewissheit“: −2 Mov). Mov sinkt nie unter 0; die Engine rechnet die Änderungen vor der Reichweitenanzeige ein.
- **Absitzen** gibt es vorerst nicht ([09](09-offene-fragen.md) O-10).

### 4.2 Geländekosten je Bewegungsart

`–` = nicht betretbar.

| Gelände | Infanterie | Gepanzert | Beritten | Flieger | Bonus (nicht für Flieger) | Hinweise |
|---|---|---|---|---|---|---|
| Ebene, Straße, Boden | 1 | 1 | 1 | 1 | – | |
| Wald, Gestrüpp | 2 | 2 | 3 | 1 | +20 Ausweichen | |
| Trümmer, Ruine | 2 | 2 | 3 | 1 | +10 Ausweichen | |
| Sand, Geröll, Schnee | 2 | 3 | 3 | 1 | – | z. B. weiße Wüste, Kesselpass |
| Festung, Tor, Thron | 2 | 2 | 2 | 1 | +20 Ausweichen, +3 Def/Res | Heilt 20 % max HP zu Beginn der eigenen Phase |
| Säule, Deckung | 2 | 2 | 3 | 1 | +20 Ausweichen, +2 Def | |
| Flaches Wasser, Sumpf | 3 | 4 | 4 | 1 | −10 Ausweichen | |
| Treppe, Hang | 2 | 3 | 3 | 1 | – | |
| Hängesteg, schmaler Sims | 2 | 3 | – | 1 | −10 Ausweichen | Verschieben → Sturzprobe |
| Tiefes Wasser, Abgrund, Riss | – | – | – | 1 | – | Flieger dürfen drüber, aber nicht darauf enden, wenn die Szene es verbietet |
| Mauer, Fels | – | – | – | – | – | Ausnahme: Kletter-Fähigkeiten (z. B. Eichhörnchen) |
| **Stillstaub-Feld** | 1 | 1 | 1 | 1 | – | Erstarrungsprobe beim Betreten, auch für Flieger ([04](04-lore-mechaniken.md)) |
| **Riss-Rand** | 1 | 1 | 1 | 1 | – | Verschieben: Sturzprobe → *zeitverloren* ([04](04-lore-mechaniken.md)) |

- Geländetypen und die Kosten je Bewegungsart sind Daten (`packages/content`). Neue Typen kommen über den Editor ([07](07-karten-tile-editor.md)).
- **Pfadsuche:** Die Engine nutzt die Kosten der Bewegungsart der Einheit. Durch Verbündete darf man ziehen, durch Gegner nicht. Große Einheiten (2 × 2) brauchen auf allen vier Feldern freien Platz.

## 5. Null HP: Am Boden, Rückzug, Wunden, Tod (E-09, E-36 bis E-38)

Bei 0 HP gibt es genau einen Zustand: **Am Boden**. Was danach passiert, hängt nur davon ab, ob die Einheit an einem **Todespunkt** steht.

### 5.1 Am Boden – ohne Todespunkt (Normalfall, E-36)
1. Die Einheit liegt auf ihrem Feld, handelt nicht und blockiert das Feld. Gegner greifen sie nicht an, Flächeneffekte sparen sie aus.
2. **Rettungs-Countdown: 2.** Zu Beginn jeder Phase ihrer eigenen Seite sinkt er um 1. Erreicht er 0, gilt **Rückzug** (§5.3).
3. **Retten** auf zwei Wegen, jeweils von einer benachbarten verbündeten Einheit:
   - **Heilen** (Stab, Heilfähigkeit oder ein Heilgegenstand, den die Helferin der Einheit am Boden gibt): Die Einheit steht mit der geheilten Menge HP auf (mindestens 1) und handelt ab ihrer nächsten eigenen Phase wieder. Das geht **einmal pro Kampf** je Einheit. Fällt sie danach noch einmal auf 0 HP, folgt sofort Rückzug.
   - **Retten (tragen):** Die Helferin nimmt die Einheit auf (§3.2). Der Countdown stoppt. Sie bleibt bis Kampfende am Boden, bekommt aber **keine Wunde**. Bei Kampfende steht sie mit 1 HP auf.
4. **Kampfende:** Einheiten, die noch am Boden liegen und nicht getragen werden, gelten als zurückgezogen (Wunde).
5. Die Plattform zeigt den Countdown groß am Token. So entsteht Rettungsdruck: Wer kommt rechtzeitig hin?

### 5.2 Am Boden – an einem Todespunkt (E-37)
Die SL markiert eine Einheit für einen Kampf oder einen Auslöser als **am Todespunkt** ([04](04-lore-mechaniken.md) §4). Bei 0 HP:
1. Die Einheit ist am Boden, aber **ohne Countdown**. Stattdessen macht sie **Todesproben** (das D&D-Element).
2. **Todesprobe:** zu Beginn jeder eigenen Phase eine **Wille-Probe (Normal)**, ohne Fertigkeit und Hilfe. Erfolge und Misserfolge werden gezählt.
   - **Großer Erfolg:** Die Einheit steht sofort mit 1 HP auf.
   - **Patzer (96–100):** zählt als 2 Misserfolge.
   - **3 Erfolge:** stabil. Sie bleibt bis Kampfende am Boden, ohne Wunde, und steht dann mit 1 HP auf.
   - **3 Misserfolge:** Sie **stirbt**. Jetzt greift der Erbe ein, wenn er genug Fäden hat (**Eingriff**, [04](04-lore-mechaniken.md) §4.1). Hat er keine mehr, ist der Tod endgültig.
3. **Am Todespunkt dürfen Gegner die Einheit am Boden angreifen.** Das Drehbuch will sie. Jeder Treffer zählt als 1 Misserfolg, ein Krit als 2. Die Gegner-KI markiert solche Ziele.
4. **Verbündete können helfen:**
   - **Heilen** wie in §5.1 lässt die Einheit aufstehen und beendet die Todesproben.
   - **Stabilisieren:** Aktion, benachbart, Probe mit Heilkunde (Wissen oder Weisheit, Normal). Bei Erfolg ist die Einheit stabil.
   - **Retten (tragen):** Die nächste Todesprobe bekommt +20, und Gegner müssen erst die Trägerin besiegen.

### 5.3 Rückzug und Wunden (E-38)
- **Rückzug:** Die Einheit verlässt die Karte und bekommt **1 Wunde**.
- **Wunde:** −20 % max HP (abgerundet) bis zum nächsten **Lager** (§7). Wunden stapeln sich: 2 Wunden sind −40 %.
- **Bei 2 Wunden** kann die Einheit bis zum nächsten Lager **nicht mehr eingesetzt werden**. Erleidet sie in einem laufenden Kampf die zweite Wunde, kommt sie in diesem Kapitel nicht mehr zurück.
- Die Kampagnen-Ausnahme aus [04](04-lore-mechaniken.md) §4.2 bleibt: Mit einem ungeplanten Eingriff (2 Fäden) kann ein Erbe einen Rückzug einmalig verhindern.

### 5.4 Gegner und NSCs
Gegner sterben bei 0 HP, wenn die Szene oder die SL nichts anderes sagt (z. B. „flieht“ oder „ergibt sich“). Für Begleiter wie Lio und Jorin gelten Sonderregeln in [04](04-lore-mechaniken.md) §8.

> Ersetzt die Todesrettungswürfe aus 5e. Nur an Todespunkten gibt es noch eine Form davon (Todesproben).

## 6. Proben außerhalb des Kampfs (E-08)

**Erfolgschance** = `30 + 2 × Wert + Fertigkeit + Hilfe + Schwierigkeitsmodifikator`, begrenzt auf **5–95 %**. Wurf W100; Erfolg, wenn ≤ Chance.

| Schwierigkeit | Modifikator |
|---|---|
| Leicht | +30 |
| Normal | 0 |
| Schwer | −20 |
| Sehr schwer | −40 |
| Heroisch | −60 |

- **Wert:** ein Basiswert (Str für Kraftakte, Spd für Rennen, Dex für Fingerfertigkeit, Cha für Soziales) oder ein mentaler Wert (Wissen, Weisheit, Wille, Wunsch). Die SL nennt den Wert, die Spieler dürfen einen anderen vorschlagen.
- **Fertigkeit:** +10 (geübt) oder +20 (Experte). Fertigkeiten kommen aus Hintergrund und Klasse ([02](02-klassen-und-progression.md)). Liste: [09](09-offene-fragen.md) O-05.
- **Hilfe:** +10 je helfender Figur, höchstens +20.
- **Großer Erfolg:** Wurf ≤ ⌊Chance / 10⌋. **Patzer:** Wurf ≥ 96 (immer Misserfolg).
- **Vergleichende Probe:** Beide würfeln; wer den größeren Abstand unter seiner Chance hat, gewinnt.
- **Skala:** Stufe 1 mit Wert 8 → Normal 46 %, Leicht 76 %. Stufe 40 mit Wert 30 → Normal 90 %, Heroisch 30 %.

Die Plattform zeigt die Chance vor dem Wurf (gleicher Leitsatz wie im Kampf).

## 7. Ruhe: Kapitel und Lager (E-33)

Ein Stück D&D bleibt: Ressourcen nutzen sich über mehrere Kämpfe ab.

- **HP, Haltbarkeit, Erstarrung und Verwundungen bleiben zwischen den Kämpfen eines Kapitels erhalten.** Heilen kann man zwischen Kämpfen mit Stäben, Gegenständen und Fähigkeiten, so oft die Mittel reichen.
- Ein **Kapitel** endet mit einem **Lager**. Die SL setzt es, etwa einmal pro Session, wie früher die lange Rast. Im Lager:
  - volle HP; Verwundungen und Erstarrung sind weg (nicht die tiefe Erstarrung, [04](04-lore-mechaniken.md) §1)
  - alles „pro Lager“ ist wieder verfügbar (z. B. Benennen, „Bruch im Drehbuch“)
  - Klassenwechsel, Klassen freischalten, Training (Rang-EP), Reparieren, Konvoi
  - Platz für Szenen am Feuer und Unterstützungsgespräche (später, O-11)
- Eine kurze Rast gibt es nicht.
- Im One-Shot gibt es kein Lager ([04](04-lore-mechaniken.md) §11).
- **Plattform (E-100):** umgesetzt für Spielerfiguren; Erben beginnen jede Begegnung frisch, bis der Umbau des One-Shots das entscheidet.

## 8. Offene Punkte zu diesem Kapitel
- Die Konstanten der Probenformel (30 / 2× / Schwierigkeitsstufen) gelten als Startwerte, Prüfung im Playtest.
- Bindungs- und Unterstützungsboni im Kampf (E-19, später).
- Die Todesmechanik (§5) ist überarbeitet (O-18, E-36 bis E-38). Die Länge des Countdowns (2) und die Wunden-Grenze (2) müssen sich im Playtest bewähren.
