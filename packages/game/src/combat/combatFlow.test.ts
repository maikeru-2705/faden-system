import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { type GameEvent } from '../events.ts'
import { executeCommand } from '../commands/execute.ts'
import { aurasBonus, combatUnit } from '../units.ts'
import { enemySuggestion, openEnemies } from '../encounter/enemyAi.ts'
import { emptyState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { apply, build } from '../reducer/index.ts'

const core = coreWithCharacters()
const soldier = (core.enemies as Array<{ id: string; abilities: string[] }>).find((g) => g.id === 'geschriebener_soldat')!
const c = loadContent({
  ...core,
  // Testfähigkeit: Heilung zu Beginn der eigenen Phase (seit E-117 nicht mehr im Kern)
  abilities: [
    ...core.abilities,
    {
      id: 'erneuerung',
      name: 'Erneuerung',
      source: 'enemy',
      description: 'Zu Beginn der eigenen Phase: heilt 10 % der eigenen max HP.',
      effects: [{ type: 'phase', healPercent: 10 }],
    },
  ],
  enemies: [...core.enemies, { ...soldier, id: 'heiler_test', name: 'Heiler (Test)', abilities: ['erneuerung'] }],
  maps: [
    {
      id: 'arena',
      name: 'Arena',
      legend: { '.': 'ebene', '#': 'mauer' },
      rows: ['..........', '..........', '..........', '..........', '.........#'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [0, 1],
            [0, 2],
            [0, 3],
          ],
        },
        { id: 'tor', name: 'Tor', kind: 'reinforcement', tiles: [[8, 4]] },
      ],
      description: 'Test',
    },
  ],
  encounters: [
    {
      id: 'aura',
      name: 'Aura',
      place: 'Test',
      map: 'arena',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [
        { template: 'geschriebener_soldat', level: 10, tile: [5, 1] },
        { template: 'geschriebener_soldat', level: 10, tile: [5, 2] },
        { template: 'geschriebener_soldat', level: 10, tile: [9, 0] },
      ],
    },
    {
      id: 'heilung',
      name: 'Heilung',
      place: 'Test',
      map: 'arena',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [{ template: 'heiler_test', level: 10, tile: [9, 0] }],
      reinforcement: [
        { round: 1, template: 'geschriebener_soldat', level: 5, count: 2, tiles: [[8, 4]] },
        { round: 1, template: 'geschriebener_soldat', level: 5, count: 1, zone: 'tor', condition: 'wenn jemand das Tor öffnet' },
        { round: 3, template: 'geschriebener_soldat', level: 5, count: 1, tiles: [[9, 3]] },
      ],
    },
    {
      id: 'ki',
      name: 'KI',
      place: 'Test',
      map: 'arena',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [
        { template: 'geschriebener_soldat', level: 30, tile: [3, 1], behavior: 'attack', name: 'Angreifer' },
        { template: 'geschriebener_soldat', level: 30, tile: [9, 0], behavior: 'hold', name: 'Halter' },
        { template: 'geschriebener_soldat', level: 30, tile: [9, 2], behavior: 'ignore', name: 'Zuschauer' },
        { template: 'geschriebener_soldat', level: 30, tile: [9, 3], behavior: 'guard_area', name: 'Wache' },
        { template: 'geschriebener_soldat', level: 30, tile: [9, 1], behavior: 'attack', name: 'Läufer' },
      ],
    },
  ],
})
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }

function game(commands: Command[], start: GameState = emptyState(), rng = seededRng(5)) {
  let gameState = start
  const all: GameEvent[] = []
  for (const b of commands) {
    const r = executeCommand(c, gameState, GM_ROLE, b, rng)
    if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
    for (const e of r.events) gameState = apply(gameState, e)
    all.push(...r.events)
  }
  return { state: gameState, all: all }
}
const enemyId = (s: GameState, name: string) => Object.values(s.units).find((e) => e.name === name)!.id

