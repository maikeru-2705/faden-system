/** Gemeinsame SVG-Bausteine für Spielkarte und Werkstatt: Muster, Gelände, Raster. */
import { memo } from 'react'
import { terrainAt, type GameMap } from '@faden/content'
import { content, TERRAIN_STYLE } from './inhalt.ts'

/** Pixel pro Feld. */
export const Z = 40

export function PatternDefs() {
  return (
    <defs>
      <pattern id="schraffur" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="var(--t-schraffur)" strokeWidth="3" />
      </pattern>
      <pattern id="punkte" width="8" height="8" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="1.3" fill="var(--t-schraffur)" />
      </pattern>
    </defs>
  )
}

/** Ein Feld mit Farbe und Muster seines Geländes. */
function Tile({ x, y, terrain: terrain, onTile: onTile }: { x: number; y: number; terrain: string; onTile?: (x: number, y: number) => void }) {
  const g = content.terrain.get(terrain)
  const style = TERRAIN_STYLE[g?.id ?? 'ebene'] ?? TERRAIN_STYLE.ebene!
  const hard = g && (g.cost.infantry ?? 0) >= 2
  const cover = g && g.bonus.avoid > 0
  return (
    <g onClick={onTile ? () => onTile(x, y) : undefined}>
      <rect x={x * Z} y={y * Z} width={Z} height={Z} fill={style.fill} className={onTile ? 'feld' : undefined}>
        <title>{`${g?.name ?? '?'} [${x}, ${y}]${g && g.bonus.avoid ? ` · Ausweichen ${g.bonus.avoid > 0 ? '+' : ''}${g.bonus.avoid}` : ''}`}</title>
      </rect>
      {cover && <rect x={x * Z} y={y * Z} width={Z} height={Z} fill="url(#schraffur)" pointerEvents="none" />}
      {hard && !cover && g?.id !== 'treppe' && <rect x={x * Z} y={y * Z} width={Z} height={Z} fill="url(#punkte)" pointerEvents="none" />}
      {g?.id === 'treppe' && (
        <g pointerEvents="none" stroke="var(--t-schraffur)" strokeWidth="2">
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={x * Z + 6} x2={x * Z + Z - 6} y1={y * Z + f * Z} y2={y * Z + f * Z} />
          ))}
        </g>
      )}
    </g>
  )
}
const TileMemo = memo(Tile)

/** Bild-Adresse des Kartenbilds (E-105), wenn hochgeladen und eingeschaltet. */
export const mapImageUrl = (map: GameMap, images: Record<string, number>) =>
  map.image && images[`karte_${map.id}`] ? `/api/images/karte_${map.id}?v=${images[`karte_${map.id}`]}` : null

/**
 * Alle Felder einer Karte. Ein Feld zeichnet nur neu, wenn sich sein Gelände ändert (wichtig beim Malen);
 * the whole layer is skipped when map, handler and image are unchanged (pass a stable `onFeld`).
 */
export const TerrainTiles = memo(function TerrainTiles({
  map: map,
  onTile: onTile,
  image: image,
}: {
  map: GameMap
  onTile?: (x: number, y: number) => void
  image?: string | null
}) {
  const width = map.rows[0]!.length
  const tiles = map.rows.map((line, y) =>
    [...line].map((_, x) => <TileMemo key={`${x},${y}`} x={x} y={y} terrain={terrainAt(content, map, x, y)?.id ?? 'ebene'} onTile={onTile} />),
  )
  if (!image) return <>{tiles}</>
  return (
    <>
      <image href={image} x={0} y={0} width={width * Z} height={map.rows.length * Z} preserveAspectRatio="none" pointerEvents="none" />
      <g opacity={map.image?.terrain ?? 0.25}>{tiles}</g>
    </>
  )
})

export const Grid = memo(function Grid({ width: width, height: height }: { width: number; height: number }) {
  return (
    <g className="raster" pointerEvents="none">
      {Array.from({ length: width + 1 }, (_, i) => (
        <line key={`v${i}`} x1={i * Z} x2={i * Z} y1={0} y2={height * Z} />
      ))}
      {Array.from({ length: height + 1 }, (_, i) => (
        <line key={`h${i}`} y1={i * Z} y2={i * Z} x1={0} x2={width * Z} />
      ))}
    </g>
  )
})
