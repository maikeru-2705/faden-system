/** Encounter editor of the workshop (06 M4): map, enemies, reinforcements, start zones, budget. */
import { useEffect, useMemo, useState, type PointerEvent as RPointerEvent } from 'react'
import { budgetOf, DIFFICULTY_TARGET, BEHAVIORS, type Encounter, type Victory } from '@faden/content'
import { abbreviationOf, type GameState } from '@faden/game'
import type { MusicData } from '../../lib/useGame.ts'
import { api, ApiError } from '../../lib/api.ts'
import { content, heroOptions } from '../../lib/content.ts'
import { DialoguesEditor } from './DialoguesEditor.tsx'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from '../game/map/MapGraphics.tsx'
import { ZONE_COLOR } from './MapEditor.tsx'
import { ROLE_NAME } from '../game/UnitDetails.tsx'
import { useHistory } from './useHistory.ts'
import { useMapView } from '../game/map/useMapView.ts'
import { Symbol } from '../../components/Symbol.tsx'
import { widthOf, heightOf, idFromName, onField, type Tile } from './mapTools.ts'
import { inFormField, useKeyLayer } from '../../hooks/useKeyLayer.ts'

type Enemy = Encounter['enemies'][number]
type Reinforcement = Encounter['reinforcement'][number]

const DIFFICULTIES: Array<[Encounter['difficulty'], string]> = [
  ['easy', 'leicht'],
  ['medium', 'mittel'],
  ['hard', 'schwer'],
  ['boss', 'Bosskampf'],
  ['special', 'besonders (kein Budget)'],
]
const BEHAVIOR_NAME: Record<(typeof BEHAVIORS)[number], string> = {
  attack: 'greift an',
  hold: 'hält die Stellung',
  guard_area: 'bewacht einen Bereich',
  ignore: 'greift nicht ein',
}

const enemyName = (g: Pick<Enemy, 'template' | 'name'>) => g.name || content.enemies.get(g.template)?.name || g.template

function emptyEncounter(id: string, name: string, map: string): Encounter {
  const k = content.maps.get(map)
  const start = k?.zones.filter((z) => z.kind === 'start').map((z) => z.id) ?? []
  return {
    id,
    name,
    place: '',
    map: map,
    difficulty: 'medium',
    startZones: start.slice(0, 1),
    enemies: [],
    reinforcement: [],
    victoryCondition: 'Alle Gegner sind besiegt.',
    victory: [{ kind: 'defeat_all' }],
    defeat: [],
    rules: [],
  }
}

