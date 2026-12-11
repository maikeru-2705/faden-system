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
  bewegung: Set<string>
  angriff: Set<string>
  /** Stabreichweite von allen erreichbaren Feldern (grün). */
  heilung?: Set<string>
  bedrohung: Set<string>
  ziele: Set<string>
  /** Erkundung (E-134): Zielfelder gelten, werden aber nicht eingefärbt; nur das Feld unter der Maus zeigt, ob es geht. */
  ohneFarbe?: boolean
}

interface Props {
  stand: GameState
  auswahl: string | null
  bereiche: Areas
  steuerbar: (e: UnitState) => boolean
  onFeld: (x: number, y: number) => void
  onEinheit: (id: string) => void
  bilder: Record<string, number>
  bedrohungZeigen: boolean
  setBedrohungZeigen: (v: boolean) => void
  /** Eigene Einheiten als Schnellwahl oben links. */
  eigene: UnitState[]
  /** Befehlsmenü oder Vorhersage neben einem Feld (E-90). */
  menue?: { x: number; y: number; inhalt: ReactNode } | null
  leerText: string
  /** Gambit-Vorschau: betroffene Felder (E-96). */
  vorschau?: string[] | null
  /** Kurz eingeblendete Treffer (Blitz + Zahl) je Einheit (E-90). */
  treffer?: Record<string, { text: string; krit: boolean; n: number }>
  /** SL sieht verdeckte Bereiche schraffiert und alles darauf; Spieler sehen dort nichts (E-132). */
  istSl?: boolean
  /** Liegt über der ganzen Karte und sperrt sie (Sieg/Niederlage, E-138). */
  ueberlagerung?: ReactNode
}

/** Wie lange eine besiegte Einheit auf der Karte vergeht (E-139), in ms. */
export const FADE_OUT_MS = 1300

/**
 * Besiegte vergehen (E-139), wie in Fire Emblem: Wer eben noch auf der Karte stand und jetzt vom Feld ist
 * (gefallen, zurückgezogen), bleibt kurz als Geist stehen, leuchtet auf und wird durchsichtig.
 * Nicht beim Kartenwechsel oder Ende der Begegnung (dann sind die Einheiten ganz weg).
 */
function useFading(gameState: GameState, visible: UnitState[]) {
  const before = useRef({ karte: gameState.karte, einheiten: new Map(visible.map((e) => [e.id, e])) })
  // The visible units of the latest render; read when the state changes (not a reason to re-run by itself)
  const current = useRef(visible)
  current.current = visible
  const [ghosts, setGhosts] = useState<UnitState[]>([])
  const timer = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const old = before.current
    before.current = { karte: gameState.karte, einheiten: new Map(current.current.map((e) => [e.id, e])) }
    if (old.karte !== gameState.karte) return
    const away = [...old.einheiten.values()].filter((e) => gameState.einheiten[e.id] && !gameState.einheiten[e.id]!.aktiv)
    if (!away.length) return
    const ids = new Set(away.map((e) => e.id))
    setGhosts((g) => [...g.filter((x) => !ids.has(x.id)), ...away.map((e) => ({ ...e, hp: 0 }))])
    const t = setTimeout(() => {
      timer.current.delete(t)
      setGhosts((g) => g.filter((x) => !ids.has(x.id)))
    }, FADE_OUT_MS)
    timer.current.add(t)
  }, [gameState.karte, gameState.einheiten])
  useEffect(() => {
    const running = timer.current
    return () => running.forEach(clearTimeout)
  }, [])
  return ghosts
}

export const imageKey = (e: UnitState) => (e.quelle.kind === 'figur' ? `figur_${e.quelle.id}` : `gegner_${e.quelle.vorlage}`)

export function GameMap(p: Props) {
  const map = p.stand.karte ? content.karten.get(p.stand.karte) : undefined
  if (!map) {
    return (
      <div className="karte-leer">
        <p>{p.leerText}</p>
      </div>
    )
  }
  return <MapSurface {...p} karte={map} />
}

