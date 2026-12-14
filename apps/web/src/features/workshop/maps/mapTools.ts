/**
 * Workshop tools as pure functions (E-67): paint, rectangle, fill, resize,
 * zones, objects. They change nothing but return a new map (good for undo).
 */
import { DEFAULT_LEGEND, type Encounter, type GameMap } from '@faden/content'

export type Tile = [number, number]
export type Zone = GameMap['zones'][number]
export type MapObject = GameMap['objects'][number]

export const widthOf = (k: GameMap) => k.rows[0]?.length ?? 0
export const heightOf = (k: GameMap) => k.rows.length
export const onField = (k: GameMap, [x, y]: Tile) => x >= 0 && y >= 0 && x < widthOf(k) && y < heightOf(k)

/** Spare characters in case a terrain type is not in the default legend. */
const RESERVE = 'ABCDEGHIJKLMNOPQUVXYZabcdefghijklmopqtuvyz0123456789+*=%&$!?<>^'

/** Returns the character for a terrain type and extends the legend if necessary. */
export function charFor(k: GameMap, terrain: string): { map: GameMap; char: string } {
  const existing = Object.entries(k.legend).find(([, g]) => g === terrain)?.[0]
  if (existing) return { map: k, char: existing }
  const standardValue = Object.entries(DEFAULT_LEGEND).find(([, g]) => g === terrain)?.[0]
  const char = standardValue && !(standardValue in k.legend) ? standardValue : [...RESERVE].find((c) => !(c in k.legend))
  if (!char) throw new Error('Die Legende ist voll.')
  return { map: { ...k, legend: { ...k.legend, [char]: terrain } }, char }
}

export const terrainAt = (k: GameMap, [x, y]: Tile): string | undefined => {
  const ch = k.rows[y]?.[x]
  return ch === undefined ? undefined : k.legend[ch]
}

/** Sets the tiles to a terrain. Tiles outside are ignored. */
export function paint(k: GameMap, tiles: Tile[], terrain: string): GameMap {
  const { map, char } = charFor(k, terrain)
  const lines = map.rows.map((z) => [...z])
  let changed = false
  for (const f of tiles) {
    if (!onField(map, f)) continue
    const [x, y] = f
    if (lines[y]![x] !== char) {
      lines[y]![x] = char
      changed = true
    }
  }
  if (!changed && map === k) return k
  return { ...map, rows: lines.map((z) => z.join('')) }
}

export function rectTiles([x1, y1]: Tile, [x2, y2]: Tile): Tile[] {
  const out: Tile[] = []
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) out.push([x, y])
  return out
}

/** All connected tiles (4-neighborhood) with the same terrain as the start tile. */
export function fillTiles(k: GameMap, start: Tile): Tile[] {
  if (!onField(k, start)) return []
  const target = k.rows[start[1]]![start[0]]
  const seen = new Set<string>()
  const out: Tile[] = []
  const stack: Tile[] = [start]
  while (stack.length) {
    const [x, y] = stack.pop()!
    const key = `${x},${y}`
    if (seen.has(key) || !onField(k, [x, y]) || k.rows[y]![x] !== target) continue
    seen.add(key)
    out.push([x, y])
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
  }
  return out
}

/** Change the edges: positive number = add that many rows/columns, negative = crop. */
export interface Edges {
  top: number
  bottom: number
  left: number
  right: number
}

