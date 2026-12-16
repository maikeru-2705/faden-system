# Plattform einrichten und spielen

> **Stand:** 2026-12-14 · Konten und Kampagnen · Meilensteine 1 (gemeinsam kämpfen, remote), 2a (Werkstatt), 2b (Figuren), Musik und 2c (Gegnerphase, Kampfszene) · Entscheidungen E-61 bis E-83 in [00](specs/00-vision-und-entscheidungen.md)

Die Plattform läuft auf dem PC der Spielleitung. Sie trägt beliebig viele **Kampagnen**, jede mit eigenen Karten, Figuren, Gegnern, Musik und Bildern. Wer mitmacht, hat ein **Konto** (Name und Passwort) und kann in einer Kampagne leiten und in einer anderen mitspielen. Installieren muss niemand etwas außer der Person, auf deren PC der Server läuft.

## 1. Einmalig einrichten (SL)

Voraussetzung: **Node.js 22.13 oder neuer** (die Datenbank ist das eingebaute `node:sqlite`).

```sh
cd faden-system
npm install
npm start
```

Beim ersten Start schreibt der Server einen **Einrichtungscode** in sein Fenster. Im Browser die Adresse öffnen, den Code eingeben und das erste Konto anlegen (Name, Passwort mit mindestens 8 Zeichen). Dieses Konto **verwaltet die Plattform**: Es kann Anmeldelinks für neue Konten erzeugen und vergessene Passwörter neu setzen. Der Code verhindert, dass jemand anderes die Plattform übernimmt, der zufällig zuerst die Adresse öffnet.

**Lief hier schon eine Runde (vor den Konten)?** Dann wird sie beim ersten Start zur Kampagne „Erste Kampagne“ – an Ort und Stelle, nichts wird verschoben. Statt des Einrichtungscodes geht auch das bisherige SL-Passwort; das neue Konto leitet dann diese Kampagne. Die bisherigen Einladungslinks der Spieler funktionieren weiter: Wer seinen Link öffnet, legt sich ein Konto an und bekommt seinen alten Platz samt Figur.

**Passwort vergessen?** Es gibt keine E-Mail. Die Verwaltung setzt in der Übersicht unter **Verwaltung → Konten → Neues Passwort** ein neues. Hat die Verwaltung selbst ihr Passwort vergessen, bei laufendem oder beendetem Server:

```sh
npm run reset-password -- "Kontoname" "neues Passwort"
```

Das beendet alle Sitzungen dieses Kontos.

**Alles Eigene liegt in `data/`** (E-141): `platform.db` mit Konten und Kampagnen, je Kampagne ein Ordner `campaigns/<id>/` mit der Datenbank `faden.db` (Spielstand, Karten, Begegnungen, Szenen, Figuren, Gegner, Kategorien) und den Ordnern `images/`, `music/`, `sounds/` und `crit-animations/`. Die Runde von vor den Konten liegt weiter direkt in `data/`. Eine ältere Installation mit `daten/` (und `bilder/`, `musik/` …) läuft unverändert weiter; wer mag, benennt die Ordner bei beendetem Server um. Im Repo selbst stehen keine Inhalte; eine frisch geklonte Plattform startet leer. Inhalte von anderen holst du über **Werkstatt → Austausch** (§9).

Hattest du noch Inhalte im alten Ordner `inhalte/` (vor E-141), übernimmt der Server sie beim ersten Start einmalig in die Datenbank – aus `daten/inhalte-alt/`, aus `inhalte/` im Repo oder aus dem Ordner in `FADEN_INHALTE`. Das Log sagt, wie viele Einträge es waren.

## 2. Lokal ausprobieren

```sh
npm start          # baut die Web-App und startet den Server auf http://127.0.0.1:8080
```

Im Browser öffnen und anmelden. Die **Übersicht** zeigt deine Kampagnen: oben die, die du leitest, darunter die, in denen du mitspielst. Eine Karte anklicken öffnet die Kampagne; zurück geht es über das Personen-Menü oben rechts → **Zur Übersicht**.

**Neue Kampagne:** Übersicht → **Neue Kampagne** → Name und Beschreibung → Vorlage → Namen → **Kampagne anlegen**. Vorlagen:
- **Fantasy-Starter:** zwei Karten (ein Dorf zum Erkunden, eine Lichtung zum Kämpfen), eine Begegnung mit Boss und Verstärkung, acht Gegnertypen, zwei Begleiter. Sofort spielbar, alles in der Werkstatt anpassbar.
- **Leer:** du baust alles selbst.
- **Kopie einer Kampagne**, die du leitest: Inhalte, Bilder, Klänge und Krit-Animationen, dazu ihre Plugins und Namen. Spielstand, Spieler und Musik kommen nicht mit.

Im Schritt **Namen** wählst du die Plugins (§9, **Plugins**) und wie die Welt die Dinge nennt: vorgefertigte Figuren (z. B. „Charakter“, in Faden „Erbe“), Begleiter und die beiden Magiearten. Alles lässt sich später ändern. Eine Kopie überspringt den Schritt.

Zum Testen einen Spieler einladen und den Link in einem **privaten Fenster** öffnen – im selben Fenster würde das neue Konto deine Anmeldung ersetzen (ein Browser, ein Cookie).

## 3. Für die Gruppe freigeben: Tailscale Funnel

Funnel macht den lokalen Server unter einer festen HTTPS-Adresse im Internet erreichbar, ohne Router-Einstellungen. Nur die SL braucht Tailscale.

