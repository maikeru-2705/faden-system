import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { characterAbilities, loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { loadContentFiles } from '@faden/content/contentFiles'
import { type GameEvent } from '../events.ts'
import { executeCommand } from '../commands/execute.ts'
import { combatProgress } from './commands.ts'
import { characterLearned, classUnlocked, emptyCreation, withCharacters, checkCreation, startValues, type Creation } from './rules.ts'
import { emptyState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { hitStatuses } from '../combat/attack.ts'
import { apply, build } from '../reducer/index.ts'

// Game data + a small test map with weak enemies
const c = loadContent({
  ...coreWithCharacters(),
  maps: [
    ...loadContentFiles().maps,
    {
      id: 'uebungsplatz',
      name: 'Übungsplatz',
      legend: { '.': 'ebene' },
      rows: ['......', '......', '......'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [0, 1],
            [0, 2],
            [1, 1],
          ],
        },
      ],
      description: 'Test',
    },
  ],
  encounters: [
    ...loadContentFiles().encounters,
    {
      id: 'uebung',
      name: 'Übung',
      place: 'Test',
      map: 'uebungsplatz',
      difficulty: 'easy',
      startZones: ['start'],
      enemies: [{ template: 'geschriebener_soldat', level: 1, tile: [1, 0] }],
      victoryCondition: 'any',
    },
  ],
})
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const ANNA: Actor = { role: 'player', id: 'p1', name: 'Anna' }
const BEN: Actor = { role: 'player', id: 'p2', name: 'Ben' }

