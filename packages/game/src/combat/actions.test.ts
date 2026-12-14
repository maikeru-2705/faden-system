import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { type GameEvent } from '../events.ts'
import { executeCommand } from '../commands/execute.ts'
import { actionAbilities, dropCarried } from './actions.ts'
import { moveRange, combatUnit } from '../units.ts'
import { emptyCreation } from '../characters/rules.ts'
import { requestedCheck } from '../characters/checks.ts'
import { emptyState, type UnitState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { apply } from '../reducer/index.ts'

// Hall: column 3 is a wall except for one closed door at [3,1]; chest (locked, elixir) at [1,3]
// Nima as Schattenklinge (as before E-126): Schlossknacker (lock picker) as a class ability
const core = coreWithCharacters()
const c = loadContent({
  ...core,
  characters: (core.characters ?? []).map((f) =>
    (f as { id: string }).id === 'nima'
      ? {
          ...(f as object),
          path: ['rekrut', 'klingenlaeufer', 'spaeher', 'schattenklinge'],
          ranks: { sword: 'B', white_magic: 'C' },
          inventory: ['seelenklinge'],
          combatArts: [],
          equipped: ['beschleunigen_plus'],
        }
      : f,
  ),
  maps: [
    {
      id: 'halle',
      name: 'Halle',
      legend: { '.': 'ebene', '#': 'mauer' },
      description: '-',
      rows: ['...#....', '........', '...#....', '...#....'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [0, 1],
            [1, 1],
            [0, 2],
          ],
        },
      ],
      objects: [
        { name: 'Tor', tile: [3, 1], kind: 'door', closed: true },
        { name: 'Truhe', tile: [1, 3], kind: 'chest', locked: true, content: 'elixier' },
        { name: 'Hebel', tile: [0, 3], kind: 'lever' },
      ],
    },
  ],
  encounters: [
    {
      id: 'halle',
      name: 'Halle',
      place: '-',
      map: 'halle',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [{ template: 'geschriebener_soldat', level: 1, tile: [7, 3] }],
    },
  ],
})
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }

function game(commands: Command[], start: GameState = emptyState()) {
  let gameState = start
  const all: GameEvent[] = []
  for (const b of commands) {
    const r = executeCommand(c, gameState, GM_ROLE, b, seededRng(3))
    if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
    for (const e of r.events) gameState = apply(gameState, e)
    all.push(...r.events)
  }
  return { state: gameState, all }
}
const attempt = (s: GameState, b: Command) => executeCommand(c, s, GM_ROLE, b, seededRng(1))
const change = (s: GameState, id: string, p: Partial<UnitState>): GameState => ({
  ...s,
  units: { ...s.units, [id]: { ...s.units[id]!, ...p } },
})
const start = () => game([{ type: 'start_encounter', encounter: 'halle', participants: ['bram', 'ysolde', 'nima'] }]).state
// Bram [0,0], Ysolde [0,1], Nima [1,1]
const B = 'figur:bram'
const Y = 'figur:ysolde'
const N = 'figur:nima'

describe('Items (E-85)', () => {
  it('healing potion: +10 HP, one charge fewer, uses the action; on a unit on the ground it stands them up – once per fight', () => {
    let s = change(start(), B, { hp: 20, inventory: ['eisenschwert', 'heiltrank'], charges: { heiltrank: 3 } })
    s = game([{ type: 'use_item', id: B, item: 'heiltrank' }], s).state
    expect(s.units[B]).toMatchObject({ hp: 30, charges: { heiltrank: 2 }, hasActed: true })
    // Ysolde on the ground, Bram is next to her
    s = change(s, B, { hasActed: false })
    s = change(s, Y, { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false } })
    s = game([{ type: 'use_item', id: B, item: 'heiltrank', target: Y }], s).state
    expect(s.units[Y]).toMatchObject({ hp: 10, downed: null, stoodUpUsed: true })
    s = change(change(s, B, { hasActed: false }), Y, { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false } })
    expect(attempt(s, { type: 'use_item', id: B, item: 'heiltrank', target: Y })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/schon einmal/),
    })
    // last charge: the item disappears
    s = change(s, B, { hp: 20 })
    s = game([{ type: 'use_item', id: B, item: 'heiltrank' }], s).state
    expect(s.units[B]!.inventory).toEqual(['eisenschwert'])
  })

  it('Glutwasser lowers torpor; without torpor there is nothing to do', () => {
    let s = change(start(), N, { inventory: ['glutwasser'], charges: { glutwasser: 2 } })
    expect(attempt(s, { type: 'use_item', id: N, item: 'glutwasser' })).toMatchObject({ ok: false })
    s = change(s, N, { counters: { torpor: 2 } })
    s = game([{ type: 'use_item', id: N, item: 'glutwasser' }], s).state
    expect(s.units[N]!.counters?.torpor ?? 0).toBe(1)
  })
})

