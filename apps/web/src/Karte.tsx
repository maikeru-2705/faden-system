/**
 * Die Kachelkarte als SVG (E-63, UI-Überarbeitung E-89/E-90): Gelände, Objekte, Bereiche, Einheiten.
 * Zoomen/Verschieben, Hinweiskarte beim Überfahren, gleitende Marken, Porträts, Werkzeugleiste,
 * Platz für das Befehlsmenü neben einer Einheit.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { terrainAt } from '@faden/content'
import { hiddenTiles, STATUS_NAME, STATUS_TEXT, type UnitState, type GameState, type StatusKind } from '@faden/game'
import { torporEffect } from './erklaerungen.ts'
import { content, TERRAIN_STYLE } from './inhalt.ts'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from './KartenGrafik.tsx'
import { useMapView } from './kartenAnsicht.ts'
import { useStableCallback } from './hooks/useStableCallback.ts'
import { Symbol } from './Symbol.tsx'

export interface Areas {
  movement: Set<string>
  attack: Set<string>
  /** Stabreichweite von allen erreichbaren Feldern (grün). */
  healing?: Set<string>
  threat: Set<string>
  targets: Set<string>
  /** Erkundung (E-134): Zielfelder gelten, werden aber nicht eingefärbt; nur das Feld unter der Maus zeigt, ob es geht. */
  withoutColor?: boolean
}

interface Props {
  state: GameState
  selection: string | null
  areas: Areas
  controllable: (e: UnitState) => boolean
  onTile: (x: number, y: number) => void
  onUnit: (id: string) => void
  images: Record<string, number>
  showThreat: boolean
  setShowThreat: (v: boolean) => void
  /** Eigene Einheiten als Schnellwahl oben links. */
  own: UnitState[]
  /** Befehlsmenü oder Vorhersage neben einem Feld (E-90). */
  menu?: { x: number; y: number; content: ReactNode } | null
  emptyText: string
  /** Gambit-Vorschau: betroffene Felder (E-96). */
  preview?: string[] | null
  /** Kurz eingeblendete Treffer (Blitz + Zahl) je Einheit (E-90). */
  hits?: Record<string, { text: string; crit: boolean; n: number }>
  /** SL sieht verdeckte Bereiche schraffiert und alles darauf; Spieler sehen dort nichts (E-132). */
  isGm?: boolean
  /** Liegt über der ganzen Karte und sperrt sie (Sieg/Niederlage, E-138). */
  overlay?: ReactNode
}

/** Wie lange eine besiegte Einheit auf der Karte vergeht (E-139), in ms. */
export const FADE_OUT_MS = 1300

/**
 * Besiegte vergehen (E-139), wie in Fire Emblem: Wer eben noch auf der Karte stand und jetzt vom Feld ist
 * (gefallen, zurückgezogen), bleibt kurz als Geist stehen, leuchtet auf und wird durchsichtig.
 * Nicht beim Kartenwechsel oder Ende der Begegnung (dann sind die Einheiten ganz weg).
 */
function useFading(gameState: GameState, visible: UnitState[]) {
  const before = useRef({ map: gameState.map, units: new Map(visible.map((e) => [e.id, e])) })
  // The visible units of the latest render; read when the state changes (not a reason to re-run by itself)
  const current = useRef(visible)
  current.current = visible
  const [ghosts, setGhosts] = useState<UnitState[]>([])
  const timer = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const old = before.current
    before.current = { map: gameState.map, units: new Map(current.current.map((e) => [e.id, e])) }
    if (old.map !== gameState.map) return
    const away = [...old.units.values()].filter((e) => gameState.units[e.id] && !gameState.units[e.id]!.active)
    if (!away.length) return
    const ids = new Set(away.map((e) => e.id))
    setGhosts((g) => [...g.filter((x) => !ids.has(x.id)), ...away.map((e) => ({ ...e, hp: 0 }))])
    const t = setTimeout(() => {
      timer.current.delete(t)
      setGhosts((g) => g.filter((x) => !ids.has(x.id)))
    }, FADE_OUT_MS)
    timer.current.add(t)
  }, [gameState.map, gameState.units])
  useEffect(() => {
    const running = timer.current
    return () => running.forEach(clearTimeout)
  }, [])
  return ghosts
}

export const imageKey = (e: UnitState) => (e.source.kind === 'character' ? `figur_${e.source.id}` : `gegner_${e.source.template}`)

