# Phase 4 – Überarbeitung der Heldinnen- und Gegnerfähigkeiten

> **Stand:** 2026-12-01 · Entscheidungen E-95 bis E-99 in [00](../specs/00-vision-und-entscheidungen.md) · folgt auf E-87 („Fähigkeiten vorerst als Knopf“)

## Ausgangslage
Passive Kampfeffekte (Boni, Auren, Regeln, Auslöser, Erstarrungsstufen) rechnet die Engine schon selbst. Fast alle **aktiven** Fähigkeiten werden dagegen nur angesagt, die Wirkung handhabt die SL; das gilt für Lied, Mamas Lied, Katzengestalt, Heilende Hand und alle Boss-Aktionen. Viele Gegnertexte denken außerdem noch in D&D:
- Rettungswurf nach einem Treffer, sonst +1 Erstarrung;
- Flächen mit halbem Schaden bei gelungener Probe;
- „1× pro kurzer Rast“-artige Grenzen;
- Resistenzen.

Einiges ist nur Daten und wird nicht ausgewertet: Mov-Boni, Restbewegung, `aktionenProPhase` des Herolds.

## Entscheidungen (Autor, 2026-12-01)
- **E-95 Zustände per Treffer mit Chance in der Vorhersage.**
  - Statt Probe nach dem Treffer: Trifft ein Angriff, löst er mit einer festen Chance einen Zustand aus.
  - Wichtigster Zustand ist Erstarrung +1, es gibt aber auch andere.
  - Die Chance steht in der Vorhersage, z. B. „Erstarrung +1: 45 %“. Der Server würfelt sie mit dem Schlag (True Hit, ein Wurf).
  - **Formel:** Chance = Basis + ⌊(Mag des Verursachers − Res des Ziels) / 2⌋, begrenzt auf 0–100. (Halbe Differenz: Mit voller Differenz käme ein Treibender mit Mag 0 gegen Tavi mit Res 31 auf 0 %.)
  - **Schutz:** „Ungeschrieben“ und Brams Laterne senken die Chance um 20.