describe('Swapping (free, 01 §3.2)', () => {
  it('giving and taking with the neighbor, charges move along, costs no action; equipped weapon follows', () => {
    let s = change(start(), B, { inventory: [...(start().units[B]!.inventory ?? []), 'heiltrank'], charges: { heiltrank: 1 } })
    const brams = s.units[B]!.inventory!
    s = game([{ type: 'swap', id: B, withValue: Y, give: brams.indexOf('heiltrank') }], s).state
    expect(s.units[Y]!.inventory).toContain('heiltrank')
    expect(s.units[Y]!.charges).toMatchObject({ heiltrank: 1 })
    expect(s.units[B]!.hasActed).toBe(false)
    // Bram gives away his (only) equipped weapon → weapon switches to the next one he has (or stays)
    const weapon = s.units[B]!.weapon
    s = game([{ type: 'swap', id: B, withValue: Y, give: s.units[B]!.inventory!.indexOf(weapon) }], s).state
    expect(s.units[Y]!.inventory).toContain(weapon)
    // Not adjacent
    expect(attempt(s, { type: 'swap', id: B, withValue: N, give: 0 })).toMatchObject({ ok: false, error: expect.stringMatching(/nicht neben/) })
  })
})

describe('Rescue and setting down', () => {
  it('Carrying: the carried one disappears from the map, the rescuer has half Spd/Dex; setting down on a free neighboring tile', () => {
    let s = start()
    // without Ysolde's Lied des Mutes (aura on neighbors), which no longer works while carrying
    const spd = combatUnit(c, change(s, Y, { active: false }), B).stats.spd
    s = game([{ type: 'rescue', id: B, target: Y }], s).state
    expect(s.units[Y]).toMatchObject({ active: false, carriedBy: B })
    expect(s.units[B]!.carries).toBe(Y)
    expect(combatUnit(c, s, B).stats.spd).toBe(Math.floor(spd / 2))
    s = change(s, B, { hasActed: false })
    expect(attempt(s, { type: 'drop', id: B, x: 3, y: 0 })).toMatchObject({ ok: false })
    s = game([{ type: 'drop', id: B, x: 0, y: 1 }], s).state
    expect(s.units[Y]).toMatchObject({ active: true, x: 0, y: 1, carriedBy: null })
    expect(s.units[B]!.carries).toBeNull()
  })

  it('if the carrier falls, the carried unit lands on the nearest free tile', () => {
    let s = game([{ type: 'rescue', id: B, target: Y }], start()).state
    s = change(s, B, { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false } })
    const ev = dropCarried(c, s, [B])
    expect(ev).toHaveLength(1)
    s = apply(s, ev[0]!)
    expect(s.units[Y]).toMatchObject({ active: true, carriedBy: null })
  })
})