function game(commands: Array<[Actor, Command]>, rng = seededRng(7), start: GameState = emptyState()) {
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
const attempt = (gameState: GameState, a: Actor, b: Command) => executeCommand(c, gameState, a, b, seededRng(1))

const mira = (): Creation => ({
  ...emptyCreation(c),
  name: 'Mira Falk',
  description: 'Wildhüterin aus dem Norden.',
  origin: 'wille',
  background: 'wildhueter',
  baseClass: 'rekrut',
  points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
  personal: 'ruhige_hand',
  talents: ['sword', 'bow'],
})

describe('Check creation (02 §2)', () => {
  it('a valid character has no problems; starting values from baseline + points', () => {
    expect(checkCreation(c, mira())).toEqual([])
    expect(startValues(mira())).toMatchObject({ hp: 22, str: 7, spd: 7, dex: 6, def: 6, mag: 4 })
  })

  it('reports every violated limit', () => {
    const p = (e: Partial<Creation>) => checkCreation(c, { ...mira(), ...e }).join(' | ')
    expect(p({ name: ' ' })).toMatch(/Namen/)
    expect(p({ points: { ...mira().points, str: 5, hp: 0 } })).toMatch(/0 bis 4/)
    expect(p({ points: { ...mira().points, str: 4 } })).toMatch(/Genau 12 Punkte/)
    expect(p({ growthRates: { ...mira().growthRates, hp: 95, str: 0 } })).toMatch(/Wachstum HP: 5–90/)
    expect(p({ growthRates: { ...mira().growthRates, hp: 60 } })).toMatch(/350 %/)
    expect(p({ aptitudes: { knowledge: 1, wisdom: 5, will: 5, wish: 5 } })).toMatch(/Anlage Wissen/)
    expect(p({ talents: ['sword'] })).toMatch(/zwei verschiedene/)
    expect(p({ talents: ['white_magic', 'staff'] })).toMatch(/Kein Talent passt/)
    expect(p({ personal: null })).toMatch(/Fähigkeit/)
    expect(p({ personal: null, personalText: 'Riecht Regen einen Tag vorher.' })).toBe('')
  })
})

describe('Submitting and releasing (E-69)', () => {
  it('player submits, GM returns it, player revises, GM releases', () => {
    let { state: gameState } = game([[ANNA, { type: 'submit_character', creation: mira() }]])
    const f = gameState.characters.sf_mira_falk!
    expect(f).toMatchObject({ owner: 'p1', status: 'submitted' })
    // Ben may not change Anna's character
    expect(attempt(gameState, BEN, { type: 'submit_character', character: f.id, creation: mira() })).toMatchObject({
      ok: false,
      error: 'Das ist nicht deine Figur.',
    })
    // Only the GM returns
    expect(attempt(gameState, ANNA, { type: 'return_character', character: f.id, comment: 'x' }).ok).toBe(false)
    ;({ state: gameState } = game([[GM_ROLE, { type: 'return_character', character: f.id, comment: 'Bitte mehr Hintergrund.' }]], seededRng(1), gameState))
    expect(gameState.characters[f.id]).toMatchObject({ status: 'returned', comment: 'Bitte mehr Hintergrund.' })
    ;({ state: gameState } = game(
      [[ANNA, { type: 'submit_character', character: f.id, creation: { ...mira(), description: 'Länger.' } }]],
      seededRng(1),
      gameState,
    ))
    expect(gameState.characters[f.id]!.status).toBe('submitted')
    expect(gameState.characters[f.id]!.comment).toBeUndefined()
    ;({ state: gameState } = game([[GM_ROLE, { type: 'release_character', character: f.id }]], seededRng(1), gameState))
    const free = gameState.characters[f.id]!
    expect(free).toMatchObject({ status: 'released', level: 1, exp: 0, classId: 'rekrut', inventory: ['eisenschwert'] })
    expect(free.stats).toEqual(startValues(mira()))
    expect(gameState.assignment[f.id]).toBe('p1')
    // As a character of the game data: aptitudes with origin bonus (+1 will), ranks E
    const chr = withCharacters(c, gameState.characters).characters.get(f.id)!
    expect(chr.aptitudes.will).toBe(5)
    expect(chr.ranks.sword).toBe('E')
  })

  it('free-text ability: the GM assigns an existing one on release', () => {
    const { state: gameState } = game([
      [ANNA, { type: 'submit_character', creation: { ...mira(), personal: null, personalText: 'Sieht im Dunkeln.' } }],
      [GM_ROLE, { type: 'release_character', character: 'sf_mira_falk', personal: 'wachsam' }],
    ])
    expect(gameState.characters.sf_mira_falk!.creation).toMatchObject({ personal: 'wachsam', personalText: 'Sieht im Dunkeln.' })
  })
})

const released = (): Array<[Actor, Command]> => [
  [ANNA, { type: 'submit_character', creation: mira() }],
  [GM_ROLE, { type: 'release_character', character: 'sf_mira_falk' }],
]

describe('In combat: XP, rank XP, level-up (02 §5–§7)', () => {
  it('without specification the released player characters fight, not the heirs', () => {
    const { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    const characters = Object.values(gameState.units).filter((e) => e.side === 'player')
    expect(characters.map((e) => e.id)).toEqual(['figur:sf_mira_falk'])
    expect(characters[0]!.playerId).toBe('p1')
  })

  it('exchange of blows with damage gives XP and rank XP (talent +2, main weapon +1); 100 XP → level-up', () => {
    const { state: gameState } = game([
      ...released(),
      [GM_ROLE, { type: 'grant_exp', characters: ['sf_mira_falk'], amount: 95 }],
      [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }],
    ])
    const combat: Extract<GameEvent, { type: 'combat' }> = {
      type: 'combat',
      attacker: 'figur:sf_mira_falk',
      defender: 'g1',
      dist: 1,
      art: null,
      weapon: 'eisenschwert',
      strikes: [{ by: 'attacker', followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 5, healed: 0, targetHpAfter: 10 }],
      follow: [],
      durability: 0,
    }
    const ev = combatProgress(withCharacters(c, gameState.characters), gameState, combat, seededRng(3))
    expect(ev[0]).toMatchObject({ type: 'character/progress', exp: 10, rankExp: { sword: 4 }, classExp: 1 })
    expect(ev[1]).toMatchObject({ type: 'character/leveled_up', level: 2, cost: 100 })
    const laterOn = ev.reduce(apply, gameState)
    const f = laterOn.characters.sf_mira_falk!
    expect(f).toMatchObject({ level: 2, exp: 5 })
    const g = (ev[1] as Extract<GameEvent, { type: 'character/leveled_up' }>).gains
    expect(f.stats.str).toBe(gameState.characters.sf_mira_falk!.stats.str + g.str)
    // max HP of the unit rises with it
    expect(laterOn.units['figur:sf_mira_falk']!.maxHp).toBe(gameState.units['figur:sf_mira_falk']!.maxHp + g.hp)
    // Minimum gain: at least 2 values (up to 3 rerolls)
    expect(Object.values(g).filter((n) => n > 0).length).toBeGreaterThanOrEqual(2)
  })

  it('level-ups store their cost; old ones without it cost 100 on replay', () => {
    const { state: gameState } = game(released())
    const old: GameEvent[] = [
      { type: 'character/progress', character: 'sf_mira_falk', exp: 150, rankExp: {}, classExp: 0, reason: 'alt' },
      {
        type: 'character/leveled_up',
        character: 'sf_mira_falk',
        level: 2,
        gains: { hp: 1, str: 0, mag: 0, dex: 0, spd: 0, lck: 0, def: 0, res: 0, cha: 0 },
        attempts: 1,
      },
    ]
    expect(old.reduce(apply, gameState).characters.sf_mira_falk).toMatchObject({ level: 2, exp: 50 })
    const now = { ...old[1]!, cost: 120 } as GameEvent
    expect([old[0]!, now].reduce(apply, gameState).characters.sf_mira_falk).toMatchObject({ level: 2, exp: 30 })
  })

  it('real attack via the command: at some point Mira hits and gets XP', () => {
    let { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    let ep = 0
    for (let i = 0; i < 15 && ep === 0; i++) {
      const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:sf_mira_falk', target: 'g1' }, seededRng(100 + i))
      if (!r.ok) throw new Error(r.error)
      ep = r.events.filter((e) => e.type === 'character/progress').length
      // Give the turn back, refill HP, try again
      gameState = apply(gameState, { type: 'gm/unit', id: 'figur:sf_mira_falk', patch: { hasActed: false } })
    }
    expect(ep).toBe(1)
  })

  it('whoever does not fight along gets half of the average on ending', () => {
    const ben: Creation = { ...mira(), name: 'Ben Ruß', talents: ['axe', 'lance'] }
    let { state: gameState } = game([
      ...released(),
      [BEN, { type: 'submit_character', creation: ben }],
      [GM_ROLE, { type: 'release_character', character: 'sf_ben_russ' }],
      [GM_ROLE, { type: 'start_encounter', encounter: 'uebung', participants: ['sf_mira_falk'] }],
      [GM_ROLE, { type: 'grant_exp', characters: ['sf_mira_falk'], amount: 40 }],
    ])
    expect(gameState.encounterExp).toEqual({ sf_mira_falk: 40 })
    ;({ state: gameState } = game([[GM_ROLE, { type: 'end_encounter' }]], seededRng(1), gameState))
    expect(gameState.characters.sf_ben_russ!.exp).toBe(20)
  })
})

describe('Camp: class change and inventory (E-73)', () => {
  it('movement ranks can be trained like weapon ranks', () => {
    const { state: gameState } = game([
      ...released(),
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'cavalry', amount: 20 }],
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'flier', amount: 10 }],
    ])
    expect(gameState.characters.sf_mira_falk!.rankExp.cavalry).toBe(20)
    expect(gameState.characters.sf_mira_falk!.rankExp.flier).toBe(10)
  })

  it('classes only unlock with level and rank; the GM may anyway; not during an encounter', () => {
    let { state: gameState } = game(released())
    const f = () => gameState.characters.sf_mira_falk!
    expect(classUnlocked(c, f(), 'klingenlaeufer')).toEqual({ free: false, reason: 'ab Stufe 5' })
    expect(attempt(gameState, ANNA, { type: 'change_class', character: 'sf_mira_falk', classId: 'klingenlaeufer' })).toMatchObject({ ok: false })
    // Level 5 (100 + 110 + 120 + 130 EXP) and rank D in sword
    ;({ state: gameState } = game(
      [
        [GM_ROLE, { type: 'grant_exp', characters: ['sf_mira_falk'], amount: 460 }],
        [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }],
      ],
      seededRng(1),
      gameState,
    ))
    expect(f().level).toBe(5)
    expect(classUnlocked(c, f(), 'klingenlaeufer').free).toBe(true)
    expect(classUnlocked(c, f(), 'jaeger')).toMatchObject({ free: false, reason: expect.stringMatching(/Rang D in Bogen/) })
    ;({ state: gameState } = game([[ANNA, { type: 'change_class', character: 'sf_mira_falk', classId: 'klingenlaeufer' }]], seededRng(1), gameState))
    expect(f().classId).toBe('klingenlaeufer')
    // GM may also set locked classes
    ;({ state: gameState } = game([[GM_ROLE, { type: 'change_class', character: 'sf_mira_falk', classId: 'jaeger' }]], seededRng(1), gameState))
    expect(f().classId).toBe('jaeger')
    // Not in combat
    ;({ state: gameState } = game([[GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]], seededRng(1), gameState))
    expect(attempt(gameState, ANNA, { type: 'change_class', character: 'sf_mira_falk', classId: 'klingenlaeufer' })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/Lager/),
    })
  })

  it('Inventory: put down into the convoy, take, equip; at least 1, at most 5', () => {
    let { state: gameState } = game([...released(), [GM_ROLE, { type: 'give_item', character: 'sf_mira_falk', item: 'eisenbogen' }]])
    expect(gameState.characters.sf_mira_falk!.inventory).toEqual(['eisenschwert', 'eisenbogen'])
    ;({ state: gameState } = game([[ANNA, { type: 'inventory', character: 'sf_mira_falk', action: 'equip', index: 1 }]], seededRng(1), gameState))
    expect(gameState.characters.sf_mira_falk!.inventory).toEqual(['eisenbogen', 'eisenschwert'])
    ;({ state: gameState } = game([[ANNA, { type: 'inventory', character: 'sf_mira_falk', action: 'unequip', index: 1 }]], seededRng(1), gameState))
    expect(gameState.konvoi).toEqual(['eisenschwert'])
    expect(attempt(gameState, ANNA, { type: 'inventory', character: 'sf_mira_falk', action: 'unequip', index: 0 })).toMatchObject({ ok: false })
    ;({ state: gameState } = game([[ANNA, { type: 'inventory', character: 'sf_mira_falk', action: 'take', index: 0 }]], seededRng(1), gameState))
    expect(gameState.konvoi).toEqual([])
    expect(attempt(gameState, BEN, { type: 'inventory', character: 'sf_mira_falk', action: 'unequip', index: 0 })).toMatchObject({
      ok: false,
      error: 'Das ist nicht deine Figur.',
    })
  })

  it('Rückgängig (undo): state without the last event is the state before', () => {
    const { all } = game([...released(), [GM_ROLE, { type: 'grant_exp', characters: ['sf_mira_falk'], amount: 150 }]])
    const before = build(all.slice(0, -1))
    const withoutLevelUp = build(all.slice(0, -2))
    expect(before.characters.sf_mira_falk!.level).toBe(1)
    expect(before.characters.sf_mira_falk!.exp).toBe(150)
    expect(withoutLevelUp.characters.sf_mira_falk!.exp).toBe(0)
  })
})

