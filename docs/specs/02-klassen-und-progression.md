# 02 – Klassen und Progression

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidungen: E-10, E-14 bis E-17 in [00](00-vision-und-entscheidungen.md)
>
> Struktur ist entschieden, **Namen und Zahlen sind Arbeitsstand**. Konkrete Klassendaten entstehen in Phase 2 als Daten in `packages/content`.

## 1. Grundprinzip: persönlicher Wert + Klassenmodifikator

Wie in Fortune's Weave:

- Jede Figur hat **persönliche Werte** (wachsen bei Stufenaufstiegen, gehören der Figur).
- Jede Klasse hat **Klassenmodifikatoren** (feste Zu- oder Abschläge je Wert, z. B. Gepanzert: Def +6, Spd −3).
- **Angezeigter Wert = persönlicher Wert + Klassenmodifikator.**
- Klassenwechsel ändert nur den Modifikator, die persönlichen Werte bleiben.

Damit ist Klassenwechsel jederzeit (im Lager) ohne Verlust möglich.

## 2. Figurenerschaffung (Stufe 1)

| Schritt | Was | Richtwert |
|---|---|---|
| 1 | **Herkunft** wählen: wunschgeboren (Elyndra) oder willensgeboren (Durnmark). Mindestens eine Figur pro Seite (Kampagnenregel). | Herkunft gibt +1 Anlage Wunsch bzw. Wille und eine Fertigkeit. |
| 2 | **Hintergrund** wählen | 2 Fertigkeiten ([01](01-kernregeln.md) §6). |
| 3 | **Grundklasse** wählen | Rekrut oder Novize (§4). |
| 4 | **Persönliche Basiswerte:** feste Grundlinie + Punkte verteilen | Grundlinie HP 18, sonst je 4; **12 Punkte** frei verteilen, höchstens +4 je Wert (HP-Punkte zählen ×2). |
| 5 | **Wachstumsraten** verteilen (§5) | **350 %** auf HP, Str, Mag, Spd, Dex, Def, Res, Lck, Cha; je 5–90 % (E-51). Ein Stufenaufstieg bringt so im Schnitt etwa 4 Punkte, wie in Fire Emblem. |
| 6 | **Anlagen** verteilen ([01](01-kernregeln.md) §1.3) | 16 Punkte auf Wissen/Weisheit/Wille/Wunsch, je 2–8. |
| 7 | **Persönliche Fähigkeit** wählen oder mit der SL entwerfen | Eine, fest, prägt die Figur. |
| 8 | **Talente:** zwei Waffenarten mit Talent | Diese Waffen sammeln schneller Rang-EP (§6). |

Die Plattform führt durch diese Schritte und prüft die Grenzen.

## 3. Klassenstufen und Freischalten (E-14)

| Klassenstufe | ab Stufe | Voraussetzung zum Freischalten |
|---|---|---|
| **Grund** | 1 | – |
| **Anfänger** | 5 | Rang **D** in einer Waffenart der Klasse |
| **Spezialist** | 20 | Rang **C** in der Hauptwaffe der Klasse (+ ggf. Bewegungsrang, z. B. Reiten D) |
| **Fortgeschritten** | 35 | Rang **B** in der Hauptwaffe (+ Bewegungsrang C) |
| **Meister** | 45 | Rang **A** in der Hauptwaffe **und** eine Story-Bedingung, die die SL setzt |

- **Keine Prüfung, kein Wurf, keine Lizenz.** Sind die Voraussetzungen erfüllt, ist die Klasse im nächsten Lager freigeschaltet.
- **Klassenboden:** Beim Freischalten werden persönliche Werte, die unter der Mindestbasis der Klasse liegen, auf diese angehoben (wie FW-Zertifizierung).
- **Wechseln:** in jedem Lager und in der Kampfvorbereitung, **nicht** während eines Kampfs. Kostet nichts.
- **Kein Stufen-Reset:** Die Figurenstufe läuft durchgehend 1 → 45 (technisch bis 99).
- **Ziel-Tempo der Kampagne (E-16):**

| Abschnitt | Stufen | Klassenstufe am Ende |
|---|---|---|
| Arc 1 (Sessions 1–10) | 1 → 20 | Spezialist im Finale von Arc 1 |
| Arc 2 (Sessions 11–20) | 20 → 35 | Fortgeschritten zum „Tag der Flamme“ |
| Arc 3 (Sessions 21–30) | 35 → 45 | Meister zum Endkampf |
| One-Shot-Erben | 35–40 | Fortgeschritten |

## 4. Klassen-Archetypen (Arbeitsnamen)

Eigene Klassen auf FE-Archetypen (E-17). **Alle Namen sind Platzhalter** – endgültige Namen siehe [09](09-offene-fragen.md) O-02.