describe('Doors, chests, levers (E-86)', () => {
  it('a closed door blocks the way until someone opens it', () => {
    let s = change(start(), N, { x: 2, y: 1 })
    expect(moveRange(c, s, N).has('4,1')).toBe(false)
    s = game([{ type: 'interact', id: N, x: 3, y: 1 }], s).state
    expect(s.opened).toEqual(['3,1'])
    s = change(s, N, { hasActed: false, hasMoved: false })
    expect(moveRange(c, s, N).has('4,1')).toBe(true)
  })

  it('locked chest: no without a key, yes with a lockpick (one charge), contents go into the inventory; Schlossknacker needs nothing', () => {
    let s = change(change(start(), B, { x: 1, y: 2 }), N, { x: 6, y: 6 })
    expect(attempt(s, { type: 'interact', id: B, x: 1, y: 3 })).toMatchObject({ ok: false, error: expect.stringMatching(/verschlossen/) })
    // Nima has Schlossknacker here (see above)
    expect(attempt(change(change(s, B, { x: 6, y: 6 }), N, { x: 1, y: 2 }), { type: 'interact', id: N, x: 1, y: 3 })).toMatchObject({ ok: true })
    s = change(s, B, { inventory: ['jorins_grossschwert', 'dietrich'], charges: { dietrich: 3 } })
    s = game([{ type: 'interact', id: B, x: 1, y: 3 }], s).state
    expect(s.units[B]!.inventory).toContain('elixier')
    expect(s.units[B]!.charges).toMatchObject({ dietrich: 2 })
    expect(attempt(change(s, B, { hasActed: false }), { type: 'interact', id: B, x: 1, y: 3 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/schon offen/),
    })
  })

  it('lever: is flipped and appears in the log (the effect is up to the GM)', () => {
    const s = change(start(), B, { x: 0, y: 2 })
    const r = game([{ type: 'interact', id: B, x: 0, y: 3 }], s)
    expect(r.all[0]).toMatchObject({ type: 'object/opened', kind: 'lever' })
  })
})

describe('Abilities with effect (E-98)', () => {
  it('Singen: only on neighbors who have already acted; they may act once more; Mamas Lied lowers torpor', () => {
    let s = start()
    expect(actionAbilities(c, s, Y)).toContain('lied')
    expect(attempt(s, { type: 'use_ability', id: Y, ability: 'lied', target: B })).toMatchObject({ ok: false })
    s = game([{ type: 'wait', id: B }], s).state
    s = apply(s, { type: 'gm/unit', id: B, patch: { counters: { torpor: 2 } } })
    const r = game([{ type: 'use_ability', id: Y, ability: 'lied', target: B }], s)
    expect(r.all[0]).toMatchObject({ type: 'action/effect', from: Y, ability: 'lied', target: B })
    expect(r.state.units[B]).toMatchObject({ hasActed: false, hasMoved: false, counters: { torpor: 1 } })
    expect(r.state.units[Y]!.hasActed).toBe(true)
    expect(attempt(s, { type: 'use_ability', id: B, ability: 'kristallwolke_zuenden' })).toMatchObject({ ok: false })
  })
})

describe('Inventory of the player characters survives the encounter', () => {
  it('used-up charges still count afterwards', () => {
    const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
    let gameState = emptyState()
    const run = (a: Actor, b: Command) => {
      const r = executeCommand(c, gameState, a, b, seededRng(2))
      if (!r.ok) throw new Error(r.error)
      for (const e of r.events) gameState = apply(gameState, e)
    }
    run(PIA, {
      type: 'submit_character',
      creation: {
        ...emptyCreation(c),
        name: 'Pia',
        points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
        personal: 'ruhige_hand',
        talents: ['sword', 'bow'],
      },
    })
    run(GM_ROLE, { type: 'release_character', character: 'sf_pia' })
    run(GM_ROLE, { type: 'give_item', character: 'sf_pia', item: 'heiltrank' })
    run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
    gameState = change(gameState, 'figur:sf_pia', { hp: 5 })
    run(PIA, { type: 'use_item', id: 'figur:sf_pia', item: 'heiltrank' })
    run(GM_ROLE, { type: 'end_encounter' })
    expect(gameState.characters.sf_pia).toMatchObject({ inventory: ['eisenschwert', 'heiltrank'], charges: { heiltrank: 2 } })
  })
})

