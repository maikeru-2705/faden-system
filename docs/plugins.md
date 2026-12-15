# Plugins

Ein Plugin erweitert die Grundregeln einer Kampagne. Es kann drei Dinge mitbringen, jedes davon ist freiwillig:

- **Inhalte:** Klassen, Waffen, Gegenstände, Gelände, Fähigkeiten, Kampfkünste, Fertigkeiten, Herkünfte, Hintergründe, **Zähler** und Namen – als Daten, wie sie auch die Werkstatt kennt.
- **Regeln:** ein JavaScript, das auf dem Server zu festen Zeitpunkten im Spiel läuft und eigene Aktionen anbietet.
- **Oberfläche:** eine HTML-Seite mit Skript, die als Reiter neben der Karte erscheint.

Plugins verwaltet die SL unter **Werkstatt → Plugins**. Wirksam ist ein Plugin erst, wenn es dort eingeschaltet ist.

## Eingebaute und eigene Plugins

- **Eingebaute** Plugins kommen mit der Plattform, zurzeit **Faden** (Lore-Klassen, Erstarrung, Kristallwolke, die Namen aus Faden). Man kann sie lesen und mit **Als eigenes kopieren** als eigenes weiterführen. Vor dem Einschalten der Kopie das Original ausschalten, sonst gibt es jeden Eintrag zweimal.
- **Eigene** Plugins gehören zur Kampagne. Ihre ID beginnt mit `eigen_`. Sie lassen sich als Datei speichern und in einer anderen Kampagne einlesen. Ein Export unter **Austausch** nimmt die eingeschalteten eigenen Plugins mit; der Import richtet sie ein und schaltet sie ein.

Inhalte, die ein Plugin brauchen, lassen es nicht abschalten; die Werkstatt sagt dann, was fehlen würde.

## Der Editor

| Reiter | Inhalt |
|---|---|
| Beschreibung | Name, Version, Beschreibung, wo die Oberfläche erscheint; **Als Datei speichern**, **Löschen** |
| Inhalte | JSON mit `content`, optional `patches`, `remove`, `terms` |
| Regeln | JavaScript (läuft auf dem Server) |
| Oberfläche | HTML mit `<script>` (läuft im Browser) |

**Prüfen** testet alles, ohne zu speichern: Passen die Inhalte zu denen der Kampagne, und lädt das Regel-Skript? Ein Fehler im Skript steht mit seiner Zeile da und ist im Editor markiert. **Speichern** lehnt Inhalte ab, die nicht passen; ein Skript, das nicht lädt, wird trotzdem gespeichert (mit Warnung), damit die Arbeit weitergehen kann. Solange es nicht lädt, läuft es im Spiel nicht.

## Inhalte

```json
{
  "content": {
    "counters": [ … ],
    "abilities": [ … ]
  },
  "patches": { "classes": [{ "id": "kaempfer", "name": "Krieger" }] },
  "remove": { "origins": ["stadt"] },
  "terms": { "heir": { "one": "Held", "many": "Helden" } }
}
```

- `content`: neue Einträge je Art (`classes`, `weapons`, `items`, `terrain`, `abilities`, `combatArts`, `skills`, `origins`, `backgrounds`, `counters`). Die Felder sind dieselben wie in der Werkstatt.
- `patches`: ändert Einträge der Grundregeln; die angegebenen Felder ersetzen die alten.
- `remove`: nimmt Einträge der Grundregeln weg.
- `terms`: Namen (wie unter **Werkstatt → Kampagne**).

### Zähler

Ein Zähler ist ein Wert pro Einheit mit Stufen, z. B. Erstarrung in Faden. Das Spiel zeigt ihn im Einheitenfeld, als Punkte auf der Karte und im Eingreifen-Menü der SL.

```json
{
  "id": "morale",
  "name": "Moral",
  "description": "Sinkt im Kampf; bei 3 flieht die Einheit.",
  "max": 3,
  "rouse": 1,
  "takesDowned": false,
  "levels": [
    { "at": 1, "hit": -5, "short": "Treffer −5" },
    { "at": 2, "noCounter": true, "tag": "erschüttert", "short": "kein Gegenangriff" },
    { "at": 3, "out": true, "short": "flieht" }
  ]
}
```

| Feld | Bedeutung |
|---|---|
| `max` | Höchstwert (1–20) |
| `rouse` | Um so viel senkt **Wachrütteln** den Zähler (0 = gar nicht) |
| `takesDowned` | Wer am Boden liegt, bekommt den Zähler auf den Höchstwert statt eines Rückzugs (One-Shot-Regel) |
| `levels[].at` | Ab diesem Wert gilt die Stufe |
| `hit` | Trefferchance ± |
| `moveHalved` / `noMove` | Bewegung halbiert / keine |
| `noCounter` | kein Gegenangriff |
| `tag` | Tag der Einheit (für Fähigkeiten, die auf Tags achten) |
| `out` | Die Einheit fällt aus (zählt als besiegt) |
| `short` / `text` | Kurz- und Langtext für Anzeigen |

