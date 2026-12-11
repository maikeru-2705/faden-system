/**
 * Werkzeuge der Werkstatt als reine Funktionen (E-67): malen, Rechteck, Füllen, Größe ändern,
 * Zonen, Objekte. Sie ändern nichts, sondern geben eine neue Karte zurück (gut für Rückgängig).
 */
import { DEFAULT_LEGEND, type Encounter, type GameMap } from '@faden/content'

export type Tile = [number, number]
export type Zone = GameMap['zonen'][number]
export type MapObject = GameMap['objekte'][number]

export const widthOf = (k: GameMap) => k.zeilen[0]?.length ?? 0
export const heightOf = (k: GameMap) => k.zeilen.length
export const onField = (k: GameMap, [x, y]: Tile) => x >= 0 && y >= 0 && x < widthOf(k) && y < heightOf(k)

/** Reserve-Zeichen, falls eine Geländeart nicht in der Standardlegende steht. */
const RESERVE = 'ABCDEGHIJKLMNOPQUVXYZabcdefghijklmopqtuvyz0123456789+*=%&$!?<>^'

/** Liefert das Zeichen für eine Geländeart und ergänzt die Legende, falls nötig. */
export function charFor(k: GameMap, terrain: string): { karte: GameMap; zeichen: string } {
  const existing = Object.entries(k.legende).find(([, g]) => g === terrain)?.[0]
  if (existing) return { karte: k, zeichen: existing }
  const standardValue = Object.entries(DEFAULT_LEGEND).find(([, g]) => g === terrain)?.[0]
  const char = standardValue && !(standardValue in k.legende) ? standardValue : [...RESERVE].find((c) => !(c in k.legende))
  if (!char) throw new Error('Die Legende ist voll.')
  return { karte: { ...k, legende: { ...k.legende, [char]: terrain } }, zeichen: char }
}

export const terrainAt = (k: GameMap, [x, y]: Tile): string | undefined => {
  const ch = k.zeilen[y]?.[x]
  return ch === undefined ? undefined : k.legende[ch]
}

/** Setzt die Felder auf ein Gelände. Felder außerhalb werden ignoriert. */
export function paint(k: GameMap, tiles: Tile[], terrain: string): GameMap {
  const { karte: map, zeichen: char } = charFor(k, terrain)
  const lines = map.zeilen.map((z) => [...z])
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
  return { ...map, zeilen: lines.map((z) => z.join('')) }
}

export function rectTiles([x1, y1]: Tile, [x2, y2]: Tile): Tile[] {
  const out: Tile[] = []
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) out.push([x, y])
  return out
}

/** Alle zusammenhängenden Felder (4er-Nachbarschaft) mit demselben Gelände wie das Startfeld. */
export function fillTiles(k: GameMap, start: Tile): Tile[] {
  if (!onField(k, start)) return []
  const target = k.zeilen[start[1]]![start[0]]
  const seen = new Set<string>()
  const out: Tile[] = []
  const stack: Tile[] = [start]
  while (stack.length) {
    const [x, y] = stack.pop()!
    const key = `${x},${y}`
    if (seen.has(key) || !onField(k, [x, y]) || k.zeilen[y]![x] !== target) continue
    seen.add(key)
    out.push([x, y])
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
  }
  return out
}

/** Ränder ändern: positive Zahl = so viele Reihen/Spalten anfügen, negative = abschneiden. */
export interface Edges {
  oben: number
  unten: number
  links: number
  rechts: number
}