describe('Auren (E-83)', () => {
  it('„Gleichtakt“: benachbarte Geschriebene bekommen Treffer +5, entfernte nicht, sich selbst nie', () => {
    const { state: gameState } = game([{ type: 'start_encounter', encounter: 'aura', participants: ['bram'] }])
    const [a, b, ranged] = ['g1', 'g2', 'g3'].map((id) => gameState.units[id]!)
    expect(aurasBonus(c, gameState, a!.id, combatUnit(c, gameState, a!.id).tags).hit).toBe(5)
    expect(aurasBonus(c, gameState, ranged!.id, combatUnit(c, gameState, ranged!.id).tags).hit ?? 0).toBe(0)
    // Wird der Nachbar besiegt, fällt die Aura weg
    const without = apply(gameState, { type: 'gm/unit', id: b!.id, patch: { active: false, status: 'fallen' } })
    expect(aurasBonus(c, without, a!.id, combatUnit(c, without, a!.id).tags).hit ?? 0).toBe(0)
    // und steckt in der Kampfeinheit (also in Vorhersage und Kampf)
    expect(combatUnit(c, gameState, a!.id).bonus?.hit).toBe((combatUnit(c, without, a!.id).bonus?.hit ?? 0) + 5)
  })
})

describe('Phasen-Effekte und Verstärkung (E-80, E-83)', () => {
  it('„Erneuerung“ heilt zu Beginn der eigenen Phase 10 % der max HP', () => {
    let { state: gameState } = game([{ type: 'start_encounter', encounter: 'heilung', participants: ['bram'] }])
    gameState = apply(gameState, { type: 'gm/unit', id: 'g1', patch: { hp: 1 } })
    const max = gameState.units.g1!.maxHp
    const r = game([{ type: 'end_phase' }], gameState)
    const effect = r.all.find((e) => e.type === 'phase/effects') as Extract<GameEvent, { type: 'phase/effects' }>
    expect(effect.changes[0]).toMatchObject({ id: 'g1', hp: 1 + Math.floor(max / 10), reason: expect.stringMatching(/Erneuerung/) })
    expect(r.state.units.g1!.hp).toBe(1 + Math.floor(max / 10))
  })

  it('Verstärkung ohne Bedingung kommt zu Beginn der Gegnerphase ihrer Runde, auf freie Felder; mit Bedingung bleibt sie bei der SL', () => {
    const start = game([{ type: 'start_encounter', encounter: 'heilung', participants: ['bram'] }]).state
    const wait = Object.values(start.units).filter((e) => e.status === 'awaiting_deployment')
    expect(wait).toHaveLength(4)
    const r = game([{ type: 'end_phase' }], start)
    const an = r.all.find((e) => e.type === 'reinforcement/arrived') as Extract<GameEvent, { type: 'reinforcement/arrived' }>
    expect(an.units).toHaveLength(2)
    const tiles = an.units.map((x) => `${x.x},${x.y}`)
    expect(tiles[0]).toBe('8,4')
    expect(new Set(tiles).size).toBe(2) // zweite Einheit auf ein anderes Feld
    expect(tiles[1]).not.toBe('9,4') // Mauer ist nicht betretbar
    const stillThere = Object.values(r.state.units).filter((e) => e.status === 'awaiting_deployment')
    expect(stillThere.map((e) => e.use)).toEqual(expect.arrayContaining([{ round: 1, condition: 'wenn jemand das Tor öffnet' }, { round: 3 }]))
  })
})