## Regeln (Skript auf dem Server)

Das Skript läuft einmal beim Laden und meldet dabei an, wann es gefragt werden will (`faden.on`) und welche Aktionen es anbietet (`faden.action`).

```js
faden.on('encounterStart', (ctx) =>
  ctx.units.filter((u) => u.side === 'enemy').map((u) => faden.setCounter(u, 'morale', 0)),
)

faden.action({
  id: 'rally',
  name: 'Sammeln',
  description: 'Senkt die Moral eines Verbündeten um 1.',
  targets: 'ally',
  range: [1, 2],
  side: 'player',
  available: (ctx) => ctx.target.counters.morale > 0 || 'Die Moral ist ungebrochen.',
  run: (ctx) => [faden.setCounter(ctx.target, 'morale', ctx.target.counters.morale - 1), faden.message(ctx.self.name + ' sammelt ' + ctx.target.name + '.')],
})
```

### Zeitpunkte

| `faden.on(…)` | Wann | `ctx.self` / `ctx.target` |
|---|---|---|
| `encounterStart` | Eine Begegnung beginnt | – |
| `phaseStart` | Eine Phase beginnt | – |
| `afterAttack` | Nach einem Angriff | Angreifer / Verteidiger |
| `afterAction` | Eine Einheit hat gehandelt | die Einheit |
| `unitDowned` | Eine Einheit fällt oder geht zu Boden | die Einheit |

Ein Handler gibt eine Wirkung, eine Liste von Wirkungen oder nichts zurück. Was ein Plugin bewirkt, löst keine neuen Zeitpunkte aus.

### `ctx`

Eine eingefrorene Kopie des Felds; Änderungen daran wirken nicht.

- `round`, `phase` (`'player'` / `'enemy'`), `hook`
- `units`: alle Einheiten mit `id`, `name`, `side`, `x`, `y`, `hp`, `maxHp`, `active`, `downed`, `hasActed`, `counters`, `statuses`, `source` (Gegnervorlage oder Figuren-ID)
- `self`, `target`: die Einheiten des Zeitpunkts bzw. der Aktion
- `unit(id)`: eine Einheit nach ID
- `roll(n = 100)`: Wurf 1…n; `Math.random()` geht ebenfalls. Beides kommt vom Würfel des Spiels, darum ergibt derselbe Befehl dieselben Würfe.
- `distance(a, b)`: Felder zwischen zwei Einheiten

### Wirkungen

| Aufruf | Wirkung |
|---|---|
| `faden.damage(einheit, n)` | n Schaden (0–999); bei 0 HP fällt ein Gegner, eine Figur geht zu Boden |
| `faden.heal(einheit, n)` | n Heilung (nicht für Einheiten am Boden) |
| `faden.setCounter(einheit, zähler, wert)` | setzt einen Zähler (0 bis Höchstwert) |
| `faden.addStatus(einheit, zustand)` / `faden.removeStatus(…)` | `rooted`, `incapacitated`, `burdened`, `marked`, `empowered`; hält bis zum Ende der nächsten eigenen Phase |
| `faden.move(einheit, x, y)` | auf ein freies Feld der Karte setzen |
| `faden.message(text)` | Text im Protokoll |

Statt einer Einheit geht auch ihre ID. Der Server prüft jede Wirkung (gibt es die Einheit, den Zähler, ist das Feld frei …). Ist eine davon ungültig, gilt keine; im Protokoll steht der Grund, nur für die SL.

### Aktionen

`faden.action({ id, name, description, targets, range, side, available, run })`

- `targets`: `'self'` (ohne Ziel), `'ally'`, `'enemy'` oder `'unit'` (beliebige Einheit)
- `range`: `[min, max]` Felder zum Ziel
- `side`: nur für `'player'` oder `'enemy'`; ohne Angabe für alle
- `available(ctx)`: `true` (oder nichts) = geht; `false` oder ein Text = geht nicht, der Text ist der Grund
- `run(ctx)`: gibt die Wirkungen zurück

Aktionen erscheinen im Befehlsmenü der Einheit. Wer sie nutzt, hat gehandelt; es gelten dieselben Regeln wie für andere Aktionen (nur eigene Einheiten, nur in der eigenen Phase, einmal pro Phase).

### Grenzen

