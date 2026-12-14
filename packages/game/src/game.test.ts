import { describe, expect, it } from 'vitest'
import { scriptedRng, seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/contentFiles'
import { type GameEvent } from './events.ts'
import { executeCommand } from './commands/execute.ts'
import { attackRange, moveRange, healTargetsOf, combatUnit, staffRange, weaponsOf, spellsUsedUp } from './units.ts'
import { levelAbilities } from '@faden/content'
import { isPredictable, emptyState, type GameState } from './state.ts'
import { victoryState } from './encounter/victory.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'
import { attackForecast } from './combat/attack.ts'
import { apply, build } from './reducer/index.ts'

const c = loadCoreContent()
/** Dice: every d100 a 100 (triggers with a chance never fire) or a 1 (always fire). */
const NEVER = () => 100
const ALWAYS = () => 1
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const ANNA: Actor = { role: 'player', id: 'p1', name: 'Anna' }
const BEN: Actor = { role: 'player', id: 'p2', name: 'Ben' }

/** Runs commands one after another and returns the state and all events; throws on errors. */
function game(commands: Array<[Actor, Command]>, rng = seededRng(1), start: GameState = emptyState()) {
  let gameState = start
  const all: GameEvent[] = []
  for (const [a, b] of commands) {
    const r = executeCommand(c, gameState, a, b, rng)
    if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
    for (const e of r.events) gameState = apply(gameState, e)
    all.push(...r.events)
  }
  return { state: gameState, all }
}

const act1: Array<[Actor, Command]> = [
  [GM_ROLE, { type: 'assign', character: 'ysolde', player: 'p1' }],
  [GM_ROLE, { type: 'assign', character: 'bram', player: 'p2' }],
  [
    GM_ROLE,
    { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west', participants: ['ysolde', 'bram', 'nima', 'tavi'] },
  ],
]

describe('Start an encounter', () => {
  it('puts heirs into the start zone and enemies on their tiles', () => {
    const { state: gameState } = game(act1)
    expect(gameState.encounter).toBe('oneshot_akt1_geschriebene')
    expect(gameState.round).toBe(1)
    expect(gameState.phase).toBe('player')
    const ysolde = gameState.units['figur:ysolde']!
    expect(ysolde.playerId).toBe('p1')
    expect([ysolde.x, ysolde.y]).toEqual([0, 9])
    const enemy = Object.values(gameState.units).filter((e) => e.side === 'enemy')
    expect(enemy).toHaveLength(5)
    expect(enemy.find((g) => g.name === 'Osric')).toMatchObject({ x: 6, y: 9, abbreviation: 'GS' })
    expect(gameState.rules.noRetreat).toBe(true)
  })

  it('only the GM may start and assign encounters', () => {
    const r = executeCommand(c, emptyState(), ANNA, { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene' }, seededRng(1))
    expect(r).toEqual({ ok: false, error: 'Das darf nur die Spielleitung.' })
  })
})

describe('Move', () => {
  it('reachable tiles yes, unreachable no, other units no', () => {
    const { state: gameState } = game(act1)
    // Ysolde (Mov 5) from [0,9]: [5,9] is reachable, [10,9] is not
    expect(moveRange(c, gameState, 'figur:ysolde').has('5,9')).toBe(true)
    expect(executeCommand(c, gameState, ANNA, { type: 'move', id: 'figur:ysolde', x: 10, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
    expect(executeCommand(c, gameState, BEN, { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }, seededRng(1))).toEqual({
      ok: false,
      error: 'Ysolde wird nicht von dir gesteuert.',
    })
    const after = game([[ANNA, { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }]], seededRng(1), gameState).state
    expect(after.units['figur:ysolde']).toMatchObject({ x: 5, y: 9, hasMoved: true, moved: 5 })
    // [3,9] is occupied by Tavi (start zone) – nobody may stop there
    expect(moveRange(c, gameState, 'figur:ysolde').has('3,9')).toBe(false)
    expect(executeCommand(c, after, ANNA, { type: 'move', id: 'figur:ysolde', x: 4, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
  })

  it('Enemies block tiles', () => {
    const { state: gameState } = game(act1)
    // Osric stands on [6,9]; behind him [7,9] is not reachable for Ysolde because the way over the bridge is blocked
    expect(moveRange(c, gameState, 'figur:ysolde').has('7,9')).toBe(false)
  })
})

describe('Attack', () => {
  it('Ysolde attacks Osric: event with dice, HP drop, Ysolde has acted', () => {
    const { state: gameState } = game([...act1, [ANNA, { type: 'move', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(gameState.units).find((e) => e.name === 'Osric')!
    const fc = attackForecast(c, gameState, 'figur:ysolde', osric.id)
    expect(typeof fc).toBe('object')
    // Hit 1, crit 99 → Morgenlicht (effective against written ones) hits
    const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:ysolde', target: osric.id }, scriptedRng([1, 99, 99, 1, 99, 99, 99, 99]))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const ev = r.events[0]!
    expect(ev.type).toBe('combat')
    const after = apply(gameState, ev)
    expect(after.units['figur:ysolde']).toMatchObject({ hasActed: true, actions: ['waffe:morgenlicht'] })
    expect(after.units[osric.id]!.hp).toBeLessThan(osric.hp)
  })

  it('out of range gives a clear error', () => {
    const { state: gameState } = game(act1)
    const executioner = Object.values(gameState.units).find((e) => e.source.kind === 'enemy' && e.source.template === 'vollstrecker')!
    const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:ysolde', target: executioner.id }, seededRng(1))
    expect(r.ok).toBe(false)
  })

  it('attack area covers movement plus range', () => {
    const { state: gameState } = game(act1)
    const area = attackRange(c, gameState, 'figur:ysolde')
    expect(area.has('6,9')).toBe(true) // Osric: in range after movement
  })
})

describe('Predictable and combat arts', () => {
  it('the same weapon twice makes predictable, waiting resets', () => {
    let s = game(act1).state
    s = apply(s, { type: 'gm/unit', id: 'figur:ysolde', patch: {} })
    const e = s.units['figur:ysolde']!
    expect(isPredictable({ ...e, actions: ['waffe:morgenlicht', 'waffe:morgenlicht'] })).toBe(true)
    expect(isPredictable({ ...e, actions: ['waffe:morgenlicht', 'keine'] })).toBe(false)
    expect(isPredictable({ ...e, actions: ['waffe:morgenlicht', 'kunst:leuchtfunke'] })).toBe(false)
  })

  it('combat art costs durability', () => {
    const { state: gameState } = game([...act1, [ANNA, { type: 'move', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(gameState.units).find((e) => e.name === 'Osric')!
    const r = executeCommand(
      c,
      gameState,
      ANNA,
      { type: 'attack', id: 'figur:ysolde', target: osric.id, weapon: 'dolchpaar', art: 'zornesschlag' },
      seededRng(3),
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const after = apply(gameState, r.events[0]!)
    expect(after.units['figur:ysolde']!.durability['dolchpaar']).toBe(25 - 2)
    expect(after.units['figur:ysolde']!.actions).toEqual(['kunst:zornesschlag'])
  })
})

describe('Phases, on the ground, healing', () => {
  it('phase change resets the turns of the new side and counts rounds', () => {
    let { state: gameState } = game([...act1, [ANNA, { type: 'wait', id: 'figur:ysolde' }]])
    expect(gameState.units['figur:ysolde']!.hasActed).toBe(true)
    // Only the GM ends a phase (Phase 5 decision)
    expect(executeCommand(c, gameState, ANNA, { type: 'end_phase' }, seededRng(1))).toMatchObject({ ok: false })
    gameState = game([[GM_ROLE, { type: 'end_phase' }]], seededRng(1), gameState).state
    expect(gameState.phase).toBe('enemy')
    expect(executeCommand(c, gameState, ANNA, { type: 'end_phase' }, seededRng(1))).toMatchObject({ ok: false })
    gameState = game([[GM_ROLE, { type: 'end_phase' }]], seededRng(1), gameState).state
    expect(gameState).toMatchObject({ phase: 'player', round: 2 })
    expect(gameState.units['figur:ysolde']!.hasActed).toBe(false)
  })

  it('One-shot: countdown runs out → no retreat but torpor 4; healing only after being shaken awake', () => {
    let { state: gameState } = game(act1)
    // GM puts Bram on the ground (countdown 2) right next to Tavi
    gameState = game(
      [
        [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false }, x: 1, y: 9 } }],
        [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      ],
      seededRng(1),
      gameState,
    ).state
    // two player phases: countdown 2 → 1 → 0
    for (let i = 0; i < 4; i++) gameState = game([[GM_ROLE, { type: 'end_phase' }]], seededRng(1), gameState).state
    const bram = gameState.units['figur:bram']!
    expect(bram).toMatchObject({ active: true, counters: { torpor: 4 } })
    expect(bram.downed).toMatchObject({ kind: 'countdown', remaining: 0 })
    const heal = executeCommand(c, gameState, GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'genesung' }, seededRng(1))
    expect(heal).toMatchObject({ ok: false })
    gameState = game(
      [
        [GM_ROLE, { type: 'gm_unit', id: 'figur:ysolde', patch: { x: 0, y: 9 } }],
        [GM_ROLE, { type: 'rouse', id: 'figur:ysolde', target: 'figur:bram' }],
      ],
      seededRng(1),
      gameState,
    ).state
    expect(gameState.units['figur:bram']!.counters?.torpor ?? 0).toBe(3)
    gameState = game([[GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'genesung' }]], NEVER, gameState).state
    expect(gameState.units['figur:bram']).toMatchObject({ downed: null, stoodUpUsed: true })
    expect(gameState.units['figur:bram']!.hp).toBeGreaterThan(20)
  })

  it('state can be rebuilt from the events (Rückgängig, undo)', () => {
    const { state: gameState, all } = game([...act1, [ANNA, { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }]])
    const withoutLast = build(all.slice(0, -1))
    expect(withoutLast.units['figur:ysolde']).toMatchObject({ x: 0, y: 9, hasMoved: false })
    expect(build(all)).toEqual(gameState)
  })
})

describe('Checks and chat', () => {
  it('check rolls and reports the chance', () => {
    const r = executeCommand(c, emptyState(), GM_ROLE, { type: 'check', who: 'Ysolde', value: 'Wunsch', number: 31, difficulty: 'hard' }, scriptedRng([50]))
    expect(r).toMatchObject({ ok: true, events: [{ type: 'check', chance: 72, roll: 50, success: true }] })
  })

  it('players roll free checks only for their own figures; the name comes from the content (Phase 5 decision)', () => {
    const s = game([[GM_ROLE, { type: 'assign', character: 'ysolde', player: 'p1' }]]).state
    const check = { type: 'check', who: 'Ysolde', value: 'Wunsch', number: 31, difficulty: 'hard' } as const
    expect(executeCommand(c, s, ANNA, check, scriptedRng([50])).ok).toBe(false)
    expect(executeCommand(c, s, ANNA, { ...check, character: 'bram' }, scriptedRng([50])).ok).toBe(false)
    expect(executeCommand(c, s, BEN, { ...check, character: 'ysolde' }, scriptedRng([50])).ok).toBe(false)
    expect(executeCommand(c, s, ANNA, { ...check, character: 'ysolde', who: 'Jemand' }, scriptedRng([50]))).toMatchObject({
      ok: true,
      events: [{ type: 'check', who: 'Ysolde', chance: 72 }],
    })
  })

  it('Chat: empty messages are rejected; players may only write to the GM or whispering (E-103)', () => {
    expect(executeCommand(c, emptyState(), ANNA, { type: 'chat', text: '  ' }, seededRng(1)).ok).toBe(false)
    expect(executeCommand(c, emptyState(), ANNA, { type: 'chat', text: 'hi', gmOnly: true }, seededRng(1))).toMatchObject({
      ok: true,
      events: [{ type: 'chat', gmOnly: true, fromId: ANNA.id }],
    })
    expect(executeCommand(c, emptyState(), ANNA, { type: 'chat', text: 'psst', on: ['p2'], toNames: ['Ben'] }, seededRng(1))).toMatchObject({
      ok: true,
      events: [{ type: 'chat', on: ['p2'], toNames: ['Ben'] }],
    })
  })
})

describe('Healing: targets and reason (staff)', () => {
  const start = () =>
    game([
      ...act1,
      [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { x: 3, y: 9 } }],
      [GM_ROLE, { type: 'gm_unit', id: 'figur:ysolde', patch: { x: 8, y: 9 } }],
    ]).state
  it('nobody wounded → reason instead of targets', () => {
    const r = healTargetsOf(c, start(), 'figur:tavi')
    expect(r).toMatchObject({ hasStaff: true, targets: [], reason: 'Niemand ist verwundet.' })
  })
  it('only the healer themselves wounded → staves only heal others', () => {
    const s = game([[GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { hp: 10 } }]], seededRng(1), start()).state
    expect(healTargetsOf(c, s, 'figur:tavi').reason).toMatch(/nur andere/)
  })
  it('wounded out of range → reason names the distance; in range → targets', () => {
    let s = game([[GM_ROLE, { type: 'gm_unit', id: 'figur:ysolde', patch: { hp: 10 } }]], seededRng(1), start()).state
    expect(healTargetsOf(c, s, 'figur:tavi').reason).toMatch(/Ysolde.*6 Felder entfernt/)
    expect(staffRange(c, s, 'figur:tavi').size).toBeGreaterThan(0)
    s = game([[GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { hp: 10 } }]], seededRng(1), s).state
    const r = healTargetsOf(c, s, 'figur:tavi')
    expect(r.reason).toBeNull()
    expect(r.targets.map((z) => `${z.staff}:${z.target.name}`)).toEqual(expect.arrayContaining(['genesung:Bram', 'fernheilung:Bram']))
  })
  it('without a staff: no healing entry', () => {
    expect(healTargetsOf(c, start(), 'figur:bram').hasStaff).toBe(false)
  })
})

describe('Spells (E-121): learned via rank, uses per encounter', () => {
  const start = () =>
    game([
      ...act1,
      [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { x: 3, y: 9, hp: 5 } }],
    ]).state
  it('Tavi knows attack and healing spells of his ranks without carrying them in the inventory', () => {
    const s = start()
    const tavi = s.units['figur:tavi']!
    expect(tavi.inventory).toEqual(['heiltrank'])
    expect(tavi.weapon).toBe('morgenlicht')
    expect(weaponsOf(c, tavi)).toEqual(expect.arrayContaining(['funke', 'lichtstrahl', 'morgenlicht', 'heilung', 'genesung', 'fernheilung']))
    expect(weaponsOf(c, tavi)).not.toContain('erstes_licht')
    expect(tavi.durability.genesung).toBe(3)
  })
  it('healing costs one use; used up → no longer selectable', () => {
    let s = start()
    for (let i = 0; i < 3; i++) {
      s = game([[GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'genesung' }]], NEVER, s).state
      s = game(
        [
          [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { hasActed: false } }],
          [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { hp: 5 } }],
        ],
        seededRng(1),
        s,
      ).state
    }
    const tavi = s.units['figur:tavi']!
    expect(tavi.durability.genesung).toBe(0)
    expect(spellsUsedUp(c, tavi, 'genesung')).toBe(true)
    expect(weaponsOf(c, tavi)).not.toContain('genesung')
    const r = executeCommand(c, s, GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'genesung' }, seededRng(1))
    expect(r.ok).toBe(false)
    expect(healTargetsOf(c, s, 'figur:tavi').targets.map((z) => z.staff)).not.toContain('genesung')
  })
  it('after the fight the uses are full again (they do not count toward the chapter)', () => {
    let s = game([[GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'genesung' }]], NEVER, start()).state
    expect(s.units['figur:tavi']!.durability.genesung).toBe(2)
    s = game(
      [
        [GM_ROLE, { type: 'end_encounter' }],
        [GM_ROLE, { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west' }],
      ],
      seededRng(1),
      s,
    ).state
    expect(s.units['figur:tavi']!.durability.genesung).toBe(3)
  })
})

describe('Personal lines (E-123)', () => {
  it('level abilities: from 20 the first, from 35 the stronger one instead of it', () => {
    expect(levelAbilities(c, { personal: 'gnadenlicht', level: 19 })).toEqual([])
    expect(levelAbilities(c, { personal: 'gnadenlicht', level: 20 })).toEqual(['gabe_des_glaubens'])
    expect(levelAbilities(c, { personal: 'gnadenlicht', level: 38 })).toEqual(['gabe_des_glaubens_plus'])
  })
  const near = (rng: () => number) =>
    game(
      [
        [GM_ROLE, { type: 'assign', character: 'ysolde', player: 'p1' }],
        [GM_ROLE, { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west' }],
        [GM_ROLE, { type: 'gm_unit', id: 'figur:ysolde', patch: { x: 2, y: 9 } }],
        [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 3, y: 9 } }],
        [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { x: 4, y: 9, hp: 5 } }],
      ],
      rng,
    ).state
  it('Regieanweisung: rolled at fight start; if the roll succeeds, it works with Dramatischer Effekt+ on allies within 2 tiles', () => {
    const an = near(ALWAYS)
    expect(an.units['figur:ysolde']!.auraActive).toBe(true)
    expect(combatUnit(c, an, 'figur:tavi').bonus).toMatchObject({ critAvoid: 10, crit: 10 })
    const off = near(NEVER)
    expect(off.units['figur:ysolde']!.auraActive).toBe(false)
    expect(combatUnit(c, off, 'figur:tavi').bonus?.critAvoid ?? 0).toBe(0)
  })
  it('Gnadenlicht and Gabe des Glaubens+: with luck no use and +30 HP, otherwise normal', () => {
    const s = near(NEVER)
    const withValue = game([[GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'heilung' }]], ALWAYS, s)
    const without = game([[GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'heilung' }]], NEVER, s)
    const h = (r: typeof withValue) => r.all.find((e) => e.type === 'healing') as Extract<GameEvent, { type: 'healing' }>
    expect(h(withValue).consumption).toBeUndefined()
    expect(h(withValue).triggered?.length).toBe(2)
    expect(h(without).consumption).toBe(1)
    expect(Math.min(68, 5 + h(without).amount + 30)).toBe(h(withValue).hpAfter)
    expect(withValue.state.units['figur:tavi']!.durability.heilung).toBe(6)
  })
  it('Beschleunigen+: victories count, Spd +2 per victory', () => {
    const s = game([...act1, [GM_ROLE, { type: 'gm_unit', id: 'figur:nima', patch: { x: 2, y: 9 } }]], NEVER).state
    const before = combatUnit(c, s, 'figur:nima').stats.spd
    const target = Object.values(s.units).find((e) => e.side === 'enemy' && e.active)!
    const afterwards = apply(s, {
      type: 'combat',
      attacker: 'figur:nima',
      defender: target.id,
      dist: 1,
      art: null,
      weapon: 'seelenklinge',
      strikes: [],
      follow: [{ id: target.id, hp: 0, downed: null, fallen: true }],
      durability: 0,
    })
    expect(afterwards.units['figur:nima']!.victories).toBe(1)
    expect(combatUnit(c, afterwards, 'figur:nima').stats.spd).toBe(before + 2)
  })
})

describe('Omnis (E-124): circles, everywhere, announced sides', () => {
  const act3 = () => game([[GM_ROLE, { type: 'start_encounter', encounter: 'oneshot_akt3_omnis', startZone: 'insel_2' }]], NEVER).state
  const omnisId = (s: GameState) => Object.values(s.units).find((e) => e.source.kind === 'enemy' && e.source.template === 'omnis')!.id
  it('stands with 6 sealed circles at the seam; attacks from every tile, without counterattack, without HP loss', () => {
    const s = act3()
    const o = s.units[omnisId(s)]!
    expect(o.barrier).toMatchObject({ circles: 6, points: 30, sealed: true })
    const r = game([[GM_ROLE, { type: 'attack', id: 'figur:nima', target: o.id }]], ALWAYS, s)
    const k = r.all.find((e) => e.type === 'combat') as Extract<GameEvent, { type: 'combat' }>
    expect(k.strikes.every((x) => x.by === 'attacker')).toBe(true)
    expect(r.state.units[o.id]!.hp).toBe(o.hp)
    expect(r.state.units[o.id]!.barrier).toMatchObject({ circles: 6, points: 30 })
  })
  it('after the turning point: damage hits the outer circle, one sentence breaks one completely', () => {
    let s = act3()
    const id = omnisId(s)
    s = game([[GM_ROLE, { type: 'open_barrier', id }]], NEVER, s).state
    s = game([[GM_ROLE, { type: 'attack', id: 'figur:nima', target: id }]], ALWAYS, s).state
    const b = s.units[id]!.barrier!
    expect(b.circles * 100 + b.points).toBeLessThan(6 * 100 + 30)
    const before = b.circles
    s = game([[GM_ROLE, { type: 'break_circle', id, reason: 'Ysolde spricht ihren Satz' }]], NEVER, s).state
    expect(s.units[id]!.barrier!.circles).toBe(before - 1)
  })
  it('Island 5 only counts once all circles are broken', () => {
    let s = act3()
    const id = omnisId(s)
    const insel5 = c.maps.get('momentinseln')!.zones.find((z) => z.id === 'insel_5')!.tiles
    const heirs = Object.values(s.units).filter((e) => e.side === 'player')
    heirs.forEach((e, i) => (s = game([[GM_ROLE, { type: 'gm_unit', id: e.id, patch: { x: insel5[i]![0], y: insel5[i]![1] } }]], NEVER, s).state))
    expect(victoryState(c, s)!.fulfilled).toBe(false)
    for (let i = 0; i < 6; i++) s = game([[GM_ROLE, { type: 'break_circle', id }]], NEVER, s).state
    expect(victoryState(c, s)!.fulfilled).toBe(true)
  })
  it('Announce a side: tiles for everyone; executed it hits there, even if the target has moved away', () => {
    let s = act3()
    const id = omnisId(s)
    const nima = s.units['figur:nima']!
    s = game([[GM_ROLE, { type: 'announce', id, ability: 'satz_der_gewissheit', option: `${nima.x},${nima.y}` }]], NEVER, s).state
    const a = s.announcements![0]!
    expect(a.tiles).toContain(`${nima.x},${nima.y}`)
    s = game([[GM_ROLE, { type: 'end_phase' }]], NEVER, s).state
    const r = game([[GM_ROLE, { type: 'execute_announced', announcement: a.id }]], ALWAYS, s)
    expect(r.state.announcements).toEqual([])
    const w = r.all.find((e) => e.type === 'action/effect') as Extract<GameEvent, { type: 'action/effect' }>
    expect(w.tiles).toEqual(a.tiles)
  })
})
