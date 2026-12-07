# 08 – Umbau von Kampagne und One-Shot

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidungen: E-16, E-20, E-27, E-28 in [00](00-vision-und-entscheidungen.md)
>
> **Vault:** privates Kampagnen-Repo (Obsidian), Branch **`system-rework`**. Umschreiben **an Ort und Stelle**; die 5e-Fassung bleibt in der Git-Historie (`main` vor dem Merge).

## 1. Grundsätze
1. **Geschichte bleibt, Werte wechseln.** Handlung, NSC-Persönlichkeiten, Lore, Szenenaufbau bleiben. Ersetzt werden Werteblöcke, Würfe, Begegnungsbudgets und 5e-Begriffe.
2. **Alles Deutsch** (E-20): Auch der One-Shot verliert seine englischen Regelbegriffe („Saving Throw“, „Advantage“, „Long Rest“ …).
3. **Keine Werte doppelt pflegen.** Spielwerte von Gegnern und Figuren liegen als Daten im Plattform-Repo (`packages/content`, später als Kampagnen-Inhaltspaket). Im Vault steht pro Gegner/NSC nur noch ein **Kurzprofil** (Klasse, Stufe, Rolle, Besonderheiten) und ein Verweis.
4. **Review-IDs** (R-xxx, K-xx in `Review/Kampagnen-Review 2026-10.md`) bleiben gültig. Neue Umbau-Entscheidungen bekommen IDs **U-xx** und stehen in einem Abschnitt „Umbau“ in dieser Datei (§6).
5. **Reihenfolge (E-27):** One-Shot zuerst (Playtest), dann Arc 1 → 2 → 3.

## 2. Bestandsaufnahme: betroffene Dateien

Ermittelt per Suche nach 5e-Begriffen (Stand 2026-11-30). Zahlen = Treffer der Suche, als grober Aufwand.

### 2.1 Regeln
| Datei | Was ändert sich |
|---|---|
| `Regeln (Homebrew)/Homebrew-Regeln.md` | ✅ 2026-12-07 (E-128): schlanke Erstarrung, Kristallwolke mit Chance, Todespunkte nach 04 §4, Lio und Jorin nach 04 §8. |
| `Regeln (Homebrew)/Gegner der Kampagne.md` | ✅ 2026-12-07: Übersicht mit Kurzprofilen, Verweis auf die Gegnervorlagen; Werteblöcke je Arc. |

### 2.2 One-Shot (Priorität 1)
| Datei | Was ändert sich |
|---|---|
| `One-Shot/Die letzte Seite.md` (19) | „Leitmechaniken“ nach [04](04-lore-mechaniken.md) §1, §3, §11; Begegnungen (Szene 2, 6, Akt 3) neu budgetiert; englische Begriffe raus. |
| `One-Shot/Gegner der letzten Seite.md` (23) | 5 Werteblöcke (Geschriebener Soldat, Vollstrecker, Gewissheitswächter, Herold der Stille, Omnis) → Gegnervorlagen. |
| `One-Shot/Die letzte Seite - Erzählhilfen.md` (5) | Begriffe anpassen. |
| `One-Shot/Erben/Ysolde.md`, `Bram.md`, `Nima.md`, `Tavi.md` | Neue Figurenbögen (§4). |
| `Handouts/One-Shot - Spielerinfo.md` (3) | Regelkurzfassung für Spieler neu. |

