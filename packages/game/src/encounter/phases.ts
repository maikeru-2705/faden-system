/**
 * Phase changes: countdowns, effects at the start of a phase and arriving reinforcements.
 */
import { type Rng } from '@faden/shared'
import { roundGrowth } from '../bonds.ts'
import { changeCounter, withCounter } from '../counters.ts'
import { downed, manhattan, tickCountdown, type DownedState, type SkillEffect } from '@faden/rules'
import { movementGrid, type Content } from '@faden/content'
import { type GameEvent } from '../events.ts'
import { combatUnit } from '../units.ts'
import { hasStatus } from '../statuses.ts'
import { phaseStart } from '../combat/areas.ts'
import { type UnitState, type Side, type GameState } from '../state.ts'
import { apply } from '../reducer/index.ts'

/**
 * Phase change: player phase → enemy phase → (round + 1) player phase.
 * At the start of the new phase the rescue countdown of this side's units runs (01 §5.1).
 */
export function changePhase(c: Content, gameState: GameState, rng: Rng): GameEvent[] {
  // Vorbestimmter Schlag (E-98): whoever is marked and has moved at most 1 tile in this phase takes 30 % of their max HP
  const hit = Object.values(gameState.units)
    .filter((e) => e.active && e.side === gameState.phase && !e.downed && hasStatus(e, 'marked') && e.moved <= 1)
    .map((e) => {
      const hp = Math.max(0, e.hp - Math.max(1, Math.floor((e.maxHp * 30) / 100)))
      return {
        id: e.id,
        hp,
        reason: `Vorbestimmter Schlag (${e.statuses!.find((z) => z.kind === 'marked')!.source ?? 'marked'})`,
        ...(hp === 0 ? (e.side === 'enemy' ? { fallen: true } : { downed: downed(false) }) : {}),
      }
    })
  const before: GameEvent[] = hit.length ? [{ type: 'phase/effects', changes: hit }] : []
  const after = before.length ? apply(gameState, before[0]!) : gameState
  const change = changePhaseWithoutMarker(c, after)
  // Then: clouds, phase effects with status, summonings (E-98)
  const afterwards = change.reduce((s, ev) => apply(s, ev), after)
  const growth = afterwards.phase === 'player' ? roundGrowth(afterwards) : []
  return [...before, ...change, ...growth, ...phaseStart(c, afterwards, afterwards.phase, rng)]
}

function changePhaseWithoutMarker(c: Content, gameState: GameState): GameEvent[] {
  const phase: Side = gameState.phase === 'player' ? 'enemy' : 'player'
  const round = phase === 'player' ? gameState.round + 1 : gameState.round
  const isDowned: Extract<GameEvent, { type: 'phase/changed' }>['downed'] = []
  for (const e of Object.values(gameState.units)) {
    if (e.side !== phase || !e.active || !e.downed) continue
    let statusEntry: DownedState | null = e.downed
    let counters = e.counters
    let active = true
    let status: UnitState['status'] = e.status
    if (statusEntry.kind === 'countdown') {
      if (statusEntry.remaining <= 0) continue // already down (one-shot: out by a counter)
      const t = tickCountdown(statusEntry)
      statusEntry = t.state
      if (t.outcome === 'retreat') {
        if (gameState.rules.noRetreat) {
          // One-shot: no retreat (04 §11) – a counter that takes the downed puts them out (Faden: the Silence takes the heir)
          const taker = [...c.counters.values()].find((z) => z.takesDowned && z.levels.some((l) => l.out))
          if (taker) counters = withCounter(c, e, taker.id, Math.min(...taker.levels.filter((l) => l.out).map((l) => l.at)))
        } else {
          active = false
          status = 'retreated'
        }
      }
    } else {
      // Death checks (death point): in milestone 1 the GM rolls these by hand (check command) and sets the result.
      continue
    }
    isDowned.push({ id: e.id, downedState: statusEntry, counters: counters ?? {}, active, status })
  }
  const out: GameEvent[] = [{ type: 'phase/changed', phase, round, downed: isDowned }]
  const afterChange = apply(gameState, out[0]!)
  const effects = phaseEffects(c, afterChange, phase)
  if (effects.length) out.push({ type: 'phase/effects', changes: effects })
  if (phase === 'enemy') {
    const isNew = effects.length ? apply(afterChange, out[1]!) : afterChange
    const arrival = reinforcementArrival(c, isNew, round)
    if (arrival.length) out.push({ type: 'reinforcement/arrived', units: arrival })
  }
  return out
}

