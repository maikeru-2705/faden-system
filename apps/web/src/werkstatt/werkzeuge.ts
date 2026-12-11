/**
 * Werkzeuge der Werkstatt als reine Funktionen (E-67): malen, Rechteck, Füllen, Größe ändern,
 * Zonen, Objekte. Sie ändern nichts, sondern geben eine neue Karte zurück (gut für Rückgängig).
 */
import { DEFAULT_LEGEND, type Encounter, type GameMap } from '@faden/content'

export type Tile = [number, number]
export type Zone = GameMap['zones'][number]
export type MapObject = GameMap['objects'][number]

export const widthOf = (k: GameMap) => k.rows[0]?.length ?? 0
export const heightOf = (k: GameMap) => k.rows.length
export const onField = (k: GameMap, [x, y]: Tile) => x >= 0 && y >= 0 && x < widthOf(k) && y < heightOf(k)

/** Reserve-Zeichen, falls eine Geländeart nicht in der Standardlegende steht. */
const RESERVE = 'ABCDEGHIJKLMNOPQUVXYZabcdefghijklmopqtuvyz0123456789+*=%&$!?<>^'

/** Liefert das Zeichen für eine Geländeart und ergänzt die Legende, falls nötig. */
export function charFor(k: GameMap, terrain: string): { map: GameMap; char: string } {
  const existing = Object.entries(k.legend).find(([, g]) => g === terrain)?.[0]
  if (existing) return { map: k, char: existing }
  const standardValue = Object.entries(DEFAULT_LEGEND).find(([, g]) => g === terrain)?.[0]
  const char = standardValue && !(standardValue in k.legend) ? standardValue : [...RESERVE].find((c) => !(c in k.legend))
  if (!char) throw new Error('Die Legende ist voll.')
  return { map: { ...k, legend: { ...k.legend, [char]: terrain } }, char: char }
}

export const terrainAt = (k: GameMap, [x, y]: Tile): string | undefined => {
  const ch = k.rows[y]?.[x]
  return ch === undefined ? undefined : k.legend[ch]
}

/** Setzt die Felder auf ein Gelände. Felder außerhalb werden ignoriert. */
export function paint(k: GameMap, tiles: Tile[], terrain: string): GameMap {
  const { map: map, char: char } = charFor(k, terrain)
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

/** Alle zusammenhängenden Felder (4er-Nachbarschaft) mit demselben Gelände wie das Startfeld. */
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

/** Ränder ändern: positive Zahl = so viele Reihen/Spalten anfügen, negative = abschneiden. */
export interface Edges {
  top: number
  bottom: number
  left: number
  rechts: number
}

export function resize(k: GameMap, r: Edges, fillTerrain: string): GameMap {
  const { map: map, char: char } = charFor(k, fillTerrain)
  const oldWidth = widthOf(map)
  const newWidth = oldWidth + r.left + r.rechts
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
    z = r.rechts >= 0 ? z + char.repeat(r.rechts) : z.slice(0, z.length + r.rechts)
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

/** Verschiebt die Gegner einer Begegnung mit der Karte. Was danach außerhalb liegt, fällt weg (und wird gemeldet). */
export function moveEncounter(b: Encounter, dx: number, dy: number, width: number, height: number): { encounter: Encounter; removed: string[] } {
  const inside = ([x, y]: Tile) => x >= 0 && y >= 0 && x < width && y < height
  const removed: string[] = []
  const enemy = b.enemies
    .map((g) => ({ ...g, tile: [g.tile[0] + dx, g.tile[1] + dy] as Tile }))
    .filter((g) => (inside(g.tile) ? true : (removed.push(g.name ?? g.template), false)))
  const reinforcement = b.reinforcement.map((v) => ({ ...v, tiles: v.tiles.map(([x, y]) => [x + dx, y + dy] as Tile).filter(inside) }))
  return { encounter: { ...b, enemies: enemy, reinforcement: reinforcement }, removed: removed }
}

/** Nimmt ein Feld in die Zone auf oder wieder heraus. */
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

/** Setzt ein Objekt auf das Feld oder entfernt das, das dort liegt. */
export function toggleObject(k: GameMap, tile: Tile, isNew: Omit<MapObject, 'tile'>): GameMap {
  if (!onField(k, tile)) return k
  const here = k.objects.findIndex((o) => o.tile[0] === tile[0] && o.tile[1] === tile[1])
  if (here >= 0) return { ...k, objects: k.objects.filter((_, i) => i !== here) }
  return { ...k, objects: [...k.objects, { ...isNew, tile: tile }] }
}

export function emptyMap(id: string, name: string, width: number, height: number, terrain = 'ebene'): GameMap {
  const empty: GameMap = { id, name, kind: 'combat', tileMeters: 3, legend: { ...DEFAULT_LEGEND }, rows: ['.'], objects: [], zones: [], description: '' }
  const { map: map, char: char } = charFor(empty, terrain)
  return { ...map, rows: Array.from({ length: height }, () => char.repeat(width)) }
}

/** ID aus einem Namen: klein, Umlaute ausgeschrieben, nur a–z, 0–9, _. Hängt _2, _3 … an, falls vergeben. */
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
