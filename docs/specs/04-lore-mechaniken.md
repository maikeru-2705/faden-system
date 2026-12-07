# 04 – Lore-Mechaniken

> **Status:** Entwurf · **Stand:** 2026-11-30 · Entscheidung: E-18 (native Engine-Features) in [00](00-vision-und-entscheidungen.md)
>
> **Quellen im Vault:** `Regeln (Homebrew)/Homebrew-Regeln.md`, `One-Shot/Die letzte Seite.md` (Abschnitt „Die Leitmechaniken“), `Lore/Das Mysterium/Zeitlinien, Todespunkte und die Ungeschriebenen.md`.
> Jede Mechanik steht hier mit **alt (5e)** → **neu**, damit der Vault-Umbau ([08](08-umbau-kampagne.md)) sie 1:1 ersetzen kann.

## 1. Erstarrung (stapelbarer Zustand, 0–4)

> **Ersetzt durch E-128 (2026-12-07):** schlanke Erstarrung mit 3 Stufen, nur im Kampf, nur mit Chance; Stille-Zonen werden Stille-Gelände mit fester Chance. Der Text unten ist der ältere Stand; maßgeblich für den Tisch ist der Vault (`Homebrew-Regeln`). Engine-Umbau: Phase 5.

**Auslöser (neu):** Beim Betreten einer Stille-Zone, zu Beginn jedes Akts im One-Shot und wenn eine Figur dort 10 Minuten ohne starkes Gefühl verharrt: **Weisheit-Probe** ([01](01-kernregeln.md) §6). Bei Misserfolg +1 Stufe.

| alter SG | neue Schwierigkeit | Ort |
|---|---|---|
| 12 | Normal | erstarrte Insel, Traumfresser |
| 14 | Schwer | One-Shot |
| 15 | Schwer | Genesungshaus |
| 18 | Sehr schwer | Stilles Zentrum |

| Stufe | alt (5e) | neu |
|---|---|---|
| 1 | Nachteil auf Attributswürfe | **−20 auf alle Proben**, −10 Treffer |
| 2 | Bewegungsrate halbiert | **Mov halbiert** (abgerundet) |
| 3 | Keine Reaktionen | **Kein Gegenangriff** |
| 4 | Kampfunfähig | **Handlungsunfähig** (kein Zug; zählt nicht als „am Boden“ und hat keinen Countdown) |

Effekte sind kumulativ (Stufe 3 hat auch die Effekte von 1 und 2).

**Entfernen** (unverändert im Sinn):
- **Echtes Gefühl** (ausgespielt): −1 Stufe, höchstens einmal pro Szene und Figur. Die SL vergibt es mit einem Klick.
- **Wachrütteln:** Aktion einer benachbarten Einheit, −1 Stufe.
- **Benennen** (§5): −1 Stufe für alle Beteiligten.
- **Lager** außerhalb der Stille: alle Stufen weg (nicht bei tiefer Erstarrung).
- **Heilung, Stäbe, Zauber helfen nie.** Die Engine verhindert, dass Heilung Erstarrung entfernt.

**Tiefe Erstarrung:** eigener Zustand (`tiefe_erstarrung`), Mechanik unverändert erzählerisch: Die Stille muss zurückweichen, dann Benennen durch drei Menschen, die den Erstarrten kennen.

**Ungeschriebene:** +20 auf Proben gegen Erstarrung (ersetzt Vorteil); Zustandschancen gegen sie −20 (E-95).

**Erstarrung durch Angriffe (E-95):** Statt einer Probe nach dem Treffer lösen Gegner mit „Erstarrender Griff“ (Treibender, Zehrer, Traumfresser) oder „Tiefer Griff“ (Hohlgänger) Erstarrung +1 mit einer Chance aus, die in der Vorhersage steht: Basis 30 bzw. 50 + ⌊(Mag − Res)/2⌋. Ebenso Wort der Ruhe (70), Stille Predigt (50), Sog (40).

**Traumfresser (alt: *Shadow*):** Trifft er, macht er Schaden und kann Erstarrung +1 auslösen (Erstarrender Griff, siehe oben); physischer Schaden gegen ihn ist halbiert (Körperlos).

## 2. Kristallwolke (Gelände-Effekt, wächst)

> **Entschieden mit E-128 (2026-12-07):** Treffer mit Chance statt Wille-Probe (40 + (Mag − Res) / 2, Warten −20, Ungeschriebene −20); erster Treffer festgesetzt, Treffer während festgesetzt = Kristalltod am Todespunkt, sonst am Boden mit Erstarrung 3. Wachstum wie unten.