### 2.3 Kampagne
| Datei | Was ändert sich |
|---|---|
| `Kampagnen Arks/Arc 1/Arc 1 - Sessionplan.md` (20) | ✅ 2026-12-07 (E-130): Stufen 1–19 (etwa 2 pro Session), Budgets nach §5, Proben statt SG; Werte in der neuen Notiz `Arc 1 - Gegnerwerte.md`. |
| `Kampagnen Arks/Arc 1/Session 1 - Der Tag der Brücke.md` (6) | ✅ 2026-12-07 (E-130): Stille Hand verweist auf die Vorlage, Kristallwolke und Einsturz nach E-128 in Feldern, Spielerphase zuerst. |
| `Kampagnen Arks/Arc 1/Arc 1 - Das erste Erlöschen.md` | ✅ 2026-12-07: Stufenangaben. |
| `Kampagnen Arks/Arc 2/Arc 2 - Sessionplan.md` (19), `Arc 2 - Der Riss zwischen den Welten.md` | ✅ 2026-12-07 (E-131): Stufen 20–33 (etwa 1,5 pro Session), Budgets nach §5, Proben statt SG, Erschöpfung → Wunde; Werte in der neuen Notiz `Arc 2 - Gegnerwerte.md`. |
| `Kampagnen Arks/Arc 3/Arc 3 - Sessionplan.md` (21), `Arc 3 - Die Herkunft.md` | ✅ 2026-12-07 (E-127): Stufen 35–45, Budgets nach §5, Proben statt SG; Werte in der neuen Notiz `Arc 3 - Gegnerwerte.md`. |
| `Kampagnen Arks/Arc 3/Arc 3 - Gegner des Finales.md` (18) | ✅ 2026-12-07 (E-127): Aldeon als Mehrphasen-Boss mit drei HP-Balken ([03](03-waffen-gegenstaende-faehigkeiten.md) §8). |
| `Kampagne - Übersicht.md` | ✅ 2026-12-07: Stufentabelle der Arcs (Prolog 38, 1–19, 20–33, 35–45); Tracker bleiben. |
| `Sessions/Session 0 - Leitfaden.md`, `Handouts/Session 0 - Spielerinfo.md` | ✅ 2026-12-07: Figurenerschaffung nach [02](02-klassen-und-progression.md) §2 auf der Plattform; die acht Hintergründe aus `erschaffung.ts` mit Beispielen für beide Reiche; keine Spezies-Werte (Völker nur beschrieben). |
| `Handouts/Kampfkarten.md` (29) | ✅ 2026-12-07: Rasterregel (die SVGs bleiben im 1,5-m-Kästchen; 2 × 2 Kästchen = 1 Feld, Meter ÷ 3), Marker, Zonen als Notbehelf, Verweis auf den Karteneditor ([07](07-karten-tile-editor.md)); die Gegnermarker der Arc-2- und Arc-3-Karten folgen den Sessionplänen, Abweichungen der SVGs sind genannt. Offen: die Kampagnenkarten als Plattformkarten nachbauen. |
| `Glossar.md`, `Lore/Das Mysterium/Zeitlinien, Todespunkte und die Ungeschriebenen.md`, `Lore/Das Mysterium/Die Linie des Ungeschriebenen Kindes.md`, `Lore/Fraktionen und Organisationen/Die Gilde des Ersten Wunsches.md` | ✅ 2026-12-07: geprüft, keine 5e-Begriffe mehr. |
| `Review/Kampagnen-Review 2026-10.md` (63) | **Nicht umschreiben** (historisches Dokument). Die Tabelle „Gegner-Ersetzungen“ dient als Eingabe für die neuen Begegnungen; oben einen Hinweis setzen, dass Werte/EP darin 5e sind. |

### 2.4 NSCs mit `## Werte` (22 Dateien)
Asha Maren · Brannoc Maren · Caelith Vey · Fürst Vael'goreth · Garreth Holm · Ilse und Ama Hald · **Jorin Hald** · Legat Asmund Krell · **Lio** · Maelis Orvane und Hedrik Varn · Muttchen Grau · Mutter Ilka · Mütterchen Korr · Orin Thal · Pip · Richter Torvek · Seher Ennor · Selm Ardig · Sennaya Vael · Thessa Grimwald · Vaskar Dûn · Veyra Lunn

Muster: „*Guard* → *Warrior Veteran* → *Knight*“ (Werte je Arc) → **neu:** Klasse + Stufe je Arc, z. B. „Rekrut Lv 3 → Wächter Lv 22 → Bastion Lv 37“. Lio und Jorin bekommen volle Figurenbögen (Begleiter, [04](04-lore-mechaniken.md) §8): ✅ 2026-12-07 (E-129), Stufenplan in `packages/content/src/data/begleiter.ts`, Bögen in `docs/boegen/lio.md` und `jorin.md`.

