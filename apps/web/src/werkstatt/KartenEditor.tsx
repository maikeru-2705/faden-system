/** Karten-Editor der Werkstatt (E-67, Spezifikation 07 §2). */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { GameMap } from '@faden/content'
import { api, ApiError } from '../api.ts'
import { content, TERRAIN_STYLE } from '../inhalt.ts'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from '../KartenGrafik.tsx'
import { useHistory } from './verlauf.ts'
import { useMapView } from '../kartenAnsicht.ts'
import { Symbol, type SymbolName } from '../Symbol.tsx'
import {
  moveEncounter,
  widthOf,
  fillTiles,
  terrainAt,
  resize,
  heightOf,
  idFromName,
  onField,
  emptyMap,
  paint,
  toggleObject,
  rectTiles,
  toggleZoneTile,
  type Tile,
  type Edges,
  type Zone,
} from './werkzeuge.ts'
import { inFormField, useKeyLayer } from '../hooks/useKeyLayer.ts'

type Tool = 'brush' | 'rectangle' | 'fill' | 'eyedropper' | 'eraser' | 'zone' | 'object'
const TOOLS: Array<[Tool, string, string, SymbolName]> = [
  ['brush', 'Pinsel', 'B', 'brush'],
  ['rectangle', 'Rechteck', 'R', 'rectangle'],
  ['fill', 'Füllen', 'F', 'fill'],
  ['eyedropper', 'Pipette', 'I', 'eyedropper'],
  ['eraser', 'Radierer', 'E', 'eraser'],
  ['zone', 'Zone', 'Z', 'zone'],
  ['object', 'Objekt', 'O', 'object'],
]
const ZONE_KINDS: Array<[Zone['kind'], string]> = [
  ['start', 'Start der Helden'],
  ['reinforcement', 'Verstärkung'],
  ['target', 'Ziel'],
  ['trigger', 'Auslöser'],
  ['silence', 'Stille'],
  ['crystal_cloud', 'Kristallwolke'],
  ['rift', 'Riss'],
  ['note', 'Notiz (nur SL)'],
  ['area', 'Bereich (Erkundung: verdeckt, bis die SL ihn aufdeckt)'],
]
const OBJECT_KINDS: Array<[GameMap['objects'][number]['kind'], string]> = [
  ['door', 'Tür/Tor'],
  ['chest', 'Truhe'],
  ['lever', 'Hebel'],
  ['stairs', 'Treppe'],
  ['hatch', 'Luke'],
  ['item', 'Gegenstand'],
  ['marking', 'Markierung'],
  ['line', 'Linie'],
]
export const ZONE_COLOR: Record<Zone['kind'], string> = {
  start: 'var(--spieler)',
  reinforcement: 'var(--gegner)',
  target: 'var(--gold)',
  trigger: '#b06ad0',
  silence: '#e8dcc0',
  crystal_cloud: '#7fc8e8',
  rift: '#e0a030',
  note: 'var(--muted)',
  area: '#6a7388',
}

/** Radierer = Ebene. */
const ERASER = 'ebene'

interface EditorState {
  map: GameMap
  /** Verschiebung seit dem letzten Speichern (Größe oben/links geändert) – Begegnungen ziehen beim Speichern mit. */
  offset: { dx: number; dy: number }
}

