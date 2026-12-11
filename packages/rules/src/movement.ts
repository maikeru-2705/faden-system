/**
 * Movement range and attack range – docs/specs/01-kernregeln.md §3.2, §4.
 * Grid with orthogonal movement, costs per movement type.
 */
import type { MovementType } from './types.ts'

export interface Cell {
  x: number
  y: number
}

export interface MovementGrid {
  width: number
  height: number
  /** Cost to enter the tile for this movement type; null = not enterable. */
  costAt(x: number, y: number, movement: MovementType): number | null
}

export interface Occupancy {
  /** Tiles with enemies: not enterable. */
  enemies: ReadonlySet<string>
  /** Tiles with allies: passable, but not as a destination. */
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
 * All tiles on which the unit can end its move, with movement points spent.
 * Dijkstra over the terrain costs.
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

/** Tiles that can be attacked from the reachable tiles with range [min, max]. */
export function attackCells(grid: Pick<MovementGrid, 'width' | 'height'>, standCells: Iterable<string>, range: readonly [number, number]): Set<string> {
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

/** Remaining movement (Canto) for mounted units and fliers (01 §4.1). */
export const hasCanto = (movement: MovementType): boolean => movement === 'cavalry' || movement === 'flier'
