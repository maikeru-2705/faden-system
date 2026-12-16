/**
 * Bonds (Fire Emblem style): pairs of characters grow closer by fighting side by side. Ranks C, B and A give a small
 * bonus when the two stand next to each other and unlock a support talk (a scene script tagged for the pair).
 */
import type { CombatBonus } from '@faden/rules'
import type { Content } from '@faden/content'
import type { GameEvent } from './events.ts'
import type { GameState, UnitState } from './state.ts'

export type BondRank = 'C' | 'B' | 'A'

/** Points needed for each rank. */
export const BOND_RANKS: ReadonlyArray<{ rank: BondRank; at: number }> = [
  { rank: 'C', at: 10 },
  { rank: 'B', at: 25 },
  { rank: 'A', at: 45 },
]
export const BOND_MAX = 99
/** Fighting side by side: both on the map, at most this many tiles apart, earns a point each round. */
export const BOND_GROWTH_DISTANCE = 2

/** Bonus for two bonded characters standing next to each other. It applies to both. */
export const BOND_BONUS: Record<BondRank, Partial<CombatBonus>> = {
  C: { hit: 5 },
  B: { hit: 5, avoid: 5 },
  A: { hit: 10, avoid: 5, crit: 5 },
}

export const bondKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
export const bondPair = (key: string): [string, string] => key.split('|') as [string, string]

export function bondRank(points: number): BondRank | null {
  let rank: BondRank | null = null
  for (const r of BOND_RANKS) if (points >= r.at) rank = r.rank
  return rank
}

export const rankIndex = (r: BondRank | null) => (r ? BOND_RANKS.findIndex((x) => x.rank === r) + 1 : 0)

export function bondPoints(gameState: GameState, a: string, b: string): number {
  return gameState.bonds?.[bondKey(a, b)] ?? 0
}

const chebyshev = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

const fighting = (u: UnitState) => u.active && !u.downed && u.side === 'player' && u.source.kind === 'character'

/** Best bond rank between this unit's character and a neighbouring ally (null: none). */
export function adjacentBond(gameState: GameState, unitId: string): { rank: BondRank; with: string } | null {
  const me = gameState.units[unitId]
  if (!me || !fighting(me) || me.source.kind !== 'character') return null
  let best: { rank: BondRank; with: string } | null = null
  for (const o of Object.values(gameState.units)) {
    if (o.id === me.id || !fighting(o) || o.source.kind !== 'character' || chebyshev(me, o) > 1) continue
    const rank = bondRank(bondPoints(gameState, me.source.id, o.source.id))
    if (rank && rankIndex(rank) > rankIndex(best?.rank ?? null)) best = { rank, with: o.source.id }
  }
  return best
}

/** The combat bonus a unit gets from a neighbouring bonded ally. */
export function bondBonus(gameState: GameState, unitId: string): Partial<CombatBonus> {
  const b = adjacentBond(gameState, unitId)
  return b ? BOND_BONUS[b.rank] : {}
}

/** The event that adds points to a pair, noting the new rank when one is reached. */
export function bondGrowth(gameState: GameState, a: string, b: string, points: number, reason: string): GameEvent {
  const before = bondPoints(gameState, a, b)
  const after = Math.max(0, Math.min(BOND_MAX, before + points))
  const rank = bondRank(after)
  return { type: 'bond/grown', pair: [a, b], points: after - before, reason, ...(rank && rankIndex(rank) > rankIndex(bondRank(before)) ? { rank } : {}) }
}

/** At the start of a new round: every pair of characters fighting close together grows by one. */
export function roundGrowth(gameState: GameState): GameEvent[] {
  const people = Object.values(gameState.units).filter((u) => fighting(u) && u.source.kind === 'character')
  const out: GameEvent[] = []
  let state = gameState
  for (let i = 0; i < people.length; i++)
    for (let j = i + 1; j < people.length; j++) {
      const [p, q] = [people[i]!, people[j]!]
      if (p.source.kind !== 'character' || q.source.kind !== 'character' || p.source.id === q.source.id) continue
      if (chebyshev(p, q) > BOND_GROWTH_DISTANCE) continue
      const e = bondGrowth(state, p.source.id, q.source.id, 1, 'Gemeinsam im Kampf')
      if (e.type === 'bond/grown' && e.points > 0) {
        out.push(e)
        state = { ...state, bonds: { ...state.bonds, [bondKey(p.source.id, q.source.id)]: bondPoints(state, p.source.id, q.source.id) + e.points } }
      }
    }
  return out
}

/** Support talks that are ready: scenes tagged for a pair whose bond has reached the scene's rank, not yet played. */
export function readyTalks(c: Content, gameState: GameState): Array<{ scene: string; pair: [string, string]; rank: BondRank }> {
  const out: Array<{ scene: string; pair: [string, string]; rank: BondRank }> = []
  for (const s of c.scenes.values()) {
    const t = s.support
    if (!t || (gameState.bondTalks ?? []).includes(s.id)) continue
    if (rankIndex(bondRank(bondPoints(gameState, t.a, t.b))) >= rankIndex(t.rank)) out.push({ scene: s.id, pair: [t.a, t.b], rank: t.rank })
  }
  return out
}
