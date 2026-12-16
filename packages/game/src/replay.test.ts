/**
 * Characterization tests for the event log (refactoring safety net).
 *
 * The server stores every event and rebuilds the game state by replaying them (on start, on undo).
 * These tests pin down that replay is exact and that a fixed, seeded session keeps producing the
 * same events and state. The snapshot must stay identical through pure refactorings; if it changes,
 * the behavior changed.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/contentFiles'
import { upcastEvent, upcastJson } from '@faden/content/migrations'
import { type GameEvent } from './events.ts'
import { executeCommand } from './commands/execute.ts'
import { moveRange, weaponsOf } from './units.ts'
import { emptyState, type GameState } from './state.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'
import { attackForecast } from './combat/attack.ts'
import { apply, build } from './reducer/index.ts'

const c = loadCoreContent()
const GM: Actor = { role: 'gm', name: 'SL' }

/**
 * Greedy hero move for the test session: from every reachable field, the attack with the highest expected damage.
 * Returns the commands to issue (move, then attack). Without a target in reach: move as close to an enemy as possible.
 */
function heroTurn(state: GameState, id: string): Command[] {
  const hero = state.units[id]!
  const enemies = Object.values(state.units).filter((u) => u.side === 'enemy' && u.active)
  const distance = (x: number, y: number) => Math.min(...enemies.map((u) => Math.abs(u.x - x) + Math.abs(u.y - y)))
  let best: { value: number; commands: Command[] } = { value: 0, commands: [{ type: 'wait', id }] }
  let closest = { distance: distance(hero.x, hero.y), commands: [{ type: 'wait', id }] as Command[] }
  for (const [key, cost] of moveRange(c, state, id)) {
    const [x, y] = key.split(',').map(Number) as [number, number]
    if (distance(x, y) < closest.distance)
      closest = {
        distance: distance(x, y),
        commands: [
          { type: 'move', id, x, y },
          { type: 'wait', id },
        ],
      }
    const moved = x === hero.x && y === hero.y ? state : apply(state, { type: 'unit/moved', id, x, y, cost })
    for (const target of enemies) {
      for (const weapon of weaponsOf(c, hero)) {
        const fc = attackForecast(c, moved, id, target.id, weapon)
        if (typeof fc === 'string') continue
        const value = (fc.attacker.damage * fc.attacker.attacks * fc.attacker.hit) / 100
        if (value > best.value) {
          const attack: Command = { type: 'attack', id, target: target.id, weapon }
          best = { value, commands: moved === state ? [attack] : [{ type: 'move', id, x, y }, attack] }
        }
      }
    }
  }
  return best.value > 0 ? best.commands : closest.commands
}

/** A seeded session: act 1 of the one-shot; heroes attack greedily, the enemy AI answers, until an outcome or the round limit. */
function session(rounds = 4) {
  const rng = seededRng(7)
  let state: GameState = emptyState()
  const events: GameEvent[] = []
  const states: GameState[] = [state]
  const run = (actor: Actor, command: Command) => {
    const r = executeCommand(c, state, actor, command, rng)
    if (!r.ok) return r.error
    for (const e of r.events) {
      state = apply(state, e)
      events.push(e)
      states.push(state)
    }
    return null
  }
  const setup: Command[] = [
    { type: 'assign', character: 'ysolde', player: 'p1' },
    { type: 'assign', character: 'bram', player: 'p2' },
    { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west', participants: ['ysolde', 'bram', 'nima', 'tavi'] },
  ]
  for (const b of setup) {
    const f = run(GM, b)
    if (f) throw new Error(`${b.type}: ${f}`)
  }
  for (let i = 0; i < rounds && !state.outcome; i++) {
    const heroes = Object.values(state.units).filter((u) => u.side === 'player' && u.active && !u.downed)
    for (const hero of heroes) {
      if (state.outcome) break
      for (const command of heroTurn(state, hero.id)) if (run(GM, command)) break
    }
    if (state.outcome) break
    run(GM, { type: 'end_phase' }) // player phase → enemy phase
    run(GM, { type: 'enemy_turn' }) // all enemies act
    run(GM, { type: 'end_phase' }) // enemy phase → next round
  }
  return { state, events, states }
}

const ROUNDS = 15

describe('event log replay', () => {
  const { state, events, states } = session(ROUNDS)

  it('produces a non-trivial log (combat happened)', () => {
    expect(events.length).toBeGreaterThan(10)
    expect(events.some((e) => e.type === 'combat')).toBe(true)
  })

  it('replaying the whole log gives exactly the incrementally built state', () => {
    expect(build(events)).toEqual(state)
  })

  it('the log survives a JSON round trip (as stored in SQLite)', () => {
    const stored = JSON.parse(JSON.stringify(events)) as GameEvent[]
    expect(build(stored)).toEqual(state)
  })

  it('every prefix replays to the matching intermediate state (the reducer is pure)', () => {
    for (let k = 0; k <= events.length; k++) expect(build(events.slice(0, k))).toEqual(states[k])
  })

  it('a seeded session is deterministic', () => {
    expect(session(ROUNDS).events).toEqual(events)
  })

  it('matches the recorded session (update the snapshot only for intended behavior changes)', () => {
    expect({ events, state }).toMatchSnapshot()
  })

  it('the session recorded before the English rename, upcast, is the same session', () => {
    // Recorded with the German data model; proves the rename kept the behavior and that stored logs upcast correctly
    const old = JSON.parse(readFileSync(new URL('../../content/src/migrations/v1/session.json', import.meta.url), 'utf8')) as {
      events: unknown[]
      state: unknown
    }
    const stored = JSON.parse(JSON.stringify({ events, state })) as { events: Array<{ type: string }>; state: Record<string, unknown> }
    // Bonds came after that recording: leave their events and state out; everything else (combat included) must match
    const { bonds: _bonds, seq: _seq, ...withoutBonds } = stored.state
    expect(old.events.map((e) => upcastEvent(e))).toEqual(stored.events.filter((e) => e.type !== 'bond/grown'))
    const { seq: _old, ...before } = upcastJson(old.state) as Record<string, unknown>
    expect(before).toEqual(withoutBonds)
  })
})