describe('Chapter, wounds and camp (E-33, E-100)', () => {
  const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
  function mitPia() {
    let gameState = emptyState()
    const run = (a: Actor, b: Command) => {
      const r = executeCommand(c, gameState, a, b, seededRng(2))
      if (!r.ok) throw new Error(r.error)
      for (const e of r.events) gameState = apply(gameState, e)
    }
    run(PIA, {
      type: 'submit_character',
      creation: {
        ...emptyCreation(c),
        name: 'Pia',
        points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
        personal: 'ruhige_hand',
        talents: ['sword', 'bow'],
      },
    })
    run(GM_ROLE, { type: 'release_character', character: 'sf_pia' })
    return { run, get: () => gameState, set: (s: GameState) => (gameState = s) }
  }

  it('HP stay between encounters, torpor ends with the fight (E-128); camp restores everything', () => {
    const p = mitPia()
    p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
    const max = p.get().units['figur:sf_pia']!.maxHp
    p.set(change(p.get(), 'figur:sf_pia', { hp: 7, counters: { torpor: 1 } }))
    p.run(GM_ROLE, { type: 'end_encounter' })
    expect(p.get().characters.sf_pia!.chapter).toMatchObject({ hp: 7, wounds: 0 })
    p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
    expect(p.get().units['figur:sf_pia']).toMatchObject({ hp: 7, counters: {}, maxHp: max })
    expect(attempt(p.get(), { type: 'make_camp' })).toMatchObject({ ok: false })
    p.run(GM_ROLE, { type: 'end_encounter' })
    p.run(GM_ROLE, { type: 'make_camp' })
    expect(p.get().characters.sf_pia!.chapter).toBeUndefined()
    p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
    expect(p.get().units['figur:sf_pia']).toMatchObject({ hp: max, counters: {} })
  })

  it('Retreat: 1 wound (−20 % max HP), with 2 wounds not deployable until camp', () => {
    const p = mitPia()
    p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
    const max = p.get().units['figur:sf_pia']!.maxHp
    p.run(GM_ROLE, { type: 'end_encounter' })
    for (let w = 1; w <= 2; w++) {
      p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
      p.set(change(p.get(), 'figur:sf_pia', { hp: 0, active: false, status: 'retreated' }))
      p.run(GM_ROLE, { type: 'end_encounter' })
      expect(p.get().characters.sf_pia!.chapter).toMatchObject({ hp: 1, wounds: w })
      if (w === 1) {
        p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle' })
        const e = p.get().units['figur:sf_pia']!
        expect(e.maxHp).toBe(Math.floor(max * 0.8))
        expect(e.hp).toBe(1)
        p.run(GM_ROLE, { type: 'end_encounter' })
      }
    }
    expect(attempt(p.get(), { type: 'start_encounter', encounter: 'halle', participants: ['sf_pia'] })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/2 Wunden/),
    })
    p.run(GM_ROLE, { type: 'make_camp' })
    p.run(GM_ROLE, { type: 'start_encounter', encounter: 'halle', participants: ['sf_pia'] })
  })
})

