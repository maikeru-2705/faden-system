import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { executeCommand } from './commands/execute.ts'
import { apply, replayTolerant } from './reducer/index.ts'
import { emptyState, type GameState } from './state.ts'
import { pluginChanges, type RuleHooks, type HookName, type RuleContext } from './plugins.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'
import type { GameEvent } from './events.ts'

const core = coreWithCharacters()
const MAP = {
  id: 'feld',
  name: 'Feld',
  legend: { '.': 'ebene' },
  rows: ['......', '......', '......'],
  zones: [{ id: 'start', name: 'Start', kind: 'start', tiles: [[0, 0]] }],
  description: 'Test',
}
const ENCOUNTER = {
  id: 'test',
  name: 'Test',
  place: 'Test',
  map: 'feld',
  difficulty: 'easy',
  startZones: ['start'],
  victoryCondition: '-',
  enemies: [
    { template: 'treibender', level: 10, tile: [5, 2] },
    { template: 'treibender', level: 10, tile: [5, 0] },
  ],
}
const MORALE = { id: 'morale', name: 'Moral', max: 3, rouse: 0, levels: [{ at: 3, out: true, short: 'flieht' }] }
const c = loadContent({
  ...core,
  packs: [...(core.packs ?? []), 'eigen_test'],
  counters: [...(core.counters ?? []), MORALE],
  maps: [MAP],
  encounters: [ENCOUNTER],
})
const GM: Actor = { role: 'gm', name: 'SL' }

/** Hooks as plain functions (the server uses QuickJS; the engine does not care). */
function hooks(
  on: Partial<Record<HookName, (ctx: RuleContext) => unknown[]>>,
  actions: Record<string, (ctx: RuleContext) => unknown[] | { error: string }> = {},
): RuleHooks & { calls: HookName[] } {
  const calls: HookName[] = []
  return {
    calls,
    hook(name, ctx) {
      calls.push(name)
      const fn = on[name]
      if (!fn) return []
      try {
        return [{ plugin: 'eigen_test', effects: fn(ctx) }]
      } catch (err) {
        return [{ plugin: 'eigen_test', effects: [], error: (err as Error).message }]
      }
    },
    action(_plugin, action, ctx) {
      const fn = actions[action]
      if (!fn) return { error: 'Diese Aktion gibt es nicht.' }
      const r = fn(ctx)
      return Array.isArray(r) ? { effects: r } : r
    },
  }
}

function run(commands: Command[], start: GameState = emptyState(), h?: RuleHooks, actor: Actor = GM): { s: GameState; events: GameEvent[] } {
  let s = start
  const events: GameEvent[] = []
  for (const b of commands) {
    const r = executeCommand(c, s, actor, b, seededRng(1), h)
    if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
    for (const e of r.events) s = apply(s, e)
    events.push(...r.events)
  }
  return { s, events }
}
const START: Command = { type: 'start_encounter', encounter: 'test', participants: ['ysolde'] }
const enemies = (s: GameState) => Object.values(s.units).filter((e) => e.side === 'enemy')
const hero = (s: GameState) => Object.values(s.units).find((e) => e.side === 'player')!

