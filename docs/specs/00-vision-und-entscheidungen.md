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
| E-09 | Tod | **Am Boden statt tot.** Endgültiger Tod nur an einem **Todespunkt** (passt zu „Kein Sonder-Tod“). Ausgestaltung: E-36 bis E-38. | [01](01-kernregeln.md), [04](04-lore-mechaniken.md) |
| E-10 | Werte | Wie Fortune's Weave: **HP, Str, Mag, Spd, Dex, Def, Res, Lck, Mov, Bld** + **Cha**. Kampfwerte werden daraus berechnet (FW-Formeln). | [01](01-kernregeln.md) |
| E-11 | Mentale Werte | **Wissen (Int), Weisheit (Wis), Wille, Wunsch:** abgeleitet aus Anlagen (Spielerwahl bei Erschaffung) + Klasse + Basiswerten. Für Proben außerhalb des Kampfs. | [01](01-kernregeln.md) |
| E-12 | Waffendreieck | **Keins** (wie FW). Stattdessen **Effektivität** (z. B. Lanze gegen Beritten, Bogen gegen Flieger, Lore-Effektivitäten). | [03](03-waffen-gegenstaende-faehigkeiten.md) |
| E-13 | Haltbarkeit | Wie FW: Normale Angriffe kosten nichts, **nur Kampfkünste** verbrauchen Haltbarkeit. Bei 0: Mt/Hit halbiert, keine Künste. | [03](03-waffen-gegenstaende-faehigkeiten.md) |
| E-14 | Aufstieg | **FW-Stufen, vereinfacht:** Anfänger Lv 5 / Spezialist Lv 20 / Fortgeschritten Lv 35 / Meister Lv 45. Freischalten = Stufe + Waffenrang, **keine Prüfung, keine Lizenzkosten**. Freier Klassenwechsel zwischen freigeschalteten Klassen. Kein Stufen-Reset. | [02](02-klassen-und-progression.md) |
| E-15 | Wachstum | **Wachstumsraten** (persönlich + Klasse), Werte steigen beim Stufenaufstieg per Prozentwurf. | [02](02-klassen-und-progression.md) |
| E-16 | Stufenbereich | Kampagne ≈ **Lv 1–45**; One-Shot-Erben ≈ **Lv 35–40** (fortgeschrittene Klassen). | [02](02-klassen-und-progression.md), [08](08-umbau-kampagne.md) |
| E-17 | Klassen | **Eigene deutsche Klassen** auf bekannten FE-Archetypen (Infanterie, Beritten, Flieger, Gepanzert, Magier, Heiler). | [02](02-klassen-und-progression.md) |
| E-18 | Lore-Mechaniken | **Native Engine-Features:** Erstarrung = stapelbarer Zustand, Fäden = Ressource, Todespunkte = Markierung, Tiergestalt = alternative Form mit eigenen Werten, Benennen = Aktion/Ritual. | [04](04-lore-mechaniken.md) |
| E-19 | Bindungsangriffe | Engage-artige gemeinsame Angriffe sind **gewünscht, aber später**. Nicht im MVP. Für Erbe + Schützling ausgestaltet als **Einklang** (E-40 bis E-44). | [09](09-offene-fragen.md) |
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
| E-34 | Ungeplanter Eingriff | Für 2 Fäden verhindert ein Erbe einmalig einen Rückzug (wenn der Rettungs-Countdown abläuft). | [04](04-lore-mechaniken.md) §4.2 |
| E-35 | Startwerte | Probenformel, EP-Formel, Begegnungsbudget und Kaels Funke (40 % max HP) gelten als Startwerte für den Playtest. | [01](01-kernregeln.md), [02](02-klassen-und-progression.md), [08](08-umbau-kampagne.md) |
| E-36 | 0 HP (Normalfall) | **Am Boden + Rettungs-Countdown (2 eigene Phasen):** Heilen lässt die Einheit aufstehen (1× pro Kampf), Tragen rettet sie ohne Wunde. Läuft der Countdown ab, folgt der Rückzug. | [01](01-kernregeln.md) §5.1 |
| E-37 | Todespunkt | **Todesproben** (D&D-Element): Wille-Probe in jeder eigenen Phase, 3 Erfolge = stabil, 3 Misserfolge = Tod. Gegner dürfen Einheiten am Boden angreifen. Erst beim Tod greift der Erbe ein (Fäden); ohne Fäden ist der Tod endgültig. | [01](01-kernregeln.md) §5.2, [04](04-lore-mechaniken.md) §4 |
| E-38 | Wunden | Rückzug = 1 Wunde = −20 % max HP bis zum Lager. Bei 2 Wunden ist die Einheit bis zum Lager nicht einsetzbar. | [01](01-kernregeln.md) §5.3 |
| E-39 | Phase 2 als Code | Klassen, Waffen und Gegner werden direkt als Zod-validierte Daten in `packages/content` angelegt, mit einem Regelkern in `packages/rules` und einem Balance-Skript. **npm-Workspaces statt pnpm**, weil pnpm auf dem Rechner nicht läuft; ein Wechsel ist später möglich. | [05](05-plattform-architektur.md) |
| E-40 | Einklang: Erbe | Der Erbe **manifestiert sich kurz**, nur für die Dauer des Angriffs (leuchtende wahre Form), und ist danach wieder Tier. Keine eigene Einheit. | [10](10-einklang.md) §5.1 |
| E-41 | Einklang: Freischalten | **Einklang-Leiste 0–5 je Paar.** Die SL vergibt +1, wenn die Figur nach der **Kernüberzeugung** ihres Erben handelt (höchstens 1 pro Session). Bei 5/5 ist der Angriff freigeschaltet. | [10](10-einklang.md) §3–4 |
| E-42 | Einklang: Angriff | **Eigener Angriff je Paar:** gemeinsame Grundregel (trifft immer, kein Gegenangriff) plus das Leitmotiv des Erben. Die Figuren-Hälfte entsteht mit dem Spieler. | [10](10-einklang.md) §5 |
| E-43 | Einklang: Häufigkeit | **Einmal pro Kapitel und Paar.** Kostet nie Fäden. | [10](10-einklang.md) §5.1 |
| E-44 | Einklang ≠ Gleichtakt | Der Einklang ist die freie Umkehrung von Omnis’ Synchronisieren: zwei verschiedene Rhythmen, nie vorhersehbar. Erzählregel für die SL. | [10](10-einklang.md) §1 |
| E-45 | Gruppengröße | **4 Spieler** + SL. Alle vier Erben (Ysolde, Bram, Nima, Tavi) sind im Spiel; die 3-Spieler-Variante im Vault ist nur Rückfallebene. | [08](08-umbau-kampagne.md), [10](10-einklang.md) |
| E-46 | Einklang sichtbar? | Spieler sehen ihren Einklang-Fortschritt **nur am Verhalten ihres Tiers**. Die Zahl (0–5) sieht nur die SL. | [10](10-einklang.md) §4 |
| E-47 | Kampfkünste | Je Waffenart (ohne Stab) eine Kunst pro Rang D/C/B/A, automatisch gelernt. Eine Kunst **ersetzt den Angriff**, kostet Haltbarkeit, **kein Nachsetzen des Angreifers**. 3 Slots. | [03](03-waffen-gegenstaende-faehigkeiten.md) §5 |
| E-48 | Fähigkeiten als Effekte | Fähigkeiten sind Daten aus Effekttypen. Der Regelkern wertet alles aus, was im Schlagabtausch entschieden wird. Auren, Phasenbeginn, Bewegung und Aktionen setzt die Plattform um (Phase 4). Je Klasse 1 Klassenfähigkeit + 1 Meisterung; Waffenrang-Fähigkeiten bei C und A; persönliche Fähigkeiten aus einem Pool. | [03](03-waffen-gegenstaende-faehigkeiten.md) §6 |
| E-49 | Ausweichen mit Glück | **Ausweichen = AT + ⌊Lck / 2⌋** + Gelände + Boni. Glück zählt damit zum Krit-Ausweichen (ganz) und zum Ausweichen (halb). Trefferraten sinken je nach Figur um 3–10 Prozentpunkte. | [01](01-kernregeln.md) §2 |
| E-50 | Magier etwas robuster | Magie- und Stimme-Klassen ab Spezialist: HP +3/+4/+5 und Def +1/+2/+2 (Spezialist/Fortgeschritten/Meister). Bleiben die zerbrechlichsten Einheiten; Gefühl im Playtest prüfen. | [02](02-klassen-und-progression.md), Daten |
| E-51 | Wachstum 350 % | Persönliches Wachstum aller Figuren: **350 %** (je Wert 5–90 %), FE-typisch etwa 4 Punkte pro Aufstieg. Gegnerwachstum im gleichen Verhältnis angehoben (×1,35), die Balance bleibt. | [02](02-klassen-und-progression.md) §2 |
| E-52 | Die Erben | Ysolde (Erste Stimme), Bram (**Bastion** mit Jorins Großschwert), Nima (Schattenklinge), Tavi (Sternenleser), alle **Stufe 38**, mit eigenen persönlichen Fähigkeiten. Mit dem Autor entworfen. | [08](08-umbau-kampagne.md) §4, `data/erben.ts` |
| E-53 | Magie-Effektivität | Nur die starken Zauber (ab Rang B: Morgenlicht, Erstes Licht bzw. Lohe, Ewige Flamme) sind effektiv gegen Geschriebene bzw. die Leere. | [03](03-waffen-gegenstaende-faehigkeiten.md) §2 |
| E-54 | Gedankenklinge & Co. | Die Regel „gegen Abwehr“ trifft gegen den **niedrigeren** Wert von Schutz und Abwehr (statt immer gegen Res). | [03](03-waffen-gegenstaende-faehigkeiten.md) §6.1 |
| E-55 | One-Shot-Gegner | Geschriebene Soldaten (Fußvolk), Brecher (Hammer, Gegenstück zu Bram), Vollstrecker, Gewissheitswächter und der Herold der Stille (Boss, 2 Aktionen pro Phase, magisch) als Gegnervorlagen. Der Herold ist schwer zu verletzen, solange man nicht mit ihm spricht („Ich vergebe dir“). | [08](08-umbau-kampagne.md), `data/gegner.ts` |
| E-56 | Kartenformat | Karten sind **Textraster** mit Legende (Zeichen → Gelände) plus Objekte und Zonen, 3 m pro Feld. Lesbar und editierbar in jedem Editor; der Kachel-Editor (07) liest und schreibt dasselbe Format. | [07](07-karten-tile-editor.md), `packages/content/src/data/karten.ts` |
| E-57 | Begegnungen als Daten | Begegnungen nennen Karte, Startzonen, Gegner mit Stufe, Feld und Verhalten, Verstärkungen, Siegbedingung und Sonderregeln. Das Budget (08 §5) wird daraus berechnet und getestet. | [08](08-umbau-kampagne.md) §5, `packages/content/src/data/begegnungen.ts` |
| E-58 | One-Shot-Feinheiten | Im One-Shot haben alle Erben zu Beginn jedes Akts wieder volle HP (es gibt kein Lager, zwischen den Akten vergehen Stunden oder Tage). Teleport gibt es nicht; über die Leere springt, fliegt oder wird man getragen (*Retten*). Tavi kann nach der Wende einen benachbarten Erben in ein winziges Tier verwandeln. | Vault: Die letzte Seite, Gegner der letzten Seite |
| E-59 | Papier-Playtest | Für den Playtest vor der Plattform gibt es einen **Vorhersage-Rechner** (Webseite), gebündelt aus dem echten Regelkern und den Spieldaten. | `tools/rechner`, README |
| E-60 | Nimas Seelenklinge | Waffen können einen eigenen **Angriffswert** haben. Die Seelenklinge nutzt ⌊(Str + Dex) / 2⌋ statt Str: Nima bleibt eine Krit- und Nachsetz-Kämpferin mit mittlerem Schaden pro Treffer, kann aber auch Bosse verletzen. | [03](03-waffen-gegenstaende-faehigkeiten.md) §1, `data/waffen.ts` |
| E-61 | Zugang zur Plattform | **SL-Passwort** (scrypt) plus **persönlicher Einladungslink** je Spieler (32 Byte Zufall, nur als SHA-256-Hash gespeichert), widerrufbar und erneuerbar. Keine Konten, keine E-Mail. Sitzungs-Cookie `httpOnly`, `SameSite=Lax`, hinter HTTPS `Secure`; Origin-Prüfung für Änderungen und WebSocket; Rate-Limit auf Anmeldung und Einladung. Ersetzt für das MVP „einfache Konten“ aus 05. | [Plan](../plaene/phase-4-meilenstein-1.md), `apps/server` |
| E-62 | Spiellogik als Paket | `packages/game`: Spielstand, Ereignisse mit reinem Reducer, Befehle mit Regelprüfung. Der **Server ist maßgeblich** und würfelt; der Client wendet dieselben Ereignisse an und rechnet Bereiche und Vorhersagen mit demselben Code. | [05](05-plattform-architektur.md), `packages/game` |
| E-63 | Datenbank | Eingebautes **`node:sqlite`** statt Drizzle/better-sqlite3: keine nativen Pakete, eine Datei. Gespeichert werden Ereignisse; der Stand wird beim Start daraus neu aufgebaut. | [05](05-plattform-architektur.md), `apps/server/src/db.ts` |
| E-64 | Kartendarstellung | Karte als **SVG** in der Farbsprache der Kampfkarten statt PixiJS/Konva – für Karten bis etwa 30 × 20 Felder schnell genug und deutlich einfacher. | [07](07-karten-tile-editor.md), `apps/web/src/Karte.tsx` |
| E-65 | Meilenstein 1 | Zuerst **gemeinsam kämpfen, remote** (Begegnungen aus den Daten, Züge, Vorhersage, Phasen, SL-Werkzeuge, Chat und Proben). Hosting auf dem PC der SL über **Tailscale Funnel**; Spieler brauchen nur den Browser. Karteneditor, Figurenerschaffung und Stufenaufstieg folgen in Meilenstein 2. | [Plan](../plaene/phase-4-meilenstein-1.md), [Anleitung](../anleitung-plattform.md) |
| E-66 | Inhalte als Dateien | Karten und Begegnungen liegen als lesbare JSON-Dateien in `inhalte/karten/` und `inhalte/begegnungen/` (eine Datei je ID). Die Werkstatt schreibt sie über den Server; versioniert wird mit git. Klassen, Waffen, Gegnervorlagen usw. bleiben TypeScript-Daten. | [Plan 2a](../plaene/phase-4-meilenstein-2a-werkstatt.md), `inhalte/README.md` |
| E-67 | Werkstatt, erste Fassung | Schlanker Editor: Gelände malen (Pinsel, Rechteck, Füllen, Pipette, Radierer), Zonen, einfache Objekte, Größe ändern (Begegnungen ziehen mit), Rückgängig/Wiederholen, **Vorlagebild lokal unterlegen** (verlässt den Browser nicht, gespeichert wird die Ausrichtung). Begegnungs-Editor mit Budget live. Objekt-Interaktionen, Varianten, „Als Spieler ansehen“ später. | [07](07-karten-tile-editor.md) §2, `apps/web/src/werkstatt` |
| E-68 | SL-Notizen bleiben bei der SL | Spieler bekommen Begegnungen ohne Sonderregeln, Gegner-Notizen, Verstärkungs-Bedingungen und 5e-Bezug, Karten ohne Hinweise und Vorlagebild (Zonen bleiben, weil Begegnungen auf sie verweisen). | `apps/server/src/app.ts` |
| E-69 | Erschaffung durch die Spieler | Spieler erschaffen ihre Figuren im Browser und reichen sie ein; die SL gibt frei, gibt mit Anmerkung zurück oder passt an. Erst freigegebene Figuren spielen mit; ihre Werte sind dann fest. | [Plan 2b](../plaene/phase-4-meilenstein-2b-figuren.md), [02](02-klassen-und-progression.md) §2 |
| E-70 | Figuren als Ereignisse | Spielerfiguren sind Spielstand: Erschaffung, Freigabe, EP, Aufstiege (mit allen Würfen), Klassenwechsel und Inventar sind Ereignisse im selben Protokoll wie die Kämpfe – nachvollziehbar und rückgängig machbar. Export als Markdown-Bogen. | `packages/game/src/figuren.ts` |
| E-71 | Wachstum frei verteilt | Spieler verteilen 350 % Wachstum frei (je 5–90 %, E-51); die Erschaffung zeigt erwartete Werte auf Stufe 20/35/45. Entscheidet O-16. | [02](02-klassen-und-progression.md) §2, §5 |
| E-72 | Hintergrund, Fertigkeiten, persönliche Fähigkeit | 12 Fertigkeiten (O-05), 8 Hintergründe mit je 2, 2 Herkünfte (je +1 Anlage und 1 Fertigkeit); geübte Fertigkeit +10 auf Proben. Persönliche Fähigkeit aus der Liste oder als Freitext („Eigene Fähigkeit“), dem die SL bei der Freigabe eine Regel zuordnen kann. | `packages/content/src/data/erschaffung.ts` |
| E-73 | Lager in der Plattform (vorläufig) | Bis der Kapitel/Lager-Ablauf (E-33) eingebaut ist, gilt: **Lager = keine laufende Begegnung.** Dann gehen Klassenwechsel, Inventar/Konvoi und Training. EP und Aufstiege laufen im Kampf automatisch; max. HP steigen sofort mit. | [Plan 2b](../plaene/phase-4-meilenstein-2b-figuren.md) |
| E-74 | Teilnehmer einer Begegnung | Beim Start wählt die SL, wer mitkämpft (Standard: alle freigegebenen Spielerfiguren, sonst die Erben). Wer nicht mitkämpft, bekommt beim Beenden die Hälfte der durchschnittlichen EP (02 §7). Eine Startzone braucht so viele Felder wie Teilnehmer. | `packages/game/src/befehle.ts` |
| E-75 | Musik: Dateien auf dem PC der SL | Die SL lädt eigene Audiodateien hoch (MP3, OGG/Opus, M4A, WAV, FLAC; je bis 60 MB, Format am Dateianfang geprüft). Sie liegen in `daten/musik/` neben der Datenbank, nicht im Repo; nur Angemeldete können sie abrufen. Keine YouTube-/Spotify-Links. | [Plan Musik](../plaene/phase-4-musik.md) |
| E-76 | Musik außerhalb des Spielprotokolls | Musik ist kein Spielstand: Der Server hält Titel, Start bzw. Pause-Position, Wiederholen und Zufall, schickt sie an alle und speichert sie; „Rückgängig“ betrifft sie nicht. Listen gruppieren die Titel (Kampf, Boss, Erkundung, Lager …). | `apps/server/src/musik.ts` |
| E-77 | Musik im Gleichlauf | Jeder Browser rechnet die Position aus der Serverzeit und springt ab 0,75 s Abweichung nach; der nächste Titel kommt vom Server (Länge beim Hochladen gemessen); Titelwechsel blenden 1,5 s über. Lautstärke und Stumm stellt jeder für sich ein; einmal pro Sitzung „Ton an“, weil Browser Ton erst nach einem Klick erlauben. | `apps/web/src/musik` |
| E-78 | Gegnerphase: vorschlagen, SL bestätigt | Für jeden Gegner, der handeln kann, schlägt die Plattform Zug und Ziel vor und zeigt die Vorhersage; die SL führt einzeln oder alle aus oder zieht von Hand. Jeder Schritt ist rücknehmbar. | [Plan 2c](../plaene/phase-4-meilenstein-2c-kampf.md), `packages/game/src/gegnerKi.ts` |
| E-79 | Verhalten der Gegner | `angreifen`: bestes Ziel nach erwartetem Schaden, Siegchance und halbem Gegenschaden, sonst vorrücken; `halten`: stehen bleiben, angreifen wer in Reichweite ist; `bereich_bewachen`: nur bis 3 Felder um den Startpunkt; `ignoriert`: wartet. Niemand am Boden wird angegriffen. | `gegnerKi.ts` |
| E-80 | Verstärkung und Sieg | Wellen ohne Bedingung erscheinen zu Beginn der Gegnerphase ihrer Runde (besetztes Feld → nächstes freies, betretbares); Wellen mit Bedingung holt die SL. „Sieg?“-Hinweis, wenn alle Gegner besiegt sind und nichts Bedingungsloses mehr aussteht; beenden tut die SL. | `befehle.ts` |
| E-81 | Bilder für die Kampfszene | In der Werkstatt je Erbe, Spielerfigur und Gegnervorlage ein Bild (PNG, JPEG, WebP, GIF; kein SVG; bis 10 MB) in `daten/bilder/`, nur für Angemeldete. Ohne Bild: Silhouette mit Kürzel. | `apps/server/src/bilder.ts` |
| E-82 | Kampfszene je Spieler | Bei jedem Schlagabtausch eine Szene im Fire-Emblem-Stil (Spieler rechts, Gegner links, Waffeneffekt je Waffenart, Schadenszahlen, HP-Leisten). Jeder stellt für sich „immer / nur Bosse / aus“ ein; überspringen per Klick, Leertaste oder Esc. | `apps/web/src/kampf` |
| E-83 | Auren und Phasen-Effekte automatisch | Auren wirken auf Verbündete bzw. Gegner im Radius (nicht auf sich, nicht von Einheiten am Boden) in Vorhersage und Kampf. Phasen-Effekte zu Beginn der eigenen Phase: Heilen % (ohne Radius sich selbst, mit Radius Verbündete), Erstarrung −1 im Radius. | `einheiten.ts`, `befehle.ts` |
| E-84 | Siegbedingungen sichtbar und geprüft | Jede Begegnung hat ein Ziel aus einer oder mehreren Bedingungen („oder“): alle Gegner besiegen (Erstarrte zählen mit), bestimmte Gegnervorlage besiegen, Zone erreichen (eine/alle Figuren, optional bis Runde n), Runden überleben. Alle sehen das Ziel mit Fortschritt über der Karte; der Siegtext mit Spoilern bleibt bei der SL. Ist eine Bedingung erfüllt, zeigt die SL-Ansicht „Sieg?“. Eingestellt wird es in der Werkstatt. | `packages/game/src/sieg.ts` |
| E-85 | Gegenstände und Inventar im Kampf | Gegenstände ohne Waffe (Heiltrank, Starker Heiltrank, Elixier, Glutwasser, Dietrich, Tür- und Truhenschlüssel) mit Ladungen; je ein Inventarplatz (5 insgesamt). Benutzen ist eine Aktion, auch für einen benachbarten Verbündeten; ein Heilgegenstand lässt eine Einheit am Boden aufstehen (einmal pro Kampf, 01 §5.1). Inventar und Ladungen leben während der Begegnung an der Einheit und gehen danach an die Spielerfigur zurück. Tauschen mit einem stehenden Nachbarn ist frei (vor der Aktion). Retten: Nachbarn aufnehmen (auch am Boden, Countdown stoppt), halbe Spd/Dex beim Tragen, Absetzen als Aktion; fällt die Trägerin, landet die Getragene auf dem nächsten freien Feld. | `packages/game/src/aktionen.ts`, `data/gegenstaende.ts` |
| E-86 | Türen, Truhen, Hebel | Kartenobjekte können geschlossen (Tür sperrt das Feld) und verschlossen sein (Schlüssel, Dietrich oder „Schlösser öffnen“); Truhen haben einen Inhalt, der ins Inventar oder, wenn es voll ist, in den Konvoi geht. Hebel werden umgelegt und protokolliert, die Wirkung bestimmt die SL. Eingestellt in der Werkstatt. | `aktionen.ts`, Werkstatt |
| E-87 | Fähigkeiten mit Typ „Aktion“ vorerst als Knopf | Lied, Heilende Hand, Kristallwolke, Predigten … erscheinen als Knopf an der Einheit (mit optionalem Ziel, Aktion ja/nein); sie werden angesagt und protokolliert, die Wirkung handhabt die SL. Grund: Die Heldinnen- und Gegnerfähigkeiten werden noch einmal überarbeitet (Autor). Vorschläge der Gegner-KI für diese Fähigkeiten folgen danach. | `aktionen.ts` |
| E-88 | Ruhiges Dunkel mit Gold | Eine Farbwelt für alles: dunkle Flächen, Gold als einziger Akzent (Auswahl, primäre Knöpfe, Rahmen der Menüs), Blau/Rot nur für Seiten. Feste Knopfarten (primär, normal, leise, Gefahr, Symbol), eigener SVG-Symbolsatz statt Emoji, einklappbare Nebenabschnitte. Heller Modus bleibt vollwertig. SL-Reiter in Unterreiter Runde · Eingreifen · Begegnung · Spieler. | `apps/web/src/stil.css`, `Symbol.tsx` |
| E-89 | Desktop und Tablet | Hauptziel Laptop/Desktop; Tablet im Querformat (ab 1024 × 768) per Touch spielbar: Karte zoomen (Mausrad, zwei Finger), verschieben (Ziehen; im Editor mittlere Maustaste bzw. zwei Finger), größere Trefferflächen bei Touch. Telefone nur zum Lesen. | `kartenAnsicht.ts` |
| E-90 | Rückmeldung durch Bewegung | Nach dem Ziehen öffnet sich das Befehlsmenü (wie in Fire Emblem) auf der der Einheit gegenüberliegenden Kartenseite, damit es keine Nachbarfelder verdeckt; „Angreifen“ hebt Ziele hervor, ein Ziel öffnet das Vorhersagefenster. Phasenbanner bei Rundenstart und Phasenwechsel, Randhinweise für Handlungen anderer (Heilen, Gegenstände, Türen, Verstärkung …), Marken gleiten, Treffer blitzen mit Schadenszahl auf (bei laufender Kampfszene danach). Alles achtet auf „Bewegung reduzieren“. | `Befehlsmenue.tsx`, `Rueckmeldung.tsx`, `Karte.tsx` |
| E-91 | Seiten der Kampfszene und Klangeffekte | In der Kampfszene steht links die Seite, deren Phase läuft (Spielerphase: Verbündete links, Gegnerphase: Gegner links); so steht der Angreifer fast immer links. Klangeffekte synthetisch über die Web Audio API (keine Tondateien): Kampfbeginn, Schlag je Waffenart, Treffer, kritischer Treffer, Verfehlt, Fallen, Phasenwechsel (Spieler/Gegner), Befehlsmenü, Schritte, Heilen, Türen/Truhen, Verstärkung, Hinweise, Stufenaufstieg, Sieg. Lautstärke und „aus“ stellt jeder im Nutzermenü für sich ein. | `apps/web/src/klang/sfx.ts` |
| E-92 | Eigene Klangdateien | Dateien in `daten/klaenge/` (neben `musik/` und `bilder/`) ersetzen den synthetischen Klang gleichen Namens: `treffer.ogg`, Varianten `treffer-2.ogg` … werden zufällig abgewechselt; `schlag.ogg` gilt für alle Waffenarten ohne eigene Datei. Formate OGG, MP3, WAV, M4A, FLAC, WebM. Kein Hochladen über die Oberfläche: Dateien in den Ordner legen, Seite neu laden. Nur für Angemeldete abrufbar, nur gelistete Dateinamen. Die Synthese bekommt Hall und tiefere, wuchtigere Klänge. | `apps/server/src/klaenge.ts`, `klang/sfx.ts` |
| E-93 | Angriffsbewegung in der Kampfszene | Angreifer holen kurz aus, stürmen vor (Nahkampf bis an den Gegner, Bogen/Magie/Stab nur einen Schritt), bleiben beim Einschlag stehen und gehen dann zurück. Der Einschlag (Effekt, Zahl, Klang) fällt auf das Ende des Vorstürmens. Vorher begann die Bewegung schon beim Öffnen der Szene, sodass die Figur beim Treffer bereits zurückwich (wirkte wie ein Rückstoß). | `kampf/Kampfszene.tsx`, `kampfszene.css` |
| E-94 | Porträt der eigenen Figur | Spieler setzen das Bild ihrer freigegebenen Figur selbst auf dem Bogen (Bild wählen, ändern, entfernen); es erscheint in Kampfszene und Marke. Der Server erlaubt Spielern nur `figur_<id>` ihrer eigenen Figur, die SL alles (Werkstatt → Bilder bleibt). Haltbarkeit steht jetzt auch im Vorhersagefenster (jetzt/voll, Kosten je Kunst). | `app.ts` (`/api/bilder/:schluessel`), `figuren/Bogen.tsx` |
| E-95 | Zustände per Treffer mit Chance | Statt Rettungswurf nach dem Treffer: Treffer lösen Zustände (Erstarrung +n, festgesetzt, handlungsunfähig, beschwert, zurückstoßen) mit einer Chance aus, die in der Vorhersage steht. Chance = Basis + ⌊(Mag des Verursachers − Res des Ziels) / 2⌋, begrenzt auf 0–100; Ungeschrieben und Brams Laterne −20. Ein Wurf je Treffer (True Hit). | `rules/src/combat.ts` (`statusChance`) |
| E-96 | Flächenangriffe als Gambits | Linie, Kegel, Kreis, Quadrat auf dem Raster; Vorschau der Felder; je Ziel Treffer (Grund + Dex − Ausweichen) und fester Schaden (Mt + Str/Mag − Def/Res), keine Krits, kein Gegenangriff; Zustand je Treffer (E-95). Ersetzt „Probe für halben Schaden“. | `rules/src/combat.ts` (`gambitVorhersage`), `game/src/flaeche.ts` |
| E-97 | Nutzungen und Abklingzeit | Aktive Fähigkeiten können „X× pro Begegnung“ und „Abklingzeit n Runden“ haben; die Engine zählt, der Knopf zeigt „verbraucht“ bzw. „wieder ab Runde n“; die Gegner-KI hält sich daran. | `game/src/faehigkeiten.ts` |
| E-98 | Aktive Fähigkeiten automatisch | Singen (+ Mamas Lied, Erstes Lied), Heilende Hand, Fürsorge, Katzengestalt, Wort der Ruhe, Tröstende Hand, Vorbestimmter Schlag, Strahl der Gewissheit, Predigt der Erlösung, Stille Predigt, Kristallwolke zünden, Sog, Gewicht der Gewissheit, Ruf der Leere wirken in der Engine; im Befehlsmenü mit Zielwahl, Chance und Vorschau. Die Gegner-KI schlägt sie vor, wenn sie mehr bringen als ein Angriff. Lore-Mechaniken (Fäden, Benennen, Todespunkt-Eingriff, Omnis, Zurückholen) folgen in 2c-3b. | `game/src/faehigkeiten.ts`, `gegnerKi.ts` |
| E-99 | Passive Lücken geschlossen | Zustände mit Dauer (bis Ende der nächsten eigenen Phase), Mov-Fähigkeiten und Mov-Auren (Gewissheit, Hohl), Schutz-Auren (Laterne, auch auf Bram selbst), Restbewegung nach der Aktion (Canto), Körperlos (physischer Schaden halbiert), Unverrückbar, Wegstoßen mit Sturz in den Abgrund, zwei Züge je Phase für den Herold. | `game/src/zustaende.ts`, `einheiten.ts` |
| E-100 | Kapitel, Lager, Wunden in der Plattform | HP, Haltbarkeit und Erstarrung der Spielerfiguren bleiben zwischen Begegnungen (E-33). Wer am Kampfende am Boden liegt, steht mit 1 HP auf; Rückzug = 1 Wunde (−20 % max HP) und 1 HP; mit 2 Wunden bis zum Lager nicht einsetzbar (01 §5.3). Die SL schlägt das Lager außerhalb einer Begegnung auf. Erben (One-Shot) beginnen vorerst jede Begegnung frisch. | `events.ts`, `figuren.ts` |
| E-101 | Sicherung | Die SL lädt eine konsistente Kopie der Datenbank herunter (VACUUM INTO). Musik, Bilder, Klänge liegen weiter als Dateien in `daten/`. | `apps/server/src/app.ts` |
| E-102 | Szenen-Bibliothek | Szenen und Handouts in `inhalte/szenen/` (Titel, Text, Musik, SL-Notiz), Bild in `daten/bilder/`. Die SL zeigt sie allen oder einzelnen Spielern; Spieler bekommen den Text nur, solange er ihnen gezeigt wird, die Notiz nie. | `Szenen.tsx`, `SzenenEditor.tsx` |
| E-103 | Flüstern und Proben anfordern | Chat an alle, nur an die SL (auch für Spieler) oder an einzelne Spieler; der Server filtert. Die SL fordert eine Probe für eine Figur an; der Spieler sieht die Chance und würfelt; den Wert rechnet der Server aus der Figur. | `befehle.ts`, `proben.ts` |
| E-104 | Aufstellung vor dem Kampf | Beim Start wählbar (Standard an): Die Spieler stellen ihre Einheiten auf den Startfeldern um oder tauschen; die SL beginnt den Kampf, erst dann läuft das Phasenbanner und gehen Aktionen. | `befehle.ts`, `Spiel.tsx` |
| E-105 | Kartenbild | Gemaltes Bild einer Karte (`karte_<id>`) unter dem Raster in Spiel und Werkstatt; Sichtbarkeit der Geländefarben darüber einstellbar. Felder und ihre Regeln bleiben die aus dem Raster. | `KartenGrafik.tsx`, `KartenEditor.tsx` |
| E-106 | Auftakt der Kampfszene | Die Szene wächst wie eine Iris aus der Marke des Angreifers auf der Karte (Zoom), Speedlines und ein Lichtschnitt, die Kämpfer stürmen von den Rändern herein, die Namensleisten steigen auf. Beim Treffer rückt die Kamera zum Ziel, beim Krit näher. Vor einem kritischen Treffer: Einblendung mit Porträt und „Kritisch!“ (Klang `krit_ansage`). Überspringen und „Bewegung reduzieren“ gelten weiter. | `kampf/Kampfszene.tsx`, `kampfszene.css` |
| E-107 | Gesicht in der Krit-Einblendung | Die Einblendung zeigt einen Kreis- oder Quadrat-Ausschnitt des Porträts (oder einer eigenen Nahaufnahme `krit_figur_<id>` / `krit_gegner_<vorlage>`) und zoomt langsam heran. Den Ausschnitt wählt die SL in der Werkstatt, Spieler für die eigene Figur auf dem Bogen; er liegt im Spielstand (Ereignis `bild/ausschnitt`). Ohne Ausschnitt: oberer Bildteil. | `Ausschnitt.tsx`, `kampf/Kampfszene.tsx` |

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
| **Am Boden** | Zustand bei 0 HP. Ohne Todespunkt: Rettungs-Countdown 2. Am Todespunkt: Todesproben. |
| **Rückzug** | Countdown abgelaufen: Einheit verlässt die Karte und bekommt 1 Wunde. |
| **Wunde** | −20 % max HP bis zum Lager; bei 2 Wunden nicht einsetzbar bis zum Lager. |
| **Todesprobe** | Wille-Probe am Todespunkt, 3 Erfolge = stabil, 3 Misserfolge = Tod (→ Eingriff des Erben). |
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
| 2026-11-30 | E-36 bis E-39: Todesmechanik überarbeitet (O-18: Am Boden + Countdown, Todesproben am Todespunkt, Wunden), ungeplanter Eingriff entschieden (O-04), Phase 2 als Code mit npm-Workspaces. |
| 2026-11-30 | Phase 2a: Regelkern (`packages/rules`), Spieldaten (`packages/content`: 53 Klassen, 48 Waffen, 13 Gelände, 24 Gegnervorlagen), Balance-Bericht und generiertes Regelwerk. Gepanzerte Klassen nach Balance-Bericht abgeschwächt. Neu: O-19 bis O-21. |
| 2026-11-30 | E-40 bis E-44: Einklang zwischen Erbe und Schützling (neue Spezifikation 10). O-01 für die Erben entschieden; neu: O-22 bis O-24. |
| 2026-11-30 | E-45: 4 Spieler. O-22 entfällt, O-24 gestrichen (Sessionvorbereitung, keine Regelfrage). |
| 2026-11-30 | E-46: Einklang-Fortschritt nur über das Verhalten des Tiers (O-23). |
| 2026-11-30 | Phase 2b: E-47, E-48. Fähigkeiten und Kampfkünste als Daten mit Engine-Effekten (Regelkern: `packages/rules/src/skills.ts`), Gegnerfähigkeiten als IDs. „Standhaft“ nach Balance-Bericht auf +2. |
| 2026-11-30 | E-49 (Glück zählt halb zum Ausweichen, O-21), E-50 (Magier etwas robuster, O-19). |
| 2026-11-30 | Phase 3 begonnen: E-51 (Wachstum 350 %), E-52 (Erben als Daten), U-01 entschieden (Bram = Bastion, Bastion-Linie darf Schwerter führen). Neue Bedingung „selbst vorhersehbar“ für Fähigkeiten. |
| 2026-11-30 | E-53 bis E-55: Magie-Effektivität nur ab Rang B, „gegen Abwehr“ = niedrigerer Wert, One-Shot-Gegner. Neu: O-25 (Nimas Schaden). |
| 2026-11-30 | E-56, E-57: Karten als Textraster (Träumergärten, Mittelbogen, Kammer, Momentinseln), One-Shot-Begegnungen mit Budget. Gelände „Beet“ ergänzt. Gewissheitswächter ist Elite. |
| 2026-11-30 | Phase 3 fertig: Vault-Texte des One-Shots umgestellt (Erben, Gegner, Leitmechaniken, Spielerinfo, Kampfkarten-Stellen), Werteblöcke aus den Daten (`npm run boegen`), Vorhersage-Rechner (E-58, E-59). |
| 2026-11-30 | E-60: Angriffswert je Waffe, Seelenklinge = Schnitt aus Str und Dex (O-25). |
| 2026-11-30 | Phase 4, Meilenstein 1 fertig: E-61 bis E-65. `packages/game`, `apps/server`, `apps/web`; Durchstich im Browser (SL + Spieler, Angriff, Phasenwechsel, Neustart ohne Verlust) und [Anleitung](../anleitung-plattform.md) mit Tailscale Funnel. |
| 2026-12-01 | Meilenstein 2a (Werkstatt): E-66 bis E-68. One-Shot-Karten und -Begegnungen nach `inhalte/` umgezogen; Karten- und Begegnungs-Editor im Browser. |
| 2026-12-01 | Meilenstein 2b (Figuren): E-69 bis E-74; O-05 und O-16 entschieden. E-68 korrigiert: Spieler behalten alle Zonen (sonst waren Begegnungen mit Verweis auf Notiz-Zonen für sie ungültig). |
| 2026-12-01 | Musik am Tisch: E-75 bis E-77. Klassenwechsel zeigt Werte, Grenzen und Wachstum vorher/nachher. |
| 2026-12-01 | Meilenstein 2c-1 und 2c-2: E-78 bis E-83 (Gegnerzug-Vorschläge, Auren, Phasen-Effekte, Verstärkung, Sieg-Hinweis, Kampfszene mit Bildern). |
| 2026-12-01 | E-84: Siegbedingungen für alle sichtbar und automatisch geprüft; One-Shot-Begegnungen mit Zielen versehen; E-79, E-80, E-83 vom Autor bestätigt. |
| 2026-12-01 | 2c-3a: E-85 bis E-87 (Gegenstände, Tauschen, Retten/Absetzen, Türen/Truhen/Hebel, Fähigkeiten als Knopf). Heldinnen- und Gegnerfähigkeiten bekommen vorher noch eine Überarbeitung. |
| 2026-12-01 | E-91: Kampfszene mit der Seite der laufenden Phase links; Klangeffekte. |
| 2026-12-02 | E-107: Krit-Ausschnitt und Nahaufnahme für die Einblendung. |
| 2026-12-02 | E-106: Auftakt der Kampfszene (Zoom aus der Karte, Kamera, Krit-Einblendung). |
| 2026-12-02 | Meilenstein 2d (Kampagnenrahmen): E-100 bis E-105 – Kapitel/Lager/Wunden, Sicherung, Szenen, Flüstern, Proben anfordern, Aufstellung, Kartenbild. |
| 2026-12-01 | E-95 bis E-99: Überarbeitung der Heldinnen- und Gegnerfähigkeiten im Fire-Emblem-Stil ([Plan](../plaene/phase-4-faehigkeiten-ueberarbeitung.md)). Kristallwolke vorerst vereinfacht (offen, siehe 04 §2). |
| 2026-12-01 | E-94: Spieler laden das Porträt ihrer Figur selbst hoch. |
| 2026-12-01 | E-92, E-93: eigene Klangdateien in `daten/klaenge/`, wuchtigere Synthese mit Hall; Angriffsbewegung ausholen → vorstürmen → Einschlag → zurück. |
| 2026-12-01 | UI-Überarbeitung: E-88 bis E-90 (Farbwelt und Bausteine, Desktop + Tablet, Befehlsmenü, Phasenbanner, Randhinweise, Zoom in Spiel und Werkstatt). |
