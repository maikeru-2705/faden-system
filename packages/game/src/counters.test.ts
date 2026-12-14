import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { ContentError, loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { executeCommand } from './commands/execute.ts'
import { apply } from './reducer/index.ts'
import { canAct, emptyState, type GameState } from './state.ts'
import { counterEffects, countersText, withCounter } from './counters.ts'
import { movOfUnit, withoutCounter } from './units.ts'
import { defeated } from './encounter/victory.ts'
import { activeAbilities, useAbility } from './combat/abilities.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'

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
  enemies: [{ template: 'treibender', level: 10, tile: [5, 2] }],
}
/** A campaign's own counter, unknown to the engine: "Moral" breaks at 3. */
const MORALE = {
  id: 'morale',
  name: 'Moral',
  max: 3,
  rouse: 1,
  levels: [
    { at: 1, hit: -5, short: 'Treffer −5' },
    { at: 2, noCounter: true, tag: 'shaken', short: 'kein Gegenangriff' },
    { at: 3, out: true, short: 'flieht' },
  ],
}
const c = loadContent({ ...core, counters: [...(core.counters ?? []), MORALE], maps: [MAP], encounters: [ENCOUNTER] })
const GM: Actor = { role: 'gm', name: 'SL' }

function run(commands: Command[], start: GameState = emptyState()): GameState {
  let s = start
  for (const b of commands) {
    const r = executeCommand(c, s, GM, b, seededRng(1))
    if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
    for (const e of r.events) s = apply(s, e)
  }
  return s
}
const start = () => run([{ type: 'start_encounter', encounter: 'test', participants: ['ysolde'] }])

describe('counters (from the content, not the engine)', () => {
  it("Faden's torpor works through its levels", () => {
    const at = (n: number) => counterEffects(c, { counters: { torpor: n } })
    expect(at(1)).toMatchObject({ hit: -10, tags: ['torpid'], moveHalved: false })
    expect(at(2)).toMatchObject({ moveHalved: true, noCounter: false })
    expect(at(3)).toMatchObject({ noCounter: true, out: false })
    expect(at(4)).toMatchObject({ hit: -10, noMove: true, out: true })
  })

  it("a campaign's own counter changes hit, counters, acting and the victory check", () => {
    const s = start()
    const enemy = Object.values(s.units).find((e) => e.side === 'enemy')!
    const set = (n: number) => run([{ type: 'gm_unit', id: enemy.id, patch: { counters: withCounter(c, enemy, 'morale', n) } }], s).units[enemy.id]!
    expect(counterEffects(c, set(1)).hit).toBe(-5)
    expect(withoutCounter(c, set(1))).toBe(false)
    expect(withoutCounter(c, set(2))).toBe(true)
    expect(counterEffects(c, set(2)).tags).toEqual(['shaken'])
    expect(canAct(c, set(2))).toBe(true)
    expect(canAct(c, set(3))).toBe(false)
    expect(defeated(c, set(3))).toBe(true)
    expect(movOfUnit(c, set(3))).toBe(movOfUnit(c, enemy)) // no "noMove" level
    expect(countersText(c, set(2))).toBe('Moral 2')
    // Clamped to the maximum, 0 removes it
    expect(withCounter(c, enemy, 'morale', 9)).toEqual({ morale: 3 })
    expect(withCounter(c, { counters: { morale: 2 } }, 'morale', 0)).toEqual({})
  })

  it('the end of the fight lists who is out by a counter', () => {
    let s = start()
    const hero = Object.values(s.units).find((e) => e.side === 'player')!
    const enemy = Object.values(s.units).find((e) => e.side === 'enemy')!
    s = run([{ type: 'gm_unit', id: enemy.id, patch: { counters: { morale: 3 } } }], s)
    const r = executeCommand(c, s, GM, { type: 'end_encounter' } as Command, seededRng(1))
    expect(r.ok && r.events.find((e) => e.type === 'encounter/ended')).toMatchObject({ out: [enemy.id] })
    expect(hero.counters).toEqual({})
  })

  it('stored events from before counters still apply (torpor fields)', () => {
    let s = start()
    const hero = Object.values(s.units).find((e) => e.side === 'player')!
    s = apply(s, { type: 'unit/status', id: hero.id, statuses: [], torpor: 2 })
    expect(s.units[hero.id]!.counters).toEqual({ torpor: 2 })
    s = apply(s, { type: 'gm/unit', id: hero.id, patch: { torpor: 1 } })
    expect(s.units[hero.id]!.counters).toEqual({ torpor: 1 })
    expect(counterEffects(c, s.units[hero.id]!).hit).toBe(-10)
  })
})