> **Stand Plattform (E-98), offen:** Umgesetzt ist vorerst eine vereinfachte Wolke für den One-Shot: „Kristallwolke zünden“ legt 3×3 Felder für 3 Runden; wer darin eine Phase beginnt oder sie betritt, bekommt Erstarrung +1 mit Chance 40 + ⌊(Mag der Hand − Res)/2⌋; Treffer darin −10. Die volle Fassung unten (Wachstum, festgesetzt, Kristalltod) ist noch nicht umgesetzt – entschieden wird beim Umbau des One-Shots (Autor, 2026-12-02).

- **Daten:** Zentrum, Radius in Feldern, Wachstum pro Runde, Maximalradius, Schwierigkeit. Alt „3 m Radius, +3 m pro Runde, max 12 m“ → **neu 1 Feld, +1 pro Runde, max 4 Felder** (1 Feld = 3 m, E-31).
- **Auslöser:** Einheit beginnt ihre Phase in der Wolke → **Wille-Probe** (alt: Konstitutionsrettungswurf).
- **Mund bedecken:** Hat die Einheit in ihrem letzten Zug **Warten** gewählt, +20 (alt: Bonusaktion für Vorteil). Ungeschriebene +20; beides stapelt.
- **1. Misserfolg:** **Festgesetzt** (Mov 0), bis sie die Wolke verlässt; ein Verbündeter kann sie mit **Retten** herausholen.
- **2. Misserfolg an einem Todespunkt:** **Kristalltod.** Das zählt sofort wie 3 Misserfolge bei den Todesproben, es gibt also keine Proben mehr. Es folgt der **Eingriff** (§4.1).
- **2. Misserfolg ohne Todespunkt (Kein Sonder-Tod):** Die Einheit ist **am Boden** (0 HP, mit Countdown, [01](01-kernregeln.md) §5.1) und hat **Erstarrung 4**. Gegen die Wolke würfelt sie nicht mehr. Herausholen durch Retten (tragen) stoppt den Countdown. Zum Aufstehen braucht sie Heilung, nachdem die Erstarrung gesenkt wurde (Wachrütteln oder Benennen).
- **NSC:** 2. Misserfolg = Kristalltod, wenn die Szene nichts anderes sagt.

## 3. „Das Drehbuch kennt dich“ (Gegnerfähigkeit)

Gilt für **Geschriebene**, Gewissheitswächter und Aldeon im Finale.

- **Neu:** Der Gegner bekommt **+30 Treffer und +10 Krit** gegen ein Ziel, das in seinen **letzten beiden Zügen** dieselbe **Waffe, Kampfkunst oder denselben Zauber** für seine Aktion genutzt hat.
- **Was zählt:** nur die Aktion (Angriff / Kampfkunst / Zauber). Bewegung, Gegenangriffe, Tauschen und Aktionen ohne Waffe (Warten, Wachrütteln, Stab, Lied, Gegenstand …) machen nie vorhersehbar.
- **Engine:** führt pro Einheit eine Liste der letzten zwei Aktionen und zeigt in der Vorhersage ein Symbol „vorhersehbar“, bevor man sich festlegt. Den Spielern in der ersten Runde offen sagen.

## 4. Todespunkte und Fäden

### 4.1 Todespunkt (Markierung)
- Die SL markiert eine Einheit für einen Kampf oder einen Auslöser als **am Todespunkt** (`todespunkt: {id, kosten}`). Für Spieler zeigt die Plattform vorher **das Zeichen** (Synchron-Animation), sobald die SL es auslöst.
- **0 HP am Todespunkt:** Die Einheit ist am Boden und macht **Todesproben** ([01](01-kernregeln.md) §5.2). Gegner dürfen sie angreifen, Verbündete können heilen, stabilisieren oder sie tragen. Das ist der Moment, in dem die Gruppe um die Figur kämpft.
- **Stirbt die Einheit** (3 Misserfolge oder Kristalltod):
  1. Hat der zugehörige Erbe genug Fäden → **Eingriff**: Die Tiergestalt zerreißt, der Erbe erscheint für die Szene als Einheit in **wahrer Form** (One-Shot-Werte, Lv 35–40), und der **Spieler** steuert ihn. Der SC steht mit 1 HP auf oder wird an einen sicheren Ort versetzt. Die Fäden werden abgezogen.
  2. Hat der Erbe keine Fäden mehr (verblasst) → **echter Tod.** Die Einheit stirbt, wenn die SL nicht anders entscheidet.