describe('Gegnerphase: Vorschläge (E-78, E-79)', () => {
  const enemyPhase = () => {
    const s = game([{ type: 'start_encounter', encounter: 'ki', participants: ['bram', 'ysolde'] }]).state
    return game([{ type: 'end_phase' }], s).state
  }

  it('je nach Verhalten: angreifen, halten, ignorieren, Bereich bewachen, vorrücken', () => {
    const s = enemyPhase()
    const v = (name: string) => enemySuggestion(c, s, enemyId(s, name))!
    expect(v('Angreifer').attack).not.toBeNull()
    expect(v('Angreifer').text).toMatch(/greift (Bram|Ysolde) an/)
    expect(v('Halter')).toMatchObject({ attack: null, tile: [9, 0], text: expect.stringMatching(/hält die Stellung/) })
    expect(v('Zuschauer')).toMatchObject({ attack: null, text: 'greift nicht ein' })
    expect(v('Wache')).toMatchObject({ attack: null, tile: [9, 3], text: 'bewacht seinen Bereich' })
    const runner = v('Läufer')
    expect(runner.tile[0]).toBeLessThan(9) // rückt näher
  })

  it('Gegner greifen niemanden am Boden an', () => {
    let s = enemyPhase()
    for (const id of ['figur:bram', 'figur:ysolde'])
      s = apply(s, { type: 'gm/unit', id, patch: { downed: { kind: 'countdown', remaining: 2, carried: false }, hp: 0 } })
    expect(enemySuggestion(c, s, enemyId(s, 'Angreifer'))!.attack).toBeNull()
  })

  it('„Alle ausführen“ zieht jeden offenen Gegner genau einmal; „Rückgängig“ geht Ereignis für Ereignis zurück', () => {
    const s = enemyPhase()
    expect(openEnemies(s)).toHaveLength(5)
    const r = executeCommand(c, s, GM_ROLE, { type: 'enemy_turn' }, seededRng(9))
    if (!r.ok) throw new Error(r.error)
    let after = s
    for (const e of r.events) after = apply(after, e)
    expect(openEnemies(after)).toHaveLength(0)
    expect(r.events.filter((e) => e.type === 'combat').length).toBeGreaterThanOrEqual(1)
    expect(executeCommand(c, after, GM_ROLE, { type: 'enemy_turn' }, seededRng(1))).toMatchObject({ ok: false })
    // nur in der Gegnerphase, nur die SL
    expect(
      executeCommand(c, game([{ type: 'start_encounter', encounter: 'ki', participants: ['bram'] }]).state, GM_ROLE, { type: 'enemy_turn' }, seededRng(1)),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/Gegnerphase/) })
    expect(executeCommand(c, s, { role: 'player', id: 'p1', name: 'P' }, { type: 'enemy_turn' }, seededRng(1)).ok).toBe(false)
    // Reducer ist rein: ohne die letzten Ereignisse wieder der Stand davor
    const all = [...game([{ type: 'start_encounter', encounter: 'ki', participants: ['bram', 'ysolde'] }, { type: 'end_phase' }]).all, ...r.events]
    expect(build(all.slice(0, -r.events.length)).units).toEqual(s.units)
  })
})

