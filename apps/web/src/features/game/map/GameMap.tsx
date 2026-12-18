/**
 * The tile map as SVG (E-63, UI rework E-89/E-90): terrain, objects, areas, units.
 * Zoom/pan, hover tooltip, sliding markers, portraits, toolbar,
 * room for the command menu next to a unit.
 */
import { useImages } from '../../../lib/gameContext.tsx'
import { GameIcon } from '../../../components/GameIcon.tsx'
import { STATUS_ICON } from '../../../lib/gameIcons.ts'
import { imageKey } from '../../../lib/unitImage.ts'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { terrainAt } from '@faden/content'
import { adjacentBond, counterName, countersText, hiddenTiles, raisedCounters, STATUS_NAME, STATUS_TEXT, type UnitState, type GameState } from '@faden/game'
import { counterEffect } from '../../../lib/explanations.ts'
import { content, TERRAIN_STYLE } from '../../../lib/content.ts'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from './MapGraphics.tsx'
import { useMapView } from './useMapView.ts'
import { useStableCallback } from '../../../hooks/useStableCallback.ts'
import { Icon } from '../../../components/Icon.tsx'
import { imageUrl } from '../../../lib/api.ts'

export interface Areas {
  movement: Set<string>
  attack: Set<string>
  /** Staff range from all reachable tiles (green). */
  healing?: Set<string>
  threat: Set<string>
  targets: Set<string>
  /** Exploration (E-134): target tiles are valid but not tinted; only the tile under the mouse shows whether it works. */
  withoutColor?: boolean
}

interface Props {
  state: GameState
  selection: string | null
  areas: Areas
  controllable: (e: UnitState) => boolean
  onTile: (x: number, y: number) => void
  onUnit: (id: string) => void
  showThreat: boolean
  setShowThreat: (v: boolean) => void
  /** Own units as quick select at the top left. */
  own: UnitState[]
  /** Command menu or forecast next to a tile (E-90). */
  menu?: { x: number; y: number; content: ReactNode } | null
  emptyText: string
  /** Gambit preview: affected tiles (E-96). */
  preview?: string[] | null
  /** Briefly shown hits (flash + number) per unit (E-90). */
  hits?: Record<string, { text: string; crit: boolean; n: number }>
  /** The GM sees hidden areas hatched and everything on them; players see nothing there (E-132). */
  isGm?: boolean
  /** Covers the whole map and locks it (victory/defeat, E-138). */
  overlay?: ReactNode
}

/** How long a defeated unit fades on the map (E-139), in ms. */
export const FADE_OUT_MS = 1300