- Wird die Einheit stabilisiert oder steht sie wieder auf, ist der Todespunkt für diesmal **überstanden, ohne Eingriff und ohne Kosten.** Ob das Drehbuch es später erneut versucht, entscheidet die SL (Nachbeben).
- Danach ist der Erbe 1–4 Tage verschwunden (Plattform würfelt W4; nicht bei Todespunkt 0).

### 4.2 Fäden (Ressource pro Erbe)
| | Wert |
|---|---|
| Start | 3 (2, wenn der Erbe im One-Shot Insel 5 nicht rechtzeitig erreicht hat) |
| Todespunkt 0 und Arc 1 | frei |
| Arc 2 und Todespunkt Ω | 1 Faden |
| Lio oder Jorin stirbt | −1 für alle Erben (beide: −2) |
| Ungeplanter Eingriff | 2 Fäden, einmalig, nur mit mindestens 2 Fäden: Läuft der Rettungs-Countdown ab, verhindert der Erbe den **Rückzug**. Die Figur steht mit 1 HP auf, ohne Wunde (E-34). |
| 0 Fäden | Erbe verblasst; Gegenstand bleibt zurück |

Die Plattform zeigt Fäden als Zähler am Erben (für die SL) und optional als „Faden-Karte“ beim Spieler.

> **Folgeänderung durch E-09:** Im alten System konnte ein SC „im Kampf wie üblich sterben“, und dagegen gab es den **ungeplanten Eingriff** (2 Fäden). Im neuen System führt 0 HP ohne Todespunkt höchstens zum Rückzug. Deshalb verhindert der ungeplante Eingriff jetzt einen **Rückzug** (E-34). Er bleibt teuer und selten: ein Eingriff für einen Kampf, der der Geschichte wirklich wichtig ist.

## 5. Das Benennen (Ritual / Aktion)

