import { describe, expect, it } from 'vitest'
import { seededRng, type Rng } from '@faden/shared'
import { forecast } from '@faden/rules'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { type GameEvent } from './events.ts'
import { executeCommand } from './commands/execute.ts'
import { moveRange, combatUnit, movOfUnit } from './units.ts'
import { enemySuggestion } from './encounter/enemyAi.ts'
import { emptyState, type GameState } from './state.ts'
import { hasStatus, nextPhaseEnd } from './statuses.ts'
import { activeAbilities } from './combat/abilities.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'
import { attackForecast } from './combat/attack.ts'
import { apply } from './reducer/index.ts'

const core = coreWithCharacters()
const c = loadContent({
  ...core,
  maps: [
    {
      id: 'feld',
      name: 'Feld',
      legend: { '.': 'ebene', A: 'abgrund' },
      rows: ['..........', '..........', 'A.........', '..........', '..........'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 0],
          ],
        },
      ],
      description: 'Test',
    },
  ],
  encounters: [
    {
      id: 'test',
      name: 'Test',
      place: 'Test',
      map: 'feld',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [
        { template: 'treibender', level: 30, tile: [9, 4] }, // g1
        { template: 'gewissheitswaechter', level: 38, tile: [9, 3] }, // g2
        { template: 'hohlgaenger', level: 36, tile: [9, 2] }, // g3
        { template: 'traumfresser', level: 34, tile: [9, 1] }, // g4
        { template: 'erfahrene_stille_hand', level: 34, tile: [8, 4] }, // g5
        { template: 'herold_der_stille', level: 40, tile: [8, 3] }, // g6
        { template: 'vollstrecker', level: 38, tile: [8, 2] }, // g7
        { template: 'verhuellter_mund', level: 38, tile: [7, 4] }, // g8
        { template: 'wunschbrunnen', level: 38, tile: [7, 3] }, // g9
      ],
    },
  ],
})
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const ALWAYS: Rng = () => 0 // jeder Wurf eine 1: trifft, krit, löst aus