/**
 * Defeated units fade (E-139), as in Fire Emblem: whoever was just on the map and is now off the field
 * (fallen, withdrawn) stays briefly as a ghost, lights up and turns transparent.
 * Not on a map change or the end of the encounter (then the units are gone entirely).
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

export function GameMap(p: Props) {
  const map = p.state.map ? content.maps.get(p.state.map) : undefined
  if (!map) {
    return (
      <div className="map-empty">
        <p>{p.emptyText}</p>
      </div>
    )
  }
  return <MapSurface {...p} map={map} />
}

function MapSurface({
  state: gameState,
  selection,
  areas,
  controllable,
  onTile,
  onUnit,
  showThreat,
  setShowThreat,
  own,
  menu,
  hits,
  preview,
  map,
  isGm,
  overlay: overlayLayer,
}: Props & { map: NonNullable<ReturnType<typeof content.maps.get>> }) {
  const images = useImages()
  const width = map.rows[0]!.length
  const height = map.rows.length
  const view = useMapView(width * Z, height * Z, { minWidth: 6 * Z })
  const frame = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; y: number; px: number; py: number } | null>(null)
  const [menuPos, setMenuPos] = useState<{ top: number; right: boolean } | null>(null)
  // Exploration (E-132): hidden tiles; players see no units there
  const hidden = useMemo(() => hiddenTiles(content, gameState), [gameState])
  // Tiles keep their memo only with a handler that does not change on every render of the game screen
  const onTileStable = useStableCallback(onTile)
  // Same for markers: with a stable handler only a unit that changed re-renders (not all on every pan step)
  const onUnitStable = useStableCallback(onUnit)
  const units = Object.values(gameState.units).filter((e) => e.active && (isGm || !hidden.has(`${e.x},${e.y}`)))
  const targetZones = map.zones.filter((z) => z.kind === 'target')

  // Command menu on the side of the map opposite the unit (covers no neighboring tiles), at its height
  useLayoutEffect(() => {
    if (!menu || !view.svgRef.current || !frame.current) return setMenuPos(null)
    const m = view.svgRef.current.getScreenCTM()
    const r = frame.current.getBoundingClientRect()
    if (!m) return
    const pt = view.svgRef.current.createSVGPoint()
    pt.x = (menu.x + 0.5) * Z
    pt.y = menu.y * Z
    const p = pt.matrixTransform(m)
    setMenuPos({ top: Math.max(60, Math.min(r.height - 260, p.y - r.top - 20)), right: p.x - r.left < r.width / 2 })
  }, [menu, view.viewBox, view.svgRef])

  // Keyboard: arrows move a cursor over the tiles, Enter acts like a click, Escape puts it away
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.target !== ev.currentTarget) return
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const d = step[ev.key]
    if (d) {
      ev.preventDefault()
      const from = cursor ?? (selection && gameState.units[selection] ? gameState.units[selection] : { x: 0, y: 0 })
      const first = cursor === null
      setCursor({ x: Math.max(0, Math.min(width - 1, from.x + (first ? 0 : d[0]))), y: Math.max(0, Math.min(height - 1, from.y + (first ? 0 : d[1]))) })
    } else if ((ev.key === 'Enter' || ev.key === ' ') && cursor) {
      ev.preventDefault()
      const there = units.find((e) => e.x === cursor.x && e.y === cursor.y)
      if (there) onUnit(there.id)
      else onTileStable(cursor.x, cursor.y)
    } else if (ev.key === 'Escape') setCursor(null)
  }
  const cursorUnit = cursor ? units.find((e) => e.x === cursor.x && e.y === cursor.y) : undefined
  const cursorTerrain = cursor ? terrainAt(content, map, cursor.x, cursor.y) : undefined
  const hoverUnit = hover ? units.find((e) => e.x === hover.x && e.y === hover.y) : undefined
  const ghosts = useFading(gameState, units)
  const hoverTerrain = hover ? terrainAt(content, map, hover.x, hover.y) : undefined

  return (
    <div
      className="map-frame"
      ref={frame}
      tabIndex={0}
      role="group"
      aria-label="Karte. Pfeiltasten wählen ein Feld, Enter wirkt wie ein Klick."
      onKeyDown={onKey}
      onBlur={() => setCursor(null)}
    >
      <svg
        ref={view.svgRef}
        className="map"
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
            return <rect key={`n${k}`} className="fog-gm" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none" />
          })}

        {targetZones.flatMap((z) =>
          z.tiles.map(([x, y]) => (
            <rect key={`z${z.id}${x},${y}`} className="zone-target" x={x * Z + 2} y={y * Z + 2} width={Z - 4} height={Z - 4} pointerEvents="none" />
          )),
        )}

        {/* Lingering clouds (E-98) */}
        {(gameState.clouds ?? []).flatMap((w) =>
          w.tiles.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`w${w.id}${k}`} className="cloud" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none">
                <title>{`${w.name} (${w.source}) bis Ende Runde ${w.untilRound}: ${counterName(content, w.counter)} beim Betreten und zu Phasenbeginn${w.hit ? `, Treffer ${w.hit > 0 ? '+' : '−'}${Math.abs(w.hit)}` : ''}`}</title>
              </rect>
            )
          }),
        )}

        {/* Announced sides (E-124): glow for everyone until executed */}
        {(gameState.announcements ?? []).flatMap((a) =>
          a.tiles.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`a${a.id}${k}`} className="announced" x={x * Z + 1} y={y * Z + 1} width={Z - 2} height={Z - 2} pointerEvents="none">
                <title>{`Angekündigt: ${content.abilities.get(a.ability)?.name ?? a.ability} (${gameState.units[a.from]?.name ?? ''}) – trifft in der nächsten Gegnerphase`}</title>
              </rect>
            )
          }),
        )}

        {/* Doors, chests, levers (E-86) */}
        {map.objects
          .filter((o) => ['door', 'chest', 'lever'].includes(o.kind))
          .map((o) => {
            const open = gameState.opened.includes(`${o.tile[0]},${o.tile[1]}`)
            const x = o.tile[0] * Z
            const y = o.tile[1] * Z
            const closed = o.kind === 'door' ? o.closed && !open : !open
            return (
              <g key={`o${o.tile}`} className={`object ${o.kind} ${closed ? 'closed' : 'open'}`} pointerEvents="none">
                {o.kind === 'door' &&
                  (closed ? (
                    <rect x={x + 3} y={y + Z / 2 - 6} width={Z - 6} height={12} rx={2} />
                  ) : (
                    <rect x={x + 3} y={y + 3} width={6} height={Z - 6} rx={2} />
                  ))}
                {o.kind === 'chest' && <rect x={x + 9} y={y + 13} width={Z - 18} height={Z - 22} rx={3} />}
                {o.kind === 'lever' && <line x1={x + Z / 2} y1={y + Z - 8} x2={closed ? x + 10 : x + Z - 10} y2={y + 9} />}
                {o.locked && closed && <circle cx={x + Z - 8} cy={y + 8} r={4} className="lock-dot" />}
              </g>
            )
          })}

        {[...areas.threat].map((k) => overlay(k, 'area-threat', onTileStable))}
        {[...(areas.healing ?? [])].filter((k) => !areas.movement.has(k) && !areas.attack.has(k)).map((k) => overlay(k, 'area-healing', onTileStable))}
        {[...areas.attack].filter((k) => !areas.movement.has(k)).map((k) => overlay(k, 'area-attack', onTileStable))}
        {!areas.withoutColor && [...areas.movement].map((k) => overlay(k, 'area-movement', onTileStable))}
        {[...areas.targets].map((k) => overlay(k, 'area-target', onTileStable))}
        {(preview ?? []).map((k) => overlay(k, 'area-gambit', onTileStable))}

        {ghosts.map((e) => (
          <Marker key={`ghost-${e.id}`} e={e} selected={false} controllable={false} fading image={images[imageKey(e)]} hits={hits?.[e.id]} onUnit={ignore} />
        ))}
        {units.map((e) => (
          <Marker
            key={e.id}
            e={e}
            selected={e.id === selection}
            controllable={controllable(e)}
            image={images[imageKey(e)]}
            hits={hits?.[e.id]}
            bond={adjacentBond(gameState, e.id)?.rank}
            onUnit={onUnitStable}
          />
        ))}
        {cursor && <rect className="map-pointer keyboard" x={cursor.x * Z} y={cursor.y * Z} width={Z} height={Z} pointerEvents="none" />}
        {hover && (
          <rect
            className={`map-pointer ${areas.withoutColor ? (areas.movement.has(`${hover.x},${hover.y}`) ? 'target' : 'locked') : ''}`}
            x={hover.x * Z}
            y={hover.y * Z}
            width={Z}
            height={Z}
            pointerEvents="none"
          />
        )}
      </svg>

      <span className="visually-hidden" aria-live="polite">
        {cursor &&
          `Feld ${cursor.x}, ${cursor.y}: ${cursorTerrain?.name ?? ''}${cursorUnit ? `, ${cursorUnit.name} ${cursorUnit.hp} von ${cursorUnit.maxHp} HP` : ''}`}
      </span>
      {/* Toolbar and quick select on the map */}
      <div className="map-tools" role="toolbar" aria-label="Kartenansicht">
        <button className="symbol" onClick={view.zoomIn} aria-label="Hineinzoomen" title="Hineinzoomen (Mausrad)">
          <Icon name="plus" />
        </button>
        <button className="symbol" onClick={view.zoomOut} aria-label="Herauszoomen" title="Herauszoomen (Mausrad)">
          <Icon name="minus" />
        </button>
        <button className="symbol" onClick={view.fit} aria-label="Ganze Karte zeigen" title="Ganze Karte zeigen" disabled={!view.zoomed}>
          <Icon name="fit" />
        </button>
        <button
          className={`symbol ${showThreat ? 'active' : ''}`}
          aria-pressed={showThreat}
          onClick={() => setShowThreat(!showThreat)}
          aria-label="Bedrohung der Gegner zeigen"
          title="Bedrohung zeigen: wohin die Gegner kommen"
        >
          <Icon name="eye" />
        </button>
      </div>
      {own.length > 0 && (
        <div className="map-own" aria-label="Eigene Einheiten">
          {own.map((e) => (
            <button key={e.id} className={`chip-unit ${e.id === selection ? 'selected' : ''} ${e.hasActed ? 'finished' : ''}`} onClick={() => onUnit(e.id)}>
              <span className="chip-name">{e.name}</span>
              <span className="chip-hp">
                <span style={{ width: `${Math.max(0, (e.hp / e.maxHp) * 100)}%` }} />
              </span>
            </button>
          ))}
        </div>
      )}
      {hover && !menu && (
        <div className="map-hint" style={{ left: hover.px + 14, top: hover.py + 14 }} role="tooltip">
          {hoverUnit && (
            <div className={`hint-unit ${hoverUnit.side}`}>
              <strong>{hoverUnit.name}</strong> {hoverUnit.hp}/{hoverUnit.maxHp} HP
              {raisedCounters(content, hoverUnit).map(({ def, value }) => ` · ${def.name} ${value} (${counterEffect(def, value)})`)}
              {hoverUnit.downed && ' · am Boden'}
              {hoverUnit.barrier &&
                ` · Kreise ${hoverUnit.barrier.circles}${hoverUnit.barrier.sealed ? ' (versiegelt)' : ` · äußerer ${hoverUnit.barrier.points}/${hoverUnit.barrier.max}`}`}
              {(hoverUnit.statuses ?? []).map((z) => (
                <div key={z.kind} className={`hint-state z-${z.kind}`}>
                  <GameIcon name={STATUS_ICON[z.kind]} size={14} /> {STATUS_NAME[z.kind]}: {STATUS_TEXT[z.kind]}
                  {z.until ? ` (bis Ende ${z.until.phase === 'player' ? 'Spieler' : 'Gegner'}phase R${z.until.round})` : ''}
                </div>
              ))}
              {(hoverUnit.rest ?? 0) > 0 && hoverUnit.hasActed && <div className="hint">kann noch {hoverUnit.rest} Felder ziehen</div>}
            </div>
          )}
          <div className="hint-terrain">
            <span className="color-sample" style={{ background: TERRAIN_STYLE[hoverTerrain?.id ?? 'ebene']?.fill }} />
            {hoverTerrain?.name ?? '?'}{' '}
            <span className="muted">
              [{hover.x}, {hover.y}]
            </span>
            {isGm && hidden.has(`${hover.x},${hover.y}`) && <span className="muted"> · verdeckt</span>}
            {gameState.clouds
              ?.filter((w) => w.tiles.includes(`${hover.x},${hover.y}`))
              .map((w) => (
                <span key={w.id} className="hint-state">
                  {' '}
                  · {w.name}
                </span>
              ))}
          </div>
          {hoverTerrain && (hoverTerrain.bonus.avoid || hoverTerrain.bonus.def || hoverTerrain.bonus.res) ? (
            <div className="hint">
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
        <div className={`map-menu ${menuPos.right ? 'right' : 'left'}`} style={{ top: menuPos.top }}>
          {menu.content}
        </div>
      )}
      {overlayLayer}
    </div>
  )
}