**Bewegungsarten:** Infanterie · Gepanzert · Beritten · Flieger. Mov, Geländekosten, Restbewegung und Schwächen stehen in [01](01-kernregeln.md) §4 (E-32).
**Waffenarten:** Schwert · Lanze · Axt · Bogen · Faust · **Wunschmagie** · **Willensmagie** · Stab.

> Lore-Idee für die Magie: *Wunschmagie* (Elyndra, Herzlicht) – Licht, Bilder, Möglichkeit; effektiv gegen Geschriebene. *Willensmagie* (Durnmark, Ewige Flamme) – Feuer, Bann, Kraft; effektiv gegen Wunschlose/Leere. Details [03](03-waffen-gegenstaende-faehigkeiten.md).

| Rolle | Grund | Anfänger (5) | Spezialist (20) | Fortgeschritten (35) | Meister (45) |
|---|---|---|---|---|---|
| Schnelle Klinge | Rekrut | Klingenläufer | Klingentänzer | Schwertmeister | Klingenheilige |
| Schattenklinge | Rekrut | Klingenläufer | Späher | **Schattenklinge** | Ungesehene |
| Lanze / Front | Rekrut | Speerträger | Wächter (Gepanzert) | Bastion (Gepanzert) | Unbeugsamer |
| Beritten | Rekrut | Speerträger | Reiter (Beritten) | **Eidritter** (Beritten) | Erster Ritter |
| Axt / Wucht | Rekrut | Axtkämpfer | Sturmbrecher | Kriegsherr | – |
| Bogen | Rekrut | Jäger | Schütze | Scharfschütze | Sternenschütze |
| Faust | Rekrut | Faustkämpfer | Mönch | Großmeister | – |
| Flieger | Rekrut | Speerträger | Schwingenreiter (Flieger) | Greifenreiter (Flieger) | Himmelswacht |
| Wunschmagie | Novize | Wunschlehrling | Wunschweber | Wunschwirker | Weltenweber |
| Willensmagie | Novize | Willenslehrling | Flammenrufer | Willensschmied | Flammenherz |
| Heilung | Novize | Pfleger | Heiler | Lichtträger | – |
| Stimme (Tänzer-Archetyp) | Novize | Sänger | **Stimme** | **Erste Stimme** | – |
| Sterne (Magie + Heilung) | Novize | Wunschlehrling | Sternendeuter | Sternenleser | – |
| Druiden (Verwandlung, E-119) | Novize | Wandler | Druide | **Erzdruide** | Urdruide |

- Fett = Ziel-Klassen der One-Shot-Erben ([08](08-umbau-kampagne.md)).
- **Stimme:** FE-Tänzer-Archetyp. Ihre Kernaktion **Lied** lässt eine benachbarte Einheit, die schon gehandelt hat, noch einmal handeln. Das passt zu Ysoldes „Lied der Ersten“.
- **Druiden** (E-119, eigen nach den Laguz): Klassenfähigkeit **Tiergestalt** – 3 Runden Str +5, Spd +3, Def +3, Mov +1, Kampf mit Krallen. Tavis Weg.
- **FW-Vorbild** (E-117): Jede Klasse übernimmt Klassenfähigkeit, Meisterung und Kampftechnik-Slots einer Klasse aus Fire Emblem: Fortune's Weave (Liste im Regelwerk `docs/regelwerk/klassen.md`).
- Klassendaten je Klasse: Bewegungsart, Mov, Waffenarten (Haupt/Neben), Klassenmodifikatoren, Wachstumsmodifikatoren, Klassenobergrenzen, Mindestbasis, Mentalbonus (0–3 je mentalem Wert), Fertigkeiten, Klassenfähigkeit, Meisterungsfähigkeit, Effektivitäts-Tags (z. B. „beritten“).

## 5. Wachstum und Stufenaufstieg (E-15)

- **Effektives Wachstum** = persönliches Wachstum + Klassen-Wachstumsmodifikator (−10 bis +20) + Boni.
- **Stufenaufstieg:** Für jeden Wert ein Prozentwurf (W100 ≤ Wachstum → +1). Über 100 %: sicheres +1, Rest wird gewürfelt.
- **Mindestgewinn:** Steigen weniger als 2 Werte, wird der ganze Aufstieg bis zu 3-mal neu gewürfelt; danach gilt das beste Ergebnis. (Wie FW, verhindert leere Aufstiege.)
- **Obergrenze:** persönlicher Wert + Klassenmodifikator ≤ Klassenobergrenze. Richtwerte der Klassenobergrenze je Klassenstufe: Grund 20, Anfänger 25, Spezialist 35, Fortgeschritten 45, Meister 55 (HP jeweils ×2). Über der Grenze verfällt der Gewinn.
- **Mov** wächst nicht. **Bld** wächst über Str.
- Die Plattform würfelt serverseitig und zeigt den Aufstieg allen am Tisch.

