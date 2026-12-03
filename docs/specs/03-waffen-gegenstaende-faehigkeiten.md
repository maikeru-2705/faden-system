# 03 – Waffen, Gegenstände, Fähigkeiten

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidungen: E-12, E-13 in [00](00-vision-und-entscheidungen.md)
>
> Die Beispielwerte unten sind eigene Startwerte, keine Kopie aus FW-Tabellen. Endgültige Listen entstehen in Phase 2 als Daten.

## 1. Waffeneigenschaften

| Feld | Bedeutung |
|---|---|
| **Art** | Schwert, Lanze, Axt, Bogen, Faust, Wunschmagie, Willensmagie, Stab |
| **Mt** | Macht (Grundschaden) |
| **Hit** | Trefferbonus der Waffe |
| **Krit** | Kritbonus der Waffe |
| **Wt** | Gewicht (gegen Bld, siehe [01](01-kernregeln.md) §2) |
| **Rw** | Reichweite: 1, 1–2, 2, 2–3, 3–10 (Belagerung) |
| **Hb** | Haltbarkeit (nur für Kampfkünste) |
| **Rang** | Mindest-Waffenrang (E–S) |
| **Angriffswert** | Welcher Wert den Angriff trägt: Standard Str (physisch) bzw. Mag (magisch); einzelne Waffen nutzen Dex oder ⌊(Str + Dex) / 2⌋ (Seelenklinge, E-60) |
| **Schadensart** | physisch (gegen Def) oder magisch (gegen Res); Ausnahmen möglich (z. B. magische Klinge gegen Def) |
| **Effektiv gegen** | Liste von Tags (§3) |
| **Eigenschaften** | Sonderregeln (z. B. „Mindestschaden 5“, „kein Gegenangriff möglich“) |
| **Kampfkünste** | Künste, die diese Waffe ermöglicht |

## 2. Waffenarten und Charakter (Richtung, keine Endwerte)

| Art | Rolle | Besonderheit (Vorschlag) |
|---|---|---|
| **Schwert** | genau, leicht | Nachsetzen macht ×1,2 Schaden (nur der zweite Angriff) |
| **Lanze** | ausgewogen | effektiv gegen **beritten** |
| **Axt** | schwer, wuchtig | Treffer macht immer mindestens 5 Schaden |
| **Bogen** | Fernkampf Rw 2(–3) | super-effektiv (×3) gegen **Flieger**; kein Gegenangriff auf Rw 1 |
| **Faust** | schnell, Rw 1 | leicht (Wt niedrig), hohe Krit |
| **Wunschmagie** | magisch, Rw 1–2 | effektiv gegen **Geschriebene** (das Ungeschriebene, Mögliche) |
| **Willensmagie** | magisch, Rw 1–2 | effektiv gegen **Leere** (Wunschlose, Traumfresser) |
| **Stab** | Heilen/Unterstützen | kein Angriff; Heilung = Stab-Basis + ⌊Mag/3⌋ |

### Beispiel-Grundwaffen (Startwerte)

| Waffe | Art | Mt | Hit | Krit | Wt | Rw | Hb | Rang |
|---|---|---|---|---|---|---|---|---|
| Eisenschwert | Schwert | 5 | 90 | 0 | 5 | 1 | 20 | E |
| Eisenlanze | Lanze | 6 | 80 | 0 | 7 | 1 | 20 | E |
| Eisenaxt | Axt | 8 | 70 | 0 | 10 | 1 | 20 | E |
| Eisenbogen | Bogen | 6 | 85 | 0 | 5 | 2 | 20 | E |
| Wurfspeer | Lanze | 5 | 70 | 0 | 9 | 1–2 | 15 | D |
| Kampfhandschuh | Faust | 3 | 95 | 10 | 2 | 1 | 25 | E |
| Funke (Zauber) | Wunschmagie | 4 | 90 | 0 | 3 | 1–2 | 20 | E |
| Glut (Zauber) | Willensmagie | 5 | 85 | 0 | 4 | 1–2 | 20 | E |
| Heilstab | Stab | Heilung 10 | – | – | 2 | 1 | – | E |

Stufen pro Art: Bronze (E, kein Krit) → Eisen (E) → Stahl (D) → Silber (B) → Meisterwaffen/Lore-Waffen (A/S). Mt-Sprung je Stufe etwa +3, Wt je Stufe etwa +2.

## 3. Effektivität (statt Waffendreieck, E-12)

