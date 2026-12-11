import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
import { type GameEvent } from '../events.ts'
import { executeCommand } from '../commands/execute.ts'
import { emptyState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { apply } from '../reducer/index.ts'

const c = loadCoreContent()
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const ANNA: Actor = { role: 'player', id: 'p1', name: 'Anna' }

function game(commands: Array<[Actor, Command]>, start: GameState = emptyState()) {
  let gameState = start
  const all: GameEvent[] = []
  for (const [a, b] of commands) {
    const r = executeCommand(c, gameState, a, b, seededRng(1))
    if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
    for (const e of r.events) gameState = apply(gameState, e)
    all.push(...r.events)
  }
  return { state: gameState, all: all }
}
const attempt = (s: GameState, a: Actor, b: Command) => executeCommand(c, s, a, b, seededRng(1))

const start = () =>
  game([
    [GM_ROLE, { type: 'assign', character: 'ysolde', player: 'p1' }],
    [
      GM_ROLE,
      { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west', participants: ['ysolde', 'bram', 'nima', 'tavi'] },
    ],
  ]).state
const enemyIds = (s: GameState) =>
  Object.values(s.units)
    .filter((e) => e.side === 'enemy')
    .map((e) => e.id)
const heroIds = (s: GameState) =>
  Object.values(s.units)
    .filter((e) => e.side === 'player')
    .map((e) => e.id)
const away = (ids: string[]): Array<[Actor, Command]> => ids.map((id) => [GM_ROLE, { type: 'gm_unit', id, patch: { active: false, hp: 0 } }])

describe('Sieg und Niederlage (E-138)', () => {
  it('Siegbedingung erfüllt: der Sieg steht von selbst fest; dann geht auf der Karte nichts mehr, bis die SL abschließt', () => {
    let s = start()
    const ids = enemyIds(s)
    s = game(away(ids.slice(0, -1)), s).state
    expect(s.outcome ?? null).toBeNull()
    const r = game(away(ids.slice(-1)), s)
    expect(r.all.at(-1)).toMatchObject({ type: 'encounter/outcome', outcome: { kind: 'victory', reason: 'Alle Gegner besiegen', auto: true } })
    s = r.state
    expect(attempt(s, ANNA, { type: 'wait', id: 'figur:ysolde' })).toMatchObject({ ok: false, error: expect.stringContaining('gewonnen') })
    expect(attempt(s, GM_ROLE, { type: 'end_phase' })).toMatchObject({ ok: false })
    expect(attempt(s, ANNA, { type: 'end_encounter' })).toMatchObject({ ok: false })
    const end = game([[GM_ROLE, { type: 'end_encounter' }]], s)
    expect(end.all.at(-1)).toEqual({ type: 'encounter/ended', outcome: 'victory' })
    expect(end.state.encounter).toBeNull()
    expect(end.state.outcome).toBeNull()
  })

  it('kein Held steht mehr: Niederlage von selbst', () => {
    const s = start()
    const r = game(away(heroIds(s)), s)
    expect(r.state.outcome).toMatchObject({ kind: 'defeat', auto: true })
  })

  it('SL ruft aus, nimmt zurück (dann nicht mehr von selbst) und bricht ohne Ausgang ab', () => {
    let s = start()
    expect(attempt(s, ANNA, { type: 'encounter_outcome', kind: 'victory' })).toMatchObject({ ok: false })
    s = game([[GM_ROLE, { type: 'encounter_outcome', kind: 'defeat', reason: 'Die Brücke ist gefallen.' }]], s).state
    expect(s.outcome).toEqual({ kind: 'defeat', reason: 'Die Brücke ist gefallen.' })
    s = game([[GM_ROLE, { type: 'encounter_outcome', kind: null }]], s).state
    expect(s.outcome).toBeNull()
    expect(s.outcomeOff).toBe(true)
    // zurückgenommen: alle Gegner weg, aber kein automatischer Sieg mehr
    s = game(away(enemyIds(s)), s).state
    expect(s.outcome).toBeNull()
    const end = game([[GM_ROLE, { type: 'end_encounter' }]], s)
    expect(end.all.at(-1)).toEqual({ type: 'encounter/ended' })
    expect(end.state.outcomeOff).toBe(false)
  })
})