export function resize(k: GameMap, r: Edges, fillTerrain: string): GameMap {
  const { karte: map, zeichen: char } = charFor(k, fillTerrain)
  const oldWidth = widthOf(map)
  const newWidth = oldWidth + r.links + r.rechts
  const newHeight = heightOf(map) + r.oben + r.unten
  if (newWidth < 1 || newHeight < 1) throw new Error('Die Karte braucht mindestens ein Feld.')
  if (newWidth > 80 || newHeight > 80) throw new Error('Höchstens 80 × 80 Felder.')
  const empty = char.repeat(newWidth)
  const lines: string[] = []
  for (let y = 0; y < newHeight; y++) {
    const old = map.zeilen[y - r.oben]
    if (old === undefined) {
      lines.push(empty)
      continue
    }
    let z = old
    z = r.links >= 0 ? char.repeat(r.links) + z : z.slice(-r.links)
    z = r.rechts >= 0 ? z + char.repeat(r.rechts) : z.slice(0, z.length + r.rechts)
    lines.push(z)
  }
  const shift = ([x, y]: Tile): Tile => [x + r.links, y + r.oben]
  const isNew: GameMap = { ...map, zeilen: lines }
  const inside = (f: Tile) => onField(isNew, f)
  return {
    ...isNew,
    objekte: map.objekte.map((o) => ({ ...o, feld: shift(o.feld) })).filter((o) => inside(o.feld)),
    zonen: map.zonen.map((z) => ({ ...z, felder: z.felder.map(shift).filter(inside) })).filter((z) => z.felder.length > 0),
    ...(map.vorlageAusrichtung
      ? { vorlageAusrichtung: { ...map.vorlageAusrichtung, x: map.vorlageAusrichtung.x + r.links, y: map.vorlageAusrichtung.y + r.oben } }
      : {}),
  }
}

/** Verschiebt die Gegner einer Begegnung mit der Karte. Was danach außerhalb liegt, fällt weg (und wird gemeldet). */
export function moveEncounter(b: Encounter, dx: number, dy: number, width: number, height: number): { begegnung: Encounter; entfernt: string[] } {
  const inside = ([x, y]: Tile) => x >= 0 && y >= 0 && x < width && y < height
  const removed: string[] = []
  const enemy = b.gegner
    .map((g) => ({ ...g, feld: [g.feld[0] + dx, g.feld[1] + dy] as Tile }))
    .filter((g) => (inside(g.feld) ? true : (removed.push(g.name ?? g.vorlage), false)))
  const reinforcement = b.verstaerkung.map((v) => ({ ...v, felder: v.felder.map(([x, y]) => [x + dx, y + dy] as Tile).filter(inside) }))
  return { begegnung: { ...b, gegner: enemy, verstaerkung: reinforcement }, entfernt: removed }
}

/** Nimmt ein Feld in die Zone auf oder wieder heraus. */
export function toggleZoneTile(k: GameMap, zoneId: string, [x, y]: Tile): GameMap {
  if (!onField(k, [x, y])) return k
  return {
    ...k,
    zonen: k.zonen.map((z) => {
      if (z.id !== zoneId) return z
      const hat = z.felder.some(([a, b]) => a === x && b === y)
      return { ...z, felder: hat ? z.felder.filter(([a, b]) => a !== x || b !== y) : [...z.felder, [x, y]] }
    }),
  }
}

/** Setzt ein Objekt auf das Feld oder entfernt das, das dort liegt. */
export function toggleObject(k: GameMap, tile: Tile, isNew: Omit<MapObject, 'feld'>): GameMap {
  if (!onField(k, tile)) return k
  const here = k.objekte.findIndex((o) => o.feld[0] === tile[0] && o.feld[1] === tile[1])
  if (here >= 0) return { ...k, objekte: k.objekte.filter((_, i) => i !== here) }
  return { ...k, objekte: [...k.objekte, { ...isNew, feld: tile }] }
}

export function emptyMap(id: string, name: string, width: number, height: number, terrain = 'ebene'): GameMap {
  const empty: GameMap = { id, name, art: 'kampf', feldMeter: 3, legende: { ...DEFAULT_LEGEND }, zeilen: ['.'], objekte: [], zonen: [], beschreibung: '' }
  const { karte: map, zeichen: char } = charFor(empty, terrain)
  return { ...map, zeilen: Array.from({ length: height }, () => char.repeat(width)) }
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