- **Als Ritual** (außerhalb des Kampfs): unverändert erzählt. Plattform: SL-Knopf „Benennen“ → alle Beteiligten −1 Erstarrung. Grenze: einmal pro Akt (One-Shot) bzw. **einmal pro Lager** (Kampagne, ersetzt „pro langer Rast“), nur mit neuem Inhalt.
- **Im Kampf:** Aktion **Benennen** – drei verschiedene Einheiten benachbart zum Ziel nutzen in derselben Phase je ihre Aktion → besondere Anwendung (Lio vom Thron holen, Aldeons Uhr brechen, Omnis' Angebot brechen). Kein Wurf. Zählt nicht gegen die Grenze.

## 6. Wunschlose und Willenlose

- **Zurückholen:** erzählt, kein Wurf (Wunsch + Wille als Frage + Benennen). Plattform: SL setzt Status „zurückgeholt“ → Einheit wechselt die Fraktion oder verlässt die Karte.
- **„Der Name dringt durch“:** Aktion gegen benachbarten Wunschlosen/Willenlosen, dessen Namen man kennt → das Ziel ist bis zum Ende der nächsten Gegnerphase **handlungsunfähig**.
- **Willenlose befehligen:** Aktion **Befehlen** – Cha-Probe oder Wille-Probe (Schwierigkeit nach Stärke des Befehlshabers: Normal/Schwer/Sehr schwer). Bei Erfolg führt die SL einen Zug dieses Willenlosen nach Wunsch des Spielers aus (alt: Einschüchtern/Überzeugen).

## 7. Tiergestalten (alternative Form)

- Eine Einheit kann **zwei Formen** haben: Mensch und Tier. Jede Form hat **eigene Klasse/Werte** (Tiere: Lore-Klasse „Tier“, Lv fest, kein Wachstum).
- **Gestalt wechseln:** Aktion (nur wo die Lore es erlaubt; die Erben in der Kampagne **nicht** freiwillig – nur der Eingriff am Todespunkt zerreißt die Tiergestalt).
- **Erben-Tiere in der Kampagne (Begleiter, SL-geführt):**

| Erbe | Tier | Formvorschlag |
|---|---|---|
| Ysolde | Spatz | Flieger, Mov 7, sehr niedrige HP, kann nicht angreifen |
| Bram | Eichhörnchen | Infanterie, ignoriert Kletterkosten (Bäume, Mauern) |
| Nima | Maus | Infanterie, kann durch besetzte Felder ziehen, kann nicht angreifen |
| Tavi | Streunerkatze | Infanterie, Mov 6 |

- Alle Tiere: Wissen 12-Äquivalent (alt: Int 12), werden von Gegnern standardmäßig ignoriert (Gegner-KI-Flag `ignoriert`).
- **Gaben** (einmal pro Session): Fähigkeit vom Typ „Aktion, 1× pro Session“, unverändert erzählt. Tavis Gabe (alt: kann nicht überrascht werden, Vorteil auf Initiative) → **neu:** zeigt der SL-geführten Gruppe die Gegner-Bedrohungsbereiche eine Runde früher bzw. verhindert einen Überraschungsangriff in der ersten Gegnerphase (Initiative gibt es nicht mehr).

## 8. Lio und Jorin (Schutz)

| alt (5e) | neu |
|---|---|
| Auf 0 TP bewusstlos und stabil, solange ein SC in der Szene ist | **Am Boden, aber ohne Countdown und ohne Wunde:** kein Rückzug. Heilen lässt sie wieder aufstehen. Nach dem Kampf stehen sie mit 1 HP auf. |
| Sterben nur in bewusst gesetzter Szene | Sterben nur mit **Todespunkt-Markierung**. Dann gelten die Todesproben ([01](01-kernregeln.md) §5.2), aber ohne Eingriff, denn sie haben keinen Erben. Die Spieler sollen das spüren: Die Gegner gehen gezielt auf sie los. |
| Halber Flächenschaden | Fähigkeit **„Halt der Ersten“**: halber Schaden durch Flächeneffekte. |
| Handeln direkt nach dem letzten SC | Begleiter: handeln am Ende der Spielerphase, wenn die SL sie führt ([01](01-kernregeln.md) §3.1), oder frei, wenn ein Spieler sie führt. |

## 9. Ungeschriebene (Fähigkeit aller SCs ab Session 1)

- Weissagungen über sie scheitern (erzählt).
- **+20 auf Proben gegen Erstarrung und gegen Kräfte von Omnis.** Gegnerfähigkeiten mit Tag `omnis` bekommen −20 Treffer gegen sie.
- **„Bruch im Drehbuch“** (optional ab Arc 2): einmal pro Lager einen eigenen Treffer-, Krit- oder Probenwurf **neu würfeln**; das neue Ergebnis gilt.

## 10. Zeitverloren (Sturz in den Riss)

- **Auslöser:** Einheit wird auf/über ein Riss-Feld verschoben oder stürzt → **Spd-Probe** (alt: Geschicklichkeitsrettungswurf SG 15 → Schwer).
- **Misserfolg:** Einheit verschwindet für **1–4 Runden** (Plattform würfelt), taucht zu Beginn ihrer Phase auf einem zufälligen freien Feld wieder auf und nimmt **30 % ihrer max HP** als Schaden (alt: 4W10 Energieschaden). Kein Sonder-Tod: Schaden kann nicht unter 1 HP senken.

## 11. One-Shot-Sonderregeln

| alt | neu |
|---|---|
| Keine lange Rast, alles „pro langer Rast“ einmal pro Abenteuer | **Kein Lager** im One-Shot; alles „pro Lager“ gilt einmal pro Abenteuer. |
| **Lioras Glut:** einmal, Aktion, nur vor Omnis, frühestens Ende Runde 1 | Gegenstand mit Aktion „Loslassen“, Bedingung `nur_gegen: omnis`, Wirkung frühestens am Ende von Runde 1 (Engine prüft). |
| **Kaels Funke:** einmal statt 0 HP mit 30 HP aufstehen | Gruppen-Ressource (1×): Bei 0 HP eines Erben fragt die Plattform „Kaels Funke nutzen?“ → steht mit **40 % max HP** auf (an Lv 35–40 angepasst). |
| Niemand stirbt vor der letzten Seite: Gegner greifen Erben mit 0 TP nicht an; dritter Todesrettungswurf → Erstarrung 4 | Erben am Boden haben einen Countdown wie üblich ([01](01-kernregeln.md) §5.1), aber **es gibt keinen Rückzug**. Läuft der Countdown ab, bleibt der Erbe liegen und bekommt **Erstarrung 4**. Dann muss erst die Erstarrung sinken (Wachrütteln, Benennen), danach hilft Heilen. Gegner ignorieren Erben am Boden. Die Spieler erfahren das nicht, sie sollen Angst haben. In Akt 3 gilt dasselbe; das Echo trägt den Erben. |
| Omnis: unverwundbar, 6 Runden, Momentinseln | Siegbedingung über Ziele/Runden statt HP; Momentinseln als Kartenbereiche mit Auslösern ([07](07-karten-tile-editor.md)). Detailumbau in Phase 3. |

## 12. Tracker (Kampagne)
Versöhnungs-Tracker (5) und Aldeons Zweifel (6) werden **Kampagnen-Zähler** auf der Plattform (nur SL sichtbar, optional für Spieler freischaltbar). Keine Regeländerung.

## 13. Einklang
Der gemeinsame Angriff von Erbe und Schützling hat eine eigene Spezifikation: [10](10-einklang.md).
