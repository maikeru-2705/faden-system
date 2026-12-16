/** Encounter editor of the workshop (06 M4): map, enemies, reinforcements, start zones, budget. */
import { NoteLinkButton } from '../../vault/VaultPicker.tsx'
import { useImages } from '../../../lib/gameContext.tsx'
import { useEffect, useMemo, useState, type PointerEvent as RPointerEvent } from 'react'
import { type Encounter } from '@faden/content'
import { type GameState } from '@faden/game'
import type { MusicData } from '../../../lib/useGame.ts'
import { api } from '../../../lib/api.ts'
import { content, useContentVersion } from '../../../lib/content.ts'
import { useDirty } from '../../../lib/dirty.ts'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from '../../game/map/MapGraphics.tsx'
import { historyKey, useHistory } from '../useHistory.ts'
import { useMapView } from '../../game/map/useMapView.ts'
import { EditorWithList } from '../EntryList.tsx'
import { SaveBar, HistoryButtons, ZoomButtons } from '../EditorToolbar.tsx'
import { errorNotice, NoticeView, type Notice } from '../Notice.tsx'
import { widthOf, heightOf, onField, type Tile } from '../maps/mapTools.ts'
import { tileAt } from '../maps/pointer.ts'
import { inFormField, useKeyLayer } from '../../../hooks/useKeyLayer.ts'
import { VictoryEditor } from './VictoryEditor.tsx'
import { RewardEditor } from './RewardEditor.tsx'
import { EncounterDelete } from './EncounterForms.tsx'
import { QuickEncounter } from './QuickEncounter.tsx'
import { ReinforcementList } from './EnemyFields.tsx'
import { EncounterLayers } from './EncounterLayers.tsx'
import { EncounterBasics } from './EncounterBasics.tsx'
import { EnemyPanel, type Placement } from './EnemyPanel.tsx'
import { StartZones, BriefingAndMusic, GmNotes } from './EncounterSections.tsx'

export function EncounterEditor({ startInGame, music, state: gameState }: { startInGame: (id: string) => void; music: MusicData | null; state: GameState }) {
  useContentVersion()
  const images = useImages()
  // The content object is replaced as a whole when new content arrives (useContentVersion re-renders us)
  const current = content
  const ids = useMemo(() => [...current.encounters.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const [wizard, setWizard] = useState(false)
  const history = useHistory<Encounter | null>(null)
  const [savedJson, setSavedJson] = useState('')
  const b = history.value
  const changed = !!b && (isNew || JSON.stringify(b) !== savedJson)
  useDirty(changed)
  const map = b ? content.maps.get(b.map) : undefined

  const [selected, setSelected] = useState<number | null>(null)
  const [placement, setPlacement] = useState<Placement>(() => ({ template: [...content.enemies.keys()][0] ?? '', level: 10, behavior: 'attack' }))
  const [message, setMessage] = useState<Notice>(null)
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
      if (historyKey(ev, history)) return true
      if (ev.key === 'Delete' && selected !== null) {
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

  const view = useMapView(map ? widthOf(map) * Z : Z, map ? heightOf(map) * Z : Z, {
    dragWith: 'middle',
    oneFingerDrag: false,
    minWidth: 6 * Z,
  })
  const click = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerDown(ev)
    if (view.pointerCount() > 1) return
    if (!b || !map || ev.button !== 0) return
    const f = tileAt(ev)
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
    change((x) => ({ ...x, enemies: [...x.enemies, { ...placement, tile: f }] }))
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
      setMessage(errorNotice(err))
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

  return (
    <EditorWithList
      name="encounters"
      label="Begegnungen"
      entries={ids.map((x) => {
        const e = content.encounters.get(x)
        return { id: x, title: e?.name ?? x, ...(e?.place ? { hint: e.place } : {}) }
      })}
      selected={id}
      isNew={isNew}
      locked={changed}
      select={setId}
      empty="Noch keine Begegnung."
      create={<button onClick={() => setWizard(true)}>Neue Begegnung …</button>}
    >
      {wizard ? (
        <QuickEncounter
          ids={ids}
          heroLevels={Object.values(gameState.characters)
            .filter((x) => x.status === 'released')
            .map((x) => x.level)}
          cancel={() => setWizard(false)}
          onCreate={(x) => {
            setWizard(false)
            setIsNew(true)
            history.reset(x)
            setSelected(null)
            setMessage(null)
          }}
        />
      ) : (
        <>
          <main className="stage">
            <div className="map-frame">
              {b && map && (
                <div className="workshop-tools" role="toolbar" aria-label="Werkzeuge">
                  <HistoryButtons history={history} />
                  <span className="tool-divider" />
                  <ZoomButtons view={view} />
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
                    const f = tileAt(ev)
                    setHover(onField(map, f) ? f : null)
                  }}
                  onPointerLeave={() => setHover(null)}
                  role="application"
                  aria-label={`Begegnung ${b.name} auf ${map.name} bearbeiten`}
                >
                  <PatternDefs />
                  <TerrainTiles map={map} image={mapImageUrl(map, images)} />
                  <Grid width={widthOf(map)} height={heightOf(map)} />
                  <EncounterLayers b={b} map={map} selected={selected} />
                  {hover && <rect x={hover[0] * Z} y={hover[1] * Z} width={Z} height={Z} className="workshop-pointer" pointerEvents="none" />}
                </svg>
              ) : (
                <div className="map-empty">
                  <p>{b ? `Die Karte „${b.map}“ gibt es nicht.` : 'Keine Begegnung gewählt. Links eine wählen oder eine neue anlegen.'}</p>
                </div>
              )}
            </div>

            <aside className="side workshop-side">
              {b && (
                <>
                  <section className="panel">
                    <SaveBar changed={changed} save={save} discard={discard}>
                      <button onClick={() => startInGame(b.id)} disabled={changed || isNew} title={changed ? 'Erst speichern' : undefined}>
                        Im Spiel starten
                      </button>
                    </SaveBar>
                    <NoticeView notice={message} />
                    <p className="hint">
                      ID <code>{b.id}</code>
                      {hover && map && ` · Feld [${hover[0]}, ${hover[1]}]`}
                    </p>
                    <EncounterBasics b={b} change={change} onMapChange={() => setSelected(null)} state={gameState} />
                    {!isNew && <NoteLinkButton kind="encounters" id={b.id} name={b.name} />}
                  </section>

                  <EnemyPanel
                    b={b}
                    change={change}
                    selected={selected}
                    setSelected={setSelected}
                    placement={placement}
                    setPlacement={setPlacement}
                    state={gameState}
                  />
                  <StartZones b={b} map={map} change={change} />

                  <ReinforcementList b={b} change={change} />
                  <VictoryEditor b={b} change={change} />
                  <RewardEditor b={b} change={change} />

                  <BriefingAndMusic b={b} music={music} change={change} />
                  <GmNotes b={b} change={change}>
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
                  </GmNotes>
                </>
              )}
            </aside>
          </main>
        </>
      )}
    </EditorWithList>
  )
}
