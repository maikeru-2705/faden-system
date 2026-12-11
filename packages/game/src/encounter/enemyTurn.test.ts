/**
 * Characterization tests for the enemy turn ("Alle ausführen"). See apps/server/src/characterization.test.ts
 * for the `it.fails` convention: the test describes the correct behavior and passes while the bug exists.
 */
import { describe, expect, it } from 'vitest'
import { loadCoreContent } from '@faden/content/contentFiles'
import { executeCommand } from '../commands/execute.ts'
import { emptyState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { apply } from '../reducer/index.ts'

const c = loadCoreContent()
const GM: Actor = { role: 'gm', name: 'SL' }
/** Every d100 roll is a 1: every attack hits. */
const ALWAYS_HIT = () => 1

function run(state: GameState, command: Command): GameState {
  const r = executeCommand(c, state, GM, command, ALWAYS_HIT)
  if (!r.ok) throw new Error(`${command.type}: ${r.error}`)
  return r.events.reduce(apply, state)
}

describe('enemy turn: run all', () => {
  it('keeps the events when an enemy decides the fight mid-batch, and ends with the outcome', () => {
    let s = run(emptyState(), { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west', participants: ['nima'] })
    // Nima alone at 1 HP next to g1, the first enemy in turn order: g1 downs her → defeat while g2…g5 still have to act
    s = apply(s, { type: 'gm/unit', id: 'figur:nima', patch: { x: 9, y: 3, hp: 1 } })
    s = run(s, { type: 'end_phase' })
    const r = executeCommand(c, s, GM, { type: 'enemy_turn' }, ALWAYS_HIT)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.events.some((e) => e.type === 'combat')).toBe(true)
    expect(r.events.at(-1)).toMatchObject({ type: 'encounter/outcome', outcome: { kind: 'defeat' } })
  })
})