export function EncounterEditor({
  startInGame: startInGame,
  images: images,
  music: music,
  state: gameState,
}: {
  contentVersion: number
  startInGame: (id: string) => void
  images: Record<string, number>
  music: MusicData | null
  state: GameState
}) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const current = content
  const ids = useMemo(() => [...current.encounters.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const history = useHistory<Encounter | null>(null)
  const [savedJson, setSavedJson] = useState('')
  const b = history.value
  const changed = !!b && (isNew || JSON.stringify(b) !== savedJson)
  const map = b ? content.maps.get(b.map) : undefined

  const [selected, setSelected] = useState<number | null>(null)
  const [template, setTemplate] = useState(() => [...content.enemies.keys()][0] ?? '')
  const [level, setLevel] = useState(10)
  const [behavior, setBehavior] = useState<Enemy['behavior']>('attack')
  const [heroText, setHeroText] = useState('38, 38, 38, 38')
  const [message, setMessage] = useState<{ text: string; problems?: string[]; good?: boolean } | null>(null)
  const [hover, setHover] = useState<Tile | null>(null)

  useEffect(() => {
    if (isNew) return
    if (history.value?.id === id) return
    const x = id ? content.encounters.get(id) : undefined
    if (!x) return history.reset(null)
    const copy = structuredClone(x) as Encounter
    history.reset(copy)
    setSavedJson(JSON.stringify(copy))
    setSelected(null)
    setMessage(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew])

  useKeyLayer(
    (ev) => {
      if (inFormField(ev)) return false
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        if (ev.shiftKey) history.repeat()
        else history.undo()
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        history.repeat()
      } else if (ev.key === 'Delete' && selected !== null) {
        history.set((x) => (x ? { ...x, enemies: x.enemies.filter((_, i) => i !== selected) } : x))
        setSelected(null)
      } else if (ev.key === 'Escape') setSelected(null)
      else return false
      return true
    },
    { level: 'screen' },
  )

  const change = (f: (b: Encounter) => Encounter, step = true) => {
    const fn = (x: Encounter | null) => (x ? f(x) : x)
    if (step) history.set(fn)
    else history.replace(fn)
  }

  const heroLevels = heroText
    .split(/[ ,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
  const budget = b ? budgetOf(content, b, heroLevels) : null
  const target = b && b.difficulty !== 'special' ? DIFFICULTY_TARGET[b.difficulty] : null

  const view = useMapView(map ? widthOf(map) * Z : Z, map ? heightOf(map) * Z : Z, {
    dragWith: 'middle',
    oneFingerDrag: false,
    minWidth: 6 * Z,
  })
  const click = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerDown(ev)
    if (view.pointerCount() > 1) return
    if (!b || !map || ev.button !== 0) return
    const svg = ev.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = ev.clientX
    pt.y = ev.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    const f: Tile = [Math.floor(p.x / Z), Math.floor(p.y / Z)]
    if (!onField(map, f)) return
    const here = b.enemies.findIndex((g) => g.tile[0] === f[0] && g.tile[1] === f[1])
    if (here >= 0) {
      // Clicking an enemy selects it (click again to deselect)
      setSelected(here === selected ? null : here)
      return
    }
    if (selected !== null) {
      change((x) => ({ ...x, enemies: x.enemies.map((g, i) => (i === selected ? { ...g, tile: f } : g)) }))
      return
    }
    change((x) => ({ ...x, enemies: [...x.enemies, { template: template, level: level, tile: f, behavior: behavior }] }))
  }

  const save = async () => {
    if (!b) return
    try {
      await api.saveContent([{ kind: 'encounters', id: b.id, data: b }])
      setIsNew(false)
      setId(b.id)
      setSavedJson(JSON.stringify(b))
      history.reset(b)
      setMessage({ text: `Gespeichert: Begegnung „${b.id}“.`, good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const discard = () => {
    if (isNew || !id) {
      setIsNew(false)
      setId(ids[0] ?? null)
      history.reset(null)
    } else {
      const x = content.encounters.get(id)
      if (x) history.reset(structuredClone(x) as Encounter)
    }
    setSelected(null)
    setMessage(null)
  }

  const gw = selected !== null ? b?.enemies[selected] : undefined

  return (
    <main className="stage">
      <div className="map-frame">
        {b && map && (
          <div className="workshop-tools" role="toolbar" aria-label="Werkzeuge">
            <button className="symbol" onClick={history.undo} disabled={!history.canUndo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Symbol name="undo" />
            </button>
            <button className="symbol" onClick={history.repeat} disabled={!history.canRedo} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Symbol name="redo" />
            </button>
            <span className="tool-divider" />
            <button className="symbol" onClick={view.zoomIn} title="Hineinzoomen (Mausrad)" aria-label="Hineinzoomen">
              <Symbol name="plus" />
            </button>
            <button className="symbol" onClick={view.zoomOut} title="Herauszoomen (Mausrad)" aria-label="Herauszoomen">
              <Symbol name="minus" />
            </button>
            <button
              className="symbol"
              onClick={view.fit}
              disabled={!view.zoomed}
              title="Ganze Karte; mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Symbol name="fit" />
            </button>
          </div>
        )}
        {b && map ? (
          <svg
            ref={view.svgRef}
            className="map workshop-surface"
            viewBox={view.viewBox}
            onPointerDown={click}
            onPointerUp={view.handler.onPointerUp}
            onPointerCancel={view.handler.onPointerCancel}
            onAuxClick={(e) => e.preventDefault()}
            onPointerMove={(ev) => {
              view.handler.onPointerMove(ev)
              const svg = ev.currentTarget
              const pt = svg.createSVGPoint()
              pt.x = ev.clientX
              pt.y = ev.clientY
              const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
              const f: Tile = [Math.floor(p.x / Z), Math.floor(p.y / Z)]
              setHover(onField(map, f) ? f : null)
            }}
            onPointerLeave={() => setHover(null)}
            role="application"
            aria-label={`Begegnung ${b.name} auf ${map.name} bearbeiten`}
          >
            <PatternDefs />
            <TerrainTiles map={map} image={mapImageUrl(map, images)} />
            <Grid width={widthOf(map)} height={heightOf(map)} />
            <g pointerEvents="none">
              {map.zones
                .filter((z) => z.kind === 'start' || z.kind === 'reinforcement' || z.kind === 'target')
                .map((z) => (
                  <g key={z.id} className={`zone ${b.startZones.includes(z.id) ? 'active' : ''}`} style={{ color: ZONE_COLOR[z.kind] }}>
                    {z.tiles.map(([x, y]) => (
                      <rect key={`${x},${y}`} x={x * Z + 3} y={y * Z + 3} width={Z - 6} height={Z - 6} className="zone-tile" />
                    ))}
                    {z.tiles[0] && (
                      <text x={z.tiles[0][0] * Z + 4} y={z.tiles[0][1] * Z + 13} className="zone-text">
                        {z.name.length > 15 ? `${z.name.slice(0, 14)}…` : z.name}
                      </text>
                    )}
                  </g>
                ))}
              {b.reinforcement.flatMap((v, i) =>
                v.tiles.map(([x, y]) => (
                  <g key={`v${i}-${x},${y}`}>
                    <circle cx={x * Z + Z / 2} cy={y * Z + Z / 2} r={13} className="reinforcements-marker" />
                    <text x={x * Z + Z / 2} y={y * Z + Z / 2 + 1} className="reinforcements-text">
                      R{v.round}
                    </text>
                  </g>
                )),
              )}
            </g>
            {b.enemies.map((g, i) => (
              <g key={i} className={`marker enemy ${i === selected ? 'selected' : ''}`} pointerEvents="none">
                <circle cx={g.tile[0] * Z + Z / 2} cy={g.tile[1] * Z + Z / 2} r={15} className="marker-ring" />
                <text x={g.tile[0] * Z + Z / 2} y={g.tile[1] * Z + Z / 2 + 1} className="marker-text">
                  {abbreviationOf(g.template)}
                </text>
                <text x={g.tile[0] * Z + Z - 3} y={g.tile[1] * Z + Z - 3} className="level-text">
                  {g.level}
                </text>
              </g>
            ))}
            {hover && <rect x={hover[0] * Z} y={hover[1] * Z} width={Z} height={Z} className="workshop-pointer" pointerEvents="none" />}
          </svg>
        ) : (
          <div className="map-empty">
            <p>{b ? `Die Karte „${b.map}“ gibt es nicht.` : 'Keine Begegnung gewählt. Rechts eine wählen oder eine neue anlegen.'}</p>
          </div>
        )}
      </div>

      <aside className="side workshop-side">
        <section className="panel">
          <label>
            Begegnung
            <select value={isNew ? '' : (id ?? '')} disabled={changed} onChange={(e) => setId(e.target.value)}>
              {isNew && <option value="">(neu, ungespeichert)</option>}
              {ids.map((x) => (
                <option key={x} value={x}>
                  {content.encounters.get(x)?.name ?? x}
                </option>
              ))}
            </select>
          </label>
          {changed ? (
            <p className="hint">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>
          ) : (
            <NewEncounter
              ids={ids}
              onCreate={(x) => {
                setIsNew(true)
                history.reset(x)
                setSelected(null)
                setMessage(null)
              }}
            />
          )}
        </section>

        {b && (
          <>
            <section className="panel">
              <div className="button-row">
                <button className="primary" onClick={save} disabled={!changed}>
                  Speichern
                </button>
                <button onClick={discard} disabled={!changed}>
                  Verwerfen
                </button>
                {changed && <span className="badge gold">ungespeichert</span>}
                <button onClick={() => startInGame(b.id)} disabled={changed || isNew} title={changed ? 'Erst speichern' : undefined}>
                  Im Spiel starten
                </button>
              </div>
              {message && (
                <div className={message.good ? 'hint' : 'warn'} role="status">
                  {message.text}
                  {message.problems && message.problems.length > 0 && (
                    <ul className="rules">
                      {message.problems.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <p className="hint">
                ID <code>{b.id}</code>
                {hover && map && ` · Feld [${hover[0]}, ${hover[1]}]`}
              </p>
              <div className="raster-2">
                <label>
                  Name
                  <input value={b.name} onChange={(e) => change((x) => ({ ...x, name: e.target.value }), false)} />
                </label>
                <label>
                  Ort im Abenteuer
                  <input value={b.place} placeholder="z. B. Arc 1, Session 3" onChange={(e) => change((x) => ({ ...x, place: e.target.value }), false)} />
                </label>
                <label>
                  Karte
                  <select
                    value={b.map}
                    onChange={(e) => {
                      const k = e.target.value
                      const start =
                        content.maps
                          .get(k)
                          ?.zones.filter((z) => z.kind === 'start')
                          .map((z) => z.id) ?? []
                      change((x) => ({ ...x, map: k, startZones: start.slice(0, 1), enemies: [], reinforcement: [], victory: [{ kind: 'defeat_all' }] }))
                      setSelected(null)
                    }}
                  >
                    {[...content.maps.values()].map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Schwierigkeit
                  <select value={b.difficulty} onChange={(e) => change((x) => ({ ...x, difficulty: e.target.value as Encounter['difficulty'] }))}>
                    {DIFFICULTIES.map(([s, n]) => (
                      <option key={s} value={s}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {budget && (
                <div className="budget">
                  <label>
                    Stufen der Helden
                    <input value={heroText} onChange={(e) => setHeroText(e.target.value)} />
                  </label>
                  <p>
                    Gegnerkraft {Math.round(budget.enemyPower)} ÷ Gruppenkraft {Math.round(budget.groupPower)} ={' '}
                    <strong className={target && Math.abs(budget.ratio - target) > 0.25 ? 'warn' : ''}>
                      {Number.isFinite(budget.ratio) ? budget.ratio.toFixed(2) : '–'}
                    </strong>
                    {target && ` (Ziel ${DIFFICULTIES.find(([s]) => s === b.difficulty)?.[1] ?? b.difficulty}: ≈ ${target.toFixed(1)})`}
                  </p>
                </div>
              )}
            </section>

            <section className="panel">
              <h2>Gegner</h2>
              {gw ? (
                <div className="actions">
                  <p className="hint">Ausgewählt. Freies Feld anklicken = versetzen, Entf = löschen, Esc = abwählen.</p>
                  <EnemyFields
                    state={gameState}
                    g={gw}
                    set={(newEnemy) => change((x) => ({ ...x, enemies: x.enemies.map((g, i) => (i === selected ? newEnemy : g)) }), false)}
                  />
                  <div className="button-row">
                    <button
                      onClick={() => {
                        change((x) => ({ ...x, enemies: x.enemies.filter((_, i) => i !== selected) }))
                        setSelected(null)
                      }}
                    >
                      Löschen
                    </button>
                    <button className="quiet" onClick={() => setSelected(null)}>
                      Fertig
                    </button>
                  </div>
                </div>
              ) : (
                <div className="actions">
                  <p className="hint">Freies Feld anklicken setzt einen Gegner. Gegner anklicken wählt ihn aus.</p>
                  <div className="raster-2">
                    <label>
                      Vorlage
                      <select value={template} onChange={(e) => setTemplate(e.target.value)}>
                        {[...content.enemies.values()].map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({ROLE_NAME[g.role] ?? g.role})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Stufe
                      <input type="number" min={1} max={60} value={level} onChange={(e) => setLevel(Math.max(1, Number(e.target.value) || 1))} />
                    </label>
                    <label>
                      Verhalten
                      <select value={behavior} onChange={(e) => setBehavior(e.target.value as Enemy['behavior'])}>
                        {BEHAVIORS.map((v) => (
                          <option key={v} value={v}>
                            {BEHAVIOR_NAME[v]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              )}
              {b.enemies.length > 0 && (
                <ul className="list small">
                  {b.enemies.map((g, i) => (
                    <li key={i}>
                      <button className={`zones-button ${i === selected ? 'selected' : ''}`} onClick={() => setSelected(i === selected ? null : i)}>
                        {enemyName(g)} · Stufe {g.level} · [{g.tile[0]}, {g.tile[1]}]{g.behavior !== 'attack' ? ` · ${BEHAVIOR_NAME[g.behavior]}` : ''}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel">
              <h2>Startzonen der Helden</h2>
              {map && map.zones.length > 0 ? (
                <div className="actions">
                  {map.zones
                    .filter((z) => z.kind === 'start' || b.startZones.includes(z.id))
                    .map((z) => (
                      <label key={z.id} className="check">
                        <input
                          type="checkbox"
                          checked={b.startZones.includes(z.id)}
                          onChange={(e) =>
                            change((x) => ({ ...x, startZones: e.target.checked ? [...x.startZones, z.id] : x.startZones.filter((s) => s !== z.id) }))
                          }
                        />
                        {z.name}
                      </label>
                    ))}
                  {b.startZones.some((id) => (map.zones.find((z) => z.id === id)?.tiles.length ?? 0) < 4) && (
                    <p className="warn">Eine Startzone hat weniger als 4 Felder – nicht alle Erben finden dort Platz.</p>
                  )}
                  {!map.zones.some((z) => z.kind === 'start') && (
                    <p className="warn">Die Karte hat keine Startzone. Im Karten-Editor eine Zone der Art „Start der Helden“ anlegen.</p>
                  )}
                </div>
              ) : (
                <p className="warn">Die Karte hat keine Zonen. Im Karten-Editor eine Startzone anlegen.</p>
              )}
            </section>

            <ReinforcementList b={b} change={change} />
            <VictoryEditor b={b} change={change} />

            <section className="panel">
              <h2>Zielansage und Musik</h2>
              <p className="hint small">
                Nach der Aufstellung sehen alle eine Ansage mit Sieg (aus den Bedingungen oben) und Niederlage. Wer sie schließt, startet die Musik.
              </p>
              <label>
                Niederlage (eine pro Zeile; leer = „Alle eure Figuren fallen.“)
                <textarea
                  rows={2}
                  value={b.defeat.join('\n')}
                  onChange={(e) => change((x) => ({ ...x, defeat: e.target.value.split('\n') }), false)}
                  onBlur={() => change((x) => ({ ...x, defeat: x.defeat.map((r) => r.trim()).filter(Boolean) }), false)}
                />
              </label>
              <label>
                Musik
                <select
                  value={b.music?.title ? `t:${b.music.title}` : b.music?.list ? `l:${b.music.list}` : ''}
                  onChange={(e) => {
                    const v = e.target.value
                    change((x) => {
                      const { music: _gone, ...rest } = x
                      return v.startsWith('t:')
                        ? { ...rest, music: { title: v.slice(2) } }
                        : v.startsWith('l:')
                          ? { ...rest, music: { list: v.slice(2) } }
                          : rest
                    }, false)
                  }}
                >
                  <option value="">keine (Musik bleibt, wie sie ist)</option>
                  <optgroup label="Ganze Liste">
                    {[...new Set((music?.title ?? []).map((t) => t.list))].map((l) => (
                      <option key={l} value={`l:${l}`}>
                        {l} ({(music?.title ?? []).filter((t) => t.list === l).length} Titel)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Ein Titel (in Schleife)">
                    {(music?.title ?? []).map((t) => (
                      <option key={t.id} value={`t:${t.id}`}>
                        {t.name} · {t.list}
                      </option>
                    ))}
                  </optgroup>
                  {b.music?.title && !(music?.title ?? []).some((t) => t.id === b.music!.title) && (
                    <option value={`t:${b.music.title}`}>(Titel gelöscht)</option>
                  )}
                </select>
              </label>
            </section>

            <section className="panel">
              <label>
                Siegbedingung als Text (nur SL, darf Spoiler enthalten)
                <input value={b.victoryCondition} onChange={(e) => change((x) => ({ ...x, victoryCondition: e.target.value }), false)} />
              </label>
              <label>
                Sonderregeln (eine pro Zeile, nur die SL sieht sie)
                <textarea
                  rows={4}
                  value={b.rules.join('\n')}
                  onChange={(e) => change((x) => ({ ...x, rules: e.target.value.split('\n') }), false)}
                  onBlur={() => change((x) => ({ ...x, rules: x.rules.map((r) => r.trim()).filter(Boolean) }), false)}
                />
              </label>
              {!isNew && (
                <EncounterDelete
                  id={b.id}
                  onDeleted={() => {
                    setId(ids.find((x) => x !== b.id) ?? null)
                    history.reset(null)
                  }}
                  setMessage={setMessage}
                />
              )}
            </section>
          </>
        )}
      </aside>
    </main>
  )
}

function EnemyFields({ g, set: set, state: gameState }: { g: Enemy; set: (g: Enemy) => void; state: GameState }) {
  const template = content.enemies.get(g.template)
  const ownName = g.name ?? template?.name ?? g.template
  return (
    <>
      <div className="raster-2">
        <label>
          Vorlage
          <select value={g.template} onChange={(e) => set({ ...g, template: e.target.value })}>
            {[...content.enemies.values()].map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({ROLE_NAME[x.role] ?? x.role})
              </option>
            ))}
          </select>
        </label>
        <label>
          Stufe
          <input type="number" min={1} max={60} value={g.level} onChange={(e) => set({ ...g, level: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <label>
          Eigener Name
          <input value={g.name ?? ''} placeholder="leer = Name der Vorlage" onChange={(e) => set({ ...g, name: e.target.value || undefined })} />
        </label>
        <label>
          Verhalten
          <select value={g.behavior} onChange={(e) => set({ ...g, behavior: e.target.value as Enemy['behavior'] })}>
            {BEHAVIORS.map((v) => (
              <option key={v} value={v}>
                {BEHAVIOR_NAME[v]}
              </option>
            ))}
          </select>
        </label>
        <label className="full">
          Notiz (nur SL)
          <input value={g.note ?? ''} onChange={(e) => set({ ...g, note: e.target.value || undefined })} />
        </label>
      </div>
      <details className="fold" open={(g.dialogues?.length ?? 0) > 0 || undefined}>
        <summary>
          Kampfgespräche ({g.dialogues?.length ?? 0} eigene, {template?.dialogues.length ?? 0} aus der Vorlage)
        </summary>
        <DialoguesEditor
          value={g.dialogues ?? []}
          set={(gs) => set({ ...g, dialogues: gs.length ? gs : undefined })}
          characters={heroOptions(gameState)}
          enemyName={ownName}
          hint={`Nur in dieser Begegnung. Ersetzt das Gespräch der Vorlage mit demselben Helden (bzw. das allgemeine); die übrigen der Vorlage gelten weiter.${template?.dialogues.length ? ` Vorlage: ${template.dialogues.map((x) => (x.withValue ? (content.characters.get(x.withValue)?.name ?? x.withValue) : 'allgemein')).join(', ')}.` : ''}`}
        />
      </details>
    </>
  )
}

function ReinforcementList({ b, change: change }: { b: Encounter; change: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const map = content.maps.get(b.map)
  const zones = map?.zones ?? []
  const set = (i: number, v: Reinforcement, step = false) => change((x) => ({ ...x, reinforcement: x.reinforcement.map((y, j) => (j === i ? v : y)) }), step)
  return (
    <details className="panel fold" open={b.reinforcement.length > 0 || undefined}>
      <summary>Verstärkung ({b.reinforcement.length})</summary>
      {b.reinforcement.map((v, i) => (
        <div key={i} className="reinforcements-line-row">
          <div className="raster-2">
            <label>
              Runde
              <input type="number" min={1} value={v.round} onChange={(e) => set(i, { ...v, round: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Anzahl
              <input type="number" min={1} value={v.count} onChange={(e) => set(i, { ...v, count: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Vorlage
              <select value={v.template} onChange={(e) => set(i, { ...v, template: e.target.value })}>
                {[...content.enemies.values()].map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={60} value={v.level} onChange={(e) => set(i, { ...v, level: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Zone
              <select value={v.zone ?? ''} onChange={(e) => set(i, { ...v, zone: e.target.value || undefined }, true)}>
                <option value="">(keine)</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bedingung (nur SL)
              <input value={v.condition ?? ''} onChange={(e) => set(i, { ...v, condition: e.target.value || undefined })} />
            </label>
          </div>
          <button className="quiet" onClick={() => change((x) => ({ ...x, reinforcement: x.reinforcement.filter((_, j) => j !== i) }))}>
            Welle entfernen
          </button>
        </div>
      ))}
      <button
        onClick={() =>
          change((x) => ({
            ...x,
            reinforcement: [
              ...x.reinforcement,
              {
                round: 2,
                template: x.enemies[0]?.template ?? [...content.enemies.keys()][0]!,
                level: x.enemies[0]?.level ?? 10,
                count: 1,
                tiles: [],
                zone: zones.find((z) => z.kind === 'reinforcement')?.id,
              },
            ],
          }))
        }
      >
        Welle hinzufügen
      </button>
      {b.reinforcement.some((v) => !v.zone && v.tiles.length === 0) && <p className="warn">Jede Welle braucht eine Zone (oder Felder).</p>}
    </details>
  )
}

function NewEncounter({ ids, onCreate: onCreate }: { ids: string[]; onCreate: (b: Encounter) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [map, setMap] = useState(() => [...content.maps.keys()][0] ?? '')
  if (!open) return <button onClick={() => setOpen(true)}>Neue Begegnung …</button>
  const id = idFromName(name || 'neue begegnung', ids)
  return (
    <form
      className="actions"
      onSubmit={(e) => {
        e.preventDefault()
        onCreate(emptyEncounter(id, name.trim() || 'Neue Begegnung', map))
        setOpen(false)
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <p className="hint">
        ID: <code>{id}</code>
      </p>
      <label>
        Karte
        <select value={map} onChange={(e) => setMap(e.target.value)}>
          {[...content.maps.values()].map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <div className="button-row">
        <button className="primary" type="submit" disabled={!map}>
          Anlegen
        </button>
        <button type="button" className="quiet" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}

function EncounterDelete({
  id,
  onDeleted: onDeleted,
  setMessage: setMessage,
}: {
  id: string
  onDeleted: () => void
  setMessage: (m: { text: string }) => void
}) {
  const [secure, setSecure] = useState(false)
  if (!secure)
    return (
      <button className="quiet" onClick={() => setSecure(true)}>
        Begegnung löschen …
      </button>
    )
  return (
    <div className="button-row">
      <span className="warn">Begegnung „{id}“ löschen? (Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren.)</span>
      <button
        onClick={async () => {
          try {
            await api.deleteEncounter(id)
            onDeleted()
          } catch (err) {
            setMessage({ text: (err as Error).message })
          }
          setSecure(false)
        }}
      >
        Ja, löschen
      </button>
      <button className="quiet" onClick={() => setSecure(false)}>
        Abbrechen
      </button>
    </div>
  )
}

const VICTORY_KINDS: Array<[Victory['kind'], string]> = [
  ['defeat_all', 'Alle Gegner besiegen'],
  ['defeat_target', 'Bestimmte Gegner besiegen'],
  ['reach_tile', 'Zone erreichen'],
  ['survive', 'Runden überleben'],
]

/** Goal of the encounter (E-84): visible to everyone, checked automatically; one fulfilled condition is enough. */
function VictoryEditor({ b, change: change }: { b: Encounter; change: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const map = content.maps.get(b.map)
  const templates = [...new Set([...b.enemies, ...b.reinforcement].map((g) => g.template))]
  const isNew = (kind: Victory['kind']): Victory =>
    kind === 'defeat_target'
      ? { kind: kind, template: templates[0] ?? '' }
      : kind === 'reach_tile'
        ? { kind: kind, zone: map?.zones.find((z) => z.kind === 'target')?.id ?? map?.zones[0]?.id ?? '', who: 'one' }
        : kind === 'survive'
          ? { kind: kind, rounds: 5 }
          : { kind: 'defeat_all' }
  const set = (i: number, s: Victory) => change((x) => ({ ...x, victory: x.victory.map((y, j) => (j === i ? s : y)) }))
  return (
    <section className="panel">
      <h2>Ziel (für alle sichtbar)</h2>
      <p className="hint">
        Die Spieler sehen das Ziel mit Fortschritt über der Karte. Eine erfüllte Bedingung genügt; ohne Bedingung sagst du das Ziel selbst an.
      </p>
      {b.victory.map((s, i) => (
        <div key={i} className="reinforcements-line-row">
          {i > 0 && <span className="hint">oder</span>}
          <div className="raster-2">
            <label>
              Bedingung
              <select value={s.kind} onChange={(e) => set(i, isNew(e.target.value as Victory['kind']))}>
                {VICTORY_KINDS.map(([a, n]) => (
                  <option key={a} value={a}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {s.kind === 'defeat_target' && (
              <label>
                Gegnervorlage
                <select value={s.template} onChange={(e) => set(i, { ...s, template: e.target.value })}>
                  {templates.map((v) => (
                    <option key={v} value={v}>
                      {content.enemies.get(v)?.name ?? v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {s.kind === 'reach_tile' && (
              <>
                <label>
                  Zone
                  <select value={s.zone} onChange={(e) => set(i, { ...s, zone: e.target.value })}>
                    {(map?.zones ?? []).map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Wer
                  <select value={s.who} onChange={(e) => set(i, { ...s, who: e.target.value as 'one' | 'all' })}>
                    <option value="one">eine Figur</option>
                    <option value="all">alle Figuren</option>
                  </select>
                </label>
                <label>
                  Bis Runde (leer = ohne Frist)
                  <input
                    type="number"
                    min={1}
                    value={s.untilRound ?? ''}
                    onChange={(e) => {
                      const { untilRound: _old, ...rest } = s
                      set(i, e.target.value ? { ...rest, untilRound: Math.max(1, Number(e.target.value)) } : rest)
                    }}
                  />
                </label>
              </>
            )}
            {s.kind === 'survive' && (
              <label>
                Bis zum Ende von Runde
                <input type="number" min={1} value={s.rounds} onChange={(e) => set(i, { ...s, rounds: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
            )}
          </div>
          <button className="quiet" onClick={() => change((x) => ({ ...x, victory: x.victory.filter((_, j) => j !== i) }))}>
            Bedingung entfernen
          </button>
        </div>
      ))}
      <button onClick={() => change((x) => ({ ...x, victory: [...x.victory, isNew('defeat_all')] }))}>Bedingung hinzufügen</button>
    </section>
  )
}
