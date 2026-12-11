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

type Tool = 'pinsel' | 'rechteck' | 'fuellen' | 'pipette' | 'radierer' | 'zone' | 'objekt'
const TOOLS: Array<[Tool, string, string, SymbolName]> = [
  ['pinsel', 'Pinsel', 'B', 'pinsel'],
  ['rechteck', 'Rechteck', 'R', 'rechteck'],
  ['fuellen', 'Füllen', 'F', 'fuellen'],
  ['pipette', 'Pipette', 'I', 'pipette'],
  ['radierer', 'Radierer', 'E', 'radierer'],
  ['zone', 'Zone', 'Z', 'zone'],
  ['objekt', 'Objekt', 'O', 'objekt'],
]
const ZONE_KINDS: Array<[Zone['art'], string]> = [
  ['start', 'Start der Helden'],
  ['verstaerkung', 'Verstärkung'],
  ['ziel', 'Ziel'],
  ['ausloeser', 'Auslöser'],
  ['stille', 'Stille'],
  ['kristallwolke', 'Kristallwolke'],
  ['riss', 'Riss'],
  ['notiz', 'Notiz (nur SL)'],
  ['bereich', 'Bereich (Erkundung: verdeckt, bis die SL ihn aufdeckt)'],
]
const OBJECT_KINDS: Array<[GameMap['objekte'][number]['art'], string]> = [
  ['tuer', 'Tür/Tor'],
  ['truhe', 'Truhe'],
  ['hebel', 'Hebel'],
  ['treppe', 'Treppe'],
  ['luke', 'Luke'],
  ['gegenstand', 'Gegenstand'],
  ['markierung', 'Markierung'],
  ['linie', 'Linie'],
]
export const ZONE_COLOR: Record<Zone['art'], string> = {
  start: 'var(--spieler)',
  verstaerkung: 'var(--gegner)',
  ziel: 'var(--gold)',
  ausloeser: '#b06ad0',
  stille: '#e8dcc0',
  kristallwolke: '#7fc8e8',
  riss: '#e0a030',
  notiz: 'var(--muted)',
  bereich: '#6a7388',
}

/** Radierer = Ebene. */
const ERASER = 'ebene'

interface EditorState {
  karte: GameMap
  /** Verschiebung seit dem letzten Speichern (Größe oben/links geändert) – Begegnungen ziehen beim Speichern mit. */
  versatz: { dx: number; dy: number }
}