- Ist eine Waffe gegen einen Tag des Ziels **effektiv**, zählt Mt ×2; **super-effektiv** ×3. Nicht stapelbar, der höchste Faktor gilt ([01](01-kernregeln.md) §2.1).
- **Einheits-Tags:** `beritten`, `flieger`, `gepanzert`, `infanterie`, `geschrieben`, `leer` (Wunschlose, Traumfresser), `gebrochen` (Willenlose), `stille` (Stille Hände, Wesen aus Stillstaub), `omnis`.
- **Lore-Effektivitäten (Vorschlag):** Wunschmagie → `geschrieben`; Willensmagie → `leer`; Lore-Waffen der Erben z. B. gegen `stille`.
- **Schutz-Fähigkeiten** heben Effektivität auf (z. B. „Hufschutz“ gegen Effektivität gegen beritten).

## 4. Haltbarkeit (E-13)

- **Normale Angriffe, Nachsetzen, Gegenangriffe** und Heilen kosten **keine** Haltbarkeit.
- **Kampfkünste** kosten ihre angegebenen Hb-Punkte, einmal pro Einsatz. Eine Waffe mit mindestens 1 Hb kann jede Kunst nutzen und fällt dann ggf. auf 0.
- Bei **0 Hb:** Mt und Hit der Waffe halbiert, keine Kampfkünste. Werte der Einheit gelten weiter.
- **Reparieren:** im Lager beim Schmied oder durch Fähigkeiten; voll auf Maximum. Kosten: Gold oder Material, nach SL.

## 5. Kampftechniken