describe('Learning and equipping abilities and combat arts (E-111, E-112)', () => {
  const learned = (all: GameEvent[]) => all.filter((e): e is Extract<GameEvent, { type: 'character/learned' }> => e.type === 'character/learned')
  const strike: Extract<GameEvent, { type: 'combat' }> = {
    type: 'combat',
    attacker: 'figur:sf_mira_falk',
    defender: 'g1',
    dist: 1,
    art: null,
    weapon: 'eisenschwert',
    strikes: [{ by: 'attacker', followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 5, healed: 0, targetHpAfter: 10 }],
    follow: [],
    durability: 0,
  }

  it('rank D and C in training: arts and weapon rank ability are learned and reported; automatically equipped without a choice', () => {
    let { state: gameState, all } = game([...released(), [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }]])
    expect(learned(all)).toEqual([expect.objectContaining({ arts: ['zornesschlag', 'nebelschlitzer'], reason: 'Training im Lager' })])
    let chr = withCharacters(c, gameState.characters).characters.get('sf_mira_falk')!
    expect(chr.combatArts).toEqual(['zornesschlag', 'nebelschlitzer'])
    ;({ state: gameState, all } = game(
      [
        [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }],
        [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 10 }],
      ],
      seededRng(1),
      gameState,
    ))
    const isNew = learned(all)
    expect(isNew).toHaveLength(1)
    expect(isNew[0]!.abilities).toContain('rang_schwert_c')
    expect(isNew[0]!.arts).toEqual(['tiefer_fall', 'ruestungsriss', 'tigerhieb'])
    chr = withCharacters(c, gameState.characters).characters.get('sf_mira_falk')!
    expect(chr.combatArts[0]).toBe('tiefer_fall') // highest rank first
    expect(chr.equipped).toContain('rang_schwert_c')
    // Personal and class ability always apply and occupy no slot
    expect(characterLearned(c, gameState.characters.sf_mira_falk!).abilities).not.toContain('ruhige_hand')
  })

  it('Equip: only what is learned, no duplicates; players only at camp, the GM always; new things fill free slots', () => {
    let { state: gameState } = game([
      ...released(),
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }],
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'bow', amount: 20 }],
    ])
    const off = (b: { abilities?: string[]; arts?: string[] }, a: Actor = ANNA) =>
      attempt(gameState, a, { type: 'equip_abilities', character: 'sf_mira_falk', abilities: [], arts: [], ...b })
    expect(off({ arts: ['rasender_hieb'] })).toMatchObject({ ok: false, error: expect.stringMatching(/nicht gelernt/) })
    expect(off({ arts: ['zornesschlag', 'zornesschlag'] })).toMatchObject({ ok: false, error: expect.stringMatching(/doppelt/) })
    expect(off({ arts: ['zornesschlag'] }, BEN)).toMatchObject({ ok: false })
    ;({ state: gameState } = game(
      [[ANNA, { type: 'equip_abilities', character: 'sf_mira_falk', abilities: [], arts: ['schweifschuss'] }]],
      seededRng(1),
      gameState,
    ))
    expect(withCharacters(c, gameState.characters).characters.get('sf_mira_falk')!.combatArts).toEqual(['schweifschuss'])
    // Newly learned things are added to the free slots
    ;({ state: gameState } = game(
      [
        [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }],
        [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 10 }],
      ],
      seededRng(1),
      gameState,
    ))
    expect(gameState.characters.sf_mira_falk!.equipped!.arts).toEqual(['schweifschuss', 'tiefer_fall', 'ruestungsriss'])
    expect(gameState.characters.sf_mira_falk!.equipped!.abilities).toContain('rang_schwert_c')
    // During an encounter only the GM
    ;({ state: gameState } = game([[GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]], seededRng(1), gameState))
    expect(off({ arts: ['zornesschlag'] })).toMatchObject({ ok: false, error: expect.stringMatching(/Lager/) })
    expect(off({ arts: ['zornesschlag'] }, GM_ROLE)).toMatchObject({ ok: true })
  })

  it('Equipped art is usable in an attack, a put-away one is not', () => {
    let { state: gameState } = game([
      ...released(),
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }],
      [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }],
    ])
    const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:sf_mira_falk', target: 'g1', art: 'zornesschlag' }, seededRng(4))
    expect(r).toMatchObject({ ok: true })
    const combat = (r as { events: GameEvent[] }).events.find((e) => e.type === 'combat')
    expect(combat).toMatchObject({ art: 'zornesschlag', durability: 2 })
    ;({ state: gameState } = game([[GM_ROLE, { type: 'equip_abilities', character: 'sf_mira_falk', abilities: [], arts: [] }]], seededRng(1), gameState))
    expect(attempt(gameState, ANNA, { type: 'attack', id: 'figur:sf_mira_falk', target: 'g1', art: 'zornesschlag' })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/kennt/),
    })
  })

  it('The GM grants and withdraws; class abilities not; players may not; lore applies without a slot', () => {
    let { state: gameState, all } = game([...released(), [GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'ability', id: 'crescendo' }]])
    expect(learned(all)).toEqual([expect.objectContaining({ abilities: ['crescendo'] })])
    expect(withCharacters(c, gameState.characters).characters.get('sf_mira_falk')!.equipped).toContain('crescendo')
    ;({ state: gameState } = game(
      [[GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'ability', id: 'ungeschrieben' }]],
      seededRng(1),
      gameState,
    ))
    expect(characterAbilities(withCharacters(c, gameState.characters), 'sf_mira_falk')).toContain('ungeschrieben')
    expect(characterLearned(c, gameState.characters.sf_mira_falk!).abilities).not.toContain('ungeschrieben')
    expect(attempt(gameState, GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'ability', id: 'schwert_krit_3' })).toMatchObject({
      ok: false,
    })
    expect(attempt(gameState, ANNA, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'ability', id: 'sammeln' })).toMatchObject({ ok: false })
    ;({ state: gameState } = game(
      [[GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'art', id: 'rasender_sturm' }]],
      seededRng(1),
      gameState,
    ))
    expect(characterLearned(c, gameState.characters.sf_mira_falk!).arts).toContain('rasender_sturm')
    // Withdrawing also affects derived things (rank)
    ;({ state: gameState } = game(
      [
        [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }],
        [GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'art', id: 'zornesschlag', revoke: true }],
        [GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'ability', id: 'crescendo', revoke: true }],
      ],
      seededRng(1),
      gameState,
    ))
    const g = characterLearned(c, gameState.characters.sf_mira_falk!)
    expect(g.arts).not.toContain('zornesschlag')
    expect(g.abilities).not.toContain('crescendo')
  })

  it('Mastery after enough class XP is reported and remains after the class change', () => {
    let { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    const all: GameEvent[] = []
    for (let i = 0; i < 10; i++) {
      const ev = combatProgress(withCharacters(c, gameState.characters), gameState, strike, seededRng(i))
      for (const e of ev) gameState = apply(gameState, e)
      all.push(...ev)
    }
    expect(learned(all).flatMap((e) => e.abilities)).toContain('kampfgrundlagen')
    ;({ state: gameState } = game(
      [
        [GM_ROLE, { type: 'end_encounter' }],
        [GM_ROLE, { type: 'change_class', character: 'sf_mira_falk', classId: 'klingenlaeufer' }],
      ],
      seededRng(1),
      gameState,
    ))
    expect(characterLearned(c, gameState.characters.sf_mira_falk!).abilities).toContain('kampfgrundlagen')
  })
})