export function MapEditor({ bilder: images }: { inhaltVersion: number; bilder: Record<string, number> }) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const current = content
  const ids = useMemo(() => [...current.karten.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const history = useHistory<EditorState | null>(null)
  const [savedJson, setSavedJson] = useState('')
  const gameState = history.wert
  const map = gameState?.karte ?? null
  const changed = !!map && (isNew || JSON.stringify(map) !== savedJson)

  const [tool, setTool] = useState<Tool>('pinsel')
  const [terrain, setTerrain] = useState('mauer')
  const [activeZone, setActiveZone] = useState<string | null>(null)
  const [objectTemplate, setObjectTemplate] = useState<{
    name: string
    art: GameMap['objekte'][number]['art']
    geschlossen: boolean
    verschlossen: boolean
    inhalt: string
  }>({ name: 'Tür', art: 'tuer', geschlossen: true, verschlossen: false, inhalt: '' })
  const [message, setMessage] = useState<{ text: string; probleme?: string[]; gut?: boolean } | null>(null)
  const [templateUrl, setTemplateUrl] = useState<string | null>(null)
  const [aspectRatio, setAspectRatio] = useState(1)
  const [hover, setHover] = useState<Tile | null>(null)
  const drag = useRef<{ start: Tile; zoneRein?: boolean } | null>(null)
  // Zoomen: Mausrad, mittlere Maustaste verschiebt, zwei Finger zoomen/verschieben (links malt)
  const view = useMapView(map ? widthOf(map) * Z : Z, map ? heightOf(map) * Z : Z, {
    ziehenMit: 'mitte',
    einFingerZiehen: false,
    minBreite: 6 * Z,
  })

  // Karte laden, wenn die Auswahl wechselt
  useEffect(() => {
    if (isNew) return
    // Schon geladen (z. B. direkt nach dem Speichern, bevor der neue Stand vom Server da ist)
    if (history.wert?.karte.id === id) return
    const k = id ? content.karten.get(id) : undefined
    if (!k) {
      history.zuruecksetzen(null)
      return
    }
    const copy = structuredClone(k) as GameMap
    history.zuruecksetzen({ karte: copy, versatz: { dx: 0, dy: 0 } })
    setSavedJson(JSON.stringify(copy))
    setActiveZone(copy.zonen[0]?.id ?? null)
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
        if (ev.shiftKey) history.wiederholen()
        else history.rueckgaengig()
        return true
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        history.wiederholen()
        return true
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return false
      if (ev.key === '+' || ev.key === '=') view.zoomRein()
      else if (ev.key === '-') view.zoomRaus()
      else if (ev.key === '0') view.einpassen()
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
      const k = f(s.karte)
      return k === s.karte ? s : { ...s, karte: k }
    }
    if (step) history.setzen(fn)
    else history.ersetzen(fn)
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
    const z = k.zonen.find((z) => z.id === activeZone)
    if (!z) return k
    const inside = z.felder.some(([x, y]) => x === f[0] && y === f[1])
    return inside === inward ? k : toggleZoneTile(k, z.id, f)
  }

  const down = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerDown(ev)
    // Zweiter Finger: Zoomen statt Malen
    if (view.zeigerAnzahl() > 1) {
      drag.current = null
      return
    }
    if (!map || ev.button !== 0) return
    const f = tileFrom(ev)
    if (!onField(map, f)) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    switch (tool) {
      case 'pinsel':
      case 'radierer':
        drag.current = { start: f }
        change((k) => paint(k, [f], tool === 'radierer' ? ERASER : terrain))
        break
      case 'rechteck':
        drag.current = { start: f }
        break
      case 'fuellen':
        change((k) => paint(k, fillTiles(k, f), terrain))
        break
      case 'pipette': {
        const g = terrainAt(map, f)
        if (g) setTerrain(g)
        setTool('pinsel')
        break
      }
      case 'zone': {
        const z = map.zonen.find((z) => z.id === activeZone)
        if (!z) return setMessage({ text: 'Erst eine Zone anlegen oder auswählen.' })
        const inward = !z.felder.some(([x, y]) => x === f[0] && y === f[1])
        drag.current = { start: f, zoneRein: inward }
        change((k) => setZone(k, f, inward))
        break
      }
      case 'objekt':
        change((k) =>
          toggleObject(k, f, {
            name: objectTemplate.name.trim() || 'Objekt',
            art: objectTemplate.art,
            ...(objectTemplate.art === 'tuer' && objectTemplate.geschlossen ? { geschlossen: true } : {}),
            ...((objectTemplate.art === 'tuer' || objectTemplate.art === 'truhe') && objectTemplate.verschlossen ? { verschlossen: true } : {}),
            ...(objectTemplate.art === 'truhe' && objectTemplate.inhalt ? { inhalt: objectTemplate.inhalt } : {}),
          }),
        )
        break
    }
  }
  const move = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerMove(ev)
    if (!map || view.zeigerAnzahl() > 1) return
    const f = tileFrom(ev)
    setHover(onField(map, f) ? f : null)
    const z = drag.current
    if (!z || !onField(map, f)) return
    if (tool === 'pinsel' || tool === 'radierer') change((k) => paint(k, [f], tool === 'radierer' ? ERASER : terrain), false)
    if (tool === 'zone' && z.zoneRein !== undefined) change((k) => setZone(k, f, z.zoneRein!), false)
  }
  const high = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerUp(ev)
    const z = drag.current
    drag.current = null
    if (!map || !z || tool !== 'rechteck') return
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
    const changes: Array<{ art: 'karten' | 'begegnungen'; id: string; daten: unknown }> = [{ art: 'karten', id: map.id, daten: map }]
    const removed: string[] = []
    const { dx, dy } = gameState.versatz
    if (!isNew) {
      // Begegnungen dieser Karte mitverschieben; Gegner, die danach außerhalb liegen, fallen weg
      for (const b of content.begegnungen.values()) {
        if (b.karte !== map.id) continue
        const v = moveEncounter(b, dx, dy, widthOf(map), heightOf(map))
        if (dx !== 0 || dy !== 0 || v.entfernt.length > 0) {
          changes.push({ art: 'begegnungen', id: b.id, daten: v.begegnung })
          removed.push(...v.entfernt.map((n) => `${n} (${b.name})`))
        }
      }
    }
    try {
      await api.inhalteSpeichern(changes)
      setIsNew(false)
      setId(map.id)
      setSavedJson(JSON.stringify(map))
      history.zuruecksetzen({ karte: map, versatz: { dx: 0, dy: 0 } })
      setMessage({
        text: `Gespeichert: Karte „${map.id}“${changes.length > 1 ? ` und ${changes.length - 1} Begegnung(en)` : ''}.`,
        probleme: removed.length ? removed.map((e) => `entfernt, lag außerhalb: ${e}`) : undefined,
        gut: true,
      })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }

  const discard = () => {
    setIsNew(false)
    const k = id ? content.karten.get(id) : undefined
    if (k && !isNew) {
      history.zuruecksetzen({ karte: structuredClone(k) as GameMap, versatz: { dx: 0, dy: 0 } })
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
            <button className="symbol" onClick={history.rueckgaengig} disabled={!history.kannZurueck} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Symbol name="zurueck" />
            </button>
            <button className="symbol" onClick={history.wiederholen} disabled={!history.kannVor} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Symbol name="vor" />
            </button>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={view.zoomRein} title="Hineinzoomen (+, Mausrad)" aria-label="Hineinzoomen">
              <Symbol name="plus" />
            </button>
            <button className="symbol" onClick={view.zoomRaus} title="Herauszoomen (−, Mausrad)" aria-label="Herauszoomen">
              <Symbol name="minus" />
            </button>
            <button
              className="symbol"
              onClick={view.einpassen}
              disabled={!view.gezoomt}
              title="Ganze Karte (0); mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Symbol name="einpassen" />
            </button>
          </div>
        )}
        {map && hover && (
          <div className="werkstatt-feldinfo" role="status">
            [{hover[0]}, {hover[1]}] {content.gelaende.get(terrainAt(map, hover) ?? '')?.name ?? ''}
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
            <TerrainTiles karte={map} bild={mapImageUrl(map, images)} />
            <Grid breite={widthOf(map)} hoehe={heightOf(map)} />
            {templateUrl && map.vorlageAusrichtung && (
              <image
                href={templateUrl}
                x={map.vorlageAusrichtung.x * Z}
                y={map.vorlageAusrichtung.y * Z}
                width={map.vorlageAusrichtung.breite * Z}
                height={map.vorlageAusrichtung.breite * Z * aspectRatio}
                opacity={map.vorlageAusrichtung.deckkraft}
                preserveAspectRatio="none"
                pointerEvents="none"
              />
            )}
            <ZoneLayer karte={map} aktiv={activeZone} />
            {map.objekte.map((o) => (
              <g key={`${o.feld[0]},${o.feld[1]}`} pointerEvents="none">
                <rect
                  x={o.feld[0] * Z + 10}
                  y={o.feld[1] * Z + 10}
                  width={Z - 20}
                  height={Z - 20}
                  transform={`rotate(45 ${o.feld[0] * Z + Z / 2} ${o.feld[1] * Z + Z / 2})`}
                  className="objekt-marke"
                />
                <text x={o.feld[0] * Z + Z / 2} y={o.feld[1] * Z + Z / 2 + 1} className="objekt-text">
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
                    {content.karten.get(k)?.name ?? k}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {changed && <p className="hinweis">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>}
          {!changed && (
            <NewMap
              ids={ids}
              onAnlegen={(k) => {
                setIsNew(true)
                history.zuruecksetzen({ karte: k, versatz: { dx: 0, dy: 0 } })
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
                <div className={message.gut ? 'hinweis' : 'warn'} role="status">
                  {message.text}
                  {message.probleme && message.probleme.length > 0 && (
                    <ul className="regeln">
                      {message.probleme.map((p) => (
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
                <select value={map.art ?? 'kampf'} onChange={(e) => change((k) => ({ ...k, art: e.target.value as 'kampf' | 'erkundung' }), false)}>
                  <option value="kampf">Kampfkarte</option>
                  <option value="erkundung">Erkundungskarte</option>
                </select>
              </label>
              {map.art === 'erkundung' && (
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
              {(tool === 'pinsel' || tool === 'rechteck' || tool === 'fuellen' || tool === 'pipette') && (
                <div className="palette" role="radiogroup" aria-label="Gelände">
                  {[...content.gelaende.values()].map((g) => (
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
              {tool === 'radierer' && <p className="hinweis">Der Radierer setzt Felder auf Ebene zurück.</p>}
              {tool === 'zone' && <ZoneList karte={map} aktiv={activeZone} setAktiv={setActiveZone} aendern={(f) => change(f)} />}
              {tool === 'objekt' && (
                <>
                  <div className="raster-2">
                    <label>
                      Name
                      <input value={objectTemplate.name} onChange={(e) => setObjectTemplate({ ...objectTemplate, name: e.target.value })} />
                    </label>
                    <label>
                      Art
                      <select
                        value={objectTemplate.art}
                        onChange={(e) => setObjectTemplate({ ...objectTemplate, art: e.target.value as typeof objectTemplate.art })}
                      >
                        {OBJECT_KINDS.map(([a, n]) => (
                          <option key={a} value={a}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {objectTemplate.art === 'tuer' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={objectTemplate.geschlossen}
                        onChange={(e) => setObjectTemplate({ ...objectTemplate, geschlossen: e.target.checked })}
                      />{' '}
                      geschlossen (sperrt das Feld, bis jemand sie öffnet)
                    </label>
                  )}
                  {(objectTemplate.art === 'tuer' || objectTemplate.art === 'truhe') && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={objectTemplate.verschlossen}
                        onChange={(e) => setObjectTemplate({ ...objectTemplate, verschlossen: e.target.checked })}
                      />{' '}
                      verschlossen (Schlüssel, Dietrich oder „Schlösser öffnen“)
                    </label>
                  )}
                  {objectTemplate.art === 'truhe' && (
                    <label>
                      Inhalt
                      <select value={objectTemplate.inhalt} onChange={(e) => setObjectTemplate({ ...objectTemplate, inhalt: e.target.value })}>
                        <option value="">leer</option>
                        <optgroup label="Gegenstände">
                          {[...content.gegenstaende.values()].map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Waffen">
                          {[...content.waffen.values()]
                            .filter((w) => !w.natuerlich)
                            .map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </label>
                  )}
                  {objectTemplate.art === 'hebel' && <p className="hinweis">Spieler können den Hebel umlegen; was er bewirkt, bestimmst du am Tisch.</p>}
                  <p className="hinweis">Feld anklicken setzt das Objekt; ein Klick auf ein vorhandenes Objekt entfernt es.</p>
                  {map.objekte.length > 0 && (
                    <ul className="liste klein">
                      {map.objekte.map((o) => (
                        <li key={`${o.feld}`}>
                          {o.name} [{o.feld[0]}, {o.feld[1]}]{o.geschlossen ? ' · geschlossen' : ''}
                          {o.verschlossen ? ' · verschlossen' : ''}
                          {o.inhalt ? ` · enthält ${content.gegenstaende.get(o.inhalt)?.name ?? content.waffen.get(o.inhalt)?.name ?? o.inhalt}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>

            <Resize
              key={map.id}
              onAnwenden={(r, fill) => {
                try {
                  history.setzen((s) => (s ? { karte: resize(s.karte, r, fill), versatz: { dx: s.versatz.dx + r.links, dy: s.versatz.dy + r.oben } } : s))
                  setMessage(null)
                } catch (err) {
                  setMessage({ text: (err as Error).message })
                }
              }}
            />

            <MapImage karte={map} bilder={images} neu={isNew} aendern={(f) => change(f)} setMeldung={(t) => setMessage(t ? { text: t } : null)} />

            <details className="panel klappe" open={!!templateUrl || undefined}>
              <summary>Vorlagebild (zum Abpausen)</summary>
              <p className="hinweis">
                Ein Bild zum Abpausen, z. B. das SVG aus dem Vault{map.vorlage ? ` (${map.vorlage})` : ''}. Es bleibt in deinem Browser; gespeichert wird nur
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
                    if (!map.vorlageAusrichtung) change((k) => ({ ...k, vorlageAusrichtung: { x: 0, y: 0, breite: widthOf(k), deckkraft: 0.5 } }))
                    if (!map.vorlage) change((k) => ({ ...k, vorlage: `Art/Karten/Kampfkarten/${file.name}` }), false)
                  }
                  image.src = url
                }}
              />
              {map.vorlageAusrichtung && (
                <TemplateSliders
                  a={map.vorlageAusrichtung}
                  setzen={(a) => change((k) => ({ ...k, vorlageAusrichtung: a }), false)}
                  einpassen={() => change((k) => ({ ...k, vorlageAusrichtung: { ...k.vorlageAusrichtung!, x: 0, y: 0, breite: widthOf(k) } }))}
                />
              )}
            </details>

            <details className="panel klappe">
              <summary>Beschreibung und Löschen</summary>
              <label>
                Beschreibung (für die SL)
                <textarea rows={3} value={map.beschreibung} onChange={(e) => change((k) => ({ ...k, beschreibung: e.target.value }), false)} />
              </label>
              {!isNew && <MapDelete id={map.id} onGeloescht={() => setId(ids.find((x) => x !== map.id) ?? null)} setMeldung={setMessage} />}
            </details>
          </>
        )}
      </aside>
    </main>
  )
}

function ZoneLayer({ karte: map, aktiv: active }: { karte: GameMap; aktiv: string | null }) {
  return (
    <g pointerEvents="none">
      {map.zonen.map((z) => (
        <g key={z.id} className={`zone ${z.id === active ? 'aktiv' : ''}`} style={{ color: ZONE_COLOR[z.art] }}>
          {z.felder.map(([x, y]) => (
            <rect key={`${x},${y}`} x={x * Z + 3} y={y * Z + 3} width={Z - 6} height={Z - 6} className="zone-feld" />
          ))}
          {z.felder[0] && (
            <text x={z.felder[0][0] * Z + 4} y={z.felder[0][1] * Z + 13} className="zone-text">
              {z.name.length > 15 ? `${z.name.slice(0, 14)}…` : z.name}
            </text>
          )}
        </g>
      ))}
    </g>
  )
}

function ZoneList({
  karte: map,
  aktiv: active,
  setAktiv: setActive,
  aendern: change,
}: {
  karte: GameMap
  aktiv: string | null
  setAktiv: (id: string | null) => void
  aendern: (f: (k: GameMap) => GameMap) => void
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Zone['art']>('start')
  const z = map.zonen.find((z) => z.id === active)
  return (
    <div className="aktionen">
      <p className="hinweis">Zone wählen, dann Felder anklicken oder überstreichen (an/aus).</p>
      <ul className="liste klein" role="radiogroup" aria-label="Zonen">
        {map.zonen.map((zz) => (
          <li key={zz.id}>
            <button
              role="radio"
              aria-checked={zz.id === active}
              className={`zonen-knopf ${zz.id === active ? 'gewaehlt' : ''}`}
              onClick={() => setActive(zz.id)}
            >
              <span className="farbprobe" style={{ background: ZONE_COLOR[zz.art] }} />
              {zz.name}{' '}
              <span className="hinweis">
                ({ZONE_KINDS.find(([a]) => a === zz.art)?.[1]}, {zz.felder.length} Felder)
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
              onChange={(e) => change((k) => ({ ...k, zonen: k.zonen.map((x) => (x.id === z.id ? { ...x, name: e.target.value } : x)) }))}
            />
          </label>
          <label>
            Art
            <select
              value={z.art}
              onChange={(e) => change((k) => ({ ...k, zonen: k.zonen.map((x) => (x.id === z.id ? { ...x, art: e.target.value as Zone['art'] } : x)) }))}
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
              change((k) => ({ ...k, zonen: k.zonen.filter((x) => x.id !== z.id) }))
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
            map.zonen.map((z) => z.id),
          )
          change((k) => ({ ...k, zonen: [...k.zonen, { id, name: name.trim(), art: kind, felder: [] }] }))
          setActive(id)
          setName('')
        }}
      >
        <input placeholder="Neue Zone" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der neuen Zone" />
        <select value={kind} onChange={(e) => setKind(e.target.value as Zone['art'])} aria-label="Art der neuen Zone">
          {ZONE_KINDS.map(([a, n]) => (
            <option key={a} value={a}>
              {n}
            </option>
          ))}
        </select>
        <button type="submit">Anlegen</button>
      </form>
      {map.zonen.some((z) => z.felder.length === 0) && <p className="warn">Zonen ohne Felder lassen sich nicht speichern.</p>}
    </div>
  )
}

function NewMap({ ids, onAnlegen: onCreate }: { ids: string[]; onAnlegen: (k: GameMap) => void }) {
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
          {[...content.gelaende.values()].map((g) => (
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

function Resize({ onAnwenden: onApply }: { onAnwenden: (r: Edges, fill: string) => void }) {
  const [r, setR] = useState<Edges>({ oben: 0, unten: 0, links: 0, rechts: 0 })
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
          {tile('oben', 'Oben')}
          {tile('unten', 'Unten')}
          {tile('links', 'Links')}
          {tile('rechts', 'Rechts')}
        </div>
        <label>
          Neue Felder
          <select value={fill} onChange={(e) => setFill(e.target.value)}>
            {[...content.gelaende.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!r.oben && !r.unten && !r.links && !r.rechts}
          onClick={() => {
            onApply(r, fill)
            setR({ oben: 0, unten: 0, links: 0, rechts: 0 })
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
  setzen: set,
  einpassen: fit,
}: {
  a: NonNullable<GameMap['vorlageAusrichtung']>
  setzen: (a: NonNullable<GameMap['vorlageAusrichtung']>) => void
  einpassen: () => void
}) {
  const num = (k: 'x' | 'y' | 'breite', label: string, step: number) => (
    <label>
      {label}
      <input
        type="number"
        step={step}
        value={Math.round(a[k] * 100) / 100}
        onChange={(e) => set({ ...a, [k]: k === 'breite' ? Math.max(0.5, Number(e.target.value)) : Number(e.target.value) })}
      />
    </label>
  )
  return (
    <div className="aktionen">
      <div className="raster-2">
        {num('x', 'Versatz x (Felder)', 0.25)}
        {num('y', 'Versatz y (Felder)', 0.25)}
        {num('breite', 'Breite (Felder)', 0.25)}
        <label>
          Deckkraft
          <input type="range" min={0} max={1} step={0.05} value={a.deckkraft} onChange={(e) => set({ ...a, deckkraft: Number(e.target.value) })} />
        </label>
      </div>
      <button onClick={fit}>Auf Kartenbreite einpassen</button>
    </div>
  )
}

function MapDelete({ id, onGeloescht: onDeleted, setMeldung: setMessage }: { id: string; onGeloescht: () => void; setMeldung: (m: { text: string }) => void }) {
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
            await api.karteLoeschen(id)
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
  karte: map,
  bilder: images,
  neu: isNew,
  aendern: change,
  setMeldung: setMessage,
}: {
  karte: GameMap
  bilder: Record<string, number>
  neu: boolean
  aendern: (f: (k: GameMap) => GameMap) => void
  setMeldung: (t: string | null) => void
}) {
  const key = `karte_${map.id}`
  const here = !!images[key]
  return (
    <details className="panel klappe" open={!!map.bild || undefined}>
      <summary>Kartenbild{map.bild && here ? ' (an)' : ''}</summary>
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
                  await api.bildHochladen(key, file)
                  if (!map.bild) change((k) => ({ ...k, bild: { gelaende: 0.25 } }))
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
                  .bildLoeschen(key)
                  .then(() =>
                    change((k) => {
                      const { bild: _b, ...rest } = k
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
      {map.bild && (
        <label>
          Geländefarben darüber: {Math.round((map.bild.gelaende ?? 0.25) * 100)} %
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={map.bild.gelaende ?? 0.25}
            onChange={(e) => change((k) => ({ ...k, bild: { gelaende: Number(e.target.value) } }))}
          />
        </label>
      )}
      {map.bild && !here && <p className="warn">Das Bild fehlt in daten/bilder/ – neu hochladen.</p>}
    </details>
  )
}
