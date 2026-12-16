/** GM tools during exploration: start, lock and end it, reveal areas, markers, combat here, links and giving items. */
import { type GameState, type Command, SPONTANEOUS, exploredFree } from '@faden/game'
import { Select } from '../../../components/Select.tsx'
import { useState, useEffect } from 'react'
import { contentFor, content } from '../../../lib/content.ts'
import { Help } from '../../../components/Help.tsx'

/** Exploration (E-132): start, reveal areas, stop movement, markers, start combat here, end. */
export function ExplorationControls({
  state: gameState,
  execute,
  participants,
  setParticipants,
  placing,
  setPlacing,
}: {
  state: GameState
  execute: (b: Command) => Promise<void> | void
  participants: string[]
  setParticipants: (t: string[]) => void
  placing: ((x: number, y: number) => void) | null
  setPlacing: (f: ((x: number, y: number) => void) | null) => void
}) {
  const c = contentFor(gameState)
  const maps = [...content.maps.values()].filter((k) => k.kind === 'exploration')
  const [mapId, setMapId] = useState(maps[0]?.id ?? '')
  const selectedMap = content.maps.get(mapId)
  const starts = selectedMap?.zones.filter((z) => z.kind === 'start') ?? []
  const [startZone, setStartZone] = useState('')
  const zone = starts.find((z) => z.id === startZone) ?? starts[0]
  const [template, setTemplate] = useState([...content.enemies.keys()][0] ?? '')
  const [level, setLevel] = useState(5)
  const [markerName, setMarkerName] = useState('')
  const [combat, setCombat] = useState<string>(SPONTANEOUS)
  const [characterToAdd, setCharacterToAdd] = useState('')
  const [whoStarts, setWhoStarts] = useState<'player' | 'enemy'>('player')
  // End placing when leaving the tab
  useEffect(() => () => setPlacing(null), [setPlacing])

  if (!gameState.exploration) {
    return (
      <section className="panel">
        <h2>Erkundung beginnen</h2>
        {maps.length === 0 ? (
          <p className="hint">Noch keine Erkundungskarte. In der Werkstatt bei einer Karte „Art: Erkundung“ wählen und Bereiche zeichnen.</p>
        ) : (
          <>
            <label>
              Karte
              <Select id="gm-exploration-map" value={mapId} onChange={(e) => setMapId(e.target.value)}>
                {maps.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </Select>
            </label>
            {starts.length > 1 && (
              <label>
                Startzone
                <Select value={zone?.id ?? ''} onChange={(e) => setStartZone(e.target.value)}>
                  {starts.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {!zone && <p className="warn">Die Karte braucht eine Startzone.</p>}
            <fieldset className="participants">
              <legend>
                Dabei ({participants.length}/{zone?.tiles.length ?? 0} Startfelder)
              </legend>
              {[...c.characters.values()].map((f) => (
                <label key={f.id} className="check">
                  <input
                    type="checkbox"
                    checked={participants.includes(f.id)}
                    onChange={(e) => setParticipants(e.target.checked ? [...participants, f.id] : participants.filter((x) => x !== f.id))}
                  />
                  {f.name.split(' ')[0]}
                  {gameState.characters[f.id] ? ' (Spielerfigur)' : f.companion ? ` (${content.terms.companion.one})` : ''}
                </label>
              ))}
            </fieldset>
            <div className="button-row">
              <button
                className="primary"
                disabled={!!gameState.encounter || !zone}
                onClick={() => execute({ type: 'start_exploration', map: mapId, ...(zone ? { startZone: zone.id } : {}), participants })}
              >
                Erkundung beginnen
              </button>
            </div>
            {gameState.encounter && <p className="hint">Erst die laufende Begegnung beenden.</p>}
          </>
        )}
      </section>
    )
  }

  const map = content.maps.get(gameState.exploration.map)
  const areas = map?.zones.filter((z) => z.kind === 'area') ?? []
  const free = exploredFree(gameState)
  const encountersHere = [...content.encounters.values()].filter((b) => b.map === gameState.exploration!.map)
  const markers = Object.values(gameState.units).filter((e) => e.active && (e.side === 'enemy' || !e.playerId))
  const missing = [...c.characters.values()].filter((f) => !gameState.units[`figur:${f.id}`])
  const add = missing.find((f) => f.id === characterToAdd) ?? missing[0]
  return (
    <>
      <section className="panel">
        <h2>Erkundung: {map?.name ?? gameState.exploration.map}</h2>
        {!free && <p className="hint">Es wird gekämpft. Nach dem Kampf („Runde“ → Abschließen bzw. Abbrechen) geht die Erkundung hier weiter.</p>}
        <label className="check" title="Spieler können ihre Figuren nicht mehr ziehen; du schon">
          <input type="checkbox" checked={gameState.exploration.locked} onChange={(e) => execute({ type: 'lock_exploration', on: e.target.checked })} />{' '}
          Bewegung anhalten
        </label>
        <h3>Bereiche</h3>
        {areas.length === 0 ? (
          <p className="hint">Die Karte hat keine verdeckten Bereiche – alles ist sichtbar.</p>
        ) : (
          <ul className="list small">
            {areas.map((z) => (
              <li key={z.id}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={gameState.exploration!.revealed.includes(z.id)}
                    onChange={(e) => execute({ type: 'reveal_area', area: z.id, revealed: e.target.checked })}
                  />
                  {z.name} <span className="muted">({z.tiles.length} Felder)</span>
                </label>
                {z.hint && <div className="hint">{z.hint}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {free && (
        <section className="panel">
          <h2>
            Marken und Figuren <Help>Gegner spontan aus einer Vorlage setzen. Verdeckte Felder sehen die Spieler nicht – auch keine Marken darauf.</Help>
          </h2>
          <div className="raster-2">
            <label>
              Vorlage
              <Select value={template} onChange={(e) => setTemplate(e.target.value)}>
                {[...content.enemies.values()].map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={50} value={level} onChange={(e) => setLevel(Number(e.target.value) || 1)} />
            </label>
          </div>
          <label>
            Name (optional)
            <input value={markerName} maxLength={40} onChange={(e) => setMarkerName(e.target.value)} />
          </label>
          <div className="button-row">
            <button
              className={placing ? 'active' : ''}
              aria-pressed={!!placing}
              onClick={() =>
                setPlacing(
                  placing
                    ? null
                    : (x: number, y: number) =>
                        void execute({
                          type: 'place_marker',
                          template,
                          level,
                          x,
                          y,
                          ...(markerName.trim() ? { name: markerName.trim() } : {}),
                        }),
                )
              }
            >
              {placing ? 'Feld auf der Karte anklicken … (abbrechen)' : 'Marke setzen'}
            </button>
          </div>
          {add && (
            <div className="line-row">
              <label className="grow">
                Figur dazunehmen ({content.terms.companion.many}, Nachzügler)
                <Select value={add.id} onChange={(e) => setCharacterToAdd(e.target.value)}>
                  {missing.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              </label>
              <button
                disabled={!!placing}
                onClick={() =>
                  setPlacing((x: number, y: number) => {
                    void execute({ type: 'place_marker', character: add.id, x, y })
                    setPlacing(null)
                  })
                }
              >
                Aufs Feld …
              </button>
            </div>
          )}
          {markers.length > 0 && (
            <ul className="list small">
              {markers.map((e) => (
                <li key={e.id} className="line-row">
                  <span className="grow">
                    {e.name}{' '}
                    <span className="muted">
                      [{e.x}, {e.y}]
                    </span>
                  </span>
                  <button className="quiet" onClick={() => execute({ type: 'remove_marker', id: e.id })}>
                    Entfernen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {free && (
        <section className="panel">
          <h2>
            Kampf hier beginnen{' '}
            <Help>Alle bleiben, wo sie stehen. Eine vorbereitete Begegnung dieser Karte bringt ihre Gegner mit; die Marken kämpfen immer mit.</Help>
          </h2>
          <label>
            Gegner
            <Select value={combat} onChange={(e) => setCombat(e.target.value)}>
              <option value={SPONTANEOUS}>Nur die Marken auf der Karte</option>
              {encountersHere.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </label>
          <fieldset className="participants">
            <legend>Wer beginnt?</legend>
            <label className="check">
              <input type="radio" name="who-starts" checked={whoStarts === 'player'} onChange={() => setWhoStarts('player')} /> Die Spieler (Spielerphase)
            </label>
            <label className="check">
              <input type="radio" name="who-starts" checked={whoStarts === 'enemy'} onChange={() => setWhoStarts('enemy')} /> Hinterhalt: die Gegner
            </label>
          </fieldset>
          <div className="button-row">
            <button
              className="primary"
              onClick={() => execute({ type: 'combat_here', ...(combat !== SPONTANEOUS ? { encounter: combat } : {}), starts: whoStarts })}
            >
              Kampf beginnen
            </button>
          </div>
        </section>
      )}
      {free && (
        <section className="panel">
          <div className="button-row">
            <button onClick={() => execute({ type: 'end_exploration' })}>Erkundung beenden</button>
          </div>
          <p className="hint">HP und Wunden der Spielerfiguren bleiben im Kapitel bis zum Lager.</p>
        </section>
      )}
    </>
  )
}
export function LinkBox({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="link-boxed">
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Einladungslink" />
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          } catch {
            /* Tile can be marked */
          }
        }}
      >
        {copied ? 'Kopiert' : 'Kopieren'}
      </button>
    </div>
  )
}
/** GM: give an item to a unit in the encounter (e.g. the heir in the one-shot). */
export function GiveItem({ id, execute }: { id: string; execute: (b: Command) => void }) {
  const [g, setG] = useState('heiltrank')
  return (
    <form
      className="line-row"
      onSubmit={(e) => {
        e.preventDefault()
        execute({ type: 'unit_item', id, item: g })
      }}
    >
      <Select value={g} onChange={(e) => setG(e.target.value)} aria-label="Gegenstand geben">
        {[...content.items.values()].map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </Select>
      <button type="submit">Geben</button>
    </form>
  )
}
