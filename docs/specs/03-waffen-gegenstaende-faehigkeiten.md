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

## 5. Kampfkünste

| Feld | Bedeutung |
|---|---|
| Name, Waffenart, Mindestrang | – |
| Hb-Kosten | 1–5 |
| Modifikatoren | z. B. Mt +4, Hit +10, Krit +20, Rw +1, effektiv gegen X |
| Effekt | z. B. „kein Gegenangriff“, „Ziel 1 Feld zurückstoßen“, „Ziel −4 Def bis Rundenende“ |
| Beschränkungen | z. B. „kein Nachsetzen“, „einmal pro Kampf“ |

Kampfkünste kommen aus Waffenrängen (pro Rang 0–1 Kunst je Art), Klassen und persönlichen Fähigkeiten. Engage-artige **Bindungsangriffe** zweier Figuren kommen später (E-19, [09](09-offene-fragen.md) O-01).

> Hinweis: „Das Drehbuch kennt dich“ ([04](04-lore-mechaniken.md)) belohnt Abwechslung. Kampfkünste und Waffenwechsel sind die natürliche Antwort, deshalb sollte jede Figur früh mindestens zwei sinnvolle Optionen haben.

## 6. Fähigkeiten

| Typ | Herkunft | Beispiel (Vorschlag) |
|---|---|---|
| **Persönlich** | bei Erschaffung, fest | „Erste Strophe: Lied wirkt auf 2 Einheiten“ (Stimme) |
| **Klasse** | aktuelle Klasse | „Schildwall: +3 Def für benachbarte Verbündete“ |
| **Meisterung** | Klassen-EP ([02](02-klassen-und-progression.md) §7) | „Rückzugsweg: nach Angriff Restbewegung“ |
| **Waffenrang** | beim Erreichen eines Rangs | „Schwert-Krit +5“ |
| **Lore** | Geschichte, SL | „Ungeschrieben“ ([04](04-lore-mechaniken.md)) |
| **Gegner** | nur Gegnervorlagen | „Das Drehbuch kennt dich“, „Gleichtakt“ |

**Auslöser-Typen** für die Engine: passiv (immer), Kampfbeginn, beim Angriff, beim Verteidigen, Phasenbeginn, Prozent-Auslöser (z. B. „Dex % Chance“), Aktion (ersetzt die Aktion), Reaktion (in der Gegnerphase, wenn Bedingung erfüllt).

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