export function GameMap(p: Props) {
  const map = p.state.map ? content.maps.get(p.state.map) : undefined
  if (!map) {
    return (
      <div className="karte-leer">
        <p>{p.emptyText}</p>
      </div>
    )
  }
  return <MapSurface {...p} map={map} />
}

function MapSurface({
  state: gameState,
  selection: selection,
  areas: areas,
  controllable: controllable,
  onTile: onTile,
  onUnit: onUnit,
  images: images,
  showThreat: showThreat,
  setShowThreat: setShowThreat,
  own: own,
  menu: menu,
  hits: hits,
  preview: preview,
  map: map,
  isGm: isGm,
  overlay: overlayLayer,
}: Props & { map: NonNullable<ReturnType<typeof content.maps.get>> }) {
  const width = map.rows[0]!.length
  const height = map.rows.length
  const view = useMapView(width * Z, height * Z, { minWidth: 6 * Z })
  const frame = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; y: number; px: number; py: number } | null>(null)
  const [menuPos, setMenuPos] = useState<{ top: number; rechts: boolean } | null>(null)
  // Erkundung (E-132): verdeckte Felder; Spieler sehen dort keine Einheiten
  const hidden = useMemo(() => hiddenTiles(content, gameState), [gameState])
  // Tiles keep their memo only with a handler that does not change on every render of the game screen
  const onTileStable = useStableCallback(onTile)
  const units = Object.values(gameState.units).filter((e) => e.active && (isGm || !hidden.has(`${e.x},${e.y}`)))
  const targetZones = map.zones.filter((z) => z.kind === 'target')

  // Befehlsmenü auf der Seite der Karte, die der Einheit gegenüberliegt (verdeckt keine Nachbarfelder), auf ihrer Höhe
  useLayoutEffect(() => {
    if (!menu || !view.svgRef.current || !frame.current) return setMenuPos(null)
    const m = view.svgRef.current.getScreenCTM()
    const r = frame.current.getBoundingClientRect()
    if (!m) return
    const pt = view.svgRef.current.createSVGPoint()
    pt.x = (menu.x + 0.5) * Z
    pt.y = menu.y * Z
    const p = pt.matrixTransform(m)
    setMenuPos({ top: Math.max(60, Math.min(r.height - 260, p.y - r.top - 20)), rechts: p.x - r.left < r.width / 2 })
  }, [menu, view.viewBox, view.svgRef])

  const hoverUnit = hover ? units.find((e) => e.x === hover.x && e.y === hover.y) : undefined
  const ghosts = useFading(gameState, units)
  const hoverTerrain = hover ? terrainAt(content, map, hover.x, hover.y) : undefined

  return (
    <div className="karte-rahmen" ref={frame}>
      <svg
        ref={view.svgRef}
        className="karte"
        viewBox={view.viewBox}
        role="img"
        aria-label={`Karte ${map.name}, ${width} mal ${height} Felder`}
        {...view.handler}
        onPointerMove={(e) => {
          view.handler.onPointerMove(e)
          if (e.pointerType === 'touch') return
          const pt = view.svgPoint(e.clientX, e.clientY)
          const x = Math.floor(pt.x / Z)
          const y = Math.floor(pt.y / Z)
          const r = frame.current!.getBoundingClientRect()
          const onTop = x >= 0 && y >= 0 && x < width && y < height
          // Only a new tile is news: re-rendering the map on every pixel of mouse movement made it sluggish
          setHover((old) => (!onTop ? null : old && old.x === x && old.y === y ? old : { x, y, px: e.clientX - r.left, py: e.clientY - r.top }))
        }}
        onPointerLeave={() => setHover(null)}
      >
        <PatternDefs />
        <TerrainTiles map={map} onTile={onTileStable} image={mapImageUrl(map, images)} />
        <Grid width={width} height={height} />

        {isGm &&
          [...hidden].map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return <rect key={`n${k}`} className="nebel-sl" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none" />
          })}

        {targetZones.flatMap((z) =>
          z.tiles.map(([x, y]) => (
            <rect key={`z${z.id}${x},${y}`} className="zone-target" x={x * Z + 2} y={y * Z + 2} width={Z - 4} height={Z - 4} pointerEvents="none" />
          )),
        )}

        {/* Kristallwolken (E-98) */}
        {(gameState.clouds ?? []).flatMap((w) =>
          w.tiles.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`w${w.id}${k}`} className="wolke" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none">
                <title>{`Kristallwolke (${w.source}) bis Ende Runde ${w.untilRound}: Erstarrung beim Betreten und zu Phasenbeginn, Treffer −10`}</title>
              </rect>
            )
          }),
        )}

        {/* Angekündigte Seiten (E-124): leuchten für alle bis zur Ausführung */}
        {(gameState.announcements ?? []).flatMap((a) =>
          a.tiles.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`a${a.id}${k}`} className="angekuendigt" x={x * Z + 1} y={y * Z + 1} width={Z - 2} height={Z - 2} pointerEvents="none">
                <title>{`Angekündigt: ${content.abilities.get(a.ability)?.name ?? a.ability} (${gameState.units[a.from]?.name ?? ''}) – trifft in der nächsten Gegnerphase`}</title>
              </rect>
            )
          }),
        )}

        {/* Türen, Truhen, Hebel (E-86) */}
        {map.objects
          .filter((o) => ['door', 'chest', 'lever'].includes(o.kind))
          .map((o) => {
            const open = gameState.opened.includes(`${o.tile[0]},${o.tile[1]}`)
            const x = o.tile[0] * Z
            const y = o.tile[1] * Z
            const closed = o.kind === 'door' ? o.closed && !open : !open
            return (
              <g key={`o${o.tile}`} className={`objekt ${o.kind} ${closed ? 'zu' : 'offen'}`} pointerEvents="none">
                {o.kind === 'door' &&
                  (closed ? (
                    <rect x={x + 3} y={y + Z / 2 - 6} width={Z - 6} height={12} rx={2} />
                  ) : (
                    <rect x={x + 3} y={y + 3} width={6} height={Z - 6} rx={2} />
                  ))}
                {o.kind === 'chest' && <rect x={x + 9} y={y + 13} width={Z - 18} height={Z - 22} rx={3} />}
                {o.kind === 'lever' && <line x1={x + Z / 2} y1={y + Z - 8} x2={closed ? x + 10 : x + Z - 10} y2={y + 9} />}
                {o.locked && closed && <circle cx={x + Z - 8} cy={y + 8} r={4} className="schloss-punkt" />}
              </g>
            )
          })}

        {[...areas.threat].map((k) => overlay(k, 'bereich-bedrohung', onTile))}
        {[...(areas.healing ?? [])].filter((k) => !areas.movement.has(k) && !areas.attack.has(k)).map((k) => overlay(k, 'bereich-healing', onTile))}
        {[...areas.attack].filter((k) => !areas.movement.has(k)).map((k) => overlay(k, 'bereich-angriff', onTile))}
        {!areas.withoutColor && [...areas.movement].map((k) => overlay(k, 'bereich-movement', onTile))}
        {[...areas.targets].map((k) => overlay(k, 'bereich-target', onTile))}
        {(preview ?? []).map((k) => overlay(k, 'bereich-gambit', onTile))}

        {ghosts.map((e) => (
          <Marker key={`geist-${e.id}`} e={e} selected={false} controllable={false} fading image={images[imageKey(e)]} hits={hits?.[e.id]} onClick={() => {}} />
        ))}
        {units.map((e) => (
          <Marker
            key={e.id}
            e={e}
            selected={e.id === selection}
            controllable={controllable(e)}
            image={images[imageKey(e)]}
            hits={hits?.[e.id]}
            onClick={() => onUnit(e.id)}
          />
        ))}
        {hover && (
          <rect
            className={`karte-zeiger ${areas.withoutColor ? (areas.movement.has(`${hover.x},${hover.y}`) ? 'target' : 'gesperrt') : ''}`}
            x={hover.x * Z}
            y={hover.y * Z}
            width={Z}
            height={Z}
            pointerEvents="none"
          />
        )}
      </svg>

      {/* Werkzeugleiste und Schnellwahl auf der Karte */}
      <div className="karte-werkzeuge" role="toolbar" aria-label="Kartenansicht">
        <button className="symbol" onClick={view.zoomIn} aria-label="Hineinzoomen" title="Hineinzoomen (Mausrad)">
          <Symbol name="plus" />
        </button>
        <button className="symbol" onClick={view.zoomOut} aria-label="Herauszoomen" title="Herauszoomen (Mausrad)">
          <Symbol name="minus" />
        </button>
        <button className="symbol" onClick={view.fit} aria-label="Ganze Karte zeigen" title="Ganze Karte zeigen" disabled={!view.zoomed}>
          <Symbol name="fit" />
        </button>
        <button
          className={`symbol ${showThreat ? 'aktiv' : ''}`}
          aria-pressed={showThreat}
          onClick={() => setShowThreat(!showThreat)}
          aria-label="Bedrohung der Gegner zeigen"
          title="Bedrohung zeigen: wohin die Gegner kommen"
        >
          <Symbol name="eye" />
        </button>
      </div>
      {own.length > 0 && (
        <div className="karte-eigene" aria-label="Eigene Einheiten">
          {own.map((e) => (
            <button key={e.id} className={`chip-einheit ${e.id === selection ? 'gewaehlt' : ''} ${e.hasActed ? 'fertig' : ''}`} onClick={() => onUnit(e.id)}>
              <span className="chip-name">{e.name}</span>
              <span className="chip-hp">
                <span style={{ width: `${Math.max(0, (e.hp / e.maxHp) * 100)}%` }} />
              </span>
            </button>
          ))}
        </div>
      )}
      {hover && !menu && (
        <div className="karte-hinweis" style={{ left: hover.px + 14, top: hover.py + 14 }} role="tooltip">
          {hoverUnit && (
            <div className={`hinweis-einheit ${hoverUnit.side}`}>
              <strong>{hoverUnit.name}</strong> {hoverUnit.hp}/{hoverUnit.maxHp} HP
              {hoverUnit.torpor > 0 && ` · Erstarrung ${hoverUnit.torpor} (${torporEffect(hoverUnit.torpor)})`}
              {hoverUnit.downed && ' · am Boden'}
              {hoverUnit.barrier &&
                ` · Kreise ${hoverUnit.barrier.circles}${hoverUnit.barrier.sealed ? ' (versiegelt)' : ` · äußerer ${hoverUnit.barrier.points}/${hoverUnit.barrier.max}`}`}
              {(hoverUnit.statuses ?? []).map((z) => (
                <div key={z.kind} className={`hinweis-zustand z-${z.kind}`}>
                  {STATUS_NAME[z.kind]}: {STATUS_TEXT[z.kind]}
                  {z.until ? ` (bis Ende ${z.until.phase === 'player' ? 'Spieler' : 'Gegner'}phase R${z.until.round})` : ''}
                </div>
              ))}
              {(hoverUnit.rest ?? 0) > 0 && hoverUnit.hasActed && <div className="hinweis">kann noch {hoverUnit.rest} Felder ziehen</div>}
            </div>
          )}
          <div className="hinweis-gelaende">
            <span className="farbprobe" style={{ background: TERRAIN_STYLE[hoverTerrain?.id ?? 'ebene']?.fill }} />
            {hoverTerrain?.name ?? '?'}{' '}
            <span className="hinweis">
              [{hover.x}, {hover.y}]
            </span>
            {isGm && hidden.has(`${hover.x},${hover.y}`) && <span className="hinweis"> · verdeckt</span>}
            {gameState.clouds?.some((w) => w.tiles.includes(`${hover.x},${hover.y}`)) && <span className="hinweis-zustand"> · Kristallwolke</span>}
          </div>
          {hoverTerrain && (hoverTerrain.bonus.avoid || hoverTerrain.bonus.def || hoverTerrain.bonus.res) ? (
            <div className="hinweis">
              {[
                hoverTerrain.bonus.avoid ? `Ausweichen ${plus(hoverTerrain.bonus.avoid)}` : '',
                hoverTerrain.bonus.def ? `Def ${plus(hoverTerrain.bonus.def)}` : '',
                hoverTerrain.bonus.res ? `Res ${plus(hoverTerrain.bonus.res)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          ) : null}
        </div>
      )}
      {menu && menuPos && (
        <div className={`karte-menue ${menuPos.rechts ? 'rechts' : 'links'}`} style={{ top: menuPos.top }}>
          {menu.content}
        </div>
      )}
      {overlayLayer}
    </div>
  )
}

const plus = (n: number) => (n > 0 ? `+${n}` : `${n}`)
const STATUS_ABBREVIATIONS: Record<StatusKind, string> = { rooted: 'F', incapacitated: 'H', burdened: 'B', marked: '!', empowered: '+' }

function overlay(k: string, classId: string, onTile: (x: number, y: number) => void) {
  const [x, y] = k.split(',').map(Number) as [number, number]
  return <rect key={`${classId}${k}`} className={classId} x={x * Z} y={y * Z} width={Z} height={Z} onClick={() => onTile(x, y)} />
}

/** Marke einer Einheit; gleitet beim Bewegen (CSS-Übergang auf transform). */
function Marker({
  e,
  selected: selected,
  controllable: controllable,
  image: image,
  hits: hits,
  onClick,
  fading: fading = false,
}: {
  e: UnitState
  selected: boolean
  controllable: boolean
  image?: number
  hits?: { text: string; crit: boolean; n: number }
  onClick: () => void
  fading?: boolean
}) {
  const share = Math.max(0, Math.min(1, e.hp / e.maxHp))
  const classId = [
    'marke',
    e.side,
    e.hasActed ? 'fertig' : '',
    e.downed ? 'am-boden' : '',
    selected ? 'gewaehlt' : '',
    controllable ? 'steuerbar' : '',
    fading ? 'vergeht' : '',
  ].join(' ')
  const c = Z / 2
  const clipId = `clip-${fading ? 'g' : ''}${e.id.replace(/[^a-z0-9]/gi, '')}`
  return (
    <g
      className={classId}
      data-id={e.id}
      style={{ transform: `translate(${e.x * Z}px, ${e.y * Z}px)` }}
      onClick={(ev) => (ev.stopPropagation(), onClick())}
      // Reachable with Tab and usable with Enter/Space, like the buttons around the map
      tabIndex={fading ? undefined : 0}
      onKeyDown={(ev) => {
        if (fading || (ev.key !== 'Enter' && ev.key !== ' ')) return
        ev.preventDefault()
        ev.stopPropagation()
        onClick()
      }}
      role={fading ? undefined : 'button'}
      aria-hidden={fading || undefined}
      aria-label={fading ? undefined : `${e.name}, ${e.hp} von ${e.maxHp} HP`}
    >
      <title>{`${e.name} – ${e.hp}/${e.maxHp} HP${e.torpor ? ` · Erstarrung ${e.torpor}` : ''}`}</title>
      <circle cx={c} cy={c - 2} r={15} className="marke-kreis" />
      {image ? (
        <>
          <clipPath id={clipId}>
            <circle cx={c} cy={c - 2} r={13} />
          </clipPath>
          <image
            href={`/api/images/${imageKey(e)}?v=${image}`}
            x={c - 13}
            y={c - 15}
            width={26}
            height={30}
            preserveAspectRatio="xMidYMin slice"
            clipPath={`url(#${clipId})`}
          />
        </>
      ) : (
        <text x={c} y={c + 2} className="marke-text">
          {e.abbreviation}
        </text>
      )}
      <rect x={5} y={Z - 7} width={Z - 10} height={4} className="hp-hinten" />
      <rect x={5} y={Z - 7} width={(Z - 10) * share} height={4} className="hp-vorn" />
      {Array.from({ length: e.torpor }, (_, i) => (
        <circle key={i} cx={6 + i * 6} cy={6} r={2.5} className="erstarrung-punkt" />
      ))}
      {e.carries && (
        <g className="traegt-marke">
          <title>trägt jemanden</title>
          <circle cx={Z - 7} cy={Z - 14} r={6} />
          <text x={Z - 7} y={Z - 13}>
            +
          </text>
        </g>
      )}
      {hits && (
        <g key={hits.n} className={`treffer ${hits.crit ? 'krit' : ''} ${hits.text === 'Verfehlt' ? 'verfehlt' : ''}`} pointerEvents="none">
          <circle cx={c} cy={c - 2} r={16} className="treffer-blitz" />
          <text x={c} y={4} className="treffer-zahl">
            {hits.text}
          </text>
        </g>
      )}
      {(e.statuses ?? []).slice(0, 3).map((z, i) => (
        <g key={z.kind} className={`zustand-marke z-${z.kind}`} transform={`translate(${Z - 8 - i * 11}, 8)`}>
          <title>{STATUS_NAME[z.kind]}</title>
          <circle r={5.5} />
          <text y={0.5}>{STATUS_ABBREVIATIONS[z.kind]}</text>
        </g>
      ))}
      {e.downed?.kind === 'countdown' && (
        <text x={Z - 7} y={12} className="countdown">
          {e.downed.remaining}
        </text>
      )}
    </g>
  )
}