## 6. Waffen- und Bewegungsränge

Vereinfacht auf **6 Ränge:** E → D → C → B → A → S (statt 12 in FW).

| Rang | kumulierte Rang-EP |
|---|---|
| E | 0 |
| D | 20 |
| C | 50 |
| B | 100 |
| A | 170 |
| S | 260 |

- **Waffen-Rang-EP** pro Schlagabtausch, in dem die Einheit mit der Waffenart mindestens 1 Schaden macht oder heilt: `1 + Talent (0/2) + Klassenbonus (0/1)`.
- **Bewegungsränge** (Infanterie, Reiten, Fliegen, Schwere Rüstung): +1 pro Kampf, den die Einheit in einer Klasse dieser Bewegungsart bestreitet.
- **Training im Lager:** Die SL kann pro Lager 5–10 Rang-EP für eine Waffen- oder Bewegungsart vergeben (gemeinsames Üben, Lehrmeister). So erreichen Figuren auch Ränge, die ihre aktuelle Klasse nicht nutzt.
- Waffen verlangen einen Mindestrang (z. B. Eisen E, Stahl D, Silber B, Lore-Waffen individuell).

## 7. Erfahrung (EP)

100 EP = 1 Stufe. Formel ist **Erstentwurf** (FWs Formel ist nicht dokumentiert), Konstanten nach Playtest eichen.

| Quelle | EP |
|---|---|
| Schlagabtausch mit Schaden | `max(1, 10 + (Gegnerstufe − eigene Stufe))` |
| Gegner besiegt | `max(5, 30 + 3 × (Gegnerstufe − eigene Stufe))`, Bosse ×2 |
| Stab / Lied / Unterstützung | 15 (+5, wenn ≥ 10 HP geheilt) |
| Story-Meilenstein (SL) | 20–100, an die ganze Gruppe |
| Nicht eingesetzte Figur | Die Hälfte des Durchschnitts der Gruppe in diesem Kampf |

- **Ziel-Tempo:** etwa 2 Stufen pro Session in Arc 1, etwa 1,5 in Arc 2, etwa 1 in Arc 3 (siehe §3). Die SL darf Meilenstein-EP nutzen, um das Tempo zu halten.
- **Klassen-EP / Meisterung:** Jede Klasse hat eine **Meisterungsfähigkeit**, die man nach Klassen-EP lernt (1 pro Schlagabtausch mit Schaden/Heilung in dieser Klasse; Bedarf: Grund 10, Anfänger 20, Spezialist 40, Fortgeschritten 60, Meister 80). Gelernte Meisterungsfähigkeiten bleiben auch nach Klassenwechsel verfügbar.

## 8. Fähigkeiten-Slots (E-111)
- **1 persönliche Fähigkeit** (fest).
- **1 Klassenfähigkeit** (gehört zur aktuellen Klasse, wechselt mit ihr).
- **5 frei belegbare Slots** für gelernte Fähigkeiten (Meisterung, Waffenrang-Fähigkeiten D–S, Verliehenes).
- **Lore und Talismane** gelten immer, ohne Slot (E-118).
- **Kampftechnik-Slots: 3 + Klassenbonus** (FW „Kampftechniken +1 bis +3“, E-117). Kampftechniken kommen von Waffenrängen, Astra von der Meisterung der Klingenheiligen ([03](03-waffen-gegenstaende-faehigkeiten.md) §5).
- **Belegen** im Lager auf dem Figurenbogen (die SL auch während einer Begegnung). Ohne eigene Wahl gelten die ersten gelernten, höchster Rang zuerst.
- **Gelernt** ist alles, was die Figur gerade erfüllt: Meisterung mit genug Klassen-EP (bleibt nach dem Klassenwechsel), Waffenrang erreicht, Klassenkunst nur in ihrer Klasse; dazu, was die SL verleiht, ohne was sie entzieht. Neues wird gemeldet und rückt in freie Slots (E-112).

## 9. Gegner
Gegner nutzen **dieselben Klassen und Formeln**, aber **keine Wachstumswürfe**: Eine Gegnervorlage hat feste Werte je Stufe (Tabelle oder Formel `Basis + Stufe × Wachstum%/100`, gerundet). Zusätzlich gibt es **Lore-Gegnerklassen** ohne Spielerentsprechung (Geschriebene, Wunschlose, Willenlose, Stille Hände, Omnis), siehe [03](03-waffen-gegenstaende-faehigkeiten.md) §8 und [08](08-umbau-kampagne.md).