function game(commands: Command[], start: GameState = emptyState(), rng: Rng = seededRng(3)) {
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
const start = () => game([{ type: 'start_encounter', encounter: 'test', participants: ['ysolde', 'bram', 'nima', 'tavi'] }]).state
const set = (s: GameState, id: string, x: number, y: number) => apply(s, { type: 'gm/unit', id, patch: { x, y } })
const chance = (s: GameState, a: string, d: string) => {
  const fc = attackForecast(c, s, a, d)
  if (typeof fc === 'string') throw new Error(fc)
  return fc.attacker.status?.find((z) => z.status === 'torpor')?.chance
}

describe('Zustände per Treffer (E-95)', () => {
  it('Erstarrender Griff: Chance = 30 + ⌊(Mag − Res)/2⌋ steht in der Vorhersage; Brams Laterne senkt sie für ihn und Nachbarn um 20', () => {
    let s = set(set(set(start(), 'g1', 5, 2), 'figur:ysolde', 5, 1), 'figur:bram', 8, 0)
    const t = combatUnit(c, s, 'g1')
    const y = combatUnit(c, s, 'figur:ysolde')
    const raw = 30 + Math.floor((t.stats.mag - y.stats.res) / 2)
    expect(chance(s, 'g1', 'figur:ysolde')).toBe(raw)
    // Bram neben Ysolde: Laterne
    s = set(s, 'figur:bram', 4, 1)
    expect(chance(s, 'g1', 'figur:ysolde')).toBe(Math.max(0, raw - 20))
    // auch für Bram selbst
    const b = combatUnit(c, s, 'figur:bram')
    s = set(s, 'g1', 4, 2)
    expect(chance(s, 'g1', 'figur:bram')).toBe(Math.max(0, 30 + Math.floor((t.stats.mag - b.stats.res) / 2) - 20))
  })

  it('ein Treffer, der auslöst, erhöht die Erstarrung des Ziels', () => {
    const s = set(set(start(), 'g1', 5, 2), 'figur:ysolde', 5, 1)
    const r = game([{ type: 'attack', id: 'g1', target: 'figur:ysolde' }], apply(s, { type: 'phase/changed', phase: 'enemy', round: 1, downed: [] }), ALWAYS)
    const combat = r.all.find((e) => e.type === 'combat') as Extract<GameEvent, { type: 'combat' }>
    expect(combat.strikes[0]!.status).toEqual([{ status: 'torpor', levels: 1 }])
    expect(r.state.units['figur:ysolde']!.torpor).toBe(1)
  })

  it('Wegstoßen: 1 Feld zurück; steht dahinter der Abgrund, stürzt das Ziel', () => {
    let s = apply(start(), { type: 'phase/changed', phase: 'enemy', round: 1, downed: [] })
    s = set(set(s, 'g2', 3, 3), 'figur:nima', 2, 3)
    let r = game([{ type: 'attack', id: 'g2', target: 'figur:nima' }], s, ALWAYS)
    const nima = r.state.units['figur:nima']!
    if (nima.hp > 0) expect([nima.x, nima.y]).toEqual([1, 3])
    // Bram vor dem Abgrund (0,2) – Nima aus dem Weg
    s = set(set(set(s, 'figur:nima', 6, 0), 'g2', 2, 2), 'figur:bram', 1, 2)
    r = game([{ type: 'attack', id: 'g2', target: 'figur:bram' }], s, ALWAYS)
    const bram = r.state.units['figur:bram']!
    expect([bram.x, bram.y]).toEqual([0, 2])
    expect(bram.hp).toBe(0)
    expect(bram.downed).not.toBeNull()
  })
})

describe('Zustände mit Dauer, Mov und Auren (E-99)', () => {
  it('festgesetzt bis zum Ende der nächsten eigenen Phase: Mov 0, danach wieder frei', () => {
    let s = start()
    s = apply(s, { type: 'phase/changed', phase: 'enemy', round: 1, downed: [] })
    const until = nextPhaseEnd(s, 'player')
    expect(until).toEqual({ round: 2, phase: 'player' })
    s = apply(s, { type: 'unit/status', id: 'figur:nima', statuses: [{ kind: 'rooted', until: until }] })
    expect(movOfUnit(c, s.units['figur:nima']!, s)).toBe(0)
    s = game([{ type: 'end_phase' }], s).state // → Runde 2, Spielerphase
    expect(hasStatus(s.units['figur:nima']!, 'rooted')).toBe(true)
    expect([...moveRange(c, s, 'figur:nima').keys()]).toEqual([`${s.units['figur:nima']!.x},${s.units['figur:nima']!.y}`])
    s = game([{ type: 'end_phase' }], s).state // Ende der Spielerphase
    expect(hasStatus(s.units['figur:nima']!, 'rooted')).toBe(false)
    expect(movOfUnit(c, s.units['figur:nima']!, s)).toBeGreaterThan(0)
  })

  it('Mov-Auren: Hohlgänger (Nachbarn −2) und Gewissheit (2 Felder −2) wirken auf Gegner', () => {
    let s = set(start(), 'figur:nima', 5, 0)
    const free = movOfUnit(c, s.units['figur:nima']!, s)
    s = set(s, 'g3', 5, 1)
    expect(movOfUnit(c, s.units['figur:nima']!, s)).toBe(free - 2)
    s = set(s, 'g2', 7, 0)
    expect(movOfUnit(c, s.units['figur:nima']!, s)).toBe(free - 4)
  })

  it('Körperlos: physischer Schaden halbiert', () => {
    const s = set(set(start(), 'g4', 5, 2), 'figur:bram', 5, 1)
    const fc = attackForecast(c, s, 'figur:bram', 'g4')
    if (typeof fc === 'string') throw new Error(fc)
    const without = { ...combatUnit(c, s, 'g4'), effects: combatUnit(c, s, 'g4').effects!.filter((e) => !(e.type === 'rule' && e.rule === 'incorporeal')) }
    const full = forecast(combatUnit(c, s, 'figur:bram'), without, 1)
    expect(fc.attacker.damage).toBe(Math.floor(full.attacker.damage / 2))
  })

  it('Auren mit Werten (Bindung): Gegner neben Tavi hat Dex −3, sonst nicht', () => {
    const far = set(set(start(), 'g1', 8, 8), 'figur:tavi', 5, 1)
    const near = set(set(start(), 'g1', 5, 2), 'figur:tavi', 5, 1)
    expect(combatUnit(c, near, 'g1').stats.dex).toBe(Math.max(0, combatUnit(c, far, 'g1').stats.dex - 3))
  })
})

describe('Canto und Doppelzug (E-99)', () => {
  it('Verschwinden: nach dem Angriff 2 Felder Restbewegung, dann ist Schluss', () => {
    let s = apply(start(), { type: 'phase/changed', phase: 'enemy', round: 1, downed: [] })
    s = set(set(s, 'g5', 5, 2), 'figur:bram', 5, 1)
    // Der Gegenangriff darf den Angreifer nicht besiegen (Brams Vergeltungsschlag würfelt mit)
    s = { ...s, units: { ...s.units, g5: { ...s.units.g5!, hp: 300, maxHp: 300 } } }
    const r = game([{ type: 'attack', id: 'g5', target: 'figur:bram' }], s)
    expect(r.all).toContainEqual({ type: 'unit/rest', id: 'g5', rest: 2 })
    const area = moveRange(c, r.state, 'g5')
    expect(area.size).toBeGreaterThan(1)
    expect(Math.max(...area.values())).toBeLessThanOrEqual(2)
    const r2 = game([{ type: 'move', id: 'g5', x: 7, y: 2 }], r.state)
    expect(r2.state.units.g5!.rest).toBe(0)
    expect(moveRange(c, r2.state, 'g5').size).toBe(1)
  })

  it('Der Herold handelt zweimal je Gegnerphase', () => {
    let s = game([{ type: 'end_phase' }], start()).state
    expect(s.units.g6!.turnsLeft).toBe(1)
    s = game([{ type: 'wait', id: 'g6' }], s).state
    expect(s.units.g6!.hasActed).toBe(false)
    s = game([{ type: 'wait', id: 'g6' }], s).state
    expect(s.units.g6!.hasActed).toBe(true)
    expect(() => game([{ type: 'wait', id: 'g6' }], s)).toThrow(/schon gehandelt/)
    // nächste Gegnerphase: wieder zwei
    s = game([{ type: 'end_phase' }, { type: 'end_phase' }], s).state
    expect(s.units.g6!.turnsLeft).toBe(1)
  })
})

describe('Aktive Fähigkeiten mit Wirkung und Nutzungen (E-97, E-98)', () => {
  const enemyPhase = (s: GameState) => apply(s, { type: 'phase/changed', phase: 'enemy', round: s.round, downed: [] })

  it('Wort der Ruhe: Ziel mit Chance in der Auswahl; Erfolg erhöht die Erstarrung', () => {
    const s = enemyPhase(set(set(start(), 'g6', 5, 3), 'figur:nima', 5, 0))
    const word = activeAbilities(c, s, 'g6').find((f) => f.id === 'wort_der_ruhe')!
    expect(word.targets).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'figur:nima', text: expect.stringMatching(/Erstarrung \+1: \d+ %/) })]))
    const r = game([{ type: 'use_ability', id: 'g6', ability: 'wort_der_ruhe', target: 'figur:nima' }], s, ALWAYS)
    expect(r.all[0]).toMatchObject({ type: 'action/effect', roll: { success: true } })
    expect(r.state.units['figur:nima']!.torpor).toBe(1)
    // Der Herold hat zwei Züge: danach darf er noch einmal
    expect(r.state.units.g6!.hasActed).toBe(false)
  })

  it('Tröstende Hand heilt einen Geschriebenen 15 HP', () => {
    let s = enemyPhase(set(start(), 'g7', 8, 1))
    s = apply(s, { type: 'gm/unit', id: 'g7', patch: { hp: 5 } })
    const r = game([{ type: 'use_ability', id: 'g6', ability: 'troestende_hand', target: 'g7' }], s)
    expect(r.state.units.g7!.hp).toBe(20)
  })

  it('Vorbestimmter Schlag: wer in seiner nächsten Phase stehen bleibt, nimmt 30 % seiner max HP; Abklingzeit 2 Runden', () => {
    let s = enemyPhase(set(start(), 'g7', 6, 0))
    s = game([{ type: 'use_ability', id: 'g7', ability: 'vorbestimmter_schlag', target: 'figur:bram' }], s).state
    expect(hasStatus(s.units['figur:bram']!, 'marked')).toBe(true)
    s = game([{ type: 'end_phase' }], s).state // Runde 2, Spielerphase: Bram bleibt stehen
    const before = s.units['figur:bram']!.hp
    const r = game([{ type: 'end_phase' }], s)
    expect(r.all[0]).toMatchObject({
      type: 'phase/effects',
      changes: [expect.objectContaining({ id: 'figur:bram', reason: expect.stringMatching(/Vorbestimmter Schlag/) })],
    })
    expect(r.state.units['figur:bram']!.hp).toBe(before - Math.floor((r.state.units['figur:bram']!.maxHp * 30) / 100))
    expect(hasStatus(r.state.units['figur:bram']!, 'marked')).toBe(false)
    expect(activeAbilities(c, r.state, 'g7').find((f) => f.id === 'vorbestimmter_schlag')?.locked).toBe('wieder ab Runde 3')
  })
})

