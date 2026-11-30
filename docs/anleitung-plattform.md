# Plattform einrichten und spielen

> **Stand:** 2026-11-30 · Meilenstein 1 (gemeinsam kämpfen, remote) · Entscheidungen E-61 bis E-65 in [00](specs/00-vision-und-entscheidungen.md)

Die Plattform läuft auf dem PC der Spielleitung. Die Spieler öffnen im Browser einen persönlichen Link – sie brauchen nichts zu installieren und kein Konto.

## 1. Einmalig einrichten (SL)

Voraussetzung: **Node.js 22.13 oder neuer** (die Datenbank ist das eingebaute `node:sqlite`).

```sh
cd "C:\Repos\VS Code\faden-system"
npm install
npm run sl-passwort -- "ein langes Passwort"   # mindestens 10 Zeichen, in Anführungszeichen
```

Das Passwort steht danach nur als scrypt-Hash in `daten/faden.db`. Ändern: denselben Befehl noch einmal.

## 2. Lokal ausprobieren

```sh
npm start          # baut die Web-App und startet den Server auf http://127.0.0.1:8080
```

Im Browser öffnen, mit dem SL-Passwort anmelden. Einen Spieler zum Testen einladen und den Link in einem **privaten Fenster** öffnen – im selben Fenster würde die Spieler-Anmeldung die SL-Anmeldung ersetzen (ein Browser, ein Cookie).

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
   $env:FADEN_URSPRUNG = 'https://mein-pc.tailabc123.ts.net'
   npm start
   ```
   - `FADEN_SECURE=1` – Cookies nur über HTTPS.
   - `FADEN_URSPRUNG` – die öffentliche Adresse; der Server weist Anfragen von allen anderen Seiten ab.
4. Selbst unter der `ts.net`-Adresse anmelden (nicht über `127.0.0.1`, sonst gelten die Cookies für die falsche Adresse).

Der Server lauscht weiterhin nur auf `127.0.0.1`; von außen kommt man ausschließlich über Funnel an ihn heran.

## 4. Spieler einladen

Reiter **SL** → Name eintragen → **Link erstellen** → **Kopieren** → den Link **einzeln und privat** an die Person schicken (Direktnachricht, nicht in den Gruppenchat).

- Der Link ist der Schlüssel: Wer ihn öffnet, ist als diese Person angemeldet. Nach dem Öffnen verschwindet er aus der Adresszeile.
- Verloren oder versehentlich geteilt → **Neuer Link**: der alte wird sofort ungültig, offene Sitzungen enden.
- **Sperren** wirft die Person hinaus, bis sie einen neuen Link bekommt.
- Der grüne Punkt zeigt, wer gerade verbunden ist.

## 5. Eine Begegnung spielen

1. **Erben zuteilen:** jedem Erben einen Spieler zuordnen (oder bei der Spielleitung lassen).
2. **Begegnung** und **Startzone** wählen → **Starten**. Die Sonderregeln der Begegnung stehen aufklappbar darunter.
3. **Spielerphase:** Jeder wählt seinen Erben (Karte oder Namens-Chip oben). Blau = Bewegung, rot = Angriffsreichweite. Feld anklicken → bewegen. Gegner anklicken → Vorhersage → **Angreifen**. Alternativ heilen, wachrütteln oder **Warten**.
4. **Bedrohung** (oben) zeigt, wohin die Gegner kommen.
5. SL: **Spielerphase beenden** → Gegnerphase. Die SL zieht die Gegner mit denselben Werkzeugen und beendet die Phase. Countdown am Boden läuft dabei automatisch; am Todespunkt entscheidet die SL über die Todesproben.
6. **Protokoll:** jeder Wurf, Chat (SL auch verdeckt), **Probe würfeln** mit angezeigter Chance.
7. SL-Werkzeuge bei gewählter Einheit: HP und Erstarrung setzen, versetzen, Zug zurückgeben, zu Boden schicken / aufstehen lassen, vom Feld nehmen, Verstärkung aufs Feld. **Letzten Schritt zurücknehmen** macht das letzte Ereignis rückgängig.

Neu laden oder Verbindungsabbruch ist harmlos: Der Stand kommt vollständig vom Server zurück. Auch ein Neustart des Servers verliert nichts.

## 6. Sichern

Alles liegt in `daten/` (`faden.db` plus `faden.db-wal` / `-shm`, solange der Server läuft). Nach der Session den Server mit Strg+C beenden und den Ordner `daten/` kopieren.

## 7. Wenn etwas hakt

| Problem | Lösung |
|---|---|
| „Fremder Ursprung.“ | `FADEN_URSPRUNG` fehlt oder stimmt nicht genau mit der Adresse in der Adresszeile überein (mit `https://`, ohne `/` am Ende). |
| Anmeldung klappt, aber man fliegt sofort wieder raus | Über `http://…` statt `https://…` geöffnet, während `FADEN_SECURE=1` gesetzt ist. |
| `EADDRINUSE` beim Start | Ein alter Server läuft noch. Terminal schließen oder den `node`-Prozess beenden; anderer Port: `$env:FADEN_PORT = '8081'` (dann auch `tailscale funnel 8081`). |
| Leere Seite nach einem Update | Seite neu laden (Strg+F5). |
| Spieler sieht „Warte, bis die Spielleitung …“ | Noch keine Begegnung gestartet, oder dem Spieler ist kein Erbe zugeteilt. |

## Für die Entwicklung

```sh
npm run server     # Server (Port 8080)
npm run web:dev    # Vite mit Hot Reload auf http://localhost:5173, leitet /api und /ws an den Server weiter
npm run check      # Typprüfung + alle Tests
```