/**
 * Phase effects at the start of a side's phase (E-83): healing in % (without radius: self; with radius:
 * allies within it) and lowering a counter for allies in the radius. Units on the ground have no effect and are not healed.
 */
export function phaseEffects(
  c: Content,
  gameState: GameState,
  side: Side,
): Array<{ id: string; hp: number; counters: Record<string, number>; reason: string }> {
  const hp = new Map<string, number>()
  const counters = new Map<string, Record<string, number>>()
  const reason = new Map<string, string[]>()
  const remember = (id: string, g: string) => reason.set(id, [...(reason.get(id) ?? []), g])
  const units = Object.values(gameState.units).filter((e) => e.active && e.side === side && !e.downed)
  for (const q of units) {
    const u = combatUnit(c, gameState, q.id)
    const source = (fx: { type: string }) => [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name
    for (const fx of u.effects ?? []) {
      if (fx.type !== 'phase') continue
      const targets = fx.radius ? units.filter((z) => z.id !== q.id && manhattan(z, q) <= fx.radius!) : [q]
      const name = source(fx) ?? 'Phasen-Effekt'
      for (const z of targets) {
        if (fx.healPercent) {
          const old = hp.get(z.id) ?? z.hp
          const isNew = Math.min(z.maxHp, old + Math.max(1, Math.floor((z.maxHp * fx.healPercent) / 100)))
          if (isNew > old) {
            hp.set(z.id, isNew)
            remember(z.id, `${name} (${q.name})`)
          }
        }
        if (fx.counterMinus) {
          const old = counters.get(z.id) ?? z.counters ?? {}
          if ((old[fx.counterMinus.counter] ?? 0) > 0) {
            counters.set(z.id, changeCounter(c, { counters: old }, fx.counterMinus.counter, -fx.counterMinus.amount))
            remember(z.id, `${name} (${q.name})`)
          }
        }
      }
    }
  }
  return [...reason.keys()].map((id) => ({
    id,
    hp: hp.get(id) ?? gameState.units[id]!.hp,
    counters: counters.get(id) ?? gameState.units[id]!.counters ?? {},
    reason: [...new Set(reason.get(id))].join(', '),
  }))
}

/**
 * Reinforcements without a condition appear at the start of the enemy phase of their round (E-80) – on their tile,
 * otherwise on the nearest free tile they can enter.
 */
export function reinforcementArrival(c: Content, gameState: GameState, round: number): Array<{ id: string; x: number; y: number }> {
  if (!gameState.map) return []
  const grid = movementGrid(c, gameState.map)
  const occupied = new Set(
    Object.values(gameState.units)
      .filter((e) => e.active)
      .map((e) => `${e.x},${e.y}`),
  )
  const out: Array<{ id: string; x: number; y: number }> = []
  for (const e of Object.values(gameState.units)) {
    if (e.active || e.status !== 'awaiting_deployment' || !e.use || e.use.condition || e.use.round > round) continue
    const kind = combatUnit(c, gameState, e.id).movement
    const free = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < grid.width && y < grid.height && !occupied.has(`${x},${y}`) && grid.costAt(x, y, kind) !== null
    let target: [number, number] | null = free(e.x, e.y) ? [e.x, e.y] : null
    for (let r = 1; !target && r <= 6; r++) {
      for (let dx = -r; dx <= r && !target; dx++) {
        const dy = r - Math.abs(dx)
        for (const [x, y] of [
          [e.x + dx, e.y + dy],
          [e.x + dx, e.y - dy],
        ] as const)
          if (!target && free(x, y)) target = [x, y]
      }
    }
    if (!target) continue // no room: stays with the GM
    occupied.add(`${target[0]},${target[1]}`)
    out.push({ id: e.id, x: target[0], y: target[1] })
  }
  return out
}

/** Name of the ability an effect belongs to (for the log). */
export const abilityName = (c: Content, fx: SkillEffect): string =>
  [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Fähigkeit'
