import { describe, expect, it } from 'vitest'
import { scriptedRng, seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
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
/** Würfel: jeder W100 eine 100 (Auslöser mit Chance greifen nie) bzw. eine 1 (greifen immer). */
const NEVER = () => 100
const ALWAYS = () => 1
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const ANNA: Actor = { role: 'player', id: 'p1', name: 'Anna' }
const BEN: Actor = { role: 'player', id: 'p2', name: 'Ben' }

/** Führt Befehle nacheinander aus und gibt Stand und alle Ereignisse zurück; wirft bei Fehlern. */
function game(commands: Array<[Actor, Command]>, rng = seededRng(1), start: GameState = emptyState()) {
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

const act1: Array<[Actor, Command]> = [
  [GM_ROLE, { type: 'assign', character: 'ysolde', player: 'p1' }],
  [GM_ROLE, { type: 'assign', character: 'bram', player: 'p2' }],
  [
    GM_ROLE,
    { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west', participants: ['ysolde', 'bram', 'nima', 'tavi'] },
  ],
]

describe('Begegnung starten', () => {
  it('stellt Erben in die Startzone und Gegner auf ihre Felder', () => {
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

  it('nur die SL darf Begegnungen starten und zuteilen', () => {
    const r = executeCommand(c, emptyState(), ANNA, { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene' }, seededRng(1))
    expect(r).toEqual({ ok: false, error: 'Das darf nur die Spielleitung.' })
  })
})

describe('Bewegen', () => {
  it('erreichbare Felder ja, unerreichbare nein, fremde Einheiten nein', () => {
    const { state: gameState } = game(act1)
    // Ysolde (Mov 5) von [0,9]: [5,9] ist erreichbar, [10,9] nicht
    expect(moveRange(c, gameState, 'figur:ysolde').has('5,9')).toBe(true)
    expect(executeCommand(c, gameState, ANNA, { type: 'move', id: 'figur:ysolde', x: 10, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
    expect(executeCommand(c, gameState, BEN, { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }, seededRng(1))).toEqual({
      ok: false,
      error: 'Ysolde wird nicht von dir gesteuert.',
    })
    const after = game([[ANNA, { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }]], seededRng(1), gameState).state
    expect(after.units['figur:ysolde']).toMatchObject({ x: 5, y: 9, hasMoved: true, moved: 5 })
    // [3,9] ist von Tavi besetzt (Startzone) – dort darf niemand stehen bleiben
    expect(moveRange(c, gameState, 'figur:ysolde').has('3,9')).toBe(false)
    expect(executeCommand(c, after, ANNA, { type: 'move', id: 'figur:ysolde', x: 4, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
  })

  it('Gegner blockieren Felder', () => {
    const { state: gameState } = game(act1)
    // Osric steht auf [6,9]; dahinter [7,9] ist für Ysolde nicht erreichbar, weil der Weg über die Brücke blockiert ist
    expect(moveRange(c, gameState, 'figur:ysolde').has('7,9')).toBe(false)
  })
})

describe('Angreifen', () => {
  it('Ysolde greift Osric an: Ereignis mit Würfeln, HP sinken, Ysolde hat gehandelt', () => {
    const { state: gameState } = game([...act1, [ANNA, { type: 'move', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(gameState.units).find((e) => e.name === 'Osric')!
    const fc = attackForecast(c, gameState, 'figur:ysolde', osric.id)
    expect(typeof fc).toBe('object')
    // Treffer 1, Krit 99 → Morgenlicht (effektiv gegen Geschriebene) trifft
    const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:ysolde', target: osric.id }, scriptedRng([1, 99, 99, 1, 99, 99, 99, 99]))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const ev = r.events[0]!
    expect(ev.type).toBe('combat')
    const after = apply(gameState, ev)
    expect(after.units['figur:ysolde']).toMatchObject({ hasActed: true, actions: ['waffe:morgenlicht'] })
    expect(after.units[osric.id]!.hp).toBeLessThan(osric.hp)
  })

  it('außer Reichweite gibt einen klaren Fehler', () => {
    const { state: gameState } = game(act1)
    const executioner = Object.values(gameState.units).find((e) => e.source.kind === 'enemy' && e.source.template === 'vollstrecker')!
    const r = executeCommand(c, gameState, ANNA, { type: 'attack', id: 'figur:ysolde', target: executioner.id }, seededRng(1))
    expect(r.ok).toBe(false)
  })

  it('Angriffsbereich deckt Bewegung plus Reichweite ab', () => {
    const { state: gameState } = game(act1)
    const area = attackRange(c, gameState, 'figur:ysolde')
    expect(area.has('6,9')).toBe(true) // Osric: in Reichweite nach Bewegung
  })
})

describe('Vorhersehbar und Kampfkünste', () => {
  it('zweimal dieselbe Waffe macht vorhersehbar, Warten setzt zurück', () => {
    let s = game(act1).state
    s = apply(s, { type: 'gm/unit', id: 'figur:ysolde', patch: {} })
    const e = s.units['figur:ysolde']!
    expect(isPredictable({ ...e, actions: ['waffe:morgenlicht', 'waffe:morgenlicht'] })).toBe(true)
    expect(isPredictable({ ...e, actions: ['waffe:morgenlicht', 'keine'] })).toBe(false)
    expect(isPredictable({ ...e, actions: ['waffe:morgenlicht', 'kunst:leuchtfunke'] })).toBe(false)
  })

  it('Kampfkunst kostet Haltbarkeit', () => {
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

describe('Phasen, Am Boden, Heilen', () => {
  it('Phasenwechsel setzt die Züge der neuen Seite zurück und zählt Runden', () => {
    let { state: gameState } = game([...act1, [ANNA, { type: 'wait', id: 'figur:ysolde' }]])
    expect(gameState.units['figur:ysolde']!.hasActed).toBe(true)
    gameState = game([[ANNA, { type: 'end_phase' }]], seededRng(1), gameState).state
    expect(gameState.phase).toBe('enemy')
    expect(executeCommand(c, gameState, ANNA, { type: 'end_phase' }, seededRng(1))).toMatchObject({ ok: false })
    gameState = game([[GM_ROLE, { type: 'end_phase' }]], seededRng(1), gameState).state
    expect(gameState).toMatchObject({ phase: 'player', round: 2 })
    expect(gameState.units['figur:ysolde']!.hasActed).toBe(false)
  })

  it('One-Shot: Countdown läuft ab → kein Rückzug, sondern Erstarrung 4; Heilen erst nach Wachrütteln', () => {
    let { state: gameState } = game(act1)
    // SL legt Bram zu Boden (Countdown 2) direkt neben Tavi
    gameState = game(
      [
        [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false }, x: 1, y: 9 } }],
        [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      ],
      seededRng(1),
      gameState,
    ).state
    // zwei Spielerphasen: Countdown 2 → 1 → 0
    for (let i = 0; i < 4; i++) gameState = game([[GM_ROLE, { type: 'end_phase' }]], seededRng(1), gameState).state
    const bram = gameState.units['figur:bram']!
    expect(bram).toMatchObject({ active: true, torpor: 4 })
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
    expect(gameState.units['figur:bram']!.torpor).toBe(3)
    gameState = game([[GM_ROLE, { type: 'heal', id: 'figur:tavi', target: 'figur:bram', staff: 'genesung' }]], NEVER, gameState).state
    expect(gameState.units['figur:bram']).toMatchObject({ downed: null, stoodUpUsed: true })
    expect(gameState.units['figur:bram']!.hp).toBeGreaterThan(20)
  })

  it('Stand lässt sich aus den Ereignissen neu aufbauen (Rückgängig)', () => {
    const { state: gameState, all: all } = game([...act1, [ANNA, { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }]])
    const withoutLast = build(all.slice(0, -1))
    expect(withoutLast.units['figur:ysolde']).toMatchObject({ x: 0, y: 9, hasMoved: false })
    expect(build(all)).toEqual(gameState)
  })
})

describe('Proben und Chat', () => {
  it('Probe würfelt und meldet die Chance', () => {
    const r = executeCommand(c, emptyState(), ANNA, { type: 'check', who: 'Ysolde', value: 'Wunsch', number: 31, difficulty: 'hard' }, scriptedRng([50]))
    expect(r).toMatchObject({ ok: true, events: [{ type: 'check', chance: 72, roll: 50, success: true }] })
  })

  it('Chat: leere Nachrichten werden abgelehnt; Spieler dürfen nur an die SL oder flüsternd schreiben (E-103)', () => {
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

describe('Heilen: Ziele und Grund (Stab)', () => {
  const start = () =>
    game([
      ...act1,
      [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { x: 3, y: 9 } }],
      [GM_ROLE, { type: 'gm_unit', id: 'figur:ysolde', patch: { x: 8, y: 9 } }],
    ]).state
  it('niemand verwundet → Grund statt Ziele', () => {
    const r = healTargetsOf(c, start(), 'figur:tavi')
    expect(r).toMatchObject({ hasStaff: true, targets: [], reason: 'Niemand ist verwundet.' })
  })
  it('nur der Heiler selbst verwundet → Stäbe heilen nur andere', () => {
    const s = game([[GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { hp: 10 } }]], seededRng(1), start()).state
    expect(healTargetsOf(c, s, 'figur:tavi').reason).toMatch(/nur andere/)
  })
  it('Verwundete außer Reichweite → Grund nennt Entfernung; in Reichweite → Ziele', () => {
    let s = game([[GM_ROLE, { type: 'gm_unit', id: 'figur:ysolde', patch: { hp: 10 } }]], seededRng(1), start()).state
    expect(healTargetsOf(c, s, 'figur:tavi').reason).toMatch(/Ysolde.*6 Felder entfernt/)
    expect(staffRange(c, s, 'figur:tavi').size).toBeGreaterThan(0)
    s = game([[GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { hp: 10 } }]], seededRng(1), s).state
    const r = healTargetsOf(c, s, 'figur:tavi')
    expect(r.reason).toBeNull()
    expect(r.targets.map((z) => `${z.staff}:${z.target.name}`)).toEqual(expect.arrayContaining(['genesung:Bram', 'fernheilung:Bram']))
  })
  it('ohne Stab: kein Heilen-Eintrag', () => {
    expect(healTargetsOf(c, start(), 'figur:bram').hasStaff).toBe(false)
  })
})

describe('Zauber (E-121): gelernt über den Rang, Nutzungen je Begegnung', () => {
  const start = () =>
    game([
      ...act1,
      [GM_ROLE, { type: 'gm_unit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [GM_ROLE, { type: 'gm_unit', id: 'figur:bram', patch: { x: 3, y: 9, hp: 5 } }],
    ]).state
  it('Tavi kennt Angriffs- und Heilzauber seiner Ränge, ohne sie im Inventar zu tragen', () => {
    const s = start()
    const tavi = s.units['figur:tavi']!
    expect(tavi.inventory).toEqual(['heiltrank'])
    expect(tavi.weapon).toBe('morgenlicht')
    expect(weaponsOf(c, tavi)).toEqual(expect.arrayContaining(['funke', 'lichtstrahl', 'morgenlicht', 'heilung', 'genesung', 'fernheilung']))
    expect(weaponsOf(c, tavi)).not.toContain('erstes_licht')
    expect(tavi.durability.genesung).toBe(3)
  })
  it('Heilen kostet eine Nutzung; aufgebraucht → nicht mehr wählbar', () => {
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
  it('nach dem Kampf sind die Nutzungen wieder voll (zählen nicht zum Kapitel)', () => {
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

describe('Persönliche Linien (E-123)', () => {
  it('Stufenfähigkeiten: ab 20 die erste, ab 35 die stärkere statt ihrer', () => {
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
  it('Regieanweisung: gewürfelt bei Kampfbeginn; gelingt der Wurf, wirkt sie mit dem Dramatischen Effekt+ auf Verbündete bis 2 Felder', () => {
    const an = near(ALWAYS)
    expect(an.units['figur:ysolde']!.auraActive).toBe(true)
    expect(combatUnit(c, an, 'figur:tavi').bonus).toMatchObject({ critAvoid: 10, crit: 10 })
    const off = near(NEVER)
    expect(off.units['figur:ysolde']!.auraActive).toBe(false)
    expect(combatUnit(c, off, 'figur:tavi').bonus?.critAvoid ?? 0).toBe(0)
  })
  it('Gnadenlicht und Gabe des Glaubens+: mit Glück keine Nutzung und +30 HP, sonst normal', () => {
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
  it('Beschleunigen+: Siege zählen, Spd +2 je Sieg', () => {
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

describe('Omnis (E-124): Kreise, überall, angekündigte Seiten', () => {
  const act3 = () => game([[GM_ROLE, { type: 'start_encounter', encounter: 'oneshot_akt3_omnis', startZone: 'insel_2' }]], NEVER).state
  const omnisId = (s: GameState) => Object.values(s.units).find((e) => e.source.kind === 'enemy' && e.source.template === 'omnis')!.id
  it('steht mit 6 versiegelten Kreisen an der Naht; Angriffe von jedem Feld, ohne Gegenangriff, ohne HP-Verlust', () => {
    const s = act3()
    const o = s.units[omnisId(s)]!
    expect(o.barrier).toMatchObject({ circles: 6, points: 30, sealed: true })
    const r = game([[GM_ROLE, { type: 'attack', id: 'figur:nima', target: o.id }]], ALWAYS, s)
    const k = r.all.find((e) => e.type === 'combat') as Extract<GameEvent, { type: 'combat' }>
    expect(k.strikes.every((x) => x.by === 'attacker')).toBe(true)
    expect(r.state.units[o.id]!.hp).toBe(o.hp)
    expect(r.state.units[o.id]!.barrier).toMatchObject({ circles: 6, points: 30 })
  })
  it('nach der Wende: Schaden trifft den äußeren Kreis, ein Satz bricht einen ganz', () => {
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
  it('Insel 5 zählt erst, wenn alle Kreise gebrochen sind', () => {
    let s = act3()
    const id = omnisId(s)
    const insel5 = c.maps.get('momentinseln')!.zones.find((z) => z.id === 'insel_5')!.tiles
    const heirs = Object.values(s.units).filter((e) => e.side === 'player')
    heirs.forEach((e, i) => (s = game([[GM_ROLE, { type: 'gm_unit', id: e.id, patch: { x: insel5[i]![0], y: insel5[i]![1] } }]], NEVER, s).state))
    expect(victoryState(c, s)!.fulfilled).toBe(false)
    for (let i = 0; i < 6; i++) s = game([[GM_ROLE, { type: 'break_circle', id }]], NEVER, s).state
    expect(victoryState(c, s)!.fulfilled).toBe(true)
  })
  it('Seite ankündigen: Felder für alle; ausgeführt trifft sie dort, auch wenn das Ziel weggezogen ist', () => {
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