function MapSurface({
  stand: gameState,
  auswahl: selection,
  bereiche: areas,
  steuerbar: controllable,
  onFeld: onTile,
  onEinheit: onUnit,
  bilder: images,
  bedrohungZeigen: showThreat,
  setBedrohungZeigen: setShowThreat,
  eigene: own,
  menue: menu,
  treffer: hits,
  vorschau: preview,
  karte: map,
  istSl: isGm,
  ueberlagerung: overlayLayer,
}: Props & { karte: NonNullable<ReturnType<typeof content.karten.get>> }) {
  const width = map.zeilen[0]!.length
  const height = map.zeilen.length
  const view = useMapView(width * Z, height * Z, { minBreite: 6 * Z })
  const frame = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; y: number; px: number; py: number } | null>(null)
  const [menuPos, setMenuPos] = useState<{ top: number; rechts: boolean } | null>(null)
  // Erkundung (E-132): verdeckte Felder; Spieler sehen dort keine Einheiten
  const hidden = useMemo(() => hiddenTiles(content, gameState), [gameState])
  // Tiles keep their memo only with a handler that does not change on every render of the game screen
  const onTileStable = useStableCallback(onTile)
  const units = Object.values(gameState.einheiten).filter((e) => e.aktiv && (isGm || !hidden.has(`${e.x},${e.y}`)))
  const targetZones = map.zonen.filter((z) => z.art === 'ziel')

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
          const pt = view.svgPunkt(e.clientX, e.clientY)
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
        <TerrainTiles karte={map} onFeld={onTileStable} bild={mapImageUrl(map, images)} />
        <Grid breite={width} hoehe={height} />

        {isGm &&
          [...hidden].map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return <rect key={`n${k}`} className="nebel-sl" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none" />
          })}

        {targetZones.flatMap((z) =>
          z.felder.map(([x, y]) => (
            <rect key={`z${z.id}${x},${y}`} className="zone-ziel" x={x * Z + 2} y={y * Z + 2} width={Z - 4} height={Z - 4} pointerEvents="none" />
          )),
        )}

        {/* Kristallwolken (E-98) */}
        {(gameState.wolken ?? []).flatMap((w) =>
          w.felder.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`w${w.id}${k}`} className="wolke" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none">
                <title>{`Kristallwolke (${w.quelle}) bis Ende Runde ${w.bisRunde}: Erstarrung beim Betreten und zu Phasenbeginn, Treffer −10`}</title>
              </rect>
            )
          }),
        )}

        {/* Angekündigte Seiten (E-124): leuchten für alle bis zur Ausführung */}
        {(gameState.ankuendigungen ?? []).flatMap((a) =>
          a.felder.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`a${a.id}${k}`} className="angekuendigt" x={x * Z + 1} y={y * Z + 1} width={Z - 2} height={Z - 2} pointerEvents="none">
                <title>{`Angekündigt: ${content.faehigkeiten.get(a.faehigkeit)?.name ?? a.faehigkeit} (${gameState.einheiten[a.von]?.name ?? ''}) – trifft in der nächsten Gegnerphase`}</title>
              </rect>
            )
          }),
        )}

        {/* Türen, Truhen, Hebel (E-86) */}
        {map.objekte
          .filter((o) => ['tuer', 'truhe', 'hebel'].includes(o.art))
          .map((o) => {
            const open = gameState.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`)
            const x = o.feld[0] * Z
            const y = o.feld[1] * Z
            const closed = o.art === 'tuer' ? o.geschlossen && !open : !open
            return (
              <g key={`o${o.feld}`} className={`objekt ${o.art} ${closed ? 'zu' : 'offen'}`} pointerEvents="none">
                {o.art === 'tuer' &&
                  (closed ? (
                    <rect x={x + 3} y={y + Z / 2 - 6} width={Z - 6} height={12} rx={2} />
                  ) : (
                    <rect x={x + 3} y={y + 3} width={6} height={Z - 6} rx={2} />
                  ))}
                {o.art === 'truhe' && <rect x={x + 9} y={y + 13} width={Z - 18} height={Z - 22} rx={3} />}
                {o.art === 'hebel' && <line x1={x + Z / 2} y1={y + Z - 8} x2={closed ? x + 10 : x + Z - 10} y2={y + 9} />}
                {o.verschlossen && closed && <circle cx={x + Z - 8} cy={y + 8} r={4} className="schloss-punkt" />}
              </g>
            )
          })}

        {[...areas.bedrohung].map((k) => overlay(k, 'bereich-bedrohung', onTile))}
        {[...(areas.heilung ?? [])].filter((k) => !areas.bewegung.has(k) && !areas.angriff.has(k)).map((k) => overlay(k, 'bereich-heilung', onTile))}
        {[...areas.angriff].filter((k) => !areas.bewegung.has(k)).map((k) => overlay(k, 'bereich-angriff', onTile))}
        {!areas.ohneFarbe && [...areas.bewegung].map((k) => overlay(k, 'bereich-bewegung', onTile))}
        {[...areas.ziele].map((k) => overlay(k, 'bereich-ziel', onTile))}
        {(preview ?? []).map((k) => overlay(k, 'bereich-gambit', onTile))}

        {ghosts.map((e) => (
          <Marker key={`geist-${e.id}`} e={e} gewaehlt={false} steuerbar={false} vergeht bild={images[imageKey(e)]} treffer={hits?.[e.id]} onClick={() => {}} />
        ))}
        {units.map((e) => (
          <Marker
            key={e.id}
            e={e}
            gewaehlt={e.id === selection}
            steuerbar={controllable(e)}
            bild={images[imageKey(e)]}
            treffer={hits?.[e.id]}
            onClick={() => onUnit(e.id)}
          />
        ))}
        {hover && (
          <rect
            className={`karte-zeiger ${areas.ohneFarbe ? (areas.bewegung.has(`${hover.x},${hover.y}`) ? 'ziel' : 'gesperrt') : ''}`}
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
        <button className="symbol" onClick={view.zoomRein} aria-label="Hineinzoomen" title="Hineinzoomen (Mausrad)">
          <Symbol name="plus" />
        </button>
        <button className="symbol" onClick={view.zoomRaus} aria-label="Herauszoomen" title="Herauszoomen (Mausrad)">
          <Symbol name="minus" />
        </button>
        <button className="symbol" onClick={view.einpassen} aria-label="Ganze Karte zeigen" title="Ganze Karte zeigen" disabled={!view.gezoomt}>
          <Symbol name="einpassen" />
        </button>
        <button
          className={`symbol ${showThreat ? 'aktiv' : ''}`}
          aria-pressed={showThreat}
          onClick={() => setShowThreat(!showThreat)}
          aria-label="Bedrohung der Gegner zeigen"
          title="Bedrohung zeigen: wohin die Gegner kommen"
        >
          <Symbol name="auge" />
        </button>
      </div>
      {own.length > 0 && (
        <div className="karte-eigene" aria-label="Eigene Einheiten">
          {own.map((e) => (
            <button
              key={e.id}
              className={`chip-einheit ${e.id === selection ? 'gewaehlt' : ''} ${e.hatGehandelt ? 'fertig' : ''}`}
              onClick={() => onUnit(e.id)}
            >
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
            <div className={`hinweis-einheit ${hoverUnit.seite}`}>
              <strong>{hoverUnit.name}</strong> {hoverUnit.hp}/{hoverUnit.maxHp} HP
              {hoverUnit.erstarrung > 0 && ` · Erstarrung ${hoverUnit.erstarrung} (${torporEffect(hoverUnit.erstarrung)})`}
              {hoverUnit.amBoden && ' · am Boden'}
              {hoverUnit.barriere &&
                ` · Kreise ${hoverUnit.barriere.kreise}${hoverUnit.barriere.versiegelt ? ' (versiegelt)' : ` · äußerer ${hoverUnit.barriere.punkte}/${hoverUnit.barriere.max}`}`}
              {(hoverUnit.zustaende ?? []).map((z) => (
                <div key={z.art} className={`hinweis-zustand z-${z.art}`}>
                  {STATUS_NAME[z.art]}: {STATUS_TEXT[z.art]}
                  {z.bis ? ` (bis Ende ${z.bis.phase === 'spieler' ? 'Spieler' : 'Gegner'}phase R${z.bis.runde})` : ''}
                </div>
              ))}
              {(hoverUnit.rest ?? 0) > 0 && hoverUnit.hatGehandelt && <div className="hinweis">kann noch {hoverUnit.rest} Felder ziehen</div>}
            </div>
          )}
          <div className="hinweis-gelaende">
            <span className="farbprobe" style={{ background: TERRAIN_STYLE[hoverTerrain?.id ?? 'ebene']?.fill }} />
            {hoverTerrain?.name ?? '?'}{' '}
            <span className="hinweis">
              [{hover.x}, {hover.y}]
            </span>
            {isGm && hidden.has(`${hover.x},${hover.y}`) && <span className="hinweis"> · verdeckt</span>}
            {gameState.wolken?.some((w) => w.felder.includes(`${hover.x},${hover.y}`)) && <span className="hinweis-zustand"> · Kristallwolke</span>}
          </div>
          {hoverTerrain && (hoverTerrain.bonus.ausweichen || hoverTerrain.bonus.def || hoverTerrain.bonus.res) ? (
            <div className="hinweis">
              {[
                hoverTerrain.bonus.ausweichen ? `Ausweichen ${plus(hoverTerrain.bonus.ausweichen)}` : '',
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
          {menu.inhalt}
        </div>
      )}
      {overlayLayer}
    </div>
  )
}

const plus = (n: number) => (n > 0 ? `+${n}` : `${n}`)
const STATUS_ABBREVIATIONS: Record<StatusKind, string> = { festgesetzt: 'F', handlungsunfaehig: 'H', beschwert: 'B', markiert: '!', gestaerkt: '+' }

function overlay(k: string, classId: string, onTile: (x: number, y: number) => void) {
  const [x, y] = k.split(',').map(Number) as [number, number]
  return <rect key={`${classId}${k}`} className={classId} x={x * Z} y={y * Z} width={Z} height={Z} onClick={() => onTile(x, y)} />
}

/** Marke einer Einheit; gleitet beim Bewegen (CSS-Übergang auf transform). */
function Marker({
  e,
  gewaehlt: selected,
  steuerbar: controllable,
  bild: image,
  treffer: hits,
  onClick,
  vergeht: fading = false,
}: {
  e: UnitState
  gewaehlt: boolean
  steuerbar: boolean
  bild?: number
  treffer?: { text: string; krit: boolean; n: number }
  onClick: () => void
  vergeht?: boolean
}) {
  const share = Math.max(0, Math.min(1, e.hp / e.maxHp))
  const classId = [
    'marke',
    e.seite,
    e.hatGehandelt ? 'fertig' : '',
    e.amBoden ? 'am-boden' : '',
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
      <title>{`${e.name} – ${e.hp}/${e.maxHp} HP${e.erstarrung ? ` · Erstarrung ${e.erstarrung}` : ''}`}</title>
      <circle cx={c} cy={c - 2} r={15} className="marke-kreis" />
      {image ? (
        <>
          <clipPath id={clipId}>
            <circle cx={c} cy={c - 2} r={13} />
          </clipPath>
          <image
            href={`/api/bilder/${imageKey(e)}?v=${image}`}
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
          {e.kuerzel}
        </text>
      )}
      <rect x={5} y={Z - 7} width={Z - 10} height={4} className="hp-hinten" />
      <rect x={5} y={Z - 7} width={(Z - 10) * share} height={4} className="hp-vorn" />
      {Array.from({ length: e.erstarrung }, (_, i) => (
        <circle key={i} cx={6 + i * 6} cy={6} r={2.5} className="erstarrung-punkt" />
      ))}
      {e.traegt && (
        <g className="traegt-marke">
          <title>trägt jemanden</title>
          <circle cx={Z - 7} cy={Z - 14} r={6} />
          <text x={Z - 7} y={Z - 13}>
            +
          </text>
        </g>
      )}
      {hits && (
        <g key={hits.n} className={`treffer ${hits.krit ? 'krit' : ''} ${hits.text === 'Verfehlt' ? 'verfehlt' : ''}`} pointerEvents="none">
          <circle cx={c} cy={c - 2} r={16} className="treffer-blitz" />
          <text x={c} y={4} className="treffer-zahl">
            {hits.text}
          </text>
        </g>
      )}
      {(e.zustaende ?? []).slice(0, 3).map((z, i) => (
        <g key={z.art} className={`zustand-marke z-${z.art}`} transform={`translate(${Z - 8 - i * 11}, 8)`}>
          <title>{STATUS_NAME[z.art]}</title>
          <circle r={5.5} />
          <text y={0.5}>{STATUS_ABBREVIATIONS[z.art]}</text>
        </g>
      ))}
      {e.amBoden?.kind === 'countdown' && (
        <text x={Z - 7} y={12} className="countdown">
          {e.amBoden.remaining}
        </text>
      )}
    </g>
  )
}