- Kein `require`/`import`, kein Netz, keine Dateien, keine Uhr (`Date` fehlt).
- 32 MB Speicher je Plugin, 50 ms je Aufruf, 250 ms zum Laden, höchstens 50 Wirkungen je Antwort, höchstens 200 000 Zeichen Skript.
- Ein Fehler oder eine Zeitüberschreitung in einem Zeitpunkt hält das Spiel nicht auf: Der Befehl gilt, die SL sieht den Fehler im Protokoll. Eine Aktion mit Fehler gilt nicht; ihr Text erscheint oben im Spiel.
- Globale Variablen des Skripts halten, bis das Skript neu geladen wird (Speichern, Ein-/Ausschalten, Serverstart, Zeitüberschreitung). Was dauerhaft sein soll, gehört in einen Zähler.

## Oberfläche (im Browser)

Die Oberfläche ist HTML mit `<script>`. Sie erscheint als Reiter neben der Karte, je nach Einstellung für alle oder nur für die SL.

```html
<ul id="moral"></ul>
<script>
  faden.onUpdate((state, viewer) => {
    const list = document.getElementById('moral')
    list.innerHTML = ''
    for (const u of Object.values(state.units).filter((u) => u.active)) {
      const li = document.createElement('li')
      li.textContent = u.name + ': ' + ((u.counters || {}).morale || 0)
      list.appendChild(li)
    }
  })
</script>
```

- `faden.state`: der Spielstand, wie ihn die Person vor dem Bildschirm sieht (Spieler bekommen keine Geheimnisse der SL).
- `faden.viewer`: `{ role: 'gm' | 'player', id, name }`
- `faden.slot`: `'game'` oder `'gm'`
- `faden.onUpdate(fn)`: ruft `fn(state, viewer)` sofort und bei jeder Änderung auf.
- `faden.action(einheit, aktion, ziel?)`: nutzt eine Aktion **dieses** Plugins als die Person vor dem Bildschirm; liefert `null` oder den Fehlertext.
- Farben der Seite als CSS-Variablen: `--faden-text`, `--faden-background`, `--faden-accent`, `--faden-font`.
- Die Höhe passt sich dem Inhalt an.

Die Oberfläche läuft in einem abgeschirmten Rahmen: Sie kann keine Cookies oder Speicher lesen, nicht auf die Seite zugreifen, nichts nachladen und keine Verbindung aufbauen (Bilder nur als `data:`). **Trotzdem:** Sie sieht, was die Person sieht. Installiere nur Plugins, deren Code du kennst oder deren Quelle du traust.

## Beispiel: Moral

Ein vollständiges Plugin zum Ausprobieren. Als Datei speichern (`eigen_moral.json`) und unter **Werkstatt → Plugins → Einlesen …** laden:

```json
{
  "id": "eigen_moral",
  "name": "Moral",
  "version": "1.0",
  "description": "Gegner verlieren Moral, wenn ihre Verbündeten fallen; bei 3 fliehen sie. Helden können sich sammeln.",
  "content": {
    "counters": [
      {
        "id": "morale",
        "name": "Moral",
        "max": 3,
        "levels": [
          { "at": 1, "hit": -5, "short": "Treffer −5" },
          { "at": 2, "noCounter": true, "short": "kein Gegenangriff" },
          { "at": 3, "out": true, "short": "flieht" }
        ]
      }
    ]
  },
  "rules": "faden.on('unitDowned', (ctx) => ctx.units.filter((u) => u.active && u.side === ctx.self.side && u.id !== ctx.self.id).map((u) => faden.setCounter(u, 'morale', (u.counters.morale || 0) + 1)))\nfaden.action({ id: 'rally', name: 'Sammeln', description: 'Senkt die eigene Moral um 1.', side: 'player', available: (ctx) => (ctx.self.counters.morale || 0) > 0 || 'Die Moral ist ungebrochen.', run: (ctx) => [faden.setCounter(ctx.self, 'morale', ctx.self.counters.morale - 1), faden.message(ctx.self.name + ' sammelt sich.')] })\n",
  "ui": "<ul id='m'></ul><script>faden.onUpdate((s) => { const m = document.getElementById('m'); m.innerHTML = ''; for (const u of Object.values(s.units).filter((u) => u.active)) { const li = document.createElement('li'); li.textContent = u.name + ': ' + ((u.counters || {}).morale || 0); m.appendChild(li) } })</script>",
  "slots": ["game"]
}
```

## Für die Entwicklung

- Plugin-Modell und Prüfung: `packages/content/src/plugins/` (`PluginSchema`, `withPlugins`)
- Engine: `packages/game/src/plugins.ts` (Zeitpunkte, Prüfung der Wirkungen, Ereignis `plugin/effects`, Befehl `plugin_action`)
- Sandbox: `apps/server/src/services/pluginRunner.ts` und `pluginWorker.mjs` (QuickJS in einem Worker-Thread)
- Oberfläche: `apps/web/public/plugin-frame.html`, `apps/web/src/features/game/PluginFrame.tsx`; die CSP des Rahmens steht in `apps/server/src/auth.ts`
- Werkstatt: `apps/web/src/features/workshop/plugins/`
