/** Map editor of the workshop (E-67, specification 07 §2). */
import { NoteLinkButton } from '../../vault/VaultPicker.tsx'
import { useImages } from '../../../lib/gameContext.tsx'
import { useEffect, useMemo, useState } from 'react'
import type { GameMap } from '@faden/content'
import { api } from '../../../lib/api.ts'
import { content, useContentVersion } from '../../../lib/content.ts'
import { useDirty } from '../../../lib/dirty.ts'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from '../../game/map/MapGraphics.tsx'
import { historyKey, useHistory } from '../useHistory.ts'
import { useMapView } from '../../game/map/useMapView.ts'
import { Icon } from '../../../components/Icon.tsx'
import { HistoryButtons, ZoomButtons } from '../EditorToolbar.tsx'
import { errorNotice, NoticeView, type Notice } from '../Notice.tsx'
import { moveEncounter, widthOf, terrainAt, resize, heightOf } from './mapTools.ts'
import { inFormField, useKeyLayer } from '../../../hooks/useKeyLayer.ts'
import { EditorState, Tool, TOOLS } from './model.ts'
import { MapImage } from './MapImage.tsx'
import { NewMap, Resize, MapDelete, MapProperties, TracingTemplate } from './MapForms.tsx'
import { ZoneLayer } from './ZoneList.tsx'
import { DEFAULT_OBJECT, ObjectMarkers, type ObjectTemplate } from './ObjectTool.tsx'
import { ToolPanel } from './ToolPanel.tsx'
import { usePaintTool } from './usePaintTool.ts'

