/** Map layers of the encounter editor: start/reinforcement/target zones, reinforcement tiles and placed enemies. */
import type { Encounter, GameMap } from '@faden/content'
import { abbreviationOf } from '@faden/game'
import { content } from '../../../lib/content.ts'
import { Z } from '../../game/map/MapGraphics.tsx'
import { ZONE_COLOR } from '../maps/model.ts'

export function EncounterLayers({ b, map, selected }: { b: Encounter; map: GameMap; selected: number | null }) {
  return (
    <>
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
            {abbreviationOf(content, g.template)}
          </text>
          <text x={g.tile[0] * Z + Z - 3} y={g.tile[1] * Z + Z - 3} className="level-text">
            {g.level}
          </text>
        </g>
      ))}
    </>
  )
}
