/** Map editor of the workshop (E-67, specification 07 §2). */
import { useImages } from '../../../lib/gameContext.tsx'
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { GameMap } from '@faden/content'
import { api, ApiError } from '../../../lib/api.ts'
import { content, TERRAIN_STYLE } from '../../../lib/content.ts'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from '../../game/map/MapGraphics.tsx'
import { useHistory } from '../useHistory.ts'
import { useMapView } from '../../game/map/useMapView.ts'
import { Icon } from '../../../components/Icon.tsx'
import {
  moveEncounter,
  widthOf,
  fillTiles,
  terrainAt,
  resize,
  heightOf,
  onField,
  paint,
  toggleObject,
  rectTiles,
  toggleZoneTile,
  type Tile,
} from './mapTools.ts'
import { inFormField, useKeyLayer } from '../../../hooks/useKeyLayer.ts'
import { EditorState, Tool, TOOLS, ERASER, OBJECT_KINDS } from './model.ts'
import { MapImage } from './MapImage.tsx'
import { NewMap, Resize, TemplateSliders, MapDelete } from './MapForms.tsx'
import { ZoneLayer, ZoneList } from './ZoneList.tsx'

export function MapEditor(_props: { contentVersion: number }) {
  const images = useImages()
  // The content object is replaced as a whole when new content arrives (the contentVersion prop re-renders us)
  const current = content
  const ids = useMemo(() => [...current.maps.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const history = useHistory<EditorState | null>(null)
  const [savedJson, setSavedJson] = useState('')
  const gameState = history.value
  const map = gameState?.map ?? null
  const changed = !!map && (isNew || JSON.stringify(map) !== savedJson)

  const [tool, setTool] = useState<Tool>('brush')
  const [terrain, setTerrain] = useState('mauer')
  const [activeZone, setActiveZone] = useState<string | null>(null)
  const [objectTemplate, setObjectTemplate] = useState<{
    name: string
    kind: GameMap['objects'][number]['kind']
    closed: boolean
    locked: boolean
    content: string
  }>({ name: 'Tür', kind: 'door', closed: true, locked: false, content: '' })
  const [message, setMessage] = useState<{ text: string; problems?: string[]; good?: boolean } | null>(null)
  const [templateUrl, setTemplateUrl] = useState<string | null>(null)
  const [aspectRatio, setAspectRatio] = useState(1)
  const [hover, setHover] = useState<Tile | null>(null)
  const drag = useRef<{ start: Tile; zoneIn?: boolean } | null>(null)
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
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        if (ev.shiftKey) history.repeat()
        else history.undo()
        return true
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        history.repeat()
        return true
      }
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

  const tileFrom = (ev: RPointerEvent<SVGSVGElement>): Tile => {
    const svg = ev.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = ev.clientX
    pt.y = ev.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    return [Math.floor(p.x / Z), Math.floor(p.y / Z)]
  }

  const setZone = (k: GameMap, f: Tile, inward: boolean) => {
    const z = k.zones.find((z) => z.id === activeZone)
    if (!z) return k
    const inside = z.tiles.some(([x, y]) => x === f[0] && y === f[1])
    return inside === inward ? k : toggleZoneTile(k, z.id, f)
  }

  const down = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerDown(ev)
    // Second finger: zoom instead of paint
    if (view.pointerCount() > 1) {
      drag.current = null
      return
    }
    if (!map || ev.button !== 0) return
    const f = tileFrom(ev)
    if (!onField(map, f)) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    switch (tool) {
      case 'brush':
      case 'eraser':
        drag.current = { start: f }
        change((k) => paint(k, [f], tool === 'eraser' ? ERASER : terrain))
        break
      case 'rectangle':
        drag.current = { start: f }
        break
      case 'fill':
        change((k) => paint(k, fillTiles(k, f), terrain))
        break
      case 'eyedropper': {
        const g = terrainAt(map, f)
        if (g) setTerrain(g)
        setTool('brush')
        break
      }
      case 'zone': {
        const z = map.zones.find((z) => z.id === activeZone)
        if (!z) return setMessage({ text: 'Erst eine Zone anlegen oder auswählen.' })
        const inward = !z.tiles.some(([x, y]) => x === f[0] && y === f[1])
        drag.current = { start: f, zoneIn: inward }
        change((k) => setZone(k, f, inward))
        break
      }
      case 'object':
        change((k) =>
          toggleObject(k, f, {
            name: objectTemplate.name.trim() || 'Objekt',
            kind: objectTemplate.kind,
            ...(objectTemplate.kind === 'door' && objectTemplate.closed ? { closed: true } : {}),
            ...((objectTemplate.kind === 'door' || objectTemplate.kind === 'chest') && objectTemplate.locked ? { locked: true } : {}),
            ...(objectTemplate.kind === 'chest' && objectTemplate.content ? { content: objectTemplate.content } : {}),
          }),
        )
        break
    }
  }
  const move = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerMove(ev)
    if (!map || view.pointerCount() > 1) return
    const f = tileFrom(ev)
    setHover(onField(map, f) ? f : null)
    const z = drag.current
    if (!z || !onField(map, f)) return
    if (tool === 'brush' || tool === 'eraser') change((k) => paint(k, [f], tool === 'eraser' ? ERASER : terrain), false)
    if (tool === 'zone' && z.zoneIn !== undefined) change((k) => setZone(k, f, z.zoneIn!), false)
  }
  const high = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerUp(ev)
    const z = drag.current
    drag.current = null
    if (!map || !z || tool !== 'rectangle') return
    const f = tileFrom(ev)
    change((k) =>
      paint(
        k,
        rectTiles(z.start, f).filter((x) => onField(k, x)),
        terrain,
      ),
    )
  }

  const save = async () => {
    if (!gameState || !map) return
    const changes: Array<{ kind: 'maps' | 'encounters'; id: string; data: unknown }> = [{ kind: 'maps', id: map.id, data: map }]
    const removed: string[] = []
    const { dx, dy } = gameState.offset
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
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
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
            <button className="symbol" onClick={history.undo} disabled={!history.canUndo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Icon name="undo" />
            </button>
            <button className="symbol" onClick={history.repeat} disabled={!history.canRedo} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Icon name="redo" />
            </button>
            <span className="tool-divider" />
            <button className="symbol" onClick={view.zoomIn} title="Hineinzoomen (+, Mausrad)" aria-label="Hineinzoomen">
              <Icon name="plus" />
            </button>
            <button className="symbol" onClick={view.zoomOut} title="Herauszoomen (−, Mausrad)" aria-label="Herauszoomen">
              <Icon name="minus" />
            </button>
            <button
              className="symbol"
              onClick={view.fit}
              disabled={!view.zoomed}
              title="Ganze Karte (0); mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Icon name="fit" />
            </button>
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
            onPointerUp={high}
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
            {map.objects.map((o) => (
              <g key={`${o.tile[0]},${o.tile[1]}`} pointerEvents="none">
                <rect
                  x={o.tile[0] * Z + 10}
                  y={o.tile[1] * Z + 10}
                  width={Z - 20}
                  height={Z - 20}
                  transform={`rotate(45 ${o.tile[0] * Z + Z / 2} ${o.tile[1] * Z + Z / 2})`}
                  className="object-marker"
                />
                <text x={o.tile[0] * Z + Z / 2} y={o.tile[1] * Z + Z / 2 + 1} className="object-text">
                  {o.name.slice(0, 1)}
                </text>
                <title>{o.name}</title>
              </g>
            ))}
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
              <label>
                Name
                <input value={map.name} onChange={(e) => change((k) => ({ ...k, name: e.target.value }), false)} />
              </label>
              <label title="Kampfkarte: nur für Begegnungen. Erkundungskarte: die Gruppe zieht frei, die SL deckt Bereiche auf und beginnt Kämpfe auf der Karte (E-132).">
                Art
                <select value={map.kind ?? 'combat'} onChange={(e) => change((k) => ({ ...k, kind: e.target.value as 'combat' | 'exploration' }), false)}>
                  <option value="combat">Kampfkarte</option>
                  <option value="exploration">Erkundungskarte</option>
                </select>
              </label>
              {map.kind === 'exploration' && (
                <p className="hint">
                  Erkundung: eine Startzone und Zonen der Art „Bereich“ für alles, was die Spieler erst sehen, wenn du es aufdeckst. Begegnungen auf dieser
                  Karte startest du im Spiel mit „Kampf hier beginnen“.
                </p>
              )}
              <p className="hint">
                ID <code>{map.id}</code> · {widthOf(map)} × {heightOf(map)} Felder ({widthOf(map) * 3} × {heightOf(map) * 3} m)
              </p>
            </section>

            <section className="panel">
              <h2 className="tool-title">
                <Icon name={TOOLS.find(([w]) => w === tool)![3]} /> {TOOLS.find(([w]) => w === tool)![1]}
              </h2>
              {(tool === 'brush' || tool === 'rectangle' || tool === 'fill' || tool === 'eyedropper') && (
                <div className="palette" role="radiogroup" aria-label="Gelände">
                  {[...content.terrain.values()].map((g) => (
                    <button
                      key={g.id}
                      role="radio"
                      aria-checked={terrain === g.id}
                      className={`swatch ${terrain === g.id ? 'selected' : ''}`}
                      onClick={() => setTerrain(g.id)}
                      title={g.name}
                    >
                      <span className="color-sample" style={{ background: TERRAIN_STYLE[g.id]?.fill }} />
                      {g.name}
                    </button>
                  ))}
                </div>
              )}
              {tool === 'eraser' && <p className="hint">Der Radierer setzt Felder auf Ebene zurück.</p>}
              {tool === 'zone' && <ZoneList map={map} active={activeZone} setActive={setActiveZone} change={(f) => change(f)} />}
              {tool === 'object' && (
                <>
                  <div className="raster-2">
                    <label>
                      Name
                      <input value={objectTemplate.name} onChange={(e) => setObjectTemplate({ ...objectTemplate, name: e.target.value })} />
                    </label>
                    <label>
                      Art
                      <select
                        value={objectTemplate.kind}
                        onChange={(e) => setObjectTemplate({ ...objectTemplate, kind: e.target.value as typeof objectTemplate.kind })}
                      >
                        {OBJECT_KINDS.map(([a, n]) => (
                          <option key={a} value={a}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {objectTemplate.kind === 'door' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={objectTemplate.closed}
                        onChange={(e) => setObjectTemplate({ ...objectTemplate, closed: e.target.checked })}
                      />{' '}
                      geschlossen (sperrt das Feld, bis jemand sie öffnet)
                    </label>
                  )}
                  {(objectTemplate.kind === 'door' || objectTemplate.kind === 'chest') && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={objectTemplate.locked}
                        onChange={(e) => setObjectTemplate({ ...objectTemplate, locked: e.target.checked })}
                      />{' '}
                      verschlossen (Schlüssel, Dietrich oder „Schlösser öffnen“)
                    </label>
                  )}
                  {objectTemplate.kind === 'chest' && (
                    <label>
                      Inhalt
                      <select value={objectTemplate.content} onChange={(e) => setObjectTemplate({ ...objectTemplate, content: e.target.value })}>
                        <option value="">leer</option>
                        <optgroup label="Gegenstände">
                          {[...content.items.values()].map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Waffen">
                          {[...content.weapons.values()]
                            .filter((w) => !w.natural)
                            .map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </label>
                  )}
                  {objectTemplate.kind === 'lever' && <p className="hint">Spieler können den Hebel umlegen; was er bewirkt, bestimmst du am Tisch.</p>}
                  <p className="hint">Feld anklicken setzt das Objekt; ein Klick auf ein vorhandenes Objekt entfernt es.</p>
                  {map.objects.length > 0 && (
                    <ul className="list small">
                      {map.objects.map((o) => (
                        <li key={`${o.tile}`}>
                          {o.name} [{o.tile[0]}, {o.tile[1]}]{o.closed ? ' · geschlossen' : ''}
                          {o.locked ? ' · verschlossen' : ''}
                          {o.content ? ` · enthält ${content.items.get(o.content)?.name ?? content.weapons.get(o.content)?.name ?? o.content}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>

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

            <details className="panel fold" open={!!templateUrl || undefined}>
              <summary>Vorlagebild (zum Abpausen)</summary>
              <p className="hint">
                Ein Bild zum Abpausen, z. B. das SVG aus dem Vault{map.template ? ` (${map.template})` : ''}. Es bleibt in deinem Browser; gespeichert wird nur
                die Ausrichtung.
              </p>
              <input
                type="file"
                accept="image/svg+xml,image/png,image/jpeg,image/webp"
                aria-label="Vorlagebild wählen"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const url = URL.createObjectURL(file)
                  const image = new Image()
                  image.onload = () => {
                    setAspectRatio(image.naturalHeight / image.naturalWidth || 1)
                    setTemplateUrl(url)
                    if (!map.templateAlignment) change((k) => ({ ...k, templateAlignment: { x: 0, y: 0, width: widthOf(k), opacity: 0.5 } }))
                    if (!map.template) change((k) => ({ ...k, template: `Art/Karten/Kampfkarten/${file.name}` }), false)
                  }
                  image.src = url
                }}
              />
              {map.templateAlignment && (
                <TemplateSliders
                  a={map.templateAlignment}
                  set={(a) => change((k) => ({ ...k, templateAlignment: a }), false)}
                  fit={() => change((k) => ({ ...k, templateAlignment: { ...k.templateAlignment!, x: 0, y: 0, width: widthOf(k) } }))}
                />
              )}
            </details>

            <details className="panel fold">
              <summary>Beschreibung und Löschen</summary>
              <label>
                Beschreibung (für die SL)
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
