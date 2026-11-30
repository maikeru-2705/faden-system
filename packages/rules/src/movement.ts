/**
 * Bewegungsbereich und Angriffsbereich – docs/specs/01-kernregeln.md §3.2, §4.
 * Gitter mit orthogonaler Bewegung (FE), Kosten je Bewegungsart.
 */
import type { MovementType } from './types.ts'

export interface Cell {
  x: number
  y: number
}

export interface MovementGrid {
  width: number
  height: number
  /** Kosten zum Betreten des Felds für diese Bewegungsart; null = nicht betretbar. */
  costAt(x: number, y: number, movement: MovementType): number | null
}

export interface Occupancy {
  /** Felder mit Gegnern: nicht betretbar. */
  enemies: ReadonlySet<string>
  /** Felder mit Verbündeten: durchziehbar, aber nicht als Ziel. */
  allies: ReadonlySet<string>
}

export const key = (c: Cell): string => `${c.x},${c.y}`
export const manhattan = (a: Cell, b: Cell): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/**
 * Alle Felder, auf denen die Einheit ihren Zug beenden kann, mit verbrauchten Bewegungspunkten.
 * Dijkstra über die Geländekosten.
 */
export function reachableCells(
  grid: MovementGrid,
  start: Cell,
  mov: number,
  movement: MovementType,
  occupancy: Occupancy = { enemies: new Set(), allies: new Set() },
): Map<string, number> {
  const spent = new Map<string, number>([[key(start), 0]])
  const queue: Array<{ cell: Cell; cost: number }> = [{ cell: start, cost: 0 }]

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost)
    const { cell, cost } = queue.shift()!
    if (cost > (spent.get(key(cell)) ?? Infinity)) continue
    for (const [dx, dy] of NEIGHBOURS) {
      const next = { x: cell.x + dx, y: cell.y + dy }
      if (next.x < 0 || next.y < 0 || next.x >= grid.width || next.y >= grid.height) continue
      if (occupancy.enemies.has(key(next))) continue
      const step = grid.costAt(next.x, next.y, movement)
      if (step === null) continue
      const total = cost + step
      if (total > mov || total >= (spent.get(key(next)) ?? Infinity)) continue
      spent.set(key(next), total)
      queue.push({ cell: next, cost: total })
    }
  }

  for (const k of occupancy.allies) if (k !== key(start)) spent.delete(k)
  return spent
}

/** Felder, die von den erreichbaren Feldern aus mit der Reichweite [min, max] angegriffen werden können. */
export function attackCells(
  grid: Pick<MovementGrid, 'width' | 'height'>,
  standCells: Iterable<string>,
  range: readonly [number, number],
): Set<string> {
  const out = new Set<string>()
  for (const k of standCells) {
    const [sx, sy] = k.split(',').map(Number) as [number, number]
    for (let dx = -range[1]; dx <= range[1]; dx++) {
      for (let dy = -range[1]; dy <= range[1]; dy++) {
        const d = Math.abs(dx) + Math.abs(dy)
        if (d < range[0] || d > range[1]) continue
        const x = sx + dx
        const y = sy + dy
        if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue
        out.add(`${x},${y}`)
      }
    }
  }
  return out
}

/** Restbewegung (Canto) für Beritten und Flieger (01 §4.1). */
export const hasCanto = (movement: MovementType): boolean => movement === 'beritten' || movement === 'flieger'
