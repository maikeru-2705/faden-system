# 00 – Vision und Entscheidungen

> **Status:** Entwurf · **Stand:** 2026-11-30 · **Arbeitsname:** „Faden-System“ (Platzhalter, siehe [09](09-offene-fragen.md))
>
> Diese Datei ist das Gedächtnis des Projekts. Jede Grundsatzentscheidung steht hier mit Datum. Wer später (Mensch oder Claude) weiterarbeitet, liest zuerst diese Datei.

## 1. Worum es geht

Die Kampagne **„Wunsch und Wille“** (30 Sessions, 3 Arcs) und ihr One-Shot-Prolog **„Die letzte Seite“** laufen bisher auf D&D 5e (2024). Das reicht nicht mehr: zu viel Regelwerk, zu wenig taktische Klarheit, zu viel Nachschlagen.

**Ziel:** ein eigenes taktisches Rollenspiel nach dem Vorbild moderner Fire-Emblem-Spiele (Referenz: **Fire Emblem: Fortune's Weave**, 2026), das eine Gruppe gemeinsam spielt, plus eine selbst gehostete Plattform, auf der man es spielt.

**Leitsätze**
1. **Was du siehst, gilt.** Jede Kampfvorhersage zeigt Treffer-, Krit- und Schadenswerte, bevor man sich festlegt. Keine versteckten Würfe, keine versteckten Kurven.
2. **Die Spielleitung erzählt, die Engine rechnet.** Kampfmathematik ist automatisiert; Geschichte, Beschreibung und Ausnahmen bleiben bei der Spielleitung, die alles überstimmen kann.
3. **Ein Held pro Spieler.** Rollenspiel-Identität vor Armeeverwaltung.
4. **Die Lore ist Regel.** Erstarrung, Fäden, Todespunkte, Tiergestalten sind eingebaute Mechaniken, keine Notizzettel.
5. **Daten statt Regelbuch.** Klassen, Waffen, Gegner sind versionierte Daten; das lesbare Regelwerk wird daraus erzeugt.
6. **Klein und eigen.** Selbst gehostet, für eine Gruppe von 3–5 Spielern + Spielleitung. Kein Foundry-Ersatz.

## 2. Entscheidungen (2026-11-30)

| # | Thema | Entscheidung | Details in |
|---|---|---|---|
| E-01 | Spielweise | **Hybrid:** Spieler sitzen zusammen oder im Call; Spielleitung erzählt; die Plattform ist Karte + Bögen + Kampfengine. | [06](06-plattform-mvp.md) |
| E-02 | Automatisierung | **FE-Engine + SL-Override:** Engine zeigt Bewegungsreichweiten, Kampfvorhersage, Treffer/Krit/Schaden und löst sie auf. SL kann jeden Wert und jedes Ergebnis überstimmen. Szenen außerhalb des Kampfs bleiben frei. | [01](01-kernregeln.md), [06](06-plattform-mvp.md) |
| E-03 | Zufall | **FE-Prozente:** Treffer, Ausweichen, Krit als Prozent in der Vorhersage, **fester Schaden** (Angriff − Verteidigung). | [01](01-kernregeln.md) |
| E-04 | Trefferwurf | **Echter Treffer (True Hit):** 75 % heißt 75 %. Keine versteckte Kurve wie in Fortune's Weave. | [01](01-kernregeln.md) |
| E-05 | Einheiten | **1 Held pro Spieler + optionaler Begleiter** (Lio, Jorin, Tiergestalten), geführt von einem Spieler oder der SL. | [01](01-kernregeln.md), [04](04-lore-mechaniken.md) |
| E-06 | Zugfolge | **FE-Phasen:** Spielerphase (alle Spieler, beliebige Reihenfolge, gemeinsame Planung) → Gegnerphase (→ ggf. weitere Fraktionen). Kein Initiativewurf. | [01](01-kernregeln.md) |
| E-07 | Gegnersteuerung | **SL zieht, Engine assistiert:** Bedrohungsbereiche, Zielvorschläge; „Automatisch auflösen“ für einfache Gegner. | [06](06-plattform-mvp.md) |
| E-08 | Außerhalb des Kampfs | **Werte-Probe in %:** SL setzt die Schwierigkeit, Plattform zeigt die Erfolgschance aus dem passenden Wert, Wurf mit W100. | [01](01-kernregeln.md) |
| E-09 | Tod | **Standard: Rückzug/verwundet.** Endgültiger Tod nur an einem **Todespunkt** (passt zu „Kein Sonder-Tod“). | [01](01-kernregeln.md), [04](04-lore-mechaniken.md) |
| E-10 | Werte | Wie Fortune's Weave: **HP, Str, Mag, Spd, Dex, Def, Res, Lck, Mov, Bld** + **Cha**. Kampfwerte werden daraus berechnet (FW-Formeln). | [01](01-kernregeln.md) |
| E-11 | Mentale Werte | **Wissen (Int), Weisheit (Wis), Wille, Wunsch:** abgeleitet aus Anlagen (Spielerwahl bei Erschaffung) + Klasse + Basiswerten. Für Proben außerhalb des Kampfs. | [01](01-kernregeln.md) |
| E-12 | Waffendreieck | **Keins** (wie FW). Stattdessen **Effektivität** (z. B. Lanze gegen Beritten, Bogen gegen Flieger, Lore-Effektivitäten). | [03](03-waffen-gegenstaende-faehigkeiten.md) |
| E-13 | Haltbarkeit | Wie FW: Normale Angriffe kosten nichts, **nur Kampfkünste** verbrauchen Haltbarkeit. Bei 0: Mt/Hit halbiert, keine Künste. | [03](03-waffen-gegenstaende-faehigkeiten.md) |
| E-14 | Aufstieg | **FW-Stufen, vereinfacht:** Anfänger Lv 5 / Spezialist Lv 20 / Fortgeschritten Lv 35 / Meister Lv 45. Freischalten = Stufe + Waffenrang, **keine Prüfung, keine Lizenzkosten**. Freier Klassenwechsel zwischen freigeschalteten Klassen. Kein Stufen-Reset. | [02](02-klassen-und-progression.md) |
| E-15 | Wachstum | **Wachstumsraten** (persönlich + Klasse), Werte steigen beim Stufenaufstieg per Prozentwurf. | [02](02-klassen-und-progression.md) |
| E-16 | Stufenbereich | Kampagne ≈ **Lv 1–45**; One-Shot-Erben ≈ **Lv 35–40** (fortgeschrittene Klassen). | [02](02-klassen-und-progression.md), [08](08-umbau-kampagne.md) |
| E-17 | Klassen | **Eigene deutsche Klassen** auf bekannten FE-Archetypen (Infanterie, Beritten, Flieger, Gepanzert, Magier, Heiler). | [02](02-klassen-und-progression.md) |
| E-18 | Lore-Mechaniken | **Native Engine-Features:** Erstarrung = stapelbarer Zustand, Fäden = Ressource, Todespunkte = Markierung, Tiergestalt = alternative Form mit eigenen Werten, Benennen = Aktion/Ritual. | [04](04-lore-mechaniken.md) |
| E-19 | Bindungsangriffe | Engage-artige gemeinsame Angriffe sind **gewünscht, aber später**. Nicht im MVP. | [09](09-offene-fragen.md) |
| E-20 | Sprache | **Alles Deutsch:** Regeln, Plattform-UI, Kampagne. Der One-Shot verliert seine englischen Regelbegriffe. Abkürzungen der Werte (HP, Str, Mag …) bleiben wie in FE. | – |
| E-21 | Ort der Regeln | **Im Plattform-Repo als Daten + Markdown.** Der Obsidian-Vault behält Geschichte und Lore und verweist hierher. | [05](05-plattform-architektur.md) |
| E-22 | Plattform | **Neues Repo**, gute Teile aus `ttrpg-aldgrove` werden übernommen. | [05](05-plattform-architektur.md) |
| E-23 | Hosting | **Selbst gehostet auf dem eigenen PC** (Docker Compose; Zugang für Spieler über Tailscale). | [05](05-plattform-architektur.md) |
| E-24 | Karten | **Kachelbasiert**, gebaut im Editor der Plattform. Die bestehenden SVG-Kampfkarten dienen als Vorlage. | [07](07-karten-tile-editor.md) |
| E-25 | MVP-Umfang | Kampfkern, Charakterbögen + Stufenaufstieg, SL-Vorbereitung (Karteneditor, Einheiten-/Begegnungseditor), Chat + Szenenansicht + Proben. | [06](06-plattform-mvp.md) |
| E-26 | Geräte | **Desktop-Browser zuerst**, Tablet wünschenswert. | [06](06-plattform-mvp.md) |
| E-27 | Reihenfolge | **Regeln → One-Shot umbauen → Plattform-MVP → Kampagne umbauen.** | [README](../../README.md) |
| E-28 | Vault-Umbau | **Im Vault direkt umschreiben**, auf Branch `system-rework`. Die 5e-Fassung bleibt in der Git-Historie. | [08](08-umbau-kampagne.md) |
| E-29 | Name | Noch offen; Platzhalter „Faden-System“. | [09](09-offene-fragen.md) |
| E-30 | Git | Repo nutzt die private Identität `maikeru-2705` (lokal gesetzt, nicht global). Kein Remote, bis der Autor es anlegt. | – |
| E-31 | Kartenmaßstab | **1 Feld = 3 m**, damit die Karten FE-typische Größen bekommen. Bedingung: Das FE-Gefühl muss erhalten bleiben (Kartengröße zu Mov im Playtest prüfen). | [01](01-kernregeln.md) §4, [07](07-karten-tile-editor.md) §5 |
| E-32 | Bewegungsarten | Infanterie, Gepanzert, Beritten, Flieger (+ Lore-Tiere). Jede hat eigenes Grund-Mov, eigene Geländekosten, Geländeboni und Schwächen. Beritten und Flieger haben Restbewegung (Canto). Mov kann durch Fähigkeiten, Gegenstände und Zustände steigen oder sinken. | [01](01-kernregeln.md) §4.1 |
| E-33 | Ruhe | **Kapitel und Lager** (Ruhe-Element aus D&D): HP und Haltbarkeit bleiben zwischen den Kämpfen eines Kapitels erhalten; das Lager (etwa 1× pro Session) stellt alles wieder her. Keine kurze Rast. | [01](01-kernregeln.md) §7 |
| E-34 | Ungeplanter Eingriff | **Vorläufig:** Für 2 Fäden verhindert ein Erbe einmalig einen Rückzug. Die ganze Todesmechanik wird noch überarbeitet (O-18). | [04](04-lore-mechaniken.md) §4.2 |
| E-35 | Startwerte | Probenformel, EP-Formel, Begegnungsbudget und Kaels Funke (40 % max HP) gelten als Startwerte für den Playtest. | [01](01-kernregeln.md), [02](02-klassen-und-progression.md), [08](08-umbau-kampagne.md) |

## 3. Was wir von Fortune's Weave übernehmen und was nicht

**Übernommen (als Formel-Idee, mit eigenen Zahlen):** Wertesatz inkl. Bld und Cha; abgeleitete Kampfwerte (Angriffstempo, Treffer, Ausweichen, Krit, Glück als Krit-Schutz); Nachsetzen ab +4 Angriffstempo, nach dem Gegenangriff; Krit ×3; Effektivität statt Waffendreieck; Haltbarkeit nur für Kampfkünste; Klassenstufen mit Stufengrenzen; freier Klassenwechsel; Wachstum = persönlich + Klasse.

**Bewusst anders:** echter Treffer statt Kurve (E-04); keine Prüfungen/Lizenzen (E-14); Stufenobergrenze praktisch 45 statt 99 (E-16); Waffenränge vereinfacht auf E–S (siehe [02](02-klassen-und-progression.md)); kein Zeitrücklauf; keine Gold-Grind-Systeme.

**Nicht übernommen:** Klassen-, Waffen- und Fähigkeitslisten aus Fan-Wikis. Alles Inhaltliche ist eigen.

**Quellen (inoffizielle Fan-Seiten, Stand Nov. 2026, Zahlen nicht offiziell bestätigt):** annasnotebook.net (Kampfformeln, Werte, Zertifizierung, Haltbarkeit, Bindungen), dadsavepoint.com (Werteübersicht). Widersprüche in den Quellen (Nachsetzen +4 oder +5; Bld als eigener Wert oder abgeleitet) sind in [01](01-kernregeln.md) für uns entschieden.

## 4. Glossar der Systembegriffe

| Begriff | Bedeutung |
|---|---|
| **Einheit** | Alles, was auf der Karte steht und handelt: Held, Begleiter, Gegner. |
| **Held** | Die Einheit eines Spielers. |
| **Begleiter** | Zusätzliche Einheit (Lio, Jorin, Tiergestalt), geführt von Spieler oder SL. |
| **Phase** | Spielerphase, Gegnerphase, ggf. Drittparteiphase. Zusammen eine **Runde**. |
| **Vorhersage** | Anzeige vor dem Angriff: Schaden, Treffer %, Krit %, Anzahl Angriffe – für beide Seiten. |
| **Angriffstempo (AT)** | Spd minus Gewichtsüberschuss. Grundlage für Ausweichen und Nachsetzen. |
| **Nachsetzen** | Zweiter Angriff, wenn das eigene AT mindestens 4 höher ist. |
| **Kampfkunst** | Besondere Waffentechnik, verbraucht Haltbarkeit. |
| **Fähigkeit** | Passive oder aktivierte Eigenschaft (Klasse oder persönlich). |
| **Probe** | Prozentwurf außerhalb des Kampfs (W100 ≤ Chance). |
| **Klassenstufe** | Grund → Anfänger → Spezialist → Fortgeschritten → Meister. |
| **Rückzug** | Was bei 0 HP normalerweise passiert: Einheit verlässt die Karte, ist verwundet. |
| **Todespunkt** | Story-Moment, an dem eine Einheit wirklich sterben kann (siehe [04](04-lore-mechaniken.md)). |
| **Kapitel** | Spielabschnitt zwischen zwei Lagern (ersetzt die lange Rast, E-33). |
| **Lager** | Ruhepunkt: volle HP, Zustände weg, Ressourcen „pro Lager“ wieder verfügbar (E-33). |
| **Bewegungsart** | Infanterie, Gepanzert, Beritten, Flieger: bestimmt Mov, Geländekosten und Schwächen (E-32). |
| **Restbewegung** | Beritten/Flieger dürfen übrige Mov nach der Aktion nutzen (FE: Canto). |

## 5. Änderungsprotokoll

| Datum | Änderung |
|---|---|
| 2026-11-30 | Erstfassung: Entscheidungen E-01 bis E-30 aus dem Planungsgespräch. |
| 2026-11-30 | E-31 bis E-35: Maßstab 3 m (O-06), Bewegungsarten ausgebaut, Kapitel/Lager (O-03), ungeplanter Eingriff vorläufig (O-04), Startwerte bestätigt. Neu: O-18 (Todesmechanik überarbeiten). |