export function MapEditor({ images: images }: { contentVersion: number; images: Record<string, number> }) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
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
  // Zoomen: Mausrad, mittlere Maustaste verschiebt, zwei Finger zoomen/verschieben (links malt)
  const view = useMapView(map ? widthOf(map) * Z : Z, map ? heightOf(map) * Z : Z, {
    dragWith: 'middle',
    oneFingerDrag: false,
    minWidth: 6 * Z,
  })

  // Karte laden, wenn die Auswahl wechselt
  useEffect(() => {
    if (isNew) return
    // Schon geladen (z. B. direkt nach dem Speichern, bevor der neue Stand vom Server da ist)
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

  // Vorlagebild-URL freigeben
  useEffect(() => () => void (templateUrl && URL.revokeObjectURL(templateUrl)), [templateUrl])

  // Tastatur: Strg+Z / Strg+Y, Werkzeug-Kürzel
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
    // Zweiter Finger: Zoomen statt Malen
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
      // Begegnungen dieser Karte mitverschieben; Gegner, die danach außerhalb liegen, fallen weg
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
      history.reset({ map: map, offset: { dx: 0, dy: 0 } })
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
    <main className="buehne">
      <div className="karte-rahmen">
        {map && (
          <div className="werkstatt-werkzeuge" role="toolbar" aria-label="Werkzeuge">
            <div role="radiogroup" aria-label="Werkzeug" className="werkzeug-gruppe">
              {TOOLS.map(([w, name, k, sym]) => (
                <button
                  key={w}
                  role="radio"
                  aria-checked={tool === w}
                  aria-label={name}
                  className={`symbol ${tool === w ? 'aktiv' : ''}`}
                  onClick={() => setTool(w)}
                  title={`${name} (Taste ${k})`}
                >
                  <Symbol name={sym} />
                </button>
              ))}
            </div>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={history.undo} disabled={!history.canUndo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Symbol name="undo" />
            </button>
            <button className="symbol" onClick={history.repeat} disabled={!history.canRedo} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Symbol name="redo" />
            </button>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={view.zoomIn} title="Hineinzoomen (+, Mausrad)" aria-label="Hineinzoomen">
              <Symbol name="plus" />
            </button>
            <button className="symbol" onClick={view.zoomOut} title="Herauszoomen (−, Mausrad)" aria-label="Herauszoomen">
              <Symbol name="minus" />
            </button>
            <button
              className="symbol"
              onClick={view.fit}
              disabled={!view.zoomed}
              title="Ganze Karte (0); mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Symbol name="fit" />
            </button>
          </div>
        )}
        {map && hover && (
          <div className="werkstatt-feldinfo" role="status">
            [{hover[0]}, {hover[1]}] {content.terrain.get(terrainAt(map, hover) ?? '')?.name ?? ''}
          </div>
        )}
        {map ? (
          <svg
            ref={view.svgRef}
            className={`karte werkstatt-flaeche werkzeug-${tool}`}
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
                  className="objekt-marke"
                />
                <text x={o.tile[0] * Z + Z / 2} y={o.tile[1] * Z + Z / 2 + 1} className="objekt-text">
                  {o.name.slice(0, 1)}
                </text>
                <title>{o.name}</title>
              </g>
            ))}
            {hover && <rect x={hover[0] * Z} y={hover[1] * Z} width={Z} height={Z} className="werkstatt-zeiger" pointerEvents="none" />}
          </svg>
        ) : (
          <div className="karte-leer">
            <p>Keine Karte gewählt. Rechts eine Karte wählen oder eine neue anlegen.</p>
          </div>
        )}
      </div>

      <aside className="seite werkstatt-seite">
        <section className="panel">
          <div className="zeile">
            <label className="wachsen">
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
          {changed && <p className="hinweis">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>}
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
              <div className="knopf-reihe">
                <button className="primaer" onClick={save} disabled={!changed}>
                  Speichern
                </button>
                <button onClick={discard} disabled={!changed}>
                  Verwerfen
                </button>
                {changed && <span className="abzeichen gold">ungespeichert</span>}
              </div>
              {message && (
                <div className={message.good ? 'hinweis' : 'warn'} role="status">
                  {message.text}
                  {message.problems && message.problems.length > 0 && (
                    <ul className="regeln">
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
                <p className="hinweis">
                  Erkundung: eine Startzone und Zonen der Art „Bereich“ für alles, was die Spieler erst sehen, wenn du es aufdeckst. Begegnungen auf dieser
                  Karte startest du im Spiel mit „Kampf hier beginnen“.
                </p>
              )}
              <p className="hinweis">
                ID <code>{map.id}</code> · {widthOf(map)} × {heightOf(map)} Felder ({widthOf(map) * 3} × {heightOf(map) * 3} m)
              </p>
            </section>

            <section className="panel">
              <h2 className="werkzeug-titel">
                <Symbol name={TOOLS.find(([w]) => w === tool)![3]} /> {TOOLS.find(([w]) => w === tool)![1]}
              </h2>
              {(tool === 'brush' || tool === 'rectangle' || tool === 'fill' || tool === 'eyedropper') && (
                <div className="palette" role="radiogroup" aria-label="Gelände">
                  {[...content.terrain.values()].map((g) => (
                    <button
                      key={g.id}
                      role="radio"
                      aria-checked={terrain === g.id}
                      className={`farbfeld ${terrain === g.id ? 'gewaehlt' : ''}`}
                      onClick={() => setTerrain(g.id)}
                      title={g.name}
                    >
                      <span className="farbprobe" style={{ background: TERRAIN_STYLE[g.id]?.fill }} />
                      {g.name}
                    </button>
                  ))}
                </div>
              )}
              {tool === 'eraser' && <p className="hinweis">Der Radierer setzt Felder auf Ebene zurück.</p>}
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
                  {objectTemplate.kind === 'lever' && <p className="hinweis">Spieler können den Hebel umlegen; was er bewirkt, bestimmst du am Tisch.</p>}
                  <p className="hinweis">Feld anklicken setzt das Objekt; ein Klick auf ein vorhandenes Objekt entfernt es.</p>
                  {map.objects.length > 0 && (
                    <ul className="liste klein">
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

            <MapImage map={map} images={images} isNew={isNew} change={(f) => change(f)} setMessage={(t) => setMessage(t ? { text: t } : null)} />

            <details className="panel klappe" open={!!templateUrl || undefined}>
              <summary>Vorlagebild (zum Abpausen)</summary>
              <p className="hinweis">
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

            <details className="panel klappe">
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

function ZoneLayer({ map: map, active: active }: { map: GameMap; active: string | null }) {
  return (
    <g pointerEvents="none">
      {map.zones.map((z) => (
        <g key={z.id} className={`zone ${z.id === active ? 'aktiv' : ''}`} style={{ color: ZONE_COLOR[z.kind] }}>
          {z.tiles.map(([x, y]) => (
            <rect key={`${x},${y}`} x={x * Z + 3} y={y * Z + 3} width={Z - 6} height={Z - 6} className="zone-feld" />
          ))}
          {z.tiles[0] && (
            <text x={z.tiles[0][0] * Z + 4} y={z.tiles[0][1] * Z + 13} className="zone-text">
              {z.name.length > 15 ? `${z.name.slice(0, 14)}…` : z.name}
            </text>
          )}
        </g>
      ))}
    </g>
  )
}

function ZoneList({
  map: map,
  active: active,
  setActive: setActive,
  change: change,
}: {
  map: GameMap
  active: string | null
  setActive: (id: string | null) => void
  change: (f: (k: GameMap) => GameMap) => void
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Zone['kind']>('start')
  const z = map.zones.find((z) => z.id === active)
  return (
    <div className="aktionen">
      <p className="hinweis">Zone wählen, dann Felder anklicken oder überstreichen (an/aus).</p>
      <ul className="liste klein" role="radiogroup" aria-label="Zonen">
        {map.zones.map((zz) => (
          <li key={zz.id}>
            <button
              role="radio"
              aria-checked={zz.id === active}
              className={`zonen-knopf ${zz.id === active ? 'gewaehlt' : ''}`}
              onClick={() => setActive(zz.id)}
            >
              <span className="farbprobe" style={{ background: ZONE_COLOR[zz.kind] }} />
              {zz.name}{' '}
              <span className="hinweis">
                ({ZONE_KINDS.find(([a]) => a === zz.kind)?.[1]}, {zz.tiles.length} Felder)
              </span>
            </button>
          </li>
        ))}
      </ul>
      {z && (
        <div className="raster-2">
          <label>
            Name
            <input
              value={z.name}
              onChange={(e) => change((k) => ({ ...k, zones: k.zones.map((x) => (x.id === z.id ? { ...x, name: e.target.value } : x)) }))}
            />
          </label>
          <label>
            Art
            <select
              value={z.kind}
              onChange={(e) => change((k) => ({ ...k, zones: k.zones.map((x) => (x.id === z.id ? { ...x, kind: e.target.value as Zone['kind'] } : x)) }))}
            >
              {ZONE_KINDS.map(([a, n]) => (
                <option key={a} value={a}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            className="leise"
            onClick={() => {
              change((k) => ({ ...k, zones: k.zones.filter((x) => x.id !== z.id) }))
              setActive(null)
            }}
          >
            Zone löschen
          </button>
        </div>
      )}
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const id = idFromName(
            name,
            map.zones.map((z) => z.id),
          )
          change((k) => ({ ...k, zones: [...k.zones, { id, name: name.trim(), kind: kind, tiles: [] }] }))
          setActive(id)
          setName('')
        }}
      >
        <input placeholder="Neue Zone" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der neuen Zone" />
        <select value={kind} onChange={(e) => setKind(e.target.value as Zone['kind'])} aria-label="Art der neuen Zone">
          {ZONE_KINDS.map(([a, n]) => (
            <option key={a} value={a}>
              {n}
            </option>
          ))}
        </select>
        <button type="submit">Anlegen</button>
      </form>
      {map.zones.some((z) => z.tiles.length === 0) && <p className="warn">Zonen ohne Felder lassen sich nicht speichern.</p>}
    </div>
  )
}

function NewMap({ ids, onCreate: onCreate }: { ids: string[]; onCreate: (k: GameMap) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [width, setWidth] = useState(20)
  const [height, setHeight] = useState(15)
  const [reason, setReason] = useState('ebene')
  if (!open) return <button onClick={() => setOpen(true)}>Neue Karte …</button>
  const id = idFromName(name || 'neue karte', ids)
  return (
    <form
      className="aktionen"
      onSubmit={(e) => {
        e.preventDefault()
        onCreate(emptyMap(id, name.trim() || 'Neue Karte', Math.max(1, Math.min(80, width)), Math.max(1, Math.min(80, height)), reason))
        setOpen(false)
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <p className="hinweis">
        ID: <code>{id}</code> (Dateiname, später nicht änderbar)
      </p>
      <div className="raster-2">
        <label>
          Breite (Felder)
          <input type="number" min={1} max={80} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        <label>
          Höhe (Felder)
          <input type="number" min={1} max={80} value={height} onChange={(e) => setHeight(Number(e.target.value))} />
        </label>
      </div>
      <label>
        Grundgelände
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {[...content.terrain.values()].map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div className="knopf-reihe">
        <button className="primaer" type="submit">
          Anlegen
        </button>
        <button type="button" className="leise" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}

function Resize({ onApply: onApply }: { onApply: (r: Edges, fill: string) => void }) {
  const [r, setR] = useState<Edges>({ top: 0, bottom: 0, left: 0, rechts: 0 })
  const [fill, setFill] = useState('abgrund')
  const tile = (k: keyof Edges, label: string) => (
    <label>
      {label}
      <input type="number" min={-40} max={40} value={r[k]} onChange={(e) => setR({ ...r, [k]: Number(e.target.value) || 0 })} />
    </label>
  )
  return (
    <details className="panel klappe">
      <summary>Größe ändern</summary>
      <div className="aktionen">
        <p className="hinweis">
          Positiv = Reihen/Spalten anfügen, negativ = abschneiden. Zonen, Objekte und die Gegner der Begegnungen auf dieser Karte wandern mit.
        </p>
        <div className="raster-2">
          {tile('top', 'Oben')}
          {tile('bottom', 'Unten')}
          {tile('left', 'Links')}
          {tile('rechts', 'Rechts')}
        </div>
        <label>
          Neue Felder
          <select value={fill} onChange={(e) => setFill(e.target.value)}>
            {[...content.terrain.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!r.top && !r.bottom && !r.left && !r.rechts}
          onClick={() => {
            onApply(r, fill)
            setR({ top: 0, bottom: 0, left: 0, rechts: 0 })
          }}
        >
          Anwenden
        </button>
      </div>
    </details>
  )
}

function TemplateSliders({
  a,
  set: set,
  fit: fit,
}: {
  a: NonNullable<GameMap['templateAlignment']>
  set: (a: NonNullable<GameMap['templateAlignment']>) => void
  fit: () => void
}) {
  const num = (k: 'x' | 'y' | 'width', label: string, step: number) => (
    <label>
      {label}
      <input
        type="number"
        step={step}
        value={Math.round(a[k] * 100) / 100}
        onChange={(e) => set({ ...a, [k]: k === 'width' ? Math.max(0.5, Number(e.target.value)) : Number(e.target.value) })}
      />
    </label>
  )
  return (
    <div className="aktionen">
      <div className="raster-2">
        {num('x', 'Versatz x (Felder)', 0.25)}
        {num('y', 'Versatz y (Felder)', 0.25)}
        {num('width', 'Breite (Felder)', 0.25)}
        <label>
          Deckkraft
          <input type="range" min={0} max={1} step={0.05} value={a.opacity} onChange={(e) => set({ ...a, opacity: Number(e.target.value) })} />
        </label>
      </div>
      <button onClick={fit}>Auf Kartenbreite einpassen</button>
    </div>
  )
}

function MapDelete({ id, onDeleted: onDeleted, setMessage: setMessage }: { id: string; onDeleted: () => void; setMessage: (m: { text: string }) => void }) {
  const [secure, setSecure] = useState(false)
  if (!secure)
    return (
      <button className="leise" onClick={() => setSecure(true)}>
        Karte löschen …
      </button>
    )
  return (
    <div className="knopf-reihe">
      <span className="warn">Karte „{id}“ löschen? (Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren.)</span>
      <button
        onClick={async () => {
          try {
            await api.deleteMap(id)
            onDeleted()
          } catch (err) {
            setMessage({ text: (err as Error).message })
          }
          setSecure(false)
        }}
      >
        Ja, löschen
      </button>
      <button className="leise" onClick={() => setSecure(false)}>
        Abbrechen
      </button>
    </div>
  )
}

/** Gemaltes Kartenbild (E-105): liegt im Spiel unter dem Raster; die Geländefarben werden darüber abgeschwächt. */
function MapImage({
  map: map,
  images: images,
  isNew: isNew,
  change: change,
  setMessage: setMessage,
}: {
  map: GameMap
  images: Record<string, number>
  isNew: boolean
  change: (f: (k: GameMap) => GameMap) => void
  setMessage: (t: string | null) => void
}) {
  const key = `karte_${map.id}`
  const here = !!images[key]
  return (
    <details className="panel klappe" open={!!map.image || undefined}>
      <summary>Kartenbild{map.image && here ? ' (an)' : ''}</summary>
      <p className="hinweis">
        Ein gemaltes Bild der Karte (PNG, JPEG, WebP), z. B. aus einem Kartenprogramm. Es wird auf {widthOf(map)} × {heightOf(map)} Felder gestreckt, am besten
        hat es dasselbe Seitenverhältnis. Alle sehen es im Spiel; die Felder und ihre Regeln bleiben die aus dem Raster.
      </p>
      {isNew ? (
        <p className="hinweis">Erst speichern, dann ein Bild hochladen.</p>
      ) : (
        <div className="zeile">
          <label className="knopf-datei">
            {here ? 'Bild ersetzen' : 'Bild hochladen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (ev) => {
                const file = ev.target.files?.[0]
                ev.target.value = ''
                if (!file) return
                try {
                  await api.uploadImage(key, file)
                  if (!map.image) change((k) => ({ ...k, image: { terrain: 0.25 } }))
                  setMessage(null)
                } catch (err) {
                  setMessage((err as Error).message)
                }
              }}
            />
          </label>
          {here && (
            <button
              className="leise"
              onClick={() =>
                api
                  .deleteImage(key)
                  .then(() =>
                    change((k) => {
                      const { image: _b, ...rest } = k
                      return rest as GameMap
                    }),
                  )
                  .catch((err: Error) => setMessage(err.message))
              }
            >
              Entfernen
            </button>
          )}
        </div>
      )}
      {map.image && (
        <label>
          Geländefarben darüber: {Math.round((map.image.terrain ?? 0.25) * 100)} %
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={map.image.terrain ?? 0.25}
            onChange={(e) => change((k) => ({ ...k, image: { terrain: Number(e.target.value) } }))}
          />
        </label>
      )}
      {map.image && !here && <p className="warn">Das Bild fehlt in daten/bilder/ – neu hochladen.</p>}
    </details>
  )
}
