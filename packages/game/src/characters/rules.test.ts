import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { characterAbilities, loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { loadContentFiles } from '@faden/content/dateien'
import { type GameEvent } from '../events.ts'
import { executeCommand } from '../commands/execute.ts'
import { combatProgress } from './commands.ts'
import { characterLearned, classUnlocked, emptyCreation, withCharacters, checkCreation, startValues, type Creation } from './rules.ts'
import { emptyState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { hitStatuses } from '../combat/attack.ts'
import { apply, build } from '../reducer/index.ts'

// Spieldaten + eine kleine Testkarte mit schwachen Gegnern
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
  return { state: gameState, all: all }
}
const attempt = (gameState: GameState, a: Actor, b: Command) => executeCommand(c, gameState, a, b, seededRng(1))

const mira = (): Creation => ({
  ...emptyCreation(),
  name: 'Mira Falk',
  description: 'Wildhüterin aus dem Norden.',
  origin: 'wille',
  background: 'wildhueter',
  baseClass: 'rekrut',
  points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
  personal: 'ruhige_hand',
  talents: ['sword', 'bow'],
})

describe('Erschaffung prüfen (02 §2)', () => {
  it('eine gültige Figur hat keine Probleme; Startwerte aus Grundlinie + Punkten', () => {
    expect(checkCreation(c, mira())).toEqual([])
    expect(startValues(mira())).toMatchObject({ hp: 22, str: 7, spd: 7, dex: 6, def: 6, mag: 4 })
  })

  it('meldet jede verletzte Grenze', () => {
    const p = (e: Partial<Creation>) => checkCreation(c, { ...mira(), ...e }).join(' | ')
    expect(p({ name: ' ' })).toMatch(/Namen/)
    expect(p({ points: { ...mira().points, str: 5, hp: 0 } })).toMatch(/0 bis 4/)
    expect(p({ points: { ...mira().points, str: 4 } })).toMatch(/Genau 12 Punkte/)
    expect(p({ growthRates: { ...mira().growthRates, hp: 95, str: 0 } })).toMatch(/Wachstum HP: 5–90/)
    expect(p({ growthRates: { ...mira().growthRates, hp: 60 } })).toMatch(/350 %/)
    expect(p({ aptitudes: { knowledge: 1, wisdom: 5, will: 5, wish: 5 } })).toMatch(/Anlage Wissen/)
    expect(p({ talents: ['sword'] })).toMatch(/zwei verschiedene/)
    expect(p({ talents: ['wish_magic', 'staff'] })).toMatch(/Kein Talent passt/)
    expect(p({ personal: null })).toMatch(/Fähigkeit/)
    expect(p({ personal: null, personalText: 'Riecht Regen einen Tag vorher.' })).toBe('')
  })
})

describe('Einreichen und Freigeben (E-69)', () => {
  it('Spieler reicht ein, SL gibt zurück, Spieler überarbeitet, SL gibt frei', () => {
    let { state: gameState } = game([[ANNA, { type: 'submit_character', creation: mira() }]])
    const f = gameState.characters.sf_mira_falk!
    expect(f).toMatchObject({ owner: 'p1', status: 'submitted' })
    // Ben darf Annas Figur nicht ändern
    expect(attempt(gameState, BEN, { type: 'submit_character', character: f.id, creation: mira() })).toMatchObject({
      ok: false,
      error: 'Das ist nicht deine Figur.',
    })
    // Nur die SL gibt zurück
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
    // Als Figur der Spieldaten: Anlagen mit Herkunftsbonus (+1 Wille), Ränge E
    const chr = withCharacters(c, gameState.characters).characters.get(f.id)!
    expect(chr.aptitudes.will).toBe(5)
    expect(chr.ranks.sword).toBe('E')
  })

  it('Freitext-Fähigkeit: die SL ordnet bei der Freigabe eine vorhandene zu', () => {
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

describe('Im Kampf: EP, Rang-EP, Aufstieg (02 §5–§7)', () => {
  it('ohne Angabe kämpfen die freigegebenen Spielerfiguren, nicht die Erben', () => {
    const { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    const characters = Object.values(gameState.units).filter((e) => e.side === 'player')
    expect(characters.map((e) => e.id)).toEqual(['figur:sf_mira_falk'])
    expect(characters[0]!.playerId).toBe('p1')
  })

  it('Schlagabtausch mit Schaden gibt EP und Rang-EP (Talent +2, Hauptwaffe +1); 100 EP → Aufstieg', () => {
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
    expect(ev[1]).toMatchObject({ type: 'character/leveled_up', level: 2 })
    const laterOn = ev.reduce(apply, gameState)
    const f = laterOn.characters.sf_mira_falk!
    expect(f).toMatchObject({ level: 2, exp: 5 })
    const g = (ev[1] as Extract<GameEvent, { type: 'character/leveled_up' }>).gains
    expect(f.stats.str).toBe(gameState.characters.sf_mira_falk!.stats.str + g.str)
    // max. HP der Einheit steigt mit
    expect(laterOn.units['figur:sf_mira_falk']!.maxHp).toBe(gameState.units['figur:sf_mira_falk']!.maxHp + g.hp)
    // Mindestgewinn: mindestens 2 Werte (bis zu 3 Neuwürfe)
    expect(Object.values(g).filter((n) => n > 0).length).toBeGreaterThanOrEqual(2)
  })

  it('echter Angriff über den Befehl: irgendwann trifft Mira und bekommt EP', () => {
    let { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    let ep = 0
    for (let i = 0; i < 15 && ep === 0; i++) {
      const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:sf_mira_falk', target: 'g1' }, seededRng(100 + i))
      if (!r.ok) throw new Error(r.error)
      ep = r.events.filter((e) => e.type === 'character/progress').length
      // Zug zurückgeben, HP auffüllen, nochmal
      gameState = apply(gameState, { type: 'gm/unit', id: 'figur:sf_mira_falk', patch: { hasActed: false } })
    }
    expect(ep).toBe(1)
  })

  it('wer nicht mitkämpft, bekommt beim Beenden die Hälfte des Schnitts', () => {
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

describe('Lager: Klassenwechsel und Inventar (E-73)', () => {
  it('Bewegungsränge können wie Waffenränge trainiert werden', () => {
    const { state: gameState } = game([
      ...released(),
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'cavalry', amount: 20 }],
      [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'flier', amount: 10 }],
    ])
    expect(gameState.characters.sf_mira_falk!.rankExp.cavalry).toBe(20)
    expect(gameState.characters.sf_mira_falk!.rankExp.flier).toBe(10)
  })

  it('Klassen sind erst mit Stufe und Rang frei; die SL darf trotzdem; nicht während einer Begegnung', () => {
    let { state: gameState } = game(released())
    const f = () => gameState.characters.sf_mira_falk!
    expect(classUnlocked(c, f(), 'klingenlaeufer')).toEqual({ free: false, reason: 'ab Stufe 5' })
    expect(attempt(gameState, ANNA, { type: 'change_class', character: 'sf_mira_falk', classId: 'klingenlaeufer' })).toMatchObject({ ok: false })
    // Stufe 5 und Rang D im Schwert
    ;({ state: gameState } = game(
      [
        [GM_ROLE, { type: 'grant_exp', characters: ['sf_mira_falk'], amount: 400 }],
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
    // SL darf auch gesperrte Klassen setzen
    ;({ state: gameState } = game([[GM_ROLE, { type: 'change_class', character: 'sf_mira_falk', classId: 'jaeger' }]], seededRng(1), gameState))
    expect(f().classId).toBe('jaeger')
    // Nicht im Kampf
    ;({ state: gameState } = game([[GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]], seededRng(1), gameState))
    expect(attempt(gameState, ANNA, { type: 'change_class', character: 'sf_mira_falk', classId: 'klingenlaeufer' })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/Lager/),
    })
  })

  it('Inventar: ablegen in den Konvoi, nehmen, ausrüsten; mindestens 1, höchstens 5', () => {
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

  it('Rückgängig: Stand ohne das letzte Ereignis ist der Stand davor', () => {
    const { all: all } = game([...released(), [GM_ROLE, { type: 'grant_exp', characters: ['sf_mira_falk'], amount: 150 }]])
    const before = build(all.slice(0, -1))
    const withoutLevelUp = build(all.slice(0, -2))
    expect(before.characters.sf_mira_falk!.level).toBe(1)
    expect(before.characters.sf_mira_falk!.exp).toBe(150)
    expect(withoutLevelUp.characters.sf_mira_falk!.exp).toBe(0)
  })
})

describe('Fähigkeiten und Kampfkünste lernen und ausrüsten (E-111, E-112)', () => {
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

  it('Rang D und C im Training: Künste und Waffenrang-Fähigkeit werden gelernt und gemeldet; ohne Wahl automatisch ausgerüstet', () => {
    let { state: gameState, all: all } = game([...released(), [GM_ROLE, { type: 'training', character: 'sf_mira_falk', kind: 'sword', amount: 20 }]])
    expect(learned(all)).toEqual([expect.objectContaining({ arts: ['zornesschlag', 'nebelschlitzer'], reason: 'Training im Lager' })])
    let chr = withCharacters(c, gameState.characters).characters.get('sf_mira_falk')!
    expect(chr.combatArts).toEqual(['zornesschlag', 'nebelschlitzer'])
    ;({ state: gameState, all: all } = game(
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
    expect(chr.combatArts[0]).toBe('tiefer_fall') // höchster Rang zuerst
    expect(chr.equipped).toContain('rang_schwert_c')
    // Persönliche und Klassenfähigkeit gelten immer und belegen keinen Slot
    expect(characterLearned(c, gameState.characters.sf_mira_falk!).abilities).not.toContain('ruhige_hand')
  })

  it('Ausrüsten: nur Gelerntes, keine Doppelten; Spieler nur im Lager, die SL immer; Neues füllt freie Slots', () => {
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
    // Neu Gelerntes kommt in die freien Slots dazu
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
    // Während einer Begegnung nur die SL
    ;({ state: gameState } = game([[GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]], seededRng(1), gameState))
    expect(off({ arts: ['zornesschlag'] })).toMatchObject({ ok: false, error: expect.stringMatching(/Lager/) })
    expect(off({ arts: ['zornesschlag'] }, GM_ROLE)).toMatchObject({ ok: true })
  })

  it('Ausgerüstete Kunst ist im Angriff nutzbar, abgelegte nicht', () => {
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

  it('Die SL verleiht und entzieht; Klassenfähigkeiten nicht; Spieler dürfen es nicht; Lore gilt ohne Slot', () => {
    let { state: gameState, all: all } = game([
      ...released(),
      [GM_ROLE, { type: 'grant_ability', character: 'sf_mira_falk', kind: 'ability', id: 'crescendo' }],
    ])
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
    // Entziehen wirkt auch auf Abgeleitetes (Rang)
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

  it('Meisterung nach genug Klassen-EP wird gemeldet und bleibt nach dem Klassenwechsel', () => {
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

describe('Erben: Slots, Verleihen, Entziehen (E-115)', () => {
  const ysolde = (gameState: GameState) => withCharacters(c, gameState.characters, gameState.heirSlots).characters.get('ysolde')!

  it('ohne Wahl gelten die Slots aus den Daten; die SL und der zugeteilte Spieler rüsten um, andere nicht', () => {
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
    // Nicht Gelerntes geht nicht
    expect(attempt(gameState, GM_ROLE, { ...choice, abilities: ['rang_axt_d'] } as Command).ok).toBe(false)
  })

  it('Verleihen hält die Slots fest, legt Neues in freie Slots; Entziehen nimmt es wieder heraus', () => {
    let { state: gameState, all: all } = game([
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
    // Ohne eigene Wahl: die Daten-Slots werden beim Verleihen festgehalten (volle Slots bleiben voll)
    ;({ state: gameState, all: all } = game([[GM_ROLE, { type: 'grant_ability', character: 'bram', kind: 'art', id: 'rasender_hieb' }]]))
    expect(all.map((e) => e.type)).toEqual(['character/equipped', 'character/granted', 'character/learned'])
    expect(withCharacters(c, gameState.characters, gameState.heirSlots).characters.get('bram')!.combatArts).toEqual(c.characters.get('bram')!.combatArts)
    // Spieler dürfen nicht verleihen
    expect(attempt(gameState, ANNA, { type: 'grant_ability', character: 'bram', kind: 'art', id: 'rasender_hieb' }).ok).toBe(false)
  })
})

describe('Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust)', () => {
  it('stößt das Ziel 1 Feld vom Angreifer weg, wenn frei; sonst bleibt es stehen', () => {
    let { state: gameState } = game([...released(), [GM_ROLE, { type: 'start_encounter', encounter: 'uebung' }]])
    gameState = apply(gameState, { type: 'gm/unit', id: 'figur:sf_mira_falk', patch: { x: 0, y: 0 } })
    const cc = withCharacters(c, gameState.characters)
    const hits = [
      { by: 'attacker' as const, followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 1, healed: 0, targetHpAfter: 10 },
    ]
    const g1 = gameState.units.g1!
    expect(hitStatuses(cc, gameState, g1, gameState.units['figur:sf_mira_falk']!, hits, 1)).toMatchObject({ x: 2, y: 0 })
    expect(hitStatuses(cc, gameState, g1, gameState.units['figur:sf_mira_falk']!, hits, 0)).not.toHaveProperty('x')
    // Feld dahinter besetzt → kein Stoß
    const taken = apply(gameState, { type: 'gm/unit', id: 'figur:sf_mira_falk', patch: { x: 2, y: 0 } })
    expect(hitStatuses(cc, taken, g1, { ...taken.units['figur:sf_mira_falk']!, x: 0, y: 0 }, hits, 1)).not.toHaveProperty('x')
  })
})