**Stand 2026-12-07:** Alle 22 Werte-Abschnitte sind umgestellt (Arc-1-NSCs mit E-130, Arc-2-NSCs mit E-131, Vael'goreth und Torvek für Arc 3 mit E-127). Wer nicht kämpft (Ilse, Ama, Korr, Pip), hat keine Kampfwerte mehr; NSC-Verbündete (Garreth, Vaskar) sind Ritter auf Gruppenstufe +3 und schützen nur.

## 3. Umrechnungsregeln 5e → neu

| 5e | Neu |
|---|---|
| Stufe 1–5 / 6–10 / 11–14 | Lv 1–20 / 20–35 / 35–45 ([02](02-klassen-und-progression.md) §3) |
| HG (CR) eines Gegners | Gegnerstufe ≈ Stufe der Gruppe zur Zeit der Begegnung ± Rolle (Fußvolk −3, Standard ±0, Elite +3, Boss +5) |
| Rüstungsklasse | Def/Res + Ausweichen (über Klasse/AT) |
| Trefferpunkte | HP aus Klasse + Stufe (Vorlage) |
| Rettungswurf (SG) | Probe mit Wert + Schwierigkeit (SG ≤ 10 Leicht, 11–13 Normal, 14–16 Schwer, 17–19 Sehr schwer, 20+ Heroisch) |
| Vorteil / Nachteil | +20 / −20 auf Proben; im Kampf +15 Treffer / −15 Treffer (Richtwert) |
| Initiative | entfällt (Phasen) |
| Bonusaktion / Reaktion | entfällt bzw. Fähigkeit (z. B. Auslöser „beim Verteidigen“) |
| Lange Rast / kurze Rast | Lager / entfällt (Heilung über Stäbe, Gegenstände, Festungsfelder) |
| Zauberplätze | entfällt; Zauber sind Waffen (Magie) bzw. Kampfkünste mit Haltbarkeit |
| Meter-Reichweite | Felder: Meter ÷ 3, gerundet (E-31, [07](07-karten-tile-editor.md) §5) |
| Bewegungsrate (9 m, 12 m …) | Mov aus der Bewegungsart ([01](01-kernregeln.md) §4.1); schnelle Kreaturen → Beritten/Flieger oder Mov-Bonus |
| Legendäre Aktionen/Resistenz | Boss: mehrere HP-Balken, 2 Aktionen pro Gegnerphase, Phasenwechsel |
| Todesrettungswürfe | Am Boden + Rettungs-Countdown; nur am Todespunkt Todesproben ([01](01-kernregeln.md) §5) |
| MM-Kreatur „umgefärbt“ | Gegnervorlage (Klasse + Stufe + Fähigkeiten) |

## 4. Die Erben (One-Shot-Figuren)

| Erbe | alt (5e, Stufe 10) | neu (Stufe 38) | Kern |
|---|---|---|---|
| **Ysolde** „Die Stimme“ | Barde (College of Lore) | **Erste Stimme** | Lied (Einheit handelt erneut), Wunschmagie; persönlich: *Mamas Lied* (Lied senkt Erstarrung) |
| **Bram** „Der Schild“ | Paladin (Oath of Devotion) | **Bastion** mit Jorins Großschwert | Wand, Mov 4; persönlich: *Laterne der Ewigen Flamme* (+20 gegen Erstarrung für Nachbarn) |
| **Nima** „Die Sehne“ | Schurkin (Soulknife) | **Scharfschützin** mit Seelenbogen (E-126) | Fernkampf auf 2–3 Felder, Zauber für den Nahbereich; persönlich: *Unberechenbar* (schwächt „Das Drehbuch kennt dich“) |
| **Tavi** „Der Sternenleser“ | Druide (Circle of the Stars) | **Sternenleser** | Magie + Heilung; persönlich: *Glück des Abenteurers* (E-118); Katzengestalt nur in der Geschichte (E-120) |

- **Daten:** `packages/content/src/data/erben.ts` (Basis, Wachstum, Anlagen, Klassenpfad, Ränge, Inventar, Kampfkünste). Werte auf Stufe 38 stehen im Balance-Bericht (Abschnitt „Erben“). Gemeinsam mit dem Autor entworfen (E-52).
- Jeder Erben-Bogen bekommt im Vault einen SL-Abschnitt (in `%% %%`) **Kernüberzeugung und Leitmotiv** für den Einklang ([10](10-einklang.md) §3, §5.2).
- Tiergestalten: [04](04-lore-mechaniken.md) §7.
- Die Gruppe hat 4 Spieler (E-45). Die 3-Spieler-Variante (ohne Nima) bleibt im Vault als Rückfallebene erhalten.

## 5. Begegnungsbudget (Ersatz für EP-Budgets)

Erstentwurf, im One-Shot-Playtest eichen:

- **Kampfkraft einer Einheit (KK)** ≈ Stufe × Rollenfaktor (Fußvolk 0,7 · Standard 1 · Elite 1,5 · Boss 3).
- **Gruppenkraft** = Summe der Stufen aller Helden (+ Begleiter × 0,5).
- **Schwierigkeit** = Summe KK der Gegner / Gruppenkraft: **leicht ≈ 0,8**, **mittel ≈ 1,2**, **schwer ≈ 1,6**, **Bosskampf ≈ 2,0** (Verstärkungswellen mitzählen).
- Faustregel: lieber **mehr, schwächere Gegner** ( Taktik über Positionierung) als wenige zähe.
- **Bosse mit mehreren HP-Balken** zählen mit der Zahl ihrer Balken (E-127; Aldeon: voll, voll, halb → KK × 2,5).

## 6. Umbau-Entscheidungen (U-xx)

| ID | Frage | Stand |
|---|---|---|
| U-01 | Bram beritten (Eidritter) oder gepanzert (Bastion)? | **entschieden:** Bastion, mit Jorins Großschwert (Bastion-Linie darf Schwerter führen) |
| U-02 | Kartenmaßstab 3 m pro Feld für alle Karten? | **entschieden:** ja (E-31) |
| U-03 | Werte im Vault: nur Kurzprofil + Verweis (Grundsatz 3) – oder zusätzlich eine generierte Wertetabelle zum Ausdrucken? | offen |

## 7. Ablauf pro Datei (Checkliste)
1. 5e-Werteblock → Gegnervorlage/Figurenbogen in `packages/content` anlegen (Phase 2/3).
2. Im Vault Werteblock durch Kurzprofil + Verweis ersetzen.
3. Würfe/SG/Vorteil im Text nach §3 umschreiben.
4. Begegnung nach §5 neu budgetieren; Karte und Begegnung auf der Plattform anlegen.
5. Begriffe prüfen (Deutsch, keine 5e-Reste) – Suche nach `CR|HG|RK|AC|TP|SG|DC|Rettungswurf|Saving|Vorteil|Advantage|Rast|Rest|Initiative|Bonusaktion|Reaktion|MM|PHB|DMG`.
6. Querverweise prüfen (Obsidian-Links, Sessions, Tracker).
