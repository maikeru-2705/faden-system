/**
 * Karten und Begegnungen: Bewegungsraster für den Regelkern, Begegnungsbudget (08 §5).
 */
import type { MovementGrid, MovementType } from '@faden/rules'
import type { Content } from './registry.ts'
import type { Encounter, Terrain, GameMap } from './schemas.ts'

const get = <T>(map: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = map.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/** Gelände eines Felds. */
export function terrainAt(c: Content, k: GameMap, x: number, y: number): Terrain | undefined {
  const ch = k.rows[y]?.[x]
  if (ch === undefined) return undefined
  return c.terrain.get(k.legend[ch]!)
}

/** Bewegungsraster einer Karte für `reachableCells` (01 §4.2). */
export function movementGrid(c: Content, mapId: string): MovementGrid {
  const k = get(c.maps, mapId, 'Karte')
  return {
    width: k.rows[0]!.length,
    height: k.rows.length,
    costAt: (x: number, y: number, movement: MovementType) => terrainAt(c, k, x, y)?.cost[movement] ?? null,
  }
}

/** Rollenfaktor für die Kampfkraft (08 §5). */
export const ROLE_FACTOR = { footsoldier: 0.7, standard: 1, elite: 1.5, boss: 3 } as const

/** Richtwerte des Verhältnisses Gegnerkraft / Gruppenkraft (08 §5). */
export const DIFFICULTY_TARGET = { easy: 0.8, medium: 1.2, hard: 1.6, boss: 2.0 } as const

/**
 * Begegnungsbudget: Summe (Stufe × Rollenfaktor) aller Gegner inkl. Verstärkung
 * geteilt durch die Summe der Heldenstufen (Begleiter zählen halb).
 */
export function encounterBudget(c: Content, encounterId: string, heroLevels: number[], companionLevels: number[] = []) {
  return budgetOf(c, get(c.encounters, encounterId, 'Begegnung'), heroLevels, companionLevels)
}

/** Wie `begegnungsBudget`, aber für eine (noch nicht gespeicherte) Begegnung. Unbekannte Vorlagen zählen 0. */
export function budgetOf(c: Content, b: Pick<Encounter, 'enemies' | 'reinforcement'>, heroLevels: number[], companionLevels: number[] = []) {
  const power = (template: string, level: number, count = 1) => {
    const g = c.enemies.get(template)
    return g ? level * ROLE_FACTOR[g.role] * count : 0
  }
  const enemy = b.enemies.reduce((s, e) => s + power(e.template, e.level), 0) + b.reinforcement.reduce((s, v) => s + power(v.template, v.level, v.count), 0)
  const group = heroLevels.reduce((s, l) => s + l, 0) + companionLevels.reduce((s, l) => s + l / 2, 0)
  return { enemyPower: enemy, groupPower: group, ratio: group > 0 ? enemy / group : Infinity }
}