describe('Setup and requested checks (E-103, E-104)', () => {
  it('Setup: only onto start tiles, swap with allies; acting only after the fight begins', () => {
    let s = game([{ type: 'start_encounter', encounter: 'halle', participants: ['bram', 'ysolde'], deployment: true }]).state
    expect(s.deployment).toEqual(['0,0', '0,1', '1,1', '0,2'])
    expect(s.targetAnnouncement).toBe(false)
    const b0 = { x: s.units[B]!.x, y: s.units[B]!.y }
    const y0 = { x: s.units[Y]!.x, y: s.units[Y]!.y }
    expect(attempt(s, { type: 'deploy', id: B, x: 5, y: 1 })).toMatchObject({ ok: false, error: 'Nur auf die Startfelder.' })
    s = game([{ type: 'deploy', id: B, x: y0.x, y: y0.y }], s).state
    expect(s.units[B]).toMatchObject(y0)
    expect(s.units[Y]).toMatchObject(b0)
    expect(attempt(s, { type: 'wait', id: B })).toMatchObject({ ok: false, error: expect.stringMatching(/aufstellen/) })
    expect(attempt(s, { type: 'end_phase' })).toMatchObject({ ok: false })
    s = game([{ type: 'begin_combat' }], s).state
    expect(s.deployment).toBeNull()
    // Target announcement (E-125): only after setup, closing works once
    expect(s.targetAnnouncement).toBe(true)
    s = game([{ type: 'close_target_announcement' }], s).state
    expect(s.targetAnnouncement).toBe(false)
    expect(attempt(s, { type: 'close_target_announcement' })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'deploy', id: B, x: 0, y: 2 })).toMatchObject({ ok: false })
    game([{ type: 'wait', id: B }], s)
  })

  it('Request a check: only the player concerned rolls, the server computes the chance, the request is gone afterwards', () => {
    const ANNA: Actor = { role: 'player', id: 'p1', name: 'Anna' }
    const BEN: Actor = { role: 'player', id: 'p2', name: 'Ben' }
    let s = game([
      { type: 'assign', character: 'bram', player: 'p1' },
      { type: 'request_check', character: 'bram', value: 'wisdom', difficulty: 'hard' },
    ]).state
    const a = s.checkRequests![0]!
    expect(a).toMatchObject({ character: 'bram', player: 'p1', value: 'wisdom' })
    expect(executeCommand(c, s, BEN, { type: 'check', request: a.id, who: 'x', value: 'x', number: 99, difficulty: 'easy' }, seededRng(1))).toMatchObject({
      ok: false,
    })
    const r = executeCommand(c, s, ANNA, { type: 'check', request: a.id, who: 'x', value: 'x', number: 99, difficulty: 'easy' }, seededRng(1))
    if (!r.ok) throw new Error(r.error)
    expect(r.events[0]).toMatchObject({ type: 'check', who: 'Bram', value: 'Weisheit', chance: requestedCheck(c, s, a).chance, request: a.id })
    for (const e of r.events) s = apply(s, e)
    expect(s.checkRequests).toEqual([])
  })
})

describe('Crit crop (E-107)', () => {
  it('GM sets crops for character and enemy images; invalid values, foreign keys and foreign characters are rejected', () => {
    const a = { x: 0.3, y: 0.05, w: 0.4, h: 0.25, form: 'circle' as const }
    let s = game([{ type: 'image_crop', key: 'krit_figur_ysolde', crop: a }]).state
    expect(s.crops?.krit_figur_ysolde).toEqual(a)
    // Face in the combat dialogue (E-137): own crop above the portrait
    s = game([{ type: 'image_crop', key: 'gespraech_gegner_soeldner', crop: { ...a, form: 'square' } }], s).state
    expect(s.crops?.gespraech_gegner_soeldner?.form).toBe('square')
    expect(attempt(s, { type: 'image_crop', key: 'gespraech_karte_halle', crop: a })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'image_crop', key: 'karte_halle', crop: a })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'image_crop', key: 'figur_ysolde', crop: { ...a, w: 0.9 } })).toMatchObject({ ok: false })
    const PIA: Actor = { role: 'player', id: 'p9', name: 'Pia' }
    expect(executeCommand(c, s, PIA, { type: 'image_crop', key: 'figur_ysolde', crop: a }, seededRng(1))).toMatchObject({ ok: false })
    // The owner of a released character may crop its own portrait
    const owned = { ...s, characters: { ...s.characters, ysolde: { ...s.characters.ysolde!, owner: 'p9' } } } as typeof s
    expect(executeCommand(c, owned, PIA, { type: 'image_crop', key: 'krit_figur_ysolde', crop: a }, seededRng(1))).toMatchObject({ ok: true })
    s = game([{ type: 'image_crop', key: 'krit_figur_ysolde', crop: null }], s).state
    expect(s.crops?.krit_figur_ysolde).toBeUndefined()
  })
})