**Regeln (E-47, E-117 – nach Fire Emblem: Fortune's Weave):**
- Nur für Schwert, Lanze, Axt, Bogen und Faust; Stäbe und Magie haben keine (wie in FW). Werte und Namen stammen aus FW (Spalte *Herkunft* im Regelwerk).
- Man lernt sie automatisch beim Erreichen des Waffenrangs, nach FW-Stufe: **D** Grundtechniken (Hb 2, Mt +4, Treffer +10 bzw. Ausweichen +10), **C** Effektiv- und Krit-Techniken, **B** Auslöser- und magische Techniken (Mt +7, Hb 5), **A/S** schwere Techniken (Mt +12) und Mehrfachschläge. **Astra** lernt man nur mit der Meisterung der Klingenheiligen (`meisterKunst`).
- **Slots: 3 + Klassenbonus** (FW „Kampftechniken +1/+2/+3“, z. B. Myrmidone +1, Shido +2, Schwertmeister +3). Gelernte Techniken legt man im Lager in die Slots (E-111).
- Eine Kampftechnik **ersetzt den normalen Angriff** und kostet einmal ihre Haltbarkeit (Hb). **Ihr Bonus (Mt, Treffer, Krit, Effektivität, magisch) gilt nur im ersten Schlag.** Ist der Angreifer schnell genug, setzt er mit einem normalen Schlag nach – außer die Technik sagt „kein Nachsetzen“. Boni „im Kampf“ (Ausweichen, Schutz, AT) gelten den ganzen Kampf.
- Bei 0 Hb gibt es keine Techniken mehr ([§4](#4-haltbarkeit-e-13)).

| Feld | Bedeutung |
|---|---|
| Name, Waffenart, Rang | Rang = wann man sie lernt |
| Hb | Haltbarkeitskosten (2–10) |
| Mt / Hit / Krit | Zu- oder Abschläge auf die Waffe |
| Rw + | Reichweite +n |
| Effektiv gegen | zusätzliche Effektivität |
| **Mutig** | zwei Schläge direkt hintereinander |
| **Kein Gegenangriff** | das Ziel kann nicht kontern |
| **Verteidigung halbieren** | halbiert Schutz bzw. Abwehr des Ziels |
| **Heilen um den Schaden** | der Anwender heilt um den verursachten Schaden |
| **Zurückstoßen** | Ziel 1 Feld vom Angreifer weg, wenn ein Schlag trifft und das Feld frei und betretbar ist; Abgrund = Sturz; „Unverrückbar“ hält stand |
| **Im Kampf** | Ausweichen, Schutz/Abwehr, AT oder Krit-Ausweichen für den ganzen Kampf (FW „Ausw. +10 im Kampf“) |
| **Schläge** | n Schläge mit je p % Schaden (Astra 5 × 50 %, Zwillingsklingen 2 × 80 %) |
| **Magisch** | Mag gegen Res statt Str gegen Def |
| **Mindestschaden** | richtet mindestens n Schaden an (Wendige Klinge, Meuchelfaust) |
| **Auslöser** | Chance Wert / 2 %: Angriff +5 im ersten Schlag (Flammenhieb, Vorhutspeer, Spiralschuss) |
| **Kein Nachsetzen** | der Angreifer setzt nicht nach |
| **Herkunft** | Vorbild und Namensquelle (FW, 3H, übersetzt) |

Die vollständige Liste steht im generierten Regelwerk: [`docs/regelwerk/kampfkuenste.md`](../regelwerk/kampfkuenste.md).

> Vorbehalt: Die FW-Werte stammen aus Fan-Wikis (Fextralife, fireemblemwiki.org), Stand 2026-12-03; offizielle deutsche Namen gibt es online nur für wenige Begriffe (z. B. *Kampftechnik*, *Schlossritter*). Bei Abweichungen zum Spiel gelten die Spielwerte. Der gemeinsame Angriff von Erbe und Schützling ist der **Einklang** ([10](10-einklang.md)).

> Hinweis: „Das Drehbuch kennt dich“ ([04](04-lore-mechaniken.md)) belohnt Abwechslung. Kampftechniken und Waffenwechsel sind die natürliche Antwort, deshalb sollte jede Figur früh mindestens zwei sinnvolle Optionen haben.

## 6. Fähigkeiten

| Typ | Herkunft | Anzahl (Stand) | Beispiel |
|---|---|---|---|
| **Klasse** | gilt, solange die Klasse aktiv ist; nach dem FW-Vorbild der Klasse (E-117); Anfänger haben keine (außer Lied und Tiergestalt) | 0–1 je Klasse | Schwert-Krit +3 (Klingentänzer ↔ Myrmidone), Abwehrhaltung +5 (Bastion ↔ Panzerschild) |
| **Meisterung** | Klassen-EP ([02](02-klassen-und-progression.md) §7), bleibt nach Klassenwechsel; FW-Meisterung des Vorbilds | 1 je Klasse | Verheerende Techniken (Klingentänzer): Krit-Schaden +6 · Barriere (Lichtträger): Nachbarn Res +3 |
| **Waffenrang** | beim Erreichen von Rang D, C, B, A, S; FW „Lv. 1–5“, gleich für jede Waffe | 5 je Waffenart | D Treffer +3 · C Treffer +5 · B Treffer +5, Ausweichen +5 · A Treffer +7, Ausweichen +7 · S Treffer +10, Ausweichen +10, Angriff +3 (Stab eigen) |
| **Persönlich** | Auswahl bei der Erschaffung (oder mit der SL entworfen); neutral wie in FE (E-118) | Pool von 16 | Kämpferherz: unter 50 % HP Angriff +4 · Unerschütterlich (FW): Def +5 |
| **Lore** | Geschichte; gilt immer, belegt keinen Slot (E-118) | – | Ungeschrieben ([04](04-lore-mechaniken.md) §9), Unberechenbar (Nima) |
| **Talisman** | Gegenstand im Inventar mit einer Fähigkeit; wirkt, solange man ihn trägt (E-118) | – | Laterne der Ewigen Flamme (Bram) |
| **Gegner** | nur Gegnervorlagen | – | Das Drehbuch kennt dich, Gleichtakt |

Vollständige Liste: [`docs/regelwerk/faehigkeiten.md`](../regelwerk/faehigkeiten.md).

**Slots und Lernen:** siehe [02](02-klassen-und-progression.md) §8 (E-111, E-112). **Eigene Fähigkeiten und Künste** legt die SL in der Werkstatt an (E-114); sie liegen in `inhalte/faehigkeiten/` und `inhalte/kampfkuenste/` und kommen zu den eingebauten dazu.

### 6.1 Effekte (E-48)
Fähigkeiten sind **Daten aus Effekten**. Der Regelkern (`packages/rules/src/skills.ts`) kennt diese Effekttypen:

| Effekt | Wirkung | Wer wertet aus |
|---|---|---|
| `werte` | dauerhaft auf Basiswerte (steht im Bogen) | Regelkern (beim Bau der Einheit) |
| `mental` | dauerhaft auf mentale Werte | Regelkern |
| `kampf` | Boni auf Angriff, Schutz, Treffer, Ausweichen, Krit, Krit-Ausweichen, AT – **mit Bedingung** | Regelkern (Schlagabtausch) |
| `regel` | Nachsetzen garantiert, Nachsetz-Schwelle, kein Gegenangriff, gegen den niedrigeren von Schutz und Abwehr, unverwüstlich, Effektivitätsschutz | Regelkern |
| `ausloeser` | Chance (Wert × Faktor oder fest): zweiter Schlag, Schaden halbieren, Verteidigung halbieren, Schaden +50 %, Krit garantiert, heilen um den Schaden | Regelkern |
| `heilung`, `reichweite`, `probe` | Heilungsbonus (mit `selbstProzent`: der Heiler heilt sich mit), Reichweite +n, Probenbonus gegen etwas | Regelkern |
| `beim_treffer` | Zustand beim Treffer mit Chance Basis + ⌊(Mag − Res)/2⌋ (E-95); `fest`: Chance = Basis | Regelkern (Vorhersage und Schlagabtausch) |
| `zustandsschutz` | Zustandschancen gegen die Einheit − n, Immunität gegen bestimmte Zustände | Regelkern |
| `regel` (neu) | `koerperlos` (physischer Schaden halbiert), `unverrueckbar` (kein Festsetzen, kein Zurückstoßen) | Regelkern |
| `aura` | Kampfboni, Mov (`mov`), Zustandsschutz (`schutz`) im Radius; `selbst` wirkt auch auf die Quelle | Plattform (E-83, E-99) |
| `bewegung` | Mov +n, Restbewegung nach der Aktion (Canto) | Plattform (E-99) |
| `phase` | Heilen %, Erstarrung −n; mit `zustand` Zustand mit Chance zu Beginn der eigenen oder gegnerischen Phase; `beschwoeren` ruft Einheiten | Plattform (E-83, E-98) |
| `aktion` | Befehl mit eigener Wirkung (Singen, Heilende Hand, Verwandeln, Wort der Ruhe, Tröstende Hand, Vorbestimmter Schlag) oder angesagt (die SL handhabt sie) | Plattform (E-98) |
| `gambit` | Flächenangriff: Linie/Kegel/Kreis/Quadrat, Mt, Treffer, Schadensart, Zustand, Kristallwolke | Plattform (E-96) |
| `lied` | Zusatz zum Singen: Erstarrung −n, gestärkt | Plattform (E-98) |
| `nach_kampf`, `ep` | Heilen nach dem Kampf, EP-Bonus | Plattform |

**Nutzung** (E-97): Fähigkeiten mit `nutzung` haben „X× pro Begegnung“ (`proBegegnung`) und/oder „Abklingzeit“ (`abklingen`, in Runden).

**Bedingungen** für `kampf`, `regel`, `ausloeser`: angreifend/verteidigend, eigene Waffenart, Waffenart des Gegners, HP unter x %, volle HP, Entfernung mindestens, Ziel-Tags, mindestens n Felder bewegt, Ziel ist vorhersehbar.

**Reihenfolge der Würfe bei einem Treffer:** Treffer → Auslöser des Schlagenden (in Datenreihenfolge) → Krit (entfällt bei „Krit garantiert“) → Auslöser des Getroffenen. Jede Fähigkeit mit Chance würfelt nur, wenn ihre Bedingung erfüllt ist.

## 7. Gegenstände

| Art | Beispiele | Regel |
|---|---|---|
| **Verbrauch** | Heiltrank (+10 HP, 3 Ladungen), Elixier (volle HP, 1 Ladung), Gegengift | Aktion „Gegenstand“ |
| **Schlüssel** | Tür-, Truhenschlüssel | Aktion „Interagieren“ |
| **Ausrüstung** | Schild (+Def, Wt), Ring (+Werte), Maske | Eine Ausrüstung gleichzeitig aktiv; Wt zählt zum Gewicht |
| **Wertsteigerer** | „Stärketrank“ +2 Str (persönlich) | Lager, einmalig |
| **Story** | Lioras Glut, Kaels Funke, Brams Laterne | Eigene Regeln in [04](04-lore-mechaniken.md) |

- **Inventar:** 5 Plätze pro Einheit (Waffen + Gegenstände), dazu ein gemeinsamer **Konvoi** im Lager.
- **Gold:** einfaches Gruppenvermögen. Keine Ökonomie-Simulation.

## 8. Gegnervorlagen (Lore-Gegner)

Lore-Gegner sind Klassen ohne Spielerentsprechung. Grobe Rollen (Umrechnung der alten 5e-Leitern in [08](08-umbau-kampagne.md)):

| Familie | Tags | Leiter (alt → neu, Platzhalter) | Kernmechanik |
|---|---|---|---|
| **Wunschlose** | `leer`, `infanterie` | Treibender → Zehrer → Hohlgänger → Wunschbrunnen | Erstarrung bei Treffer; „Der Name dringt durch“ (Aktion) macht sie eine Runde handlungsunfähig |
| **Willenlose** | `gebrochen` | Rekrut → Vollzieher → Eiserner → Gefäß | Gehorchen dem Befehlshaber; können per Probe befehligt werden ([04](04-lore-mechaniken.md)) |
| **Stille Hände** | `stille` | Stille Hand → Erfahrene → Verhüllter Mund | Kristallwolke zünden |
| **Geschriebene** | `geschrieben` | Soldat → Vollstrecker → Gewissheitswächter | „Das Drehbuch kennt dich“, Gleichtakt |
| **Herold / Aldeon** | Boss | – | Mehrphasen-Boss, Auren |
| **Omnis** | `omnis`, Boss | – | nicht schadbar; Sieg über Ziele, nicht über HP |

**Bosse:** Mehrere HP-Balken (Phasen), Phasenwechsel-Effekte, ggf. **zwei Aktionen pro Gegnerphase** (ersetzt „Legendäre Aktionen“).