export function resize(k: GameMap, r: Edges, fillTerrain: string): GameMap {
  const { map, char } = charFor(k, fillTerrain)
  const oldWidth = widthOf(map)
  const newWidth = oldWidth + r.left + r.right
  const newHeight = heightOf(map) + r.top + r.bottom
  if (newWidth < 1 || newHeight < 1) throw new Error('Die Karte braucht mindestens ein Feld.')
  if (newWidth > 80 || newHeight > 80) throw new Error('Höchstens 80 × 80 Felder.')
  const empty = char.repeat(newWidth)
  const lines: string[] = []
  for (let y = 0; y < newHeight; y++) {
    const old = map.rows[y - r.top]
    if (old === undefined) {
      lines.push(empty)
      continue
    }
    let z = old
    z = r.left >= 0 ? char.repeat(r.left) + z : z.slice(-r.left)
    z = r.right >= 0 ? z + char.repeat(r.right) : z.slice(0, z.length + r.right)
    lines.push(z)
  }
  const shift = ([x, y]: Tile): Tile => [x + r.left, y + r.top]
  const isNew: GameMap = { ...map, rows: lines }
  const inside = (f: Tile) => onField(isNew, f)
  return {
    ...isNew,
    objects: map.objects.map((o) => ({ ...o, tile: shift(o.tile) })).filter((o) => inside(o.tile)),
    zones: map.zones.map((z) => ({ ...z, tiles: z.tiles.map(shift).filter(inside) })).filter((z) => z.tiles.length > 0),
    ...(map.templateAlignment
      ? { templateAlignment: { ...map.templateAlignment, x: map.templateAlignment.x + r.left, y: map.templateAlignment.y + r.top } }
      : {}),
  }
}

/** Moves the enemies of an encounter along with the map. Whatever ends up outside is dropped (and reported). */
export function moveEncounter(b: Encounter, dx: number, dy: number, width: number, height: number): { encounter: Encounter; removed: string[] } {
  const inside = ([x, y]: Tile) => x >= 0 && y >= 0 && x < width && y < height
  const removed: string[] = []
  const enemy = b.enemies
    .map((g) => ({ ...g, tile: [g.tile[0] + dx, g.tile[1] + dy] as Tile }))
    .filter((g) => (inside(g.tile) ? true : (removed.push(g.name ?? g.template), false)))
  const reinforcement = b.reinforcement.map((v) => ({ ...v, tiles: v.tiles.map(([x, y]) => [x + dx, y + dy] as Tile).filter(inside) }))
  return { encounter: { ...b, enemies: enemy, reinforcement }, removed }
}

/** Adds a tile to the zone or removes it again. */
export function toggleZoneTile(k: GameMap, zoneId: string, [x, y]: Tile): GameMap {
  if (!onField(k, [x, y])) return k
  return {
    ...k,
    zones: k.zones.map((z) => {
      if (z.id !== zoneId) return z
      const hat = z.tiles.some(([a, b]) => a === x && b === y)
      return { ...z, tiles: hat ? z.tiles.filter(([a, b]) => a !== x || b !== y) : [...z.tiles, [x, y]] }
    }),
  }
}

/** Places an object on the tile or removes the one that is there. */
export function toggleObject(k: GameMap, tile: Tile, isNew: Omit<MapObject, 'tile'>): GameMap {
  if (!onField(k, tile)) return k
  const here = k.objects.findIndex((o) => o.tile[0] === tile[0] && o.tile[1] === tile[1])
  if (here >= 0) return { ...k, objects: k.objects.filter((_, i) => i !== here) }
  return { ...k, objects: [...k.objects, { ...isNew, tile }] }
}

/** A new map filled with one terrain; the legend keeps only terrain the campaign has (pack terrain stays out without its pack). */
export function emptyMap(
  id: string,
  name: string,
  width: number,
  height: number,
  terrain = 'ebene',
  known: { has(id: string): boolean } = { has: () => true },
): GameMap {
  const legend = Object.fromEntries(Object.entries(DEFAULT_LEGEND).filter(([, g]) => known.has(g)))
  const empty: GameMap = { id, name, kind: 'combat', tileMeters: 3, legend, rows: ['.'], objects: [], zones: [], description: '' }
  const { map, char } = charFor(empty, terrain)
  return { ...map, rows: Array.from({ length: height }, () => char.repeat(width)) }
}

/** ID from a name: lowercase, umlauts spelled out, only a–z, 0–9, _. Appends _2, _3 … if taken. */
export function idFromName(name: string, assigned: Iterable<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50) || 'neu'
  const set = new Set(assigned)
  if (!set.has(base)) return base
  for (let i = 2; ; i++) if (!set.has(`${base}_${i}`)) return `${base}_${i}`
}