1. [Tailscale](https://tailscale.com/download) installieren und anmelden.
2. In einem **zweiten** Terminal:
   ```sh
   tailscale funnel 8080
   ```
   Beim ersten Mal zeigt der Befehl einen Link, um HTTPS und Funnel für das eigene Tailnet einzuschalten – öffnen, bestätigen, Befehl wiederholen. Danach steht dort die Adresse, z. B. `https://mein-pc.tailabc123.ts.net`. Das Terminal offen lassen; **Strg+C beendet die Freigabe.**
3. Im ersten Terminal den Server so starten (PowerShell; Adresse aus Schritt 2 einsetzen):
   ```powershell
   $env:FADEN_SECURE = '1'
   $env:FADEN_ORIGINS = 'https://mein-pc.tailabc123.ts.net'
   npm start
   ```
   - `FADEN_SECURE=1` – Cookies nur über HTTPS.
   - `FADEN_ORIGINS` – die öffentliche Adresse; der Server weist Anfragen von allen anderen Seiten ab.
4. Selbst unter der `ts.net`-Adresse anmelden (nicht über `127.0.0.1`, sonst gelten die Cookies für die falsche Adresse).

Der Server lauscht weiterhin nur auf `127.0.0.1`; von außen kommt man ausschließlich über Funnel an ihn heran.

## 4. Spieler einladen

In der Kampagne: Reiter **SL** → Name eintragen → **Link erstellen** → **Kopieren** → den Link **einzeln und privat** an die Person schicken (Direktnachricht, nicht in den Gruppenchat).

- Wer den Link öffnet, legt sich ein Konto an (oder tritt mit seinem bestehenden Konto bei) und hat damit diesen Platz in der Kampagne. Danach meldet man sich mit Name und Passwort an; der Link gilt nur **einmal**.
- Die Liste zeigt, welches Konto einen Platz hat, oder „Link noch nicht angenommen“.
- Verloren, versehentlich geteilt oder die falsche Person hat ihn genommen → **Neuer Link**: der alte wird ungültig, wer den Platz hatte, ist draußen; der Platz samt Figur geht an die Person, die den neuen Link annimmt.
- **Sperren** nimmt dem Konto den Platz; das Konto selbst bleibt (es kann in anderen Kampagnen weiterspielen).
- Der grüne Punkt zeigt, wer gerade verbunden ist.

**Ein Konto ohne Kampagne** (z. B. für jemanden, der selbst leiten will): Übersicht → **Verwaltung → Anmeldelink erzeugen** (nur die Verwaltung). Der Link gilt 14 Tage für ein Konto.

## 5. Eine Begegnung spielen

1. **Erben zuteilen** (One-Shot): jedem Erben einen Spieler zuordnen (oder bei der Spielleitung lassen). Spielerfiguren steuert automatisch, wer sie erschaffen hat.
2. **Begegnung** und **Startzone** wählen, unter **Es kämpfen mit** die Teilnehmer ankreuzen (vorausgewählt: alle freigegebenen Spielerfiguren, sonst die Erben) → **Starten**. Die Sonderregeln der Begegnung stehen aufklappbar darunter.
   - **Aufstellung vor dem Kampf** (Haken, Standard an): Die Spieler wählen eine eigene Einheit und klicken ein Startfeld oder eine andere eigene Einheit (tauschen). Danach drückst du **Kampf beginnen**, erst dann läuft das Phasenbanner.
   - Figuren mit 2 Wunden sind bis zum Lager ausgegraut.
   - **Zielansage** (E-125): Nach „Kampf beginnen“ (ohne Aufstellung gleich beim Start) sehen alle Sieg und Niederlage. Wer **Los!** drückt (oder Enter/Esc), schließt sie für alle; dann startet die Musik der Begegnung von selbst und stoppt, wenn die Begegnung endet. Niederlage und Musik (ein Titel in Schleife oder eine ganze Liste) stellst du in der Werkstatt bei der Begegnung unter **Zielansage und Musik** ein.
3. **Spielerphase:** Jeder wählt seine Einheit (auf der Karte oder über die Namens-Chips oben links auf der Karte). Blau = Bewegung, rot = Angriffsreichweite, grün = Reichweite der Stäbe. Feld anklicken → die Einheit gleitet hin, und das **Befehlsmenü** öffnet sich am Kartenrand: **Angreifen** (rot umrandete Ziele, Gegner anklicken → Vorhersage → **Angreifen**), **Heilen**, **Gegenstand**, **Öffnen**, **Tragen**/**Absetzen**, **Wachrütteln**, **Unterstützen** (Stoßen, Umstellen, Platztausch, Zurückziehen mit einem benachbarten Verbündeten), **Warten**. **Mehr …** führt in die Seitenleiste (Tauschen, Fähigkeiten). Ohne zu ziehen: die gewählte Einheit noch einmal anklicken öffnet das Menü an Ort und Stelle. **Esc** geht einen Schritt zurück. **Zug zurück** (oder Esc im Befehlsmenü) stellt die Einheit wieder aufs alte Feld, solange sie noch nicht gehandelt hat – das können Spieler selbst, ohne die SL.
   - **Status** (im Befehlsmenü, oben im Einheiten-Reiter oder Taste **R**) zeigt das Statusbild der gewählten Einheit in fünf Seiten (Pfeiltasten **←/→** oder **1–5**): **Übersicht** (Statuswerte mit Obergrenzen und Macht, Kampfwerte samt Boni von Gelände und Auren, Ausgerüstet, Inventar, Fähigkeitslevel, Fähigkeiten, Stärkungen und Schwächungen), **Techniken und Magie** (Kampftechniken, Angriffs- und Beistandsmagie mit Nutzungen), **Klassen**, **Steckbrief** und **Wichtiges**. Oben links stehen Bewegungsart, Rüstung und Familie als Symbole. Esc oder R schließt es. Spieler sehen verbündete Einheiten, die SL alle (E-116, E-122).
   - **Erklärungen beim Überfahren:** Gepunktet unterstrichene Werte (Statusbild, Seitenleiste, Bögen) erklären sich beim Überfahren mit der Maus: Grundwerte, Kampfwerte mit Formel, mentale Werte. **Erstarrung** zeigt im Statusbild alle vier Stufen, die erreichten hervorgehoben, und wie man sie loswird.
   - **Heilen** steht im Befehlsmenü, sobald die Einheit einen Heilzauber kann oder einen Stab trägt. Ist niemand Verwundetes in Reichweite, ist es ausgegraut, und darunter steht der Grund (z. B. „Bram 20/68, 5 Felder entfernt“). Heilen wirkt nur auf andere.
   - **Zauber** (E-121) stehen nicht im Inventar, sondern kommen mit dem Waffenrang. Jeder Wirkversuch kostet eine Nutzung („Heilung (5/6 Nutzungen)“); zu Beginn jeder Begegnung sind alle wieder voll.
4. **Karte:** Mausrad oder **+**/**−** zoomt, Ziehen verschiebt (Tablet: zwei Finger), das Rahmensymbol zeigt wieder alles. Das **Auge** zeigt die Bedrohung: wohin die Gegner kommen. Beim Überfahren zeigt ein Kärtchen Gelände, Boni und Einheit.
   - Beim Wechsel von Runde oder Phase fegt ein **Banner** über den Bildschirm; was andere tun (heilen, Truhen öffnen, Verstärkung …), erscheint kurz **oben rechts**. Treffer blitzen auf der Marke mit der Schadenszahl auf.
   - Oben rechts: Musik, ein **Punkt** für die Verbindung (grün = verbunden) und dein **Name** mit **Abmelden** und **Einstellungen**. Dort stellst du Gesamtlautstärke und Einzellautstärke je Klangeffekt sowie das Tempo der Angriffs- und Krit-Animationen für deinen Browser ein.
5. SL: Der SL-Reiter hat diese Unterreiter: **Runde** (Phase beenden, Gegnerzug, Verstärkung, Gewonnen/Verloren/Abbrechen, zurücknehmen), **Erkundung** (siehe 5b), **Eingreifen** (gewählte Einheit), **Begegnung** (wählen und starten), **Szene** und **Spieler** (einladen, Erben zuteilen). **Spielerphase beenden** → Gegnerphase.
   - Unter „Runde“ steht der **Gegnerzug**: für jeden Gegner ein Vorschlag (wohin, wen er angreift, mit Schaden und Trefferchance), passend zu seinem Verhalten aus der Begegnung.
   - **Ausführen** zieht einen Gegner, **Alle ausführen** alle. Du kannst Gegner auch selbst anklicken und wie eigene Einheiten ziehen.
   - Danach **Gegnerphase beenden**. Der Countdown am Boden läuft dabei automatisch; am Todespunkt entscheidest du über die Todesproben.
   - **Verstärkung** ohne Bedingung erscheint von selbst zu Beginn der Gegnerphase ihrer Runde. Wellen mit Bedingung stehen unter „Runde“ mit **Jetzt**.
   - **Auren** (z. B. „Gleichtakt“ der Geschriebenen) zählen automatisch in Vorhersage und Kampf. Phasen-Effekte (z. B. „Erneuerung“) wirken zu Beginn der Phase und stehen im Protokoll.
   - **Ziel:** Über der Karte sehen alle das Ziel der Begegnung mit Fortschritt (z. B. „Alle Gegner besiegen (3/5 besiegt)“ oder „Alle Figuren: Insel 5 erreichen bis zum Ende von Runde 6“). Ist es erfüllt, steht der Sieg von selbst fest (E-138).
   - **Sieg und Niederlage (E-138):** Sieg, sobald eine Siegbedingung erfüllt ist; Niederlage, sobald kein Held mehr steht (alle gefallen, am Boden, zurückgezogen oder erstarrt). Du kannst beides auch selbst ausrufen: **Runde → Gewonnen** bzw. **Verloren**. Dann sehen alle über der Karte die Einblendung **Sieg** bzw. **Niederlage** mit Klang (von selbst erkannt: erst nach der Kampfszene, wenn der Besiegte auf der Karte vergangen ist, E-139); die Musik blendet in diesem Moment aus (E-140) und auf der Karte geht nichts mehr. **Abschließen:** auf die Einblendung klicken oder im SL-Reiter **Abschließen** – erst dann endet die Begegnung. **Zurücknehmen, weiterkämpfen** hebt den Ausgang auf (danach nicht mehr von selbst). **Begegnung abbrechen** beendet sofort, ohne Einblendung und ohne Sieg oder Niederlage.
6. **Alle Aktionen** stehen auch im Einheiten-Reiter (über **Mehr …** oder direkt), unter „Warten“:
   - **Gegenstände:** Heiltrank & Co. **benutzen** (für sich oder einen Nachbarn; wer am Boden liegt, steht damit auf, einmal pro Kampf). Ladungen stehen dahinter.
   - **Interagieren:** Türen und Truhen öffnen, Hebel umlegen (benachbart). Verschlossenes braucht Schlüssel, Dietrich oder „Schlösser öffnen“.
   - **Mit Nachbarn:** **tragen** bzw. **aufnehmen** (retten; der Countdown stoppt, Tragende haben halbe Spd/Dex) und **tauschen** (frei, vor der Aktion: Pfeile geben oder nehmen).
   - **Absetzen** erscheint, solange jemand getragen wird.
   - **Fähigkeiten** stehen im Befehlsmenü und wirken selbst (E-98): **Lied** (ein Nachbar, der schon gehandelt hat, darf noch einmal; „Lied der Ersten“ senkt zusätzlich die Erstarrung) … Was gerade nicht geht, ist grau mit Grund („wieder ab Runde 3“, „verbraucht“).
   - **Zustände** (festgesetzt, handlungsunfähig, beschwert, markiert, gestärkt) stehen als kleine Marken an der Einheit und in der Hinweiskarte; die SL setzt sie unter „Eingreifen“.
   - **Vorhersage:** Kann ein Treffer einen Zustand auslösen (z. B. „Erstarrung +1“), steht die Chance mit in der Vorhersage.
   - **Gambits der Gegner** (Strahl, Predigt …): Die SL wählt im Menü des Gegners Richtung oder Ziel, die Felder leuchten orange, eine Tabelle zeigt je Ziel Treffer, Schaden und Zustand; dann **Ausführen**. Kristallwolken liegen hell auf der Karte.
   - Die **Gegnerphase** schlägt Fähigkeiten und Gambits vor, wenn sie mehr bringen als ein Angriff; Bosse mit zwei Zügen handeln bei „Alle ausführen“ zweimal.
   - SL: im SL-Reiter unter „Eingreifen“ kann jede Einheit einen Gegenstand bekommen (z. B. die Erben im One-Shot).
   - **Omnis (Finale des One-Shots, E-124):** Er verliert nie HP; seine **Kreise** stehen im Statusbild, in der Hinweiskarte und unter „Eingreifen“. Jeder kann ihn von jedem Feld angreifen, er kontert nie. Bis zur Wende sind die Kreise versiegelt: **Siegel lösen**. Spricht ein Erbe einen wahren Satz: Erben wählen, **Kreis brechen**. Unter „Eingreifen“ → **Gambit ankündigen** legt die nächste Seite fest; die Felder leuchten gold für alle. Unter „Runde“ → **Angekündigt** führst du sie in der Gegnerphase aus (oder verwirfst sie). Das Ziel „Insel 5“ zählt erst, wenn alle Kreise gebrochen sind.
7. **Protokoll:** jeder Wurf, Chat (SL auch verdeckt), **Probe würfeln** mit angezeigter Chance. Spieler würfeln Proben nur für ihre eigenen Figuren, die SL für alle.
8. SL-Werkzeuge bei gewählter Einheit (Unterreiter „Eingreifen“): HP und Erstarrung setzen, versetzen, Zug zurückgeben, zu Boden schicken / aufstehen lassen, vom Feld nehmen, Verstärkung aufs Feld. **Letzten Schritt zurücknehmen** macht das letzte Ereignis rückgängig.

Neu laden oder Verbindungsabbruch ist harmlos: Der Stand kommt vollständig vom Server zurück. Auch ein Neustart des Servers verliert nichts.

## 5b. Erkundung: frei ziehen, aufdecken, Kampf auf derselben Karte (E-132)

Für Dungeons, Gebäude und Orte, an denen nicht sofort gekämpft wird. Die Karte muss in der Werkstatt die Art **Erkundungskarte** haben (siehe 9).

1. **Beginnen:** SL-Reiter → **Erkundung** → Karte, Startzone und wer dabei ist → **Erkundung beginnen**. Oben steht der Kartenname mit „Erkundung“.
2. **Ziehen:** Jeder Spieler klickt seine Figur an, dann ein Feld (ohne Züge und ohne Bewegungsgrenze). Eingefärbt wird nichts; nur das Feld unter der Maus zeigt blau „geht“ oder rot gestrichelt „gesperrt“. Nach dem Zug ist die Figur abgewählt; für den nächsten wieder anklicken. Esc oder die gewählte Figur noch einmal anklicken hebt die Auswahl auf (E-134). Wände, Abgründe, geschlossene Türen und Gegner sperren. Steht die Figur neben einer Tür, Truhe oder einem Hebel, erscheint in der Leiste oben **„Tor öffnen“** o. Ä. Gegenstände benutzen und tauschen geht auch; Angreifen nicht.
   - Du ziehst jede Einheit (auch in verdeckte Bereiche) und kannst mit **Bewegung anhalten** alle Spieler stoppen, etwa während du beschreibst.
3. **Aufdecken:** Unter **Bereiche** stehen alle Zonen der Art „Bereich“ mit deinem Hinweis. Haken setzen deckt auf, Haken weg deckt wieder zu. Die Spieler sehen verdeckte Felder dunkel, ohne Türen, Truhen und Einheiten darauf; du siehst sie schraffiert.
4. **Marken:** Vorlage und Stufe wählen, optional einen Namen, **Marke setzen**, dann ein Feld anklicken (bleibt an, bis du abbrichst). **Figur dazunehmen** stellt einen Begleiter oder Nachzügler aufs Feld. **Entfernen** nimmt eine Marke weg.
5. **Kampf hier beginnen:** Gegner wählen, entweder „Nur die Marken auf der Karte“ oder eine Begegnung dieser Karte, deren Gegner dazukommen. Dann wählst du, wer beginnt: die Spieler oder ein **Hinterhalt**. Beim Hinterhalt läuft zuerst die Gegnerphase („Hinterhalt · Gegnerphase“), danach Runde 1. Alle bleiben, wo sie stehen. Bereiche, in denen gekämpft wird, werden aufgedeckt. Ein spontaner Kampf beginnt sofort (ohne Zielansage); mit einer Begegnung kommt ihre Zielansage und danach ihre Musik. Dann läuft der Kampf wie in Abschnitt 5.
6. **Nach dem Kampf** (Einblendung bzw. Runde → **Abschließen**, oder **Kampf abbrechen**) geht die Erkundung auf derselben Karte weiter. Positionen und HP bleiben, Besiegte verschwinden, Erstarrung endet, wer am Boden lag, steht mit 1 HP. Die Musik von vor dem Kampf spielt an derselben Stelle weiter (hatte der Kampf keine eigene Musik, lief sie ohnehin durch).
7. **Lager** (Unterreiter Begegnung) geht auch während der Erkundung und füllt die Figuren auf der Karte. **Erkundung beenden** räumt die Karte; HP und Wunden der Spielerfiguren bleiben bis zum Lager.

## 6. Figuren: erschaffen, freigeben, aufsteigen

Oben **Figuren** (für alle).

**Erben (E-115):** Spieler sehen links unter **Erben** den Erben, den sie spielen. Die SL findet die Erben in **Figuren** in ihrer Kategorie, Abschnitt **Im Spiel**. Der Bogen zeigt Werte, Kampfwerte, Ränge und Inventar (fest aus dem One-Shot) und das Fähigkeiten-Panel: Slots umbelegen wie bei Spielerfiguren (Spieler im Lager, SL immer), die SL verleiht und entzieht.

**Spieler: Figur erschaffen**
1. **Neue Figur …** führt durch sieben Schritte:
   1. Herkunft und Hintergrund
   2. Grundklasse und zwei Talente
   3. 12 Punkte auf die Werte
   4. 350 % Wachstum
   5. 16 Anlagen-Punkte
   6. persönliche Fähigkeit (aus der Liste oder eigene als Text). Jede aus der Liste ist eine **Linie**: mit Stufe 20 und 35 lernt die Figur dazu eine Stufenfähigkeit, die einen der 5 Plätze belegt (die höhere ersetzt die niedrigere). Die Liste zeigt beide gleich mit.
   7. Übersicht

   Rechts zeigt die Vorschau, wohin sich die Figur bis Stufe 45 grob entwickelt. Was noch fehlt, steht in der Übersicht.
2. **Einreichen.** Die Figur wartet dann auf die SL. Gibt die SL sie mit einer Anmerkung zurück, lässt sie sich überarbeiten und neu einreichen.
3. **Porträt:** Ist die Figur freigegeben, oben links auf dem Bogen **Bild wählen** (PNG, JPEG, WebP oder GIF, bis 10 MB). Es erscheint in der Kampfszene und rund in der Marke auf der Karte. Darunter lässt sich der **Krit-Ausschnitt** wählen oder eine eigene **Nahaufnahme** hochladen (siehe Kampfszene). Die SL kann Bilder für alle Figuren und Gegner auch in **Werkstatt → Bilder** setzen.

**SL: prüfen und freigeben**
- Eingereichte Figuren stehen links mit „wartet auf Freigabe“.
- Bei einer eigenen Fähigkeit (Freitext) kannst du eine vorhandene Regel zuordnen, oder sie ohne Regelwirkung lassen und am Tisch handhaben.
- **Freigeben** oder mit Anmerkung **Zurückgeben**.
- Nach der Freigabe sind die Werte fest, und der Spieler steuert die Figur.

**SL: Figuren, NSCs und Gegner nach Kategorien (E-135, E-136)**

Die SL sieht in **Figuren** alles an einem Ort. Links stehen die Einträge nach **Kategorien**; ganz oben die **Spielerfiguren** (prüfen, freigeben, Bogen, siehe oben). Das Suchfeld durchsucht alle Gruppen, der Pfeil klappt eine Gruppe zu.

1. **Kategorien:** **+ Kategorie** unten in der Liste → Name, **Art**, Farbe → **Anlegen**. Die Art entscheidet, was hineinkommt:
   - **Figur:** eine einzelne Gestalt mit fester Stufe und Inventar (Erben, Begleiter, NSCs).
   - **Gegnervorlage:** ein Gegnertyp, der mit der Stufe skaliert und in Begegnungen beliebig oft vorkommt.

   Das Zahnrad an einer Gruppe öffnet sie zum Umbenennen, Umfärben und Verschieben (↑/↓). **Löschen** und die Art ändern geht nur, solange sie leer ist.
2. **Neu:** das **+** an einer Gruppe legt dort einen leeren, gültigen Eintrag an. Name eintragen, anpassen, **Speichern**. **Kopieren** legt eine Kopie des gewählten Eintrags an. Verschieben: im Abschnitt Grunddaten das Feld **Kategorie** ändern (nur Kategorien gleicher Art).
3. Oben wählt man den **Abschnitt**. Figuren: **Grunddaten**, **Klasse & Werte** (Klassenweg – jede Stufe bietet nur an, was auf die vorige folgen kann –, Basis und Wachstum mit dem Wert auf der Stufe, gold = an der Obergrenze, Ränge; gold umrandet = Waffenarten der aktiven Klasse), **Waffen** (Inventar, Waffe zu Kampfbeginn), **Fähigkeiten** (persönlich, ausgerüstete Fähigkeiten, Kampftechniken, Lore), **Steckbrief** und bei Erben **Im Spiel**. Gegnervorlagen: **Grunddaten**, **Werte**, **Klassen & Waffen**, **Fähigkeiten**, **Gespräche** (Kampfgespräche, E-133: **+ Gespräch**, „Mit wem“ = alle oder ein bestimmter Held, je Zeile Sprecher und Text, **+ Zeile** wechselt den Sprecher; „Held“ ist, wer gerade kämpft).
4. Fähigkeiten und Techniken stehen als **Kärtchen** da (× entfernt). Zum Hinzufügen ins Suchfeld darunter tippen (Name oder Wirkung) und einen Treffer anklicken oder Enter drücken; der Zähler zeigt die belegten Plätze.
5. Beim Tippen prüft die Plattform den Entwurf mit denselben Regeln wie beim Speichern. Passt etwas nicht, steht es oben; ein roter Punkt markiert den Abschnitt, ein Klick auf den Eintrag springt hin. Rechts zeigt die **Vorschau** Bild, Klasse, Ränge, Kampfwerte, Waffen und die Fähigkeiten, die im Kampf gelten.
6. **Im Spiel** (nur Erben): der Bogen im laufenden Spiel. Hier belegst du Plätze, verleihst und entziehst Fähigkeiten; das gilt sofort, ohne Speichern.
7. **Speichern** schreibt den Eintrag in die Datenbank (E-141). **Verwerfen** stellt den gespeicherten Stand wieder her. **Löschen** entfernt den Eintrag; der Server lehnt ab, solange eine Begegnung, Verstärkung, ein Siegziel, eine Beschwörung oder eine Spielerzuteilung ihn braucht, und nennt die Stellen.
8. Wer gerade in der laufenden Begegnung steht, lässt sich erst nach ihrem Ende ändern.

**Im Spiel**
- EP, Rang-EP und Klassen-EP kommen nach jedem Schlagabtausch mit Schaden und nach jedem Heilen automatisch (Formeln: [02](specs/02-klassen-und-progression.md) §6–7). Bei 100 EP würfelt der Server den Aufstieg, und **alle sehen die Aufstiegsanzeige**.
- Wer bei einer Begegnung nicht mitkämpft, bekommt beim **Abschließen** (oder Abbrechen) die Hälfte der durchschnittlichen EP.
- **Kapitel und Lager (E-100):** HP und Haltbarkeit bleiben von Begegnung zu Begegnung; Erstarrung endet mit jedem Kampf (E-128). Wer am Kampfende am Boden liegt, steht mit 1 HP auf. **Rückzug** bringt 1 **Wunde** (−20 % max HP); mit 2 Wunden kann die Figur bis zum Lager nicht kämpfen. Der Bogen zeigt den Stand seit dem letzten Lager.
- **Lager aufschlagen** (SL, Reiter SL → Begegnung, wenn keine läuft): alle wieder voll, Wunden und Erstarrung weg – etwa einmal pro Session.
- **Im Lager** (solange keine Begegnung läuft):
  - **Klasse wechseln:** Freigeschaltet ist eine Klasse ab ihrer Stufe und mit dem nötigen Waffenrang. Meisterklassen brauchen zusätzlich die Story-Bedingung der SL. Vorher/Nachher wird angezeigt.
  - **Inventar:** ausrüsten (die erste Waffe ist ausgerüstet), in den Konvoi legen, aus dem Konvoi nehmen. Höchstens 5 Gegenstände pro Figur.
  - **Fähigkeiten und Kampftechniken** (E-111, E-117): Persönliche Fähigkeit, Klassenfähigkeit, Lore und Talismane (z. B. Brams Laterne) gelten immer. Darunter steht alles Gelernte mit Häkchen: **5 Fähigkeiten** und **3 Kampftechniken plus Klassenbonus** (z. B. Bastion 5) lassen sich ausrüsten, dann **Ausrüstung übernehmen**. Gelernt wird von selbst – Waffenrang D bis S bringt Fähigkeiten und Techniken, Klassen-EP die Meisterung. Unter jedem Rang steht, was beim nächsten dazukommt. Neues zeigt die Plattform allen an („Neu gelernt!“) und legt es in freie Slots.
  - Ausgerüstete Techniken erscheinen beim Angreifen in der Auswahl **Kampftechnik** (nur passend zur Waffe; kosten Haltbarkeit). Ihr Bonus gilt nur im ersten Schlag; die Vorhersage zeigt das Nachsetzen getrennt („(+12)“) und die Chance eines Auslösers.
- **SL-Werkzeuge am Bogen:**
  - EP geben (z. B. Meilensteine)
  - Training (Rang-EP, nur im Lager)
  - Gegenstände geben
  - Story-Bedingung für Meisterklassen
  - Fähigkeiten und Kampftechniken **verleihen** (Auswahl unter dem Fähigkeiten-Panel) und **entziehen** (Knopf an jedem Eintrag); Slots auch während einer Begegnung ändern
  - Figur löschen
- **Als Markdown herunterladen** speichert den Bogen, z. B. für den Vault.
- Proben im Protokoll: **Fertigkeit** wählen, eine geübte gibt +10.
- **Probe anfordern** (SL): im Protokoll unter „Probe würfeln“ Figur, Wert, Schwierigkeit wählen → **Beim Spieler anfordern**. Der Spieler sieht unten rechts die Chance und würfelt selbst; offene Anfragen kannst du zurückziehen.
- **Chat:** neben dem Eingabefeld wählen: an alle, nur an die SL (bei der SL: verdeckt) oder an einen Spieler (flüstern). Geflüstertes sehen nur Absender, Empfänger und SL.

**Eigene Fähigkeiten und Kampftechniken (E-114)**
- **Werkstatt → Fähigkeiten**, oben zwischen Fähigkeiten und Kampftechniken wechseln. Links alle, gruppiert nach Herkunft (Eigene, Persönlich, Lore, Meisterung, Waffenrang je Waffenart, Gegner) als Karten mit Rang, Nutzungen und Aktion/Aura; die Chips oben filtern, die Suche geht über Name und Regeltext. Rechts das Formular.
- **Neue Fähigkeit …**: Name, Quelle (Lore/Story, Persönlich, Waffenrang, Meisterung, Gegner), dann **Wirkung hinzufügen** – Kampfbonus mit Bedingung (beim Angreifen, mit Waffe, unter % HP …), Werte, Sonderregel, Auslöser mit Chance, Reichweite, Bewegung, Heilung, Zustandsschutz oder Aktion (die SL handhabt sie). Den Regeltext schlägt die Plattform vor (**übernehmen**). Seltene Effekte lassen sich über **JSON** eintragen.
- **Neue Kunst …**: Waffenart, Rang, optional „nur Klasse X“, Hb, Mt, Treffer, Krit, Reichweite, Zurückstoßen und Schalter. Darunter rechnet ein Beispiel (Söldner gegen Soldat, Stufe 20) normal gegen mit Kunst.
- Eingebautes lässt sich nur ansehen; **Als eigene kopieren** macht eine Vorlage daraus. Gespeichert wird in der Datenbank (IDs `eigen_…`), geprüft wie Karten.
- Wirkung bekommt eine Figur erst, wenn du sie ihr am Bogen **verleihst** (oder bei Waffenrang-Quelle: von selbst beim Rang). Eine eigene **persönliche** Fähigkeit steht bei der Freigabe als Regel für eine „Eigene Fähigkeit“ zur Wahl.

**Szenen und Handouts (E-102)**
- In der **Werkstatt → Szenen**: Titel, Text (Absätze durch Leerzeilen), optional Musik und ein Bild, dazu eine Notiz nur für dich.
- Im Spiel: **SL → Szene**, Szene wählen, Spieler ankreuzen (keiner = alle) → **Zeigen**; mit Musik startet sie gleich mit. **Szene beenden** blendet sie aus. Spieler können sie einklappen.
- Wer die Szene nicht gezeigt bekommt, erhält ihren Text gar nicht.

## 7. Kampfszene

Bei jedem Angriff erscheint für alle eine kurze Kampfszene. Sie öffnet sich aus der Einheit auf der Karte (Zoom mit Speedlines, die Kämpfer stürmen herein); vor kritischen Treffern blendet „Kritisch!“ mit dem Porträt ein, und die Kamera rückt beim Treffer heran: links steht die Seite, deren Phase läuft (in der Spielerphase die Verbündeten, in der Gegnerphase die Gegner), mit Anlauf, Waffeneffekt, Schadenszahlen und HP-Leisten. Kritische Treffer blitzen.

- **Überspringen:** Klick, Leertaste oder Esc.
- **Kampfgespräche (E-133):** Hat die SL für einen Gegner ein Gespräch geschrieben, erscheint es vor dem ersten Kampf eines Helden mit ihm (einmal pro Begegnung, egal wer angreift): Gesicht neben der Sprechblase, Helden links, Gegner rechts. Klick, Enter oder Leertaste: Text ganz zeigen bzw. weiter; Esc überspringt. Jeder liest im eigenen Tempo, danach folgt die Kampfszene. Spricht jemand mehrere Zeilen hintereinander, bleibt die Blase stehen. Das Gesicht ist das Porträt (eigener Ausschnitt, siehe Bilder). Die Karte zeigt den Schaden erst, wenn Gespräch und Kampfszene vorbei sind (E-137).
- **Einstellen** (gilt nur für dich): oben in der Szene oder im Reiter **Protokoll** unter „Kampfszenen“: immer zeigen / nur bei Bossen / nicht zeigen.
- Unter **Name → Einstellungen → Kampfanimationen** kann jeder für sich normale Angriffseffekte je Waffenart wählen (Waffenstandard, Schnitt, Stich, Pfeil, Magie, Impuls oder aus), Krit-Teile ein-/ausschalten und das Tempo einstellen. Diese Anzeigeoptionen gelten nur im eigenen Browser.
- **Krit-Moves** gestaltet die SL dort mit fertigen Stilen: Klingenschwung, Stoß, Schnellserie, Magie-Projektil, Magie-Strahl, Magie-Explosion, Pfeilschuss oder Faustschlag. Jede Waffenart bekommt einen Standard; einzelne Waffen können ihn überschreiben. Ein eingebautes Waffen-Icon ist voreingestellt, optional kann die SL dafür ein eigenes Waffenbild hochladen. Vorschau und Speichern verteilen den Move an alle. Er beginnt während des Ausholens und trifft am Ende der Animation; normale Angriffe bleiben unverändert. Bilder bis 8 MB; JPEG unterstützt keine Transparenz. Für transparente Grafiken ein PNG, WebP oder GIF mit echtem Alphakanal verwenden (ein Schachbrettmuster im Bild wird nicht automatisch entfernt). Presets und Bilder liegen neben der Datenbank in `krit-animationen/`; diesen Ordner beim Sichern mitkopieren.
- **Bilder** (SL), unter **Werkstatt → Bilder**:
  - Je Erbe, Spielerfigur und Gegnervorlage ein Bild hochladen (PNG, JPEG, WebP, GIF, bis 10 MB), z. B. die Ganzkörper-Bilder aus dem Vault (`Art/Erben`, `Art/NPCs`).
  - Ohne Bild erscheint eine farbige Silhouette mit Kürzel.
  - Am schönsten wirken Bilder mit durchsichtigem Hintergrund. Aquarelle auf Weiß werden zu den Rändern hin weich ausgeblendet.
  - **Krit-Nahaufnahme (E-107):** Unter jedem Bild **Ausschnitt …**: einen Kreis oder ein Quadrat auf das Gesicht ziehen (Größe mit Regler oder Mausrad). Auf genau diesen Ausschnitt zoomt die Einblendung „Kritisch!“. Wer ein eigenes Nahaufnahme-Bild hat, lädt es mit **Nahaufnahme hochladen** hoch; dann nutzt die Einblendung dieses Bild (auch mit Ausschnitt). Ohne Ausschnitt nimmt sie den oberen Teil des Bildes.
  - **Gesicht im Kampfgespräch (E-137):** darunter, ebenfalls mit **Ausschnitt …**. Es nimmt immer das Porträt (nicht die Nahaufnahme); ohne Ausschnitt den oberen Teil des Bildes.
  - Die Bilder liegen in `data/images/` (beim Sichern mitkopieren).

### Eigene Klangeffekte

Ausführlich mit Tipps: [Eigene Klangeffekte](eigene-klaenge.md). Der Browser erzeugt Klangeffekte selbst. Die SL kann unter **Name → Einstellungen** einzelne Aufnahmen hochladen, ersetzen, probehören oder zur Synthese zurückkehren; die Auswahl gilt für alle. Formate: OGG, MP3, WAV, M4A, FLAC oder WebM (bis 10 MB). Dateien, die nicht ersetzt wurden, bleiben synthetisch.

| Dateiname | Wann |
|---|---|
| `kampf_start` | Kampfszene beginnt |
| `schlag` | Schwung jeder Waffe ohne eigene Datei |
| `schlag_schwert`, `schlag_lanze`, `schlag_axt`, `schlag_bogen`, `schlag_faust`, `schlag_wunschmagie`, `schlag_willensmagie`, `schlag_stab` | Schwung je Waffenart |
| `treffer`, `krit`, `verfehlt` | Einschlag, kritischer Treffer, daneben |
| `krit_ansage` | Einblendung „Kritisch!“ |
| `krit_aufladen` | Aufladen vor dem Krit |
| `faellt` | eine Einheit fällt |
| `phase_spieler`, `phase_gegner` | Phasenwechsel (mit dem Banner) |
| `menue`, `waehlen`, `zurueck` | Befehlsmenü öffnen, Eintrag wählen, zurück |
| `schritt` | Einheit zieht |
| `heilen` | Heilen, Gegenstand, Wachrütteln |
| `tuer` | Tür, Truhe, Hebel |
| `verstaerkung` | Verstärkung trifft ein |
| `hinweis` | Chat, Probe, Fähigkeit |
| `aufstieg` | Stufenaufstieg |
| `sieg` | Sieg steht fest (E-138) |
| `niederlage` | Niederlage steht fest (E-138) |

Freie Klänge gibt es z. B. auf freesound.org oder opengameart.org (Lizenz beachten, CC0 ist am einfachsten). Die Dateien gehören nicht ins Repo (`data/` ist ausgenommen); beim Sichern den Ordner mitnehmen.

## 8. Musik

Oben in der Kopfzeile sieht jeder den laufenden Titel und hat einen eigenen **Lautstärkeregler** und **Stumm**. Das gilt nur für ihn selbst und wird im Browser gemerkt.

**Ton an:** Browser spielen Ton erst, nachdem man einmal auf die Seite geklickt hat. Erscheint der goldene Knopf **🔊 Ton an**, einmal draufklicken.

**SL: Musik … (rechts in der Kopfzeile)**
1. **Hochladen:** Liste wählen oder eintippen (z. B. Kampf, Boss, Erkundung, Lager), dann Dateien auswählen (mehrere gehen auf einmal).
   - Formate: MP3, OGG/Opus, M4A, WAV, FLAC, je bis 60 MB.
   - Die Dateien liegen in `data/music/` auf deinem PC (nicht im Repo; beim Sichern mitkopieren).
2. **▶** neben einem Titel spielt ihn für alle ab. Wer später dazukommt, hört an derselben Stelle mit.
3. Am Ende eines Titels geht es in derselben Liste weiter:
   - **Liste wiederholen** fängt nach dem letzten Titel wieder vorne an.
   - **Titel wiederholen** spielt denselben Titel noch einmal.
   - **Nicht wiederholen** hört nach dem letzten Titel auf.
   - **Zufall** mischt innerhalb der Liste.
4. **Pause / Abspielen**, **Nächster** und **Stopp** gibt es oben im Fenster, ⏯ und ⏭ auch in der Kopfzeile. Mit dem Positionsregler springt die Musik beim Loslassen an die neue Stelle.
5. Titel umbenennen (Name anklicken und ändern), in eine andere Liste schieben oder löschen (✕, dann „Löschen?“).

Tipp: Für einen Kampf die Liste „Kampf“ anspielen. Beim Wechsel zu einem anderen Titel blendet die Musik weich über.

## 8b. Notizen: der eigene Vault

Jede Person kann einen Ordner auf ihrem Rechner verbinden, z. B. ihren Obsidian-Vault. Die Plattform liest und schreibt die Dateien direkt im Browser; **zum Server geht nichts**. Das geht nur in **Chrome oder Edge auf dem Computer**; andere Browser zeigen einen Hinweis, alles andere geht dort trotzdem.

- **Notizen** (oben, neben Spiel und Figuren) → **Vault verbinden** und den Ordner wählen. Der Ordner gilt für diese Kampagne in diesem Browser. Nach dem Neuladen fragt der Browser einmal, ob die Plattform den Ordner wieder lesen darf (**Wieder verbinden**).
- Links die Liste mit Suche, rechts die Notiz. Links wie `[[Nima]]` und Bilder wie `![[karte.png]]` funktionieren wie in Obsidian; ein Link auf eine Notiz, die es noch nicht gibt, legt sie an. **+** legt eine neue Notiz an.
- **Bearbeiten**, dann **Speichern** (Strg+S). Hat sich die Datei inzwischen außerhalb geändert (z. B. in Obsidian), fragt die Plattform, bevor sie überschreibt. Nach Änderungen in Obsidian holt **Neu einlesen** die Liste neu.
- Im Spiel gibt es den Reiter **Notizen** auch neben der Karte.
- **Notiz verknüpfen** steht bei Begegnungen, Karten, Figuren und Gegnervorlagen in der Werkstatt und auf dem Figurenbogen. Ein Klick öffnet die Notiz später. Die Verknüpfungen merkt sich nur dein Browser.
- **In den Vault** speichert den Figurenbogen nach `Faden/Figuren/` (fragt vor dem Ersetzen) und das Protokoll (Reiter **Protokoll**) nach `Faden/Protokolle/`.
- **Aus dem Vault** steht neben jedem Bild-Upload (Porträts, Szenen, Kartenbild, Vorlagebild): Das Bild kommt aus dem verbundenen Ordner statt aus dem Dateidialog.
- **Vault trennen** (unten in der Liste) lässt den Ordner los; die Dateien bleiben unverändert.

## 9. Werkstatt: Karten und Begegnungen bauen

Oben rechts **Werkstatt** (nur für die SL): Karten, Begegnungen, Szenen, Fähigkeiten, Klassen, Bilder, Klang & Effekte, Austausch, Plugins und Kampagne. Figuren, NSCs und Gegnervorlagen pflegst du in **Figuren** (§6). Was du speicherst, landet in der Datenbank (`data/faden.db`, E-141). Wer gerade spielt, sieht Änderungen sofort. Löschen lässt sich nicht rückgängig machen – wer unsicher ist, exportiert vorher (siehe **Austausch**).

**Karten**
1. **Neue Karte …** → Name, Breite, Höhe (Felder à 3 m), Grundgelände. Die ID wird zum Dateinamen und lässt sich später nicht ändern.
2. **Vorlagebild** (optional): das alte SVG aus dem Vault wählen (`Art/Karten/Kampfkarten/…`). Mit Versatz, Breite und Deckkraft ausrichten. Das Bild bleibt in deinem Browser; gespeichert wird nur die Ausrichtung. Beim nächsten Mal wählst du das Bild einfach noch einmal.
3. **Malen:** Werkzeug in der Leiste links auf der Karte wählen, Gelände in der Palette rechts, dann:

   | Werkzeug | Taste | Wirkung |
   |---|---|---|
   | Pinsel | B | malen, auch durch Ziehen |
   | Rechteck | R | Rechteck aufziehen |
   | Füllen | F | zusammenhängende gleiche Fläche |
   | Pipette | I | Gelände von der Karte aufnehmen |
   | Radierer | E | zurück auf Ebene |

   **Strg+Z** und **Strg+Y** (oder die Pfeile in der Leiste) nehmen zurück und wiederholen. **Zoomen:** Mausrad, **+**/**−**, **0** zeigt alles; **verschieben** mit der mittleren Maustaste (Tablet: zwei Finger; ein Finger malt). Größe, Vorlagebild und Beschreibung sind aufklappbar.
4. **Zonen** (Taste Z): Zone anlegen (Name + Art, z. B. „Start der Gruppe“, „Verstärkung“, „Ziel“), dann Felder anklicken oder überstreichen. Jede Begegnung braucht mindestens eine Startzone; für 4 Erben mindestens 4 Felder.
   - **Erkundungskarte** (unter dem Namen: **Art**): Zeichne jeden Raum, den die Spieler erst sehen sollen, als Zone der Art **Bereich**. Ein Hinweis am Bereich („Wache schläft“) ist nur für dich. Begegnungen auf dieser Karte startest du im Spiel mit „Kampf hier beginnen“ (5b).
5. **Objekte** (Taste O): Tür, Truhe, Hebel, Luke … auf ein Feld setzen; erneuter Klick entfernt. Türen können **geschlossen** sein (sperren das Feld, bis jemand sie öffnet) und **verschlossen**; Truhen bekommen einen **Inhalt**.
6. **Größe ändern:** Reihen und Spalten an jedem Rand anfügen (positiv) oder abschneiden (negativ). Gegner der Begegnungen auf dieser Karte wandern mit; wer danach außerhalb liegt, wird entfernt und gemeldet.
7. **Kartenbild** (aufklappbar): ein gemaltes Bild der Karte (PNG, JPEG, WebP) hochladen. Es liegt im Spiel unter dem Raster, auf die Kartengröße gestreckt (am besten gleiches Seitenverhältnis). Der Regler stellt ein, wie deutlich die Geländefarben darüber bleiben.
8. **Speichern.** Der Server prüft alles (Zeilenlängen, Legende, ob Gegner auf betretbaren Feldern stehen …) und zeigt Fehler als Liste.

**Begegnungen**
1. **Neue Begegnung …** → Name, Karte.
2. **Gegner:** Vorlage, Stufe und Verhalten wählen, dann freie Felder anklicken. Einen Gegner anklicken wählt ihn aus: Dann versetzt ein Klick auf ein freies Feld ihn, **Entf** löscht ihn, **Esc** wählt ab. Eigener Name und Notiz (nur SL) im Seitenfeld. Darunter **Kampfgespräche**: nur für diesen Gegner in dieser Begegnung; ein Gespräch hier ersetzt das der Vorlage mit demselben Helden (bzw. das allgemeine), die übrigen der Vorlage gelten weiter.
3. **Startzonen** ankreuzen, **Verstärkung** als Wellen (Runde, Vorlage, Stufe, Anzahl, Zone).
4. **Ziel (für alle sichtbar):** eine oder mehrere Bedingungen, von denen eine genügt: alle Gegner besiegen, bestimmte Gegner besiegen, eine Zone erreichen (eine oder alle Figuren, optional bis Runde n), Runden überleben. Ohne Bedingung sagst du das Ziel selbst an. Der Siegtext darunter ist nur für dich.
5. **Budget:** Stufen der Helden eintragen (Standard: 4 × 38 für den One-Shot). Angezeigt wird Gegnerkraft ÷ Gruppenkraft gegen das Ziel der Schwierigkeit (leicht 0,8 · mittel 1,2 · schwer 1,6 · Boss 2,0).
6. **Sonderregeln**, Siegtext, dann **Speichern** und **Im Spiel starten**.

Spieler sehen weder Sonderregeln noch Notizen (E-68).

**Austausch** (E-141): Inhalte an andere Runden weitergeben oder von ihnen übernehmen.
1. **Exportieren:** Einträge anhaken (oder **Alles exportieren**). Was sie brauchen – Karte, Gegnervorlagen, Kategorien, eigene Fähigkeiten, eingeschaltete eigene Plugins –, kommt von selbst mit. **Bilder mitnehmen** packt Porträts, Kartenbilder und Szenenbilder dazu. Heraus kommt eine Datei `faden-inhalte-<Datum>.json`.
2. **Importieren:** die Datei wählen. Die Vorschau zeigt jeden Eintrag als **neu**, **schon da (anders)** oder **schon da (gleich)**. Neues ist vorausgewählt; Vorhandenes ersetzt du nur, wenn du es anhakst. Passt etwas nicht zusammen (z. B. eine Begegnung ohne ihre Karte), steht die Liste der Probleme darunter und nichts wird übernommen.
3. **Übernehmen.** Bilder kommen mit ihren Einträgen.

**Klassen:** alle Klassen der Kampagne nach Stufe. Eingebaute lassen sich ändern (Name, Waffen, Bewegung, Werte, Wachstum, Vorgänger …); gespeichert wird die Änderung, **Zurücksetzen** holt das Original zurück. **Neue Klasse** oder **Als neue Klasse kopieren** legt eine eigene an.
- **Klassenfähigkeiten** gelten immer, solange eine Figur in der Klasse ist, ohne Slot; eine Klasse kann mehrere haben. Gegner der Klasse haben sie auch.
- Die **Meisterung** lernt man mit genug Klassen-EP; danach lässt sie sich in jeder Klasse in einen der 5 Slots legen.
- Eine eigene Klasse, in der gerade eine Spielerfigur ist, lässt sich nicht löschen. Eigene und geänderte Klassen gehen beim **Austausch** mit.

**Plugins** bringen Inhalte, Regeln und Oberflächen zu den Grundregeln dazu. Die Grundregeln sind ohne eigene Welt: neutrale Klassen, Waffen, Fähigkeiten, Herkünfte.
- Das eingebaute Plugin **Faden** bringt die Lore-Klassen, Waffen der Erben, Lore-Gegner und ihre Fähigkeiten, Herkünfte aus Elyndra und Durnmark, die Erstarrung, die Kartenzonen Stille, Kristallwolke und Riss und die Namen aus Faden (Wunschmagie, Willensmagie, Wunsch, Erbe).
- Das Häkchen vor einem Plugin schaltet es ein oder aus. Brauchen Inhalte ein Plugin, lässt es sich nicht abschalten; die Liste sagt, was fehlen würde. Importierst du Inhalte, die ein Plugin brauchen, schaltet der Import es mit ein und richtet eigene Plugins aus der Datei ein.
- **Eigene Plugins** schreibst du im Editor: Beschreibung, Inhalte (JSON), Regeln (JavaScript, läuft abgeschirmt auf dem Server) und Oberfläche (HTML, erscheint als Reiter neben der Karte). **Prüfen** testet, ohne zu speichern; Fehler im Skript stehen mit ihrer Zeile da. Aktionen eines Plugins erscheinen im Befehlsmenü der Einheiten. Alles Weitere, mit Beispiel: [plugins.md](plugins.md).

**Kampagne** (Namen):
- **Namen:** vorgefertigte Figuren und Begleiter (Einzahl, Mehrzahl), die acht Waffenarten (darunter die beiden Magiearten) und die vier mentalen Werte. Klassen benennst du im Tab **Klassen**.
- **Erfahrung:** wie viel EP eine Stufe braucht (Grundwert und Zuwachs je Stufe). Ein leeres Feld nimmt den Namen der Plugins. Die Namen gelten überall: auf Bögen, bei Proben, in der Erschaffung und in den SL-Bereichen.
- **Gegnerfamilien:** Jede Gegnervorlage gehört zu einer Familie. Die Grundregeln haben Mensch, Tier, Untot und Einzigartig, Faden bringt seine fünf dazu. Eigene legst du mit **Neue Familie** an; eine Familie, die eine Vorlage nutzt, bleibt.

## 10. Sichern

**Von selbst:** Der Server schreibt einmal am Tag (beim Start und danach, sobald der Tag wechselt) eine Kopie aller Datenbanken nach `data/backups/<Datum>/`: `platform.db` (Konten, Kampagnen) und je Kampagne `<id>.db` (Spielstand und Inhalte). Die letzten 7 Tage bleiben. Die Verwaltung sieht in der Übersicht unter **Verwaltung → Sicherung**, wann zuletzt gesichert wurde. Musik, Bilder und Klänge sind nicht dabei. **Zurückholen:** Server beenden, `platform.db` aus dem Sicherungsordner nach `data/` kopieren und `<id>.db` als `faden.db` in den Ordner der Kampagne (`data/campaigns/<id>/`, bei der „Ersten Kampagne“ `data/` selbst).

Schnell zwischendurch: **SL → Spieler → Sicherung herunterladen** (eine Kopie des Spielstands, auch während des Spiels). Alles liegt in `data/` (`faden.db` plus `faden.db-wal` / `-shm`, solange der Server läuft). Nach der Session den Server mit Strg+C beenden und den Ordner `data/` kopieren – darin liegt alles: Spielstand, Karten, Begegnungen, Szenen, Figuren, Gegner, Kategorien (E-141), dazu Musik, Bilder und eigene Klänge.

**Auf einen anderen PC umziehen:** dort das Repo klonen, `npm install`, dann bei beendetem Server den ganzen Ordner `data/` hinüberkopieren. Der Ordner darf an einem anderen Ort liegen als vorher; die Kampagnen findet der Server darin wieder. Konten und Passwörter stecken in `platform.db` und ziehen mit. Nur Inhalte ohne Spielstand weitergeben: **Werkstatt → Austausch** (§9).

## 11. Wenn etwas hakt

| Problem | Lösung |
|---|---|
| „Fremder Ursprung.“ | `FADEN_ORIGINS` fehlt oder stimmt nicht genau mit der Adresse in der Adresszeile überein (mit `https://`, ohne `/` am Ende). |
| Anmeldung klappt, aber man fliegt sofort wieder raus | Über `http://…` statt `https://…` geöffnet, während `FADEN_SECURE=1` gesetzt ist. |
| Anmeldung schlägt immer fehl, egal welches Passwort | Die Seite ist von einer älteren Version im Browser zwischengespeichert: neu laden (Strg+F5). Passwort vergessen: §1. |
| „Diese Kampagne gibt es nicht, oder du gehörst nicht dazu.“ | Mit dem falschen Konto angemeldet, oder die SL hat deinen Platz gesperrt bzw. einen neuen Link erzeugt. |
| `EADDRINUSE` beim Start | Ein alter Server läuft noch. Terminal schließen oder den `node`-Prozess beenden; anderer Port: `$env:FADEN_PORT = '8081'` (dann auch `tailscale funnel 8081`). |
| Keine Musik zu hören | Einmal auf **🔊 Ton an** klicken; Lautstärke/Stumm in der Kopfzeile prüfen. |
| Leere Seite nach einem Update | Seite neu laden (Strg+F5). |
| Spieler sieht „Warte, bis die Spielleitung …“ | Noch keine Begegnung gestartet, oder dem Spieler ist kein Erbe zugeteilt bzw. seine Figur kämpft nicht mit. |
| „Die Startzone hat nur N Felder …“ | Weniger Teilnehmer ankreuzen oder die Startzone in der Werkstatt vergrößern. |

## Für die Entwicklung

```sh
npm run server     # Server (Port 8080)
npm run web:dev    # Vite mit Hot Reload auf http://localhost:5173, leitet /api (auch die WebSockets) an den Server weiter
npm run check      # Typprüfung + alle Tests
```