describe('Siegbedingungen (E-84)', () => {
  it('Standard „alle besiegen“ zählt erstarrte mit; „besiegen“ nur die Vorlage; Feld erreichen mit Frist; Überleben', async () => {
    const { victoryState } = await import('../encounter/victory.ts')
    const c2 = loadContent({
      ...core,
      maps: [
        {
          id: 'platz',
          name: 'Platz',
          legend: { '.': 'ebene' },
          rows: ['......', '......'],
          description: '-',
          zones: [
            {
              id: 'start',
              name: 'Start',
              kind: 'start',
              tiles: [
                [0, 0],
                [0, 1],
              ],
            },
            {
              id: 'target',
              name: 'Das Tor',
              kind: 'target',
              tiles: [
                [5, 0],
                [5, 1],
              ],
            },
          ],
        },
      ],
      encounters: [
        {
          id: 's',
          name: 'S',
          place: '-',
          map: 'platz',
          difficulty: 'easy',
          startZones: ['start'],
          victoryCondition: 'Text für die SL',
          enemies: [
            { template: 'geschriebener_soldat', level: 1, tile: [3, 0] },
            { template: 'vollstrecker', level: 1, tile: [3, 1] },
          ],
          victory: [
            { kind: 'reach_tile', zone: 'target', who: 'all', untilRound: 2 },
            { kind: 'defeat_target', template: 'vollstrecker' },
            { kind: 'survive', rounds: 3 },
          ],
        },
        {
          id: 'd',
          name: 'D',
          place: '-',
          map: 'platz',
          difficulty: 'easy',
          startZones: ['start'],
          victoryCondition: '-',
          enemies: [{ template: 'geschriebener_soldat', level: 1, tile: [3, 0] }],
        },
      ],
    })
    const start = (id: string) => {
      const r = executeCommand(c2, emptyState(), GM_ROLE, { type: 'start_encounter', encounter: id, participants: ['bram', 'ysolde'] }, seededRng(1))
      if (!r.ok) throw new Error(r.error)
      return r.events.reduce(apply, emptyState())
    }
    // Standard
    let d = start('d')
    expect(victoryState(c2, d)!.rows).toEqual([{ text: 'Alle Gegner besiegen', progress: '0/1 besiegt', fulfilled: false }])
    d = apply(d, { type: 'gm/unit', id: 'g1', patch: { torpor: 4 } })
    expect(victoryState(c2, d)!.fulfilled).toBe(true)
    // Mehrere Bedingungen
    let s = start('s')
    const st = victoryState(c2, s)!
    expect(st.rows.map((z) => z.text)).toEqual([
      'Alle Figuren: Das Tor erreichen bis zum Ende von Runde 2',
      'Vollstrecker besiegen',
      'Bis zum Ende von Runde 3 durchhalten',
    ])
    expect(st.fulfilled).toBe(false)
    s = apply(s, { type: 'gm/unit', id: 'figur:bram', patch: { x: 5, y: 0 } })
    expect(victoryState(c2, s)!.rows[0]).toMatchObject({ progress: '1/2 dort · Runde 1/2', fulfilled: false })
    s = apply(s, { type: 'gm/unit', id: 'figur:ysolde', patch: { x: 5, y: 1 } })
    expect(victoryState(c2, s)!.rows[0]!.fulfilled).toBe(true)
    // Frist vorbei → nicht mehr erfüllt; „besiegen“ gilt nur für die Vorlage
    s = { ...s, round: 3 }
    expect(victoryState(c2, s)!.rows[0]!.fulfilled).toBe(false)
    s = apply(s, { type: 'gm/unit', id: 'g1', patch: { active: false, status: 'fallen' } })
    expect(victoryState(c2, s)!.rows[1]!.fulfilled).toBe(false)
    s = apply(s, { type: 'gm/unit', id: 'g2', patch: { active: false, status: 'fallen' } })
    expect(victoryState(c2, s)!.rows[1]).toMatchObject({ progress: 'besiegt', fulfilled: true })
    expect(victoryState(c2, { ...s, round: 4 })!.rows[2]!.fulfilled).toBe(true)
  })

  it('ungültige Siegbedingungen meldet die Prüfung', () => {
    expect(() =>
      loadContent({
        ...core,
        maps: [
          { id: 'k', name: 'K', legend: { '.': 'ebene' }, rows: ['..'], description: '-', zones: [{ id: 'a', name: 'A', kind: 'start', tiles: [[0, 0]] }] },
        ],
        encounters: [
          {
            id: 'x',
            name: 'X',
            place: '-',
            map: 'k',
            difficulty: 'easy',
            startZones: ['a'],
            victoryCondition: '-',
            victory: [
              { kind: 'reach_tile', zone: 'doesnotexist' },
              { kind: 'defeat_target', template: 'vollstrecker' },
            ],
          },
        ],
      }),
    ).toThrow(/unbekannte Zone doesnotexist[\s\S]*vollstrecker kommt in dieser Begegnung nicht vor/)
  })
})