export function MapEditor() {
  useContentVersion()
  const images = useImages()
  // The content object is replaced as a whole when new content arrives (useContentVersion re-renders us)
  const current = content
  const ids = useMemo(() => [...current.maps.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const history = useHistory<EditorState | null>(null)
  const [savedJson, setSavedJson] = useState('')
  const edited = history.value
  const map = edited?.map ?? null
  const changed = !!map && (isNew || JSON.stringify(map) !== savedJson)
  useDirty(changed)

  const [tool, setTool] = useState<Tool>('brush')
  const [terrain, setTerrain] = useState('mauer')
  const [activeZone, setActiveZone] = useState<string | null>(null)
  const [objectTemplate, setObjectTemplate] = useState<ObjectTemplate>(DEFAULT_OBJECT)
  const [message, setMessage] = useState<Notice>(null)
  const [templateUrl, setTemplateUrl] = useState<string | null>(null)
  const [aspectRatio, setAspectRatio] = useState(1)
  // Zooming: mouse wheel, middle button pans, two fingers zoom/pan (left paints)
  const view = useMapView(map ? widthOf(map) * Z : Z, map ? heightOf(map) * Z : Z, {
    dragWith: 'middle',
    oneFingerDrag: false,
    minWidth: 6 * Z,
  })

  // Load the map when the selection changes
  useEffect(() => {
    if (isNew) return
    // Already loaded (e.g. right after saving, before the new state arrives from the server)
    if (history.value?.map.id === id) return
    const k = id ? content.maps.get(id) : undefined
    if (!k) {
      history.reset(null)
      return
    }
    const copy = structuredClone(k) as GameMap
    history.reset({ map: copy, offset: { dx: 0, dy: 0 } })
    setSavedJson(JSON.stringify(copy))
    setActiveZone(copy.zones[0]?.id ?? null)
    setMessage(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew])

  // Release the template image URL
  useEffect(() => () => void (templateUrl && URL.revokeObjectURL(templateUrl)), [templateUrl])

  // Keyboard: Ctrl+Z / Ctrl+Y, tool shortcuts
  useKeyLayer(
    (ev) => {
      if (inFormField(ev)) return false
      if (historyKey(ev, history)) return true
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return false
      if (ev.key === '+' || ev.key === '=') view.zoomIn()
      else if (ev.key === '-') view.zoomOut()
      else if (ev.key === '0') view.fit()
      else {
        const w = TOOLS.find(([, , k]) => k.toLowerCase() === ev.key.toLowerCase())
        if (!w) return false
        setTool(w[0])
      }
      return true
    },
    { level: 'screen' },
  )

  const change = (f: (k: GameMap) => GameMap, step = true) => {
    const fn = (s: EditorState | null) => {
      if (!s) return s
      const k = f(s.map)
      return k === s.map ? s : { ...s, map: k }
    }
    if (step) history.set(fn)
    else history.replace(fn)
  }

  const { hover, setHover, down, move, up } = usePaintTool({
    map,
    view,
    tool,
    setTool,
    terrain,
    setTerrain,
    activeZone,
    objectTemplate,
    change,
    fail: (text) => setMessage({ text }),
  })

  const save = async () => {
    if (!edited || !map) return
    const changes: Array<{ kind: 'maps' | 'encounters'; id: string; data: unknown }> = [{ kind: 'maps', id: map.id, data: map }]
    const removed: string[] = []
    const { dx, dy } = edited.offset
    if (!isNew) {
      // Move the encounters of this map along; enemies that end up outside are dropped
      for (const b of content.encounters.values()) {
        if (b.map !== map.id) continue
        const v = moveEncounter(b, dx, dy, widthOf(map), heightOf(map))
        if (dx !== 0 || dy !== 0 || v.removed.length > 0) {
          changes.push({ kind: 'encounters', id: b.id, data: v.encounter })
          removed.push(...v.removed.map((n) => `${n} (${b.name})`))
        }
      }
    }
    try {
      await api.saveContent(changes)
      setIsNew(false)
      setId(map.id)
      setSavedJson(JSON.stringify(map))
      history.reset({ map, offset: { dx: 0, dy: 0 } })
      setMessage({
        text: `Gespeichert: Karte „${map.id}“${changes.length > 1 ? ` und ${changes.length - 1} Begegnung(en)` : ''}.`,
        problems: removed.length ? removed.map((e) => `entfernt, lag außerhalb: ${e}`) : undefined,
        good: true,
      })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }

  const discard = () => {
    setIsNew(false)
    const k = id ? content.maps.get(id) : undefined
    if (k && !isNew) {
      history.reset({ map: structuredClone(k) as GameMap, offset: { dx: 0, dy: 0 } })
    } else {
      setId(ids[0] ?? null)
    }
    setMessage(null)
  }

  return (
    <main className="stage">
      <div className="map-frame">
        {map && (
          <div className="workshop-tools" role="toolbar" aria-label="Werkzeuge">
            <div role="radiogroup" aria-label="Werkzeug" className="tool-group">
              {TOOLS.map(([w, name, k, sym]) => (
                <button
                  key={w}
                  role="radio"
                  aria-checked={tool === w}
                  aria-label={name}
                  className={`symbol ${tool === w ? 'active' : ''}`}
                  onClick={() => setTool(w)}
                  title={`${name} (Taste ${k})`}
                >
                  <Icon name={sym} />
                </button>
              ))}
            </div>
            <span className="tool-divider" />
            <HistoryButtons history={history} />
            <span className="tool-divider" />
            <ZoomButtons view={view} keys />
          </div>
        )}
        {map && hover && (
          <div className="workshop-tile-info" role="status">
            [{hover[0]}, {hover[1]}] {content.terrain.get(terrainAt(map, hover) ?? '')?.name ?? ''}
          </div>
        )}
        {map ? (
          <svg
            ref={view.svgRef}
            className={`map workshop-surface tool-${tool}`}
            viewBox={view.viewBox}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={view.handler.onPointerCancel}
            onAuxClick={(e) => e.preventDefault()}
            onPointerLeave={() => setHover(null)}
            role="application"
            aria-label={`Karte ${map.name} bearbeiten, ${widthOf(map)} mal ${heightOf(map)} Felder`}
          >
            <PatternDefs />
            <TerrainTiles map={map} image={mapImageUrl(map, images)} />
            <Grid width={widthOf(map)} height={heightOf(map)} />
            {templateUrl && map.templateAlignment && (
              <image
                href={templateUrl}
                x={map.templateAlignment.x * Z}
                y={map.templateAlignment.y * Z}
                width={map.templateAlignment.width * Z}
                height={map.templateAlignment.width * Z * aspectRatio}
                opacity={map.templateAlignment.opacity}
                preserveAspectRatio="none"
                pointerEvents="none"
              />
            )}
            <ZoneLayer map={map} active={activeZone} />
            <ObjectMarkers map={map} />
            {hover && <rect x={hover[0] * Z} y={hover[1] * Z} width={Z} height={Z} className="workshop-pointer" pointerEvents="none" />}
          </svg>
        ) : (
          <div className="map-empty">
            <p>Keine Karte gewählt. Rechts eine Karte wählen oder eine neue anlegen.</p>
          </div>
        )}
      </div>

      <aside className="side workshop-side">
        <section className="panel">
          <div className="line-row">
            <label className="grow">
              Karte
              <select value={isNew ? '' : (id ?? '')} disabled={changed} onChange={(e) => setId(e.target.value)}>
                {isNew && <option value="">(neu, ungespeichert)</option>}
                {ids.map((k) => (
                  <option key={k} value={k}>
                    {content.maps.get(k)?.name ?? k}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {changed && <p className="hint">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>}
          {!changed && (
            <NewMap
              ids={ids}
              onCreate={(k) => {
                setIsNew(true)
                history.reset({ map: k, offset: { dx: 0, dy: 0 } })
                setActiveZone(null)
                setMessage(null)
              }}
            />
          )}
        </section>

        {map && (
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
              </div>
              <NoticeView notice={message} />
              <MapProperties map={map} change={change} />
              {!isNew && <NoteLinkButton kind="maps" id={map.id} name={map.name} />}
            </section>

            <ToolPanel
              tool={tool}
              map={map}
              terrain={terrain}
              setTerrain={setTerrain}
              activeZone={activeZone}
              setActiveZone={setActiveZone}
              objectTemplate={objectTemplate}
              setObjectTemplate={setObjectTemplate}
              change={(f) => change(f)}
            />

            <Resize
              key={map.id}
              onApply={(r, fill) => {
                try {
                  history.set((s) => (s ? { map: resize(s.map, r, fill), offset: { dx: s.offset.dx + r.left, dy: s.offset.dy + r.top } } : s))
                  setMessage(null)
                } catch (err) {
                  setMessage({ text: (err as Error).message })
                }
              }}
            />

            <MapImage map={map} isNew={isNew} change={(f) => change(f)} setMessage={(t) => setMessage(t ? { text: t } : null)} />

            <TracingTemplate
              map={map}
              change={change}
              url={templateUrl}
              onLoaded={(url, ratio) => {
                setAspectRatio(ratio)
                setTemplateUrl(url)
              }}
            />

            <details className="panel fold">
              <summary>Beschreibung und Löschen</summary>
              <label>
                Beschreibung (für die Spielleitung)
                <textarea rows={3} value={map.description} onChange={(e) => change((k) => ({ ...k, description: e.target.value }), false)} />
              </label>
              {!isNew && <MapDelete id={map.id} onDeleted={() => setId(ids.find((x) => x !== map.id) ?? null)} setMessage={setMessage} />}
            </details>
          </>
        )}
      </aside>
    </main>
  )
}
