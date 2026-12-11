/**
 * Vorschläge für die Gegnerphase (E-78, E-79): Zug und Ziel je Gegner nach seinem Verhalten.
 * Rein und deterministisch – dieselbe Funktion zeigt der Browser als Vorschau und führt der Server aus.
 */
import { manhattan, type Forecast } from '@faden/rules'
import type { Content } from '@faden/content'
import { moveRange, weaponsOf } from '../units.ts'
import { canAct, type UnitState, type GameState } from '../state.ts'
import { activeAbilities } from '../combat/abilities.ts'
import { attackForecast } from '../combat/attack.ts'
import { apply } from '../reducer/index.ts'

export interface Suggestion {
  id: string
  /** Zielfeld (gleich dem aktuellen = stehen bleiben). */
  tile: [number, number]
  cost: number
  attack: { target: string; weapon: string; fc: Forecast } | null
  /** Statt anzugreifen: eine Fähigkeit einsetzen (E-98). */
  ability?: { id: string; target?: string }
  /** Kurze Begründung für die SL. */
  text: string
}

/** Radius um den Startpunkt für „bereich_bewachen“. */
export const GUARD_RANGE = 3

/** Erwarteter Schaden einer Seite (Treffer- und Krit-Chance eingerechnet). */
function expected(s: Forecast['attacker']): number {
  const perStrike = s.damage * (1 + (2 * s.crit) / 100)
  return (s.hit / 100) * perStrike * s.attacks * s.strikes
}

/** Die Gegner, die in dieser Phase noch handeln können (in fester Reihenfolge). */
export function openEnemies(gameState: GameState): UnitState[] {
  return Object.values(gameState.units)
    .filter((e) => e.side === 'enemy' && canAct(e) && !e.hasActed)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

export function enemySuggestion(c: Content, gameState: GameState, id: string): Suggestion | null {
  const e = gameState.units[id]
  if (!e || e.side !== 'enemy' || !canAct(e) || e.hasActed) return null
  const behavior = e.behavior ?? 'attack'
  const here: [number, number] = [e.x, e.y]
  const stay: Suggestion = { id, tile: here, cost: 0, attack: null, text: 'wartet' }
  if (behavior === 'ignore') return { ...stay, text: 'greift nicht ein' }

  const start = e.start ?? here
  const inArea = ([x, y]: [number, number]) => manhattan({ x, y }, { x: start[0], y: start[1] }) <= GUARD_RANGE
  const area = behavior === 'hold' || e.hasMoved ? new Map([[`${e.x},${e.y}`, 0]]) : moveRange(c, gameState, id)
  const tiles = [...area.entries()]
    .map(([k, cost]) => ({ tile: k.split(',').map(Number) as [number, number], cost: cost }))
    .filter(({ tile: tile }) => behavior !== 'guard_area' || inArea(tile))
  const targets = Object.values(gameState.units).filter((u) => u.active && u.side === 'player' && !u.downed)
  if (targets.length === 0) return { ...stay, text: 'kein Ziel' }

  // Alle Angriffe aus allen erreichbaren Feldern bewerten
  let bestOne: { value: number; v: Suggestion } | null = null
  for (const { tile: tile, cost: cost } of tiles) {
    const moved = tile[0] === e.x && tile[1] === e.y ? gameState : apply(gameState, { type: 'unit/moved', id, x: tile[0], y: tile[1], cost: cost })
    for (const z of targets) {
      for (const w of weaponsOf(c, e)) {
        const fc = attackForecast(c, moved, id, z.id, w)
        if (typeof fc === 'string') continue
        const damage = expected(fc.attacker)
        const victory = fc.attacker.damage * fc.attacker.attacks * fc.attacker.strikes >= z.hp ? 50 * (fc.attacker.hit / 100) : 0
        const against = fc.defender ? expected(fc.defender) : 0
        const value = damage + victory - against / 2 - cost * 0.01
        if (!bestOne || value > bestOne.value) {
          const kind = fc.attacker.attacks === 2 ? ' ×2' : ''
          bestOne = {
            value: value,
            v: {
              id,
              tile: tile,
              cost: cost,
              attack: { target: z.id, weapon: w, fc },
              text: `greift ${z.name} an: ${fc.attacker.damage}${kind} Schaden, ${fc.attacker.hit} % Treffer${fc.attacker.crit ? `, ${fc.attacker.crit} % Krit` : ''}`,
            },
          }
        }
      }
    }
  }
  // Fähigkeiten (E-98): von jedem Feld aus bewerten; besser als der beste Angriff → einsetzen
  for (const { tile: tile, cost: cost } of tiles) {
    const moved = tile[0] === e.x && tile[1] === e.y ? gameState : apply(gameState, { type: 'unit/moved', id, x: tile[0], y: tile[1], cost: cost })
    for (const a of activeAbilities(c, moved, id)) {
      if (!a.automatic || a.locked) continue
      const options = a.targets === 'self' ? [] : a.targets
      for (const o of options) {
        const value = (o.value ?? 0) - cost * 0.01
        if (value <= 0 || (bestOne && value <= bestOne.value)) continue
        bestOne = { value: value, v: { id, tile: tile, cost: cost, attack: null, ability: { id: a.id, target: o.id }, text: `${a.name}: ${o.text}` } }
      }
    }
  }
  if (bestOne) return bestOne.v
  if (behavior === 'hold') return { ...stay, text: 'hält die Stellung (niemand in Reichweite)' }

  // Kein Angriff möglich: auf das nächste Ziel zurücken (bei „bereich_bewachen“ nur, wenn es nahe am Bereich ist)
  const gap = ([x, y]: [number, number]) => Math.min(...targets.map((z) => manhattan({ x, y }, z)))
  if (behavior === 'guard_area' && Math.min(...targets.map((z) => manhattan(z, { x: start[0], y: start[1] }))) > GUARD_RANGE * 2) {
    return { ...stay, text: 'bewacht seinen Bereich' }
  }
  const target = tiles.reduce((a, b) => (gap(b.tile) < gap(a.tile) || (gap(b.tile) === gap(a.tile) && b.cost < a.cost) ? b : a))
  if (target.tile[0] === e.x && target.tile[1] === e.y) return { ...stay, text: 'kommt nicht näher heran' }
  const nextOf = targets.reduce((a, b) =>
    manhattan(b, { x: target.tile[0], y: target.tile[1] }) < manhattan(a, { x: target.tile[0], y: target.tile[1] }) ? b : a,
  )
  return { id, tile: target.tile, cost: target.cost, attack: null, text: `rückt auf ${nextOf.name} vor` }
}