const plus = (n: number) => (n > 0 ? `+${n}` : `${n}`)

function overlay(k: string, classId: string, onTile: (x: number, y: number) => void) {
  const [x, y] = k.split(',').map(Number) as [number, number]
  return <rect key={`${classId}${k}`} className={classId} x={x * Z} y={y * Z} width={Z} height={Z} onClick={() => onTile(x, y)} />
}

const ignore = () => {}

/** Marker of a unit; slides when moving (CSS transition on transform). Memoized: the map re-renders often. */
const Marker = memo(function Marker({
  e,
  selected,
  controllable,
  image,
  hits,
  bond,
  onUnit,
  fading = false,
}: {
  e: UnitState
  selected: boolean
  controllable: boolean
  image?: number
  hits?: { text: string; crit: boolean; n: number }
  /** Rank of the bond that gives this unit a bonus right now. */
  bond?: 'C' | 'B' | 'A'
  /** Called with the unit's id; must be stable, or the memo is useless. */
  onUnit: (id: string) => void
  fading?: boolean
}) {
  const onClick = () => onUnit(e.id)
  const share = Math.max(0, Math.min(1, e.hp / e.maxHp))
  const classId = [
    'marker',
    e.side,
    e.hasActed ? 'finished' : '',
    e.downed ? 'downed' : '',
    selected ? 'selected' : '',
    controllable ? 'controllable' : '',
    fading ? 'fading' : '',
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
      <title>{`${e.name} – ${e.hp}/${e.maxHp} HP${countersText(content, e) ? ` · ${countersText(content, e)}` : ''}`}</title>
      <circle cx={c} cy={c - 2} r={15} className="marker-ring" />
      {image ? (
        <>
          <clipPath id={clipId}>
            <circle cx={c} cy={c - 2} r={13} />
          </clipPath>
          <image
            href={imageUrl(imageKey(e), image, 'small')}
            x={c - 13}
            y={c - 15}
            width={26}
            height={30}
            preserveAspectRatio="xMidYMin slice"
            clipPath={`url(#${clipId})`}
          />
        </>
      ) : (
        <text x={c} y={c + 2} className="marker-text">
          {e.abbreviation}
        </text>
      )}
      <rect x={5} y={Z - 7} width={Z - 10} height={4} className="hp-rear" />
      <rect x={5} y={Z - 7} width={(Z - 10) * share} height={4} className="hp-front" />
      {raisedCounters(content, e)
        .flatMap(({ def, value }) => Array.from({ length: value }, (_, i) => `${def.id}-${i}`))
        .map((key, i) => (
          <circle key={key} cx={6 + i * 6} cy={6} r={2.5} className="counter-dot" />
        ))}
      {e.carries && (
        <g className="carrying-marker">
          <title>trägt jemanden</title>
          <circle cx={Z - 7} cy={Z - 14} r={6} />
          <text x={Z - 7} y={Z - 13}>
            +
          </text>
        </g>
      )}
      {hits && (
        <g key={hits.n} className={`hit ${hits.crit ? 'crit' : ''} ${hits.text === 'Verfehlt' ? 'missed' : ''}`} pointerEvents="none">
          <circle cx={c} cy={c - 2} r={16} className="hit-flash" />
          <text x={c} y={4} className="hit-number">
            {hits.text}
          </text>
        </g>
      )}
      {(e.statuses ?? []).slice(0, 3).map((z, i) => (
        <g key={z.kind} className={`state-marker z-${z.kind}`} transform={`translate(${Z - 8 - i * 11}, 8)`}>
          <title>{STATUS_NAME[z.kind]}</title>
          <circle r={5.5} />
          <use className="state-icon" href={`/icons/sprite.svg#${STATUS_ICON[z.kind]}`} x={-3.8} y={-3.8} width={7.6} height={7.6} />
        </g>
      ))}
      {bond && (
        <g className="bond-marker" transform={`translate(10, ${Z - 12})`}>
          <title>{`Bindung Rang ${bond}: Bonus durch den Nachbarn`}</title>
          <text>{`♥${bond}`}</text>
        </g>
      )}
      {e.downed?.kind === 'countdown' && (
        <text x={Z - 7} y={12} className="countdown">
          {e.downed.remaining}
        </text>
      )}
    </g>
  )
})
