/**
 * Phase changes: countdowns, effects at the start of a phase and arriving reinforcements.
 */
import { type Rng } from '@faden/shared'
import { downed, manhattan, tickCountdown, type DownedState, type SkillEffect } from '@faden/rules'
import { movementGrid, type Content } from '@faden/content'
import { type GameEvent } from '../events.ts'
import { combatUnit } from '../units.ts'
import { hasStatus } from '../statuses.ts'
import { phaseStart } from '../combat/areas.ts'
import { type UnitState, type Side, type GameState } from '../state.ts'
import { apply } from '../reducer/index.ts'

/**
 * Phasenwechsel: Spielerphase → Gegnerphase → (Runde + 1) Spielerphase.
 * Zu Beginn der neuen Phase läuft der Rettungs-Countdown der Einheiten dieser Seite (01 §5.1).
 */
export function changePhase(c: Content, gameState: GameState, rng: Rng): GameEvent[] {
  // Vorbestimmter Schlag (E-98): Wer markiert ist und sich in dieser Phase höchstens 1 Feld bewegt hat, nimmt 30 % seiner max HP
  const hit = Object.values(gameState.units)
    .filter((e) => e.active && e.side === gameState.phase && !e.downed && hasStatus(e, 'marked') && e.moved <= 1)
    .map((e) => {
      const hp = Math.max(0, e.hp - Math.max(1, Math.floor((e.maxHp * 30) / 100)))
      return {
        id: e.id,
        hp,
        torpor: e.torpor,
        reason: `Vorbestimmter Schlag (${e.statuses!.find((z) => z.kind === 'marked')!.source ?? 'marked'})`,
        ...(hp === 0 ? (e.side === 'enemy' ? { fallen: true } : { downed: downed(false) }) : {}),
      }
    })
  const before: GameEvent[] = hit.length ? [{ type: 'phase/effects', changes: hit }] : []
  const after = before.length ? apply(gameState, before[0]!) : gameState
  const change = changePhaseWithoutMarker(c, after)
  // Danach: Wolken, Phasen-Wirkungen mit Zustand, Beschwörungen (E-98)
  const afterwards = change.reduce((s, ev) => apply(s, ev), after)
  return [...before, ...change, ...phaseStart(c, afterwards, afterwards.phase, rng)]
}

function changePhaseWithoutMarker(c: Content, gameState: GameState): GameEvent[] {
  const phase: Side = gameState.phase === 'player' ? 'enemy' : 'player'
  const round = phase === 'player' ? gameState.round + 1 : gameState.round
  const isDowned: Extract<GameEvent, { type: 'phase/changed' }>['downed'] = []
  for (const e of Object.values(gameState.units)) {
    if (e.side !== phase || !e.active || !e.downed) continue
    let statusEntry: DownedState | null = e.downed
    let torpor = e.torpor
    let active = true
    let status: UnitState['status'] = e.status
    if (statusEntry.kind === 'countdown') {
      if (statusEntry.remaining <= 0) continue // liegt schon (One-Shot, Erstarrung 4)
      const t = tickCountdown(statusEntry)
      statusEntry = t.state
      if (t.outcome === 'retreat') {
        if (gameState.rules.noRetreat) {
          torpor = 4 // One-Shot: kein Rückzug, die Stille nimmt den Erben (04 §11)
        } else {
          active = false
          status = 'retreated'
        }
      }
    } else {
      // Todesproben (Todespunkt) würfelt im Meilenstein 1 die SL von Hand (Probe-Befehl) und setzt das Ergebnis.
      continue
    }
    isDowned.push({ id: e.id, downedState: statusEntry, torpor, active, status })
  }
  const out: GameEvent[] = [{ type: 'phase/changed', phase, round: round, downed: isDowned }]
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
 * Phasen-Effekte zu Beginn der Phase einer Seite (E-83): Heilen in % (ohne Radius: sich selbst; mit Radius:
 * Verbündete darin) und Erstarrung −1 für Verbündete im Radius. Einheiten am Boden wirken nicht und werden nicht geheilt.
 */
export function phaseEffects(c: Content, gameState: GameState, side: Side): Array<{ id: string; hp: number; torpor: number; reason: string }> {
  const hp = new Map<string, number>()
  const first = new Map<string, number>()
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
        if (fx.torporMinus) {
          const old = first.get(z.id) ?? z.torpor
          if (old > 0) {
            first.set(z.id, Math.max(0, old - fx.torporMinus))
            remember(z.id, `${name} (${q.name})`)
          }
        }
      }
    }
  }
  return [...reason.keys()].map((id) => ({
    id,
    hp: hp.get(id) ?? gameState.units[id]!.hp,
    torpor: first.get(id) ?? gameState.units[id]!.torpor,
    reason: [...new Set(reason.get(id))].join(', '),
  }))
}

/**
 * Verstärkung ohne Bedingung erscheint zu Beginn der Gegnerphase ihrer Runde (E-80) – auf ihrem Feld,
 * sonst auf dem nächsten freien, für sie betretbaren Feld.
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
    if (!target) continue // kein Platz: bleibt bei der SL
    occupied.add(`${target[0]},${target[1]}`)
    out.push({ id: e.id, x: target[0], y: target[1] })
  }
  return out
}

/** Name der Fähigkeit, zu der ein Effekt gehört (für das Protokoll). */
export const abilityName = (c: Content, fx: SkillEffect): string =>
  [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Fähigkeit'
