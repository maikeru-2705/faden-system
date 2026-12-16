/** Logic of the quick-encounter wizard: where enemies stand, and how many of a kind fit a difficulty. */
import { DIFFICULTY_TARGET, ROLE_FACTOR, type Content, type Encounter, type GameMap } from '@faden/content'

export type Tile = [number, number]
export interface Wanted {
  template: string
  level: number
}

const key = (t: Tile) => `${t[0]},${t[1]}`
const distance = (a: Tile, b: Tile) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])

/** Tiles an enemy can stand on: walkable for infantry, no object on it (doors, chests), outside the zones given. */
export function freeTiles(c: Pick<Content, 'terrain'>, map: GameMap, avoid: readonly Tile[] = []): Tile[] {
  const taken = new Set([...map.objects.map((o) => key(o.tile)), ...avoid.map(key)])
  const out: Tile[] = []
  map.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const terrain = c.terrain.get(map.legend[row[x]!]!)
      if (!terrain || terrain.cost.infantry === null || terrain.cost.infantry === undefined) continue
      if (!taken.has(`${x},${y}`)) out.push([x, y])
    }
  })
  return out
}

/**
 * Puts the enemies on the map: far from where the group starts (about two thirds of the way across the free tiles),
 * and not next to each other while there is room. Returns fewer tiles than wanted only on a map without space.
 */
export function placeEnemies(c: Pick<Content, 'terrain'>, map: GameMap, startZones: readonly string[], count: number): Tile[] {
  const start = map.zones.filter((z) => startZones.includes(z.id)).flatMap((z) => z.tiles as Tile[])
  const free = freeTiles(c, map, start)
  if (free.length === 0 || count === 0) return []
  const from = (t: Tile) => (start.length ? Math.min(...start.map((s) => distance(s, t))) : 0)
  const byDistance = free.map((t) => ({ t, d: from(t) })).sort((a, b) => a.d - b.d || a.t[1] - b.t[1] || a.t[0] - b.t[0])
  const target = byDistance[Math.floor((byDistance.length - 1) * 0.67)]!.d
  // Closest to the preferred distance first
  const ranked = byDistance.sort((a, b) => Math.abs(a.d - target) - Math.abs(b.d - target) || a.t[1] - b.t[1] || a.t[0] - b.t[0]).map((x) => x.t)
  const chosen: Tile[] = []
  for (const gap of [2, 1, 0]) {
    for (const t of ranked) {
      if (chosen.length >= count) break
      if (chosen.some((o) => key(o) === key(t))) continue
      if (gap > 0 && chosen.some((o) => distance(o, t) <= gap)) continue
      chosen.push(t)
    }
    if (chosen.length >= count) break
  }
  return chosen
}

/** How many enemies of this kind bring the group power to the difficulty's target (at least 1, at most `max`). */
export function suggestCount(c: Pick<Content, 'enemies'>, wanted: Wanted, difficulty: Encounter['difficulty'], groupPower: number, max = 8): number {
  const role = c.enemies.get(wanted.template)?.role
  if (!role || difficulty === 'special' || groupPower <= 0) return 1
  const each = wanted.level * ROLE_FACTOR[role]
  return Math.min(max, Math.max(1, Math.round((DIFFICULTY_TARGET[difficulty] * groupPower) / each)))
}

/** Tiles of the encounter's enemies in the order `wanted` lists them (one per entry). */
export function layOut(c: Pick<Content, 'terrain'>, map: GameMap, startZones: readonly string[], wanted: readonly Wanted[]): Encounter['enemies'] {
  const tiles = placeEnemies(c, map, startZones, wanted.length)
  return wanted.slice(0, tiles.length).map((w, i) => ({ template: w.template, level: w.level, tile: tiles[i]!, behavior: 'attack' as const }))
}