describe('counters in the content', () => {
  it('an effect may only name a built-in status or a counter of the campaign', () => {
    const ability = { id: 'eigen_griff', name: 'Griff', source: 'enemy', description: '-', effects: [{ type: 'on_hit', status: 'morale', base: 30 }] }
    expect(() => loadContent({ ...core, abilities: [...core.abilities, ability] })).toThrow(ContentError)
    expect(() => loadContent({ ...core, counters: [...(core.counters ?? []), MORALE], abilities: [...core.abilities, ability] })).not.toThrow()
  })

  it('abilities and items stored with the old torpor fields load as counter effects', () => {
    const song = { id: 'eigen_lied', name: 'Lied', source: 'class', description: '-', effects: [{ type: 'song', torporMinus: 2 }] }
    const loaded = loadContent({ ...core, abilities: [...core.abilities, song] })
    expect(loaded.abilities.get('eigen_lied')!.effects[0]).toEqual({ type: 'song', counterMinus: { counter: 'torpor', amount: 2 } })
    expect(loaded.items.get('glutwasser')!.effect).toEqual({ counterMinus: { counter: 'torpor', amount: 1 } })
  })
})

describe('generic actions and areas (data instead of built-in Faden rules)', () => {
  const RALLY = {
    id: 'eigen_drohung',
    name: 'Drohung',
    source: 'enemy',
    description: '-',
    effects: [{ type: 'action', action: 'inflict', range: [1, 10], status: { status: 'morale', base: 100 } }],
  }
  const MEND = {
    id: 'eigen_flicken',
    name: 'Flicken',
    source: 'enemy',
    description: '-',
    effects: [{ type: 'action', action: 'heal', heal: 7, range: [0, 10], onlyFamilies: ['nobody'] }],
  }
  const withAbilities = loadContent({
    ...core,
    counters: [...(core.counters ?? []), MORALE],
    abilities: [...core.abilities, RALLY, MEND],
    enemies: (core.enemies as Array<{ id: string; abilities: string[] }>).map((g) =>
      g.id === 'treibender' ? { ...g, abilities: [...g.abilities, RALLY.id, MEND.id] } : g,
    ),
    maps: [MAP],
    encounters: [ENCOUNTER],
  })

  it('"inflict" raises a counter of the target; "heal" only offers allowed families', () => {
    const r = executeCommand(withAbilities, emptyState(), GM, { type: 'start_encounter', encounter: 'test', participants: ['ysolde'] }, seededRng(1))
    let s = emptyState()
    for (const e of r.ok ? r.events : []) s = apply(s, e)
    const enemy = Object.values(s.units).find((e) => e.side === 'enemy')!
    const hero = Object.values(s.units).find((e) => e.side === 'player')!
    const list = activeAbilities(withAbilities, s, enemy.id)
    const threat = list.find((a) => a.id === RALLY.id)!
    expect(threat.targets).toEqual([expect.objectContaining({ id: hero.id, text: expect.stringContaining('Moral +1') })])
    expect(list.find((a) => a.id === MEND.id)!.targets).toEqual([])
    const ev = useAbility(withAbilities, s, enemy, RALLY.id, hero.id, () => 0)
    expect(ev).toMatchObject({ changes: [{ id: hero.id, counters: { morale: 1 } }], roll: { success: true } })
  })

  it("Faden's old built-in actions and clouds load as data", () => {
    const old = [
      { id: 'eigen_wort', name: 'Wort', source: 'enemy', description: '-', effects: [{ type: 'action', action: 'wort_der_ruhe' }] },
      {
        id: 'eigen_wolke',
        name: 'Wolke',
        source: 'enemy',
        description: '-',
        effects: [{ type: 'gambit', form: 'square', size: 1, hit: 100, damageType: 'magical', cloud: { rounds: 2, base: 40 } }],
      },
    ]
    const loaded = loadContent({ ...core, abilities: [...core.abilities, ...old] })
    expect(loaded.abilities.get('eigen_wort')!.effects[0]).toEqual({
      type: 'action',
      action: 'inflict',
      range: [1, 6],
      status: { status: 'torpor', base: 70 },
    })
    expect(loaded.abilities.get('eigen_wolke')!.effects[0]).toMatchObject({ cloud: { counter: 'torpor', hit: -10 } })
  })

  it('a stored cloud without counter and hit is a crystal cloud; standing in it costs hit', () => {
    let s = start()
    const hero = Object.values(s.units).find((e) => e.side === 'player')!
    const cloud = { id: 'w1', tiles: [`${hero.x},${hero.y}`], untilRound: 9, base: 40, sourceMag: 10, source: 'Hand' }
    s = apply(s, { type: 'action/effect', from: hero.id, ability: 'x', changes: [], text: '', cloud })
    expect(s.clouds?.[0]).toMatchObject({ counter: 'torpor', hit: -10, name: 'Kristallwolke' })
    expect(counterEffects(c, s.units[hero.id]!).hit).toBe(0)
  })

  it('one-shot: whoever runs out of time on the ground gets the out level of the counter that takes the downed', () => {
    expect([...c.counters.values()].filter((z) => z.takesDowned).map((z) => z.id)).toEqual(['torpor'])
  })
})