describe('Undo move (E-109)', () => {
  const P1: Actor = { role: 'player', id: 'p1', name: 'Anna' }
  const asRole = (s: GameState, b: Command, who: Actor = P1) => {
    const r = executeCommand(c, s, who, b, seededRng(1))
    if (!r.ok) return r.error
    return r.events.reduce((x, e) => apply(x, e), s)
  }
  it('players undo the move of their unit and move again – not after the action, not for other units', () => {
    const s0 = change(start(), Y, { playerId: 'p1' })
    const s1 = asRole(s0, { type: 'move', id: Y, x: 1, y: 2 }) as GameState
    expect(s1.units[Y]).toMatchObject({ x: 1, y: 2, hasMoved: true, before: [0, 1] })
    expect(asRole(s1, { type: 'undo_turn', id: B })).toMatch(/nicht von dir gesteuert/)
    const s2 = asRole(s1, { type: 'undo_turn', id: Y }) as GameState
    expect(s2.units[Y]).toMatchObject({ x: 0, y: 1, hasMoved: false, moved: 0, before: null })
    const s3 = asRole(s2, { type: 'move', id: Y, x: 2, y: 1 }) as GameState
    expect(s3.units[Y]).toMatchObject({ x: 2, y: 1 })
    const s4 = asRole(s3, { type: 'wait', id: Y }) as GameState
    expect(asRole(s4, { type: 'undo_turn', id: Y })).toMatch(/schon gehandelt/)
  })
  it('an occupied old tile or swapping afterwards block the undo', () => {
    let s = game([{ type: 'move', id: Y, x: 1, y: 2 }], start()).state
    s = change(s, B, { x: 0, y: 1 })
    expect(attempt(s, { type: 'undo_turn', id: Y })).toMatchObject({ ok: false, error: 'Das alte Feld ist inzwischen besetzt.' })
    s = change(s, B, { x: 0, y: 0 })
    s = game([{ type: 'swap', id: Y, withValue: N, give: 0 }], s).state
    expect(attempt(s, { type: 'undo_turn', id: Y })).toMatchObject({ ok: false })
  })
})

describe('Supporting commands (E-110)', () => {
  // Bram [0,0], Ysolde [0,1], Nima [1,1]
  it('Shove pushes the ally one tile further; only the one shoving has acted', () => {
    const s = game([{ type: 'support', id: B, target: Y, kind: 'shove' }], start()).state
    expect(s.units[Y]).toMatchObject({ x: 0, y: 2, hasActed: false })
    expect(s.units[B]).toMatchObject({ x: 0, y: 0, hasActed: true })
  })
  it('Rearrange puts the ally on the other side', () => {
    const s = game([{ type: 'support', id: N, target: Y, kind: 'reposition' }], start()).state
    expect(s.units[Y]).toMatchObject({ x: 2, y: 1 })
    expect(s.units[N]).toMatchObject({ x: 1, y: 1 })
  })
  it('Swap places and pull back', () => {
    let s = game([{ type: 'support', id: B, target: Y, kind: 'swap_places' }], start()).state
    expect([s.units[B]!.y, s.units[Y]!.y]).toEqual([1, 0])
    s = game([{ type: 'support', id: N, target: Y, kind: 'pull_back' }], start()).state
    expect(s.units[N]).toMatchObject({ x: 2, y: 1 })
    expect(s.units[Y]).toMatchObject({ x: 1, y: 1 })
  })
  it('no free tile, no neighbor or an enemy → error', () => {
    expect(attempt(start(), { type: 'support', id: N, target: Y, kind: 'shove' })).toMatchObject({ ok: false })
    expect(attempt(start(), { type: 'support', id: B, target: N, kind: 'shove' })).toMatchObject({ ok: false })
    const g = Object.values(start().units).find((u) => u.side === 'enemy')!
    const s = change(start(), g.id, { x: 1, y: 0 })
    expect(attempt(s, { type: 'support', id: B, target: g.id, kind: 'shove' })).toMatchObject({ ok: false })
  })
})