describe('plugin rule scripts in the engine', () => {
  it('hooks run at their moments and their changes become one checked event that replays without the script', () => {
    const h = hooks({
      encounterStart: (ctx) => ctx.units.filter((u) => u.side === 'enemy').map((u) => ({ type: 'setCounter', unit: u.id, counter: 'morale', value: 2 })),
    })
    const { s, events } = run([START], emptyState(), h)
    expect(h.calls).toContain('encounterStart')
    const ev = events.find((e) => e.type === 'plugin/effects')!
    expect(ev).toMatchObject({ type: 'plugin/effects', plugin: 'eigen_test', hook: 'encounterStart', messages: [] })
    for (const e of enemies(s)) expect(e.counters).toEqual({ morale: 2 })
    // Replay only applies the stored events
    expect(
      replayTolerant(events, (_, err) => {
        throw err
      }),
    ).toEqual(s)
  })

  it('what a script returns is checked: unknown units, counters, statuses and tiles make the whole answer an error', () => {
    const { s } = run([START])
    const id = enemies(s)[0]!.id
    expect(pluginChanges(c, s, [{ type: 'damage', unit: 'nobody', amount: 3 }])).toEqual({ error: 'Einheit nobody ist nicht auf dem Feld.' })
    expect(pluginChanges(c, s, [{ type: 'setCounter', unit: id, counter: 'mood', value: 1 }])).toHaveProperty('error')
    expect(pluginChanges(c, s, [{ type: 'addStatus', unit: id, status: 'on_fire' }])).toHaveProperty('error')
    expect(pluginChanges(c, s, [{ type: 'move', unit: id, x: 99, y: 0 }])).toHaveProperty('error')
    expect(pluginChanges(c, s, [{ type: 'explode', unit: id }])).toHaveProperty('error')
    expect(pluginChanges(c, s, [{ type: 'damage', unit: id, amount: 1e9 }])).toHaveProperty('error')
    // Changes build on each other; counters stay within their maximum
    const hp = s.units[id]!.hp
    const ok = pluginChanges(c, s, [
      { type: 'damage', unit: id, amount: 2 },
      { type: 'damage', unit: id, amount: 3 },
      { type: 'setCounter', unit: id, counter: 'morale', value: 9 },
      { type: 'message', text: 'Die Moral sinkt.' },
    ])
    expect(ok).toEqual({ changes: [{ id, hp: hp - 5, counters: { morale: 3 } }], messages: ['Die Moral sinkt.'] })
  })

  it('a failing hook does not stop the command; its error is kept for the GM', () => {
    const h = hooks({
      encounterStart: () => {
        throw new Error('kaputt')
      },
    })
    const { s, events } = run([START], emptyState(), h)
    expect(s.encounter).not.toBeNull()
    expect(events.find((e) => e.type === 'plugin/effects')).toMatchObject({ error: 'kaputt', changes: [] })
  })

  it('a plugin action is the unit’s action; players may only use it for their own units', () => {
    const h = hooks(
      {},
      {
        rally: (ctx) => [
          { type: 'heal', unit: ctx.unit, amount: 5 },
          { type: 'message', text: 'Sammelt sich.' },
        ],
      },
    )
    const { s: s0 } = run([START], emptyState(), h)
    const me = hero(s0)
    const hurt = apply(s0, { type: 'gm/unit', id: me.id, patch: { hp: me.maxHp - 10 } } as GameEvent)
    const action: Command = { type: 'plugin_action', id: me.id, plugin: 'eigen_test', action: 'rally' }
    const { s, events } = run([action], hurt, h)
    expect(s.units[me.id]!.hp).toBe(me.maxHp - 5)
    expect(s.units[me.id]!.hasActed).toBe(true)
    expect(events[0]).toMatchObject({ type: 'plugin/effects', hook: 'action:rally', from: me.id, messages: ['Sammelt sich.'] })
    expect(() => run([action], s, h)).toThrow('schon gehandelt')
    // A player who does not control the unit, an unknown action, a switched-off plugin, no scripts at all
    expect(() => run([action], hurt, h, { role: 'player', id: 'p9', name: 'Fremd' })).toThrow('nicht von dir gesteuert')
    expect(() => run([{ ...action, action: 'fly' }], hurt, h)).toThrow('Diese Aktion gibt es nicht.')
    expect(() => run([{ ...action, plugin: 'eigen_off' }], hurt, h)).toThrow('nicht eingeschaltet')
    expect(() => run([action], hurt)).toThrow('nur auf dem Server')
  })

  it('afterAttack and unitDowned follow a fight; changes made by hooks start no new moments', () => {
    const h = hooks({ phaseStart: (ctx) => ctx.units.filter((u) => u.side === 'enemy').map((u) => ({ type: 'damage', unit: u.id, amount: 999 })) })
    const { s: s0 } = run([START], emptyState(), h)
    const { s, events } = run([{ type: 'end_phase' } as Command], s0, h)
    expect(h.calls.filter((x) => x === 'phaseStart').length).toBeGreaterThan(0)
    expect(enemies(s).every((e) => !e.active)).toBe(true)
    expect(h.calls).not.toContain('unitDowned')
    expect(events.some((e) => e.type === 'encounter/outcome')).toBe(true)
  })
})
