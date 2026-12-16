/** The texts of the in-app help (Markdown, shown by HelpDialog). Plain language, no names from any story. */

export const PLAYER_GUIDE = `
## Wo bin ich?

Oben wechselst du zwischen den Ansichten:

- **Start**: dein Überblick, hier siehst du auch, was als Nächstes ansteht.
- **Spiel**: das Spielfeld. Rechts findest du die Reiter für die gewählte Einheit, das Protokoll und deine Notizen.
- **Figuren**: deine Figur erschaffen und ansehen.
- **Notizen**: deine privaten Notizen zur Kampagne. Sie liegen nur in diesem Browser.

## Deine Figur erschaffen

1. Öffne **Figuren** und wähle „Neue Figur“.
2. Gib einen Namen ein, wähle Grundklasse und Talente und gehe die Schritte durch.
3. Schicke die Figur ab. Die Spielleitung gibt sie frei oder schickt sie mit einem Hinweis zurück. Dann kannst du sie überarbeiten und erneut abschicken.

Erst nach der Freigabe spielt deine Figur mit.

## Im Kampf

- Wähle eine deiner Einheiten auf dem Feld. Die erreichbaren Felder werden markiert.
- Klicke ein Feld an, um dorthin zu ziehen, dann wählst du eine Aktion, zum Beispiel einen Angriff.
- Fahre mit der Maus über eine Einheit, um ihre Werte und Zustände zu sehen.
- Im **Protokoll** steht, was passiert ist.

Spielerphase und Gegnerphase wechseln sich ab. In deiner Phase darfst du jede deiner Einheiten einmal einsetzen.

## Wenn etwas nicht geht

Oben rechts zeigt ein grüner Punkt, dass die Verbindung steht. Bei einem Aussetzer baut sich die Verbindung von selbst wieder auf. Hilft das nicht, lade die Seite neu: Der Spielstand liegt auf dem Server.
`

export const GM_GUIDE = `
## Erste Schritte

Auf der **Start**-Seite steht eine Liste mit den Schritten bis zum ersten Kampf. Der nächste offene Schritt ist hervorgehoben, „Los“ führt dich hin.

1. **Karte zeichnen** (Werkstatt › Karten): Gelände malen, Startfelder für die Gruppe festlegen.
2. **Gegner anlegen** (Figuren): Eine Gegnervorlage legt Werte, Klassen und Fähigkeiten fest.
3. **Begegnung bauen** (Werkstatt › Begegnungen): Karte, Gegner und Startfelder zu einem Kampf verbinden.
4. **Spieler einladen** (Spiel › SL › Spieler): Jeder bekommt einen eigenen Link. Er ist ein Schlüssel, schicke ihn nur an die richtige Person.
5. **Figuren freigeben**: Spieler erschaffen ihre Figur, du gibst sie unter **Figuren** frei. An „Figuren“ und am SL-Reiter zeigt eine Zahl, wie viele noch warten.
6. **Kampf starten**: Wähle im SL-Reiter eine Begegnung.

## Begegnung schnell anlegen

„Neue Begegnung …“ öffnet einen Assistenten in drei Schritten: Karte wählen, Gegner und Anzahl wählen (der Vorschlag richtet sich nach der Schwierigkeit und der Stärke der Gruppe), benennen. Die Gegner stehen danach weit weg vom Startfeld. Alles bleibt im Editor änderbar und wird erst mit „Speichern“ angelegt.

## Die Werkstatt

Links gliedert sich die Werkstatt in vier Gruppen:

- **Welt**: Karten, Begegnungen, Szenen.
- **Regeln**: Klassen, Fähigkeiten, Waffen, Gegenstände. Eingebaute Einträge lassen sich ansehen und als eigene Kopie ändern.
- **Medien**: Bilder, Klänge und Effekte.
- **Kampagne**: Begriffe und Titelbild, Plugins, Austausch (Inhalte als Datei sichern oder weitergeben).

Änderungen gelten erst nach „Speichern“. Mit Strg+Z nimmst du Schritte zurück. Verlässt du eine Seite mit ungespeicherten Änderungen, fragt dich das Programm.

## Während des Spiels

Im Reiter **SL** neben dem Spielfeld liegen die Bereiche Runde, Erkundung, Eingreifen, Begegnung, Szene und Spieler. Dort steuerst du den Ablauf, setzt Zustände, teilst Figuren zu und lädst Spieler ein.

## Sichern

Unter Spiel › SL › Spieler lädst du eine Sicherung des Spielstands herunter. Karten und Begegnungen sicherst du unter Werkstatt › Austausch.
`