describe('Gambits, Wolken und Phasen-Wirkungen (E-96, E-98)', () => {
  const enemyPhase = (s: GameState) => apply(s, { type: 'phase/changed', phase: 'enemy', round: s.round, downed: [] })

  it('Strahl der Gewissheit: Linie mit Vorschau je Ziel; Treffer machen Schaden und setzen fest; Abklingzeit', () => {
    let s = enemyPhase(set(set(set(start(), 'g2', 5, 2), 'figur:bram', 5, 1), 'figur:nima', 5, 0))
    const beam = activeAbilities(c, s, 'g2').find((f) => f.id === 'strahl_der_gewissheit')!
    expect(beam.automatic).toBe(true)
    const north = (beam.targets as Array<{ id: string; preview?: Array<{ id: string; damage: number | null }> }>).find((o) => o.id === 'n')!
    expect(north.preview?.map((v) => v.id).sort()).toEqual(['figur:bram', 'figur:nima'])
    const hp = { b: s.units['figur:bram']!.hp, n: s.units['figur:nima']!.hp }
    s = game([{ type: 'use_ability', id: 'g2', ability: 'strahl_der_gewissheit', target: 'n' }], s, ALWAYS).state
    expect(s.units['figur:nima']!.hp).toBe(hp.n - north.preview!.find((v) => v.id === 'figur:nima')!.damage!)
    expect(hasStatus(s.units['figur:nima']!, 'rooted')).toBe(true)
    expect(s.units['figur:bram']!.hp).toBeLessThanOrEqual(hp.b)
    expect(activeAbilities(c, s, 'g2').find((f) => f.id === 'strahl_der_gewissheit')!.locked).toBe('wieder ab Runde 3')
  })

  it('Predigt der Erlösung (Kegel): handlungsunfähig – außer unter Brams Laterne', () => {
    let s = enemyPhase(start())
    s = set(set(set(set(s, 'g6', 5, 3), 'figur:nima', 5, 1), 'figur:bram', 5, 0), 'figur:tavi', 7, 1)
    s = set(s, 'figur:ysolde', 4, 1)
    s = game([{ type: 'use_ability', id: 'g6', ability: 'predigt_der_erloesung', target: 'n' }], s, ALWAYS).state
    expect(hasStatus(s.units['figur:ysolde']!, 'incapacitated') || s.units['figur:ysolde']!.hp === 0).toBe(true)
    expect(hasStatus(s.units['figur:nima']!, 'incapacitated')).toBe(false) // Nachbar von Bram
    expect(hasStatus(s.units['figur:bram']!, 'incapacitated')).toBe(false) // Bram selbst
  })

  it('Kristallwolke: liegt 3 Runden; wer sie betritt oder darin eine Phase beginnt, würfelt auf Erstarrung; Treffer −10', () => {
    let s = enemyPhase(set(set(set(start(), 'g5', 6, 3), 'figur:ysolde', 6, 1), 'figur:nima', 4, 1))
    const hits = combatUnit(c, s, 'figur:ysolde').bonus?.hit ?? 0
    s = game([{ type: 'use_ability', id: 'g5', ability: 'kristallwolke_zuenden', target: '6,1' }], s).state
    expect(s.clouds).toHaveLength(1)
    expect(s.clouds![0]!.tiles).toHaveLength(9)
    expect(combatUnit(c, s, 'figur:ysolde').bonus?.hit).toBe(hits - 10)
    // Spielerphase Runde 2: Ysolde beginnt in der Wolke
    let r = game([{ type: 'end_phase' }], s, ALWAYS)
    expect(r.all).toContainEqual(expect.objectContaining({ type: 'unit/status', id: 'figur:ysolde', torpor: 1 }))
    // Nima betritt die Wolke
    r = game([{ type: 'move', id: 'figur:nima', x: 5, y: 1 }], r.state, ALWAYS)
    expect(r.state.units['figur:nima']!.torpor).toBe(1)
    // nach Runde 3 löst sie sich auf
    s = game([{ type: 'end_phase' }, { type: 'end_phase' }, { type: 'end_phase' }], r.state).state // Runde 3 Spieler
    expect(s.clouds).toHaveLength(1)
    s = game([{ type: 'end_phase' }, { type: 'end_phase' }], s).state // Runde 4
    expect(s.clouds).toHaveLength(0)
  })

  it('Sog und Ruf der Leere zu Beginn der Gegnerphase; Gewicht der Gewissheit zu Beginn der Spielerphase', () => {
    let s = set(set(start(), 'g9', 7, 0), 'figur:tavi', 7, 2)
    s = set(set(s, 'g6', 3, 3), 'figur:nima', 3, 2)
    let r = game([{ type: 'end_phase' }], s, ALWAYS) // Gegnerphase Runde 1
    expect(r.all).toContainEqual(expect.objectContaining({ type: 'unit/status', id: 'figur:tavi', reason: expect.stringMatching(/Sog/) }))
    expect(r.all.filter((e) => e.type === 'unit/appeared')).toHaveLength(1)
    expect(r.state.units['figur:tavi']!.torpor).toBe(1)
    r = game([{ type: 'end_phase' }], r.state, ALWAYS) // Spielerphase Runde 2
    expect(hasStatus(r.state.units['figur:nima']!, 'burdened')).toBe(true)
    const end = game([{ type: 'end_phase' }], r.state).state
    expect(hasStatus(end.units['figur:nima']!, 'burdened')).toBe(false)
  })
})

describe('Gegner-KI mit Fähigkeiten (E-98)', () => {
  it('Der Wächter wählt den Strahl, wenn er mehrere Erben in einer Linie trifft; „Alle ausführen“ setzt ihn ein', () => {
    let s = set(set(set(start(), 'g2', 5, 4), 'figur:bram', 5, 2), 'figur:nima', 5, 1)
    s = set(set(s, 'figur:ysolde', 5, 0), 'figur:tavi', 0, 4)
    s = apply(s, { type: 'phase/changed', phase: 'enemy', round: 1, downed: [] })
    const t0 = performance.now()
    const v = enemySuggestion(c, s, 'g2')
    const duration = performance.now() - t0
    expect(v?.ability?.id).toBe('strahl_der_gewissheit')
    expect(v?.text).toMatch(/Strahl der Gewissheit/)
    expect(duration).toBeLessThan(1500)
    const r = game([{ type: 'enemy_turn', id: 'g2' }], s)
    expect(r.all).toContainEqual(expect.objectContaining({ type: 'action/effect', from: 'g2', ability: 'strahl_der_gewissheit' }))
  })
})