- **E-96 Flächenangriffe als Gambits (FE Engage / Fortune's Weave).**
  - **Form:** Linie, Kegel oder Kreis auf dem Raster; die Vorschau zeigt die getroffenen Felder.
  - **Treffer und Schaden:**
    - Jedes Ziel bekommt eine eigene Vorhersage mit Treffer % und festem Schaden, berechnet wie ein Angriff mit einer gedachten Waffe (Mt, Treffer; keine Krits).
    - Ziele kontern nicht, es gibt kein Nachsetzen.
    - Zustände (E-95) hängen pro getroffenem Ziel dran.
  - **Ersetzt:** die Probe mit halbem Schaden. „Halt der Ersten“ halbiert stattdessen den Gambit-Schaden.
- **E-97 Nutzungen zählt die Engine.**
  - Fähigkeiten können „X× pro Begegnung“ und/oder „Abklingzeit n Runden“ haben.
  - Ist eine Fähigkeit nicht verfügbar, ist der Knopf grau und zeigt „wieder ab Runde 4“ bzw. „verbraucht“.
  - Die Gegner-KI hält sich daran.
- **E-98 Alle aktiven Fähigkeiten der Erben und Gegner wirken automatisch.**
  - Jede bekommt eine echte Wirkung (siehe Tabelle) und erscheint im Befehlsmenü. Wo nötig, gibt es eine Zielwahl auf der Karte und eine Vorschau.
  - Die Gegner-KI schlägt Fähigkeiten in der Gegnerphase vor (2c-3b, Teil dieses Schritts).
  - Die Lore-Mechaniken folgen in 2c-3b-Lore: Fäden, Benennen, Todespunkt-Eingriff, Omnis-Seiten, Zurückholen der Wunschlosen/Willenlosen.
- **E-99 Passive Lücken schließen:**
  - Mov-Boni und Restbewegung nach dem Angriff (Canto).
  - Mov-Auren (Gewissheit, Hohl) und Schutz-Auren (Laterne).
  - Halber physischer Schaden (Körperlos); „unverrückbar“.
  - Zeitlich begrenzte Zustände (festgesetzt, handlungsunfähig, beschwert, markiert, Gestalt).
  - Mehrere Aktionen je Phase für Bosse.

## Zustände (neu, E-98/E-99)
| Zustand | Wirkung | Dauer |
|---|---|---|
| **Festgesetzt** | Mov 0 | bis zum Ende der nächsten eigenen Phase |
| **Handlungsunfähig** | kann nicht ziehen, handeln oder kontern | bis zum Ende der nächsten eigenen Phase |
| **Beschwert** | halbe Mov, kein Gegenangriff | bis zum Ende der laufenden bzw. nächsten eigenen Phase |
| **Markiert** | Vorbestimmter Schlag: wer sich in seiner nächsten Phase höchstens 1 Feld bewegt, nimmt am Ende dieser Phase 30 % seiner max HP Schaden | bis zum Ende der nächsten eigenen Phase |
| **Gestärkt** | Angriff +3, AT +3 (Erstes Lied) | bis zum Ende der Phase |
| **Katzengestalt** | Gegner greifen nicht an und zielen nicht darauf; kein Angriff; Mov +2 | bis zum Zurückverwandeln (Aktion) |

Alle Zustände stehen an der Marke (Symbol) und in der Hinweiskarte. Die SL kann sie unter „Eingreifen“ setzen und entfernen.

## Fähigkeiten neu
Spalte „neu“ = Wirkung in der Engine. Zahlen sind ein erster Wurf und werden mit `npm run balance` nachgezogen.

### Erben und Spielerseite
| Fähigkeit | bisher | neu |
|---|---|---|
| **Lied** (Klasse, Ysolde) | Nachbar darf noch einmal handeln (SL) | Befehl **Singen**: ein benachbarter Verbündeter, der schon gehandelt hat, darf noch einmal ziehen und handeln (wie Tanzen in FE). Nicht auf sich selbst, nicht auf Singende. |
| **Mamas Lied** (Ysolde) | +1 Erstarrung weg (SL) | Zusatz zum Singen: Das Ziel verliert 1 Stufe Erstarrung. Mit Lied und Erstes Lied kombinierbar. |
| **Erstes Lied** (Meisterung) | Ang +3, AT +3 (SL) | Zusatz zum Singen: Das Ziel ist bis zum Ende der Phase **gestärkt**. |
| **Heilende Hand** (Meisterung) | 1× pro Kampf, SL | Befehl: heilt einen Nachbarn um 10 + ⌊Mag/3⌋, **1× pro Begegnung**. |
| **Fürsorge** (Meisterung) | als Aktion angelegt | passiv: Wer mit Stab oder Heilender Hand heilt, heilt sich um die Hälfte mit. |
| **Laterne der Ewigen Flamme** (Bram) | +20 auf Proben (SL) | Schutz-Aura Radius 1 (Verbündete und Bram selbst): Zustandschancen −20, immun gegen **handlungsunfähig**. |
| **Kein Drehbuch für Katzen** (Tavi) | Gestalt, Gegner ignorieren (SL) | Befehl **Verwandeln**: Katzengestalt (siehe Zustände). Zurückverwandeln ist eine Aktion. Abklingzeit 1 Runde nach dem Zurückverwandeln. |
| **Schattenschritt** (Meisterung) | Restbewegung 3 (Daten) | Nach Angriff oder Aktion: bis zu 3 Felder weiterziehen (Canto). |
| **Windreiter** (Meisterung) | Mov +1 (Daten) | Mov +1. |
| **Ungeschrieben** (Lore) | +20 auf Proben (Daten) | Zustandschancen gegen diese Einheit −20. Gilt für die Kampagnen-SCs; in der Engine an der Figur hinterlegt. |
| **Halt der Ersten** (Lio/Jorin) | halber Flächenschaden (Text) | halber Gambit-Schaden (sobald Lio/Jorin existieren). |
| **Herdfeuer** | Lager | bleibt Lager-Fähigkeit, kommt mit dem Kampagnenrahmen (2d). |

### Gegner
| Fähigkeit | bisher | neu |
|---|---|---|
| **Erstarrender Griff** (Treibender, Zehrer, Traumfresser) | Probe nach Treffer | Beim Treffer: Erstarrung +1, Basis **30**. |
| **Tiefer Griff** (Hohlgänger) | Probe (schwer) | Beim Treffer: Erstarrung +1, Basis **50**. |
| **Hohl** (Hohlgänger) | Nachbarn Mov −2 (Text) | Mov-Aura Radius 1 gegen Gegner: Mov −2. |
| **Sog** (Wunschbrunnen) | Probe für alle in 2 Feldern | Zu Beginn der Gegnerphase: jede gegnerische Einheit in 2 Feldern: Erstarrung +1, Basis **40**. |
| **Ruf der Leere** (Wunschbrunnen) | 1–2 Treibende pro Runde (SL) | Zu Beginn jeder Gegnerphase: 1 Treibender auf einem freien Nachbarfeld, in geraden Runden 2. |
| **Kristallwolke zünden** (Stille Hände) | 1× pro Kampf (SL) | Befehl, 1× pro Begegnung, Reichweite 3: Wolke auf 3×3 Feldern für 3 Runden. Wer darin eine Phase beginnt oder sie betritt: Erstarrung +1, Basis **40**; Treffer in der Wolke −10. |
| **Verschwinden** (Erfahrene Stille Hand) | Restbewegung 2 (Daten) | Canto 2. |
| **Stille Predigt** (Verhüllter Mund) | Probe (schwer) in 3 Feldern | Gambit Kreis um sich, Radius 3, ohne Schaden: Erstarrung +1, Basis **50**, Abklingzeit 1 Runde (= 1× pro Runde). |
| **Körperlos** (Traumfresser) | halber Schaden (Text) | Regel: physische Angriffe mit nicht-magischen Waffen machen halben Schaden (Vorhersage zeigt es). |
| **Kristallzerfall** | Text | bleibt Erzählung (fällt wie jeder Gegner). |
| **Vorbestimmter Schlag** (Vollstrecker) | zeigt auf Ziel, verzögerter Schaden | Befehl, Reichweite 6, Abklingzeit 2 Runden: Ziel ist **markiert**. Wer sich in seiner nächsten Phase höchstens 1 Feld bewegt, nimmt am Ende dieser Phase 30 % seiner max HP (kann zu Boden bringen). |
| **Gewissheit** (Gewissheitswächter) | Mov −2 in 2 Feldern (Text) | Mov-Aura Radius 2 gegen Gegner: Mov −2. |
| **Unverrückbar** | Text | Regel: immun gegen festgesetzt und Zurückstoßen. |
| **Wegstoßen** (Kristallhieb) | Text | Beim Treffer (100 %): Ziel 1 Feld zurückstoßen, wenn das Feld frei und betretbar ist. Abgrund: Ziel fällt zu Boden (Sturz, 04 §10). |
| **Strahl der Gewissheit** | Linie 6, Probe, 30 %/15 % | Gambit **Linie 6**, Mt 12 magisch, Treffer 80, Abklingzeit 2 Runden; Treffer: **festgesetzt**, Chance Basis 60. |
| **Gewicht der Gewissheit** (Herold) | Probe zu Phasenbeginn | Zu Beginn der Spielerphase: jede Spielereinheit neben dem Herold wird **beschwert**, Chance Basis 50. |
| **Stille berührt Erstarrte** | Ang +8 gegen Erstarrte | unverändert (schon automatisch). |
| **Wort der Ruhe** (Herold) | Probe, sonst +1 Erstarrung | Befehl, Reichweite 1–6, kein Schaden, wie ein Zustandsstab: Erstarrung +1, Basis **70**. |
| **Predigt der Erlösung** (Herold) | Kegel 3, Probe, 30 %/15 % | Gambit **Kegel 3**, Mt 10 magisch, Treffer 85, Abklingzeit 2 Runden; Treffer: **handlungsunfähig**, Chance Basis 40 (Laterne schützt). |
| **Tröstende Hand** (Herold) | heilt 15 (SL) | Befehl, Reichweite 1–3: ein Geschriebener heilt 15 HP, nicht der Gewissheitswächter. |
| **Ich vergebe dir** | Schutz +10 beim Verteidigen | unverändert; „hat mit ihm gesprochen“ bleibt SL (kommt mit „Reden“). |
| **Zwei Aktionen** (Herold, `aktionenProPhase: 2`) | Daten | Er handelt zweimal je Gegnerphase (Ziehen gilt für beide zusammen). |
| **Wir sehen uns am Anfang**, **Die Maske** | Text | bleiben Erzählung. |
| **Zurückholbar**, **Gehorsam**, **Befehligbar**, **Fallender Befehl** | SL | gehören zu „Benennen/Zurückholen“ → 2c-3b-Lore. |

## Ergebnis und Abweichungen
- **Kristallwolke** vorerst vereinfacht (3×3, 3 Runden, Erstarrung +1) statt der wachsenden Wolke aus 04 §2 mit Festsetzen und Kristalltod – entschieden wird beim geplanten Umbau des One-Shots (Autor, 2026-12-02).
- **Strahl der Gewissheit** ist physisch (Mt 10 + Str): Der Gewissheitswächter hat Mag 0, als magischer Strahl hätte er gegen die Erben keinen Schaden gemacht.
- **Zustandschance** mit halber Differenz (siehe E-95).
- Die Gegner-KI bewertet Fähigkeiten von jedem erreichbaren Feld aus; der Vorschlag für den Wächter mit drei Erben in einer Linie dauert im Test rund 30 ms.

## Schritte
| # | Schritt | Inhalt | Stand |
|---|---|---|---|
| 1 | Grundlagen | Zustände mit Dauer; Zustände per Treffer in Kampf und Vorhersage; Mov-Boni, Mov-Auren, Schutz-Auren, Canto; Körperlos, Unverrückbar, Wegstoßen; Doppelzug | erledigt |
| 2 | Aktive Fähigkeiten | Nutzungen/Abklingzeit (E-97); Singen (+ Mamas Lied, Erstes Lied), Heilende Hand, Fürsorge, Verwandeln, Wort der Ruhe, Tröstende Hand, Vorbestimmter Schlag; im Befehlsmenü mit Zielwahl | erledigt |
| 3 | Gambits und Wolken | Linie/Kegel/Kreis mit Vorschau und Vorhersage je Ziel; Strahl, Predigt, Stille Predigt; Kristallwolke als Kartenzone mit Dauer; Phasen-Wirkungen Sog, Gewicht, Ruf der Leere | erledigt |
| 4 | Gegner-KI | Vorschläge für Fähigkeiten und Gambits (beste Zielmenge), Doppelzug | erledigt |
| 5 | Daten und Doku | Texte in `faehigkeiten.ts`, Regelwerk neu erzeugen, Spezifikation 03/04, Anleitung, Vault (Erben, Gegner, Leitmechaniken) | erledigt (Vault folgt nach Rückmeldung) |