describe('Heirs: slots, granting, withdrawing (E-115)', () => {
  const ysolde = (gameState: GameState) => withCharacters(c, gameState.characters, gameState.heirSlots).characters.get('ysolde')!

  it('without a choice the slots from the data apply; the GM and the assigned player re-equip, others do not', () => {
    expect(ysolde(emptyState()).equipped).toEqual(c.characters.get('ysolde')!.equipped)
    let { state: gameState } = game([[GM_ROLE, { type: 'assign', character: 'ysolde', player: 'p1', playerName: 'Anna' }]])
    const choice: Command = {
      type: 'equip_abilities',
      character: 'ysolde',
      abilities: ['rang_wunschmagie_b', 'lied_des_mutes'],
      arts: ['tiefer_fall'],
    }
    expect(attempt(gameState, BEN, choice).ok).toBe(false)
    ;({ state: gameState } = game([[ANNA, choice]], seededRng(1), gameState))
    expect(ysolde(gameState).equipped).toEqual(['rang_wunschmagie_b', 'lied_des_mutes'])
    expect(ysolde(gameState).combatArts).toEqual(['tiefer_fall'])
    // Not learned things do not work
    expect(attempt(gameState, GM_ROLE, { ...choice, abilities: ['rang_axt_d'] } as Command).ok).toBe(false)
  })

  it('Granting records the slots, puts new things into free slots; withdrawing takes it out again', () => {
    let { state: gameState, all } = game([
      [GM_ROLE, { type: 'equip_abilities', character: 'ysolde', abilities: ['lied_des_mutes'], arts: [] }],
      [GM_ROLE, { type: 'grant_ability', character: 'ysolde', kind: 'ability', id: 'crescendo' }],
    ])
    expect(all.at(-1)).toMatchObject({ type: 'character/learned', character: 'ysolde', abilities: ['crescendo'] })
    expect(ysolde(gameState).equipped).toEqual(['lied_des_mutes', 'crescendo'])
    ;({ state: gameState } = game(
      [[GM_ROLE, { type: 'grant_ability', character: 'ysolde', kind: 'ability', id: 'crescendo', revoke: true }]],
      seededRng(1),
      gameState,
    ))
    expect(ysolde(gameState).equipped).toEqual(['lied_des_mutes'])
    // Without a choice of its own: the data slots are recorded on granting (full slots stay full)
    ;({ state: gameState, all } = game([[GM_ROLE, { type: 'grant_ability', character: 'bram', kind: 'art', id: 'rasender_hieb' }]]))
    expect(all.map((e) => e.type)).toEqual(['character/equipped', 'character/granted', 'character/learned'])
    expect(withCharacters(c, gameState.characters, gameState.heirSlots).characters.get('bram')!.combatArts).toEqual(c.characters.get('bram')!.combatArts)
    // Players may not grant
    expect(attempt(gameState, ANNA, { type: 'grant_ability', character: 'bram', kind: 'art', id: 'rasender_hieb' }).ok).toBe(false)
  })
})

describe('Combat art with knockback (Rammbock, Stoßfaust)', () => {
  it('pushes the target 1 tile away from the attacker if free; otherwise it stays put', () => {
    let { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    gameState = apply(gameState, { type: 'gm/unit', id: 'figur:sf_mira_falk', patch: { x: 0, y: 0 } })
    const cc = withCharacters(c, gameState.characters)
    const hits = [
      { by: 'attacker' as const, followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 1, healed: 0, targetHpAfter: 10 },
    ]
    const g1 = gameState.units.g1!
    expect(hitStatuses(cc, gameState, g1, gameState.units['figur:sf_mira_falk']!, hits, 1)).toMatchObject({ x: 2, y: 0 })
    expect(hitStatuses(cc, gameState, g1, gameState.units['figur:sf_mira_falk']!, hits, 0)).not.toHaveProperty('x')
    // Tile behind occupied → no knockback
    const taken = apply(gameState, { type: 'gm/unit', id: 'figur:sf_mira_falk', patch: { x: 2, y: 0 } })
    expect(hitStatuses(cc, taken, g1, { ...taken.units['figur:sf_mira_falk']!, x: 0, y: 0 }, hits, 1)).not.toHaveProperty('x')
  })
})
