import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { executeCommand } from './commands/execute.ts'
import { explorationRange, mapInFog, hiddenTiles } from './exploration.ts'
import { emptyState, SPONTANEOUS, type UnitState, type GameState } from './state.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'
import { apply } from './reducer/index.ts'

// Gang: Spalte 5 ist Mauer bis auf eine geschlossene Tür bei [5,1]; rechts davon der verdeckte Bereich „ost“
const core = coreWithCharacters()
const c = loadContent({
  ...core,
  maps: [
    {
      id: 'gang',
      name: 'Gang',
      kind: 'exploration',
      legend: { '.': 'ebene', '#': 'mauer' },
      description: '-',
      rows: ['.....#....', '..........', '.....#....', '.....#....'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ],
        },
        { id: 'ost', name: 'Ostkammer', kind: 'area', tiles: [6, 7, 8, 9].flatMap((x) => [0, 1, 2, 3].map((y) => [x, y] as [number, number])) },
      ],
      objects: [{ name: 'Tor', tile: [5, 1], kind: 'door', closed: true }],
    },
    {
      id: 'arena',
      name: 'Arena',
      legend: { '.': 'ebene' },
      description: '-',
      rows: ['....', '....'],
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
      ],
      objects: [],
    },
  ],
  encounters: [
    {
      id: 'ueberfall',
      name: 'Überfall',
      place: '-',
      map: 'gang',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [{ template: 'geschriebener_soldat', level: 1, tile: [8, 2] }],
    },
  ],
})
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const P1: Actor = { role: 'player', id: 'p1', name: 'Anna' }
const B = 'figur:bram'
const Y = 'figur:ysolde'

const attempt = (s: GameState, b: Command, who: Actor = GM_ROLE) => executeCommand(c, s, who, b, seededRng(2))
function run(s: GameState, b: Command, who: Actor = GM_ROLE): GameState {
  const r = attempt(s, b, who)
  if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
  return r.events.reduce(apply, s)
}
const change = (s: GameState, id: string, p: Partial<UnitState>): GameState => ({
  ...s,
  units: { ...s.units, [id]: { ...s.units[id]!, ...p } },
})

function explore(): GameState {
  let s = run(emptyState(), { type: 'assign', character: 'bram', player: 'p1' })
  s = run(s, { type: 'start_exploration', map: 'gang', participants: ['bram', 'ysolde'] })
  return s
}

describe('Erkundung (E-132)', () => {
  it('beginnt nur auf Erkundungskarten; die Helden stehen in der Startzone, ohne Begegnung', () => {
    expect(attempt(emptyState(), { type: 'start_exploration', map: 'arena' })).toMatchObject({ ok: false })
    const s = explore()
    expect(s.encounter).toBeNull()
    expect(s.map).toBe('gang')
    expect(s.exploration).toEqual({ map: 'gang', revealed: [], locked: false })
    expect(s.units[B]).toMatchObject({ x: 0, y: 0, playerId: 'p1' })
    expect(s.units[Y]).toMatchObject({ x: 0, y: 1 })
    expect(attempt(s, { type: 'start_encounter', encounter: 'ueberfall' })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'start_exploration', map: 'gang' })).toMatchObject({ ok: false })
  })

  it('frei ziehen ohne Züge: Wände, Türen und verdeckte Bereiche sperren; nur die eigene Figur', () => {
    let s = explore()
    expect(attempt(s, { type: 'explore_move', id: Y, x: 2, y: 2 }, P1)).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'explore_move', id: B, x: 7, y: 0 }, P1)).toMatchObject({ ok: false })
    s = run(s, { type: 'explore_move', id: B, x: 4, y: 3 }, P1)
    s = run(s, { type: 'explore_move', id: B, x: 4, y: 1 }, P1)
    expect(s.units[B]).toMatchObject({ x: 4, y: 1, hasMoved: false })
    // Tür öffnen: danach darf Bram gleich weiter (keine Züge)
    s = run(s, { type: 'interact', id: B, x: 5, y: 1 }, P1)
    expect(s.units[B]!.hasActed).toBe(false)
    s = run(s, { type: 'explore_move', id: B, x: 5, y: 1 }, P1)
    // Der Bereich ist noch verdeckt: Spieler kommen nicht hinein, die SL schon
    expect(hiddenTiles(c, s).has('6,1')).toBe(true)
    expect(explorationRange(c, s, B).has('6,1')).toBe(false)
    expect(explorationRange(c, s, B, true).has('6,1')).toBe(true)
    s = run(s, { type: 'reveal_area', area: 'ost', revealed: true })
    s = run(s, { type: 'explore_move', id: B, x: 9, y: 3 }, P1)
    expect(s.units[B]).toMatchObject({ x: 9, y: 3 })
    // Kein Kampf außerhalb des Kampfs
    expect(attempt(s, { type: 'wait', id: B }, P1)).toMatchObject({ ok: false, error: 'Das geht nur im Kampf.' })
    expect(attempt(s, { type: 'end_phase' })).toMatchObject({ ok: false })
    // SL hält die Bewegung an
    s = run(s, { type: 'lock_exploration', on: true })
    expect(attempt(s, { type: 'explore_move', id: B, x: 8, y: 3 }, P1)).toMatchObject({ ok: false })
    s = run(s, { type: 'explore_move', id: B, x: 8, y: 3 })
    expect(s.units[B]).toMatchObject({ x: 8, y: 3 })
  })

  it('Kampf hier: Begegnung der Karte plus Marken, alle bleiben stehen; Hinterhalt beginnt mit der Gegnerphase', () => {
    let s = explore()
    expect(attempt(s, { type: 'combat_here', starts: 'player' })).toMatchObject({ ok: false })
    s = run(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 2, x: 3, y: 3 })
    const marker = Object.values(s.units).find((e) => e.side === 'enemy')!
    expect(marker).toMatchObject({ x: 3, y: 3, active: true })
    expect(attempt(s, { type: 'combat_here', encounter: 'fremd', starts: 'player' })).toMatchObject({ ok: false })
    s = run(s, { type: 'combat_here', encounter: 'ueberfall', starts: 'enemy' })
    expect(s.encounter).toBe('ueberfall')
    expect(s.targetAnnouncement).toBe(true)
    expect(s.round).toBe(0)
    expect(s.phase).toBe('enemy')
    expect(s.units[B]).toMatchObject({ x: 0, y: 0 })
    const enemy = Object.values(s.units).filter((e) => e.side === 'enemy')
    expect(enemy).toHaveLength(2)
    expect(new Set(enemy.map((e) => e.id)).size).toBe(2)
    expect(enemy.find((e) => e.id !== marker.id)).toMatchObject({ x: 8, y: 2 })
    // Gekämpft wird im Bereich: er ist jetzt aufgedeckt
    expect(s.exploration!.revealed).toContain('ost')
    expect(attempt(s, { type: 'explore_move', id: B, x: 1, y: 1 })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'end_exploration' })).toMatchObject({ ok: false })
    s = run(s, { type: 'end_phase' })
    expect(s.phase).toBe('player')
    expect(s.round).toBe(1)
  })

  it('nach dem Kampf geht die Erkundung weiter: Positionen und HP bleiben, Besiegte sind weg, Erstarrung endet', () => {
    let s = explore()
    s = run(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 3, y: 3 })
    s = run(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 3, y: 0 })
    s = run(s, { type: 'combat_here', starts: 'player' })
    expect(s.encounter).toBe(SPONTANEOUS)
    // Spontan: keine Zielansage, es geht sofort los
    expect(s.targetAnnouncement).toBe(false)
    const [g1, g2] = Object.values(s.units).filter((e) => e.side === 'enemy')
    s = change(s, g1!.id, { active: false, status: 'fallen', hp: 0 })
    s = change(s, B, { x: 2, y: 2, hp: 5, torpor: 2, hasMoved: true, hasActed: true })
    s = run(s, { type: 'end_encounter' })
    expect(s.encounter).toBeNull()
    expect(s.map).toBe('gang')
    expect(s.exploration).toBeTruthy()
    expect(s.units[g1!.id]).toBeUndefined()
    expect(s.units[g2!.id]).toMatchObject({ x: 3, y: 0, active: true })
    expect(s.units[B]).toMatchObject({ x: 2, y: 2, hp: 5, torpor: 0, hasMoved: false, hasActed: false })
    expect(s.characters).toEqual({})
    // Marke entfernen, Lager: volle HP auf der Karte
    s = run(s, { type: 'remove_marker', id: g2!.id })
    expect(s.units[g2!.id]).toBeUndefined()
    s = run(s, { type: 'make_camp' })
    expect(s.units[B]!.hp).toBe(s.units[B]!.maxHp)
    expect(s.units[B]!.hp).toBeGreaterThan(5)
  })

  it('Erkundung beenden: das Kapitel merkt sich HP der freigegebenen Figuren; Karte und Einheiten sind weg', () => {
    let s = explore()
    s = run(s, { type: 'place_marker', character: 'tavi', x: 2, y: 0 })
    expect(s.units['figur:tavi']).toMatchObject({ x: 2, y: 0, side: 'player' })
    expect(attempt(s, { type: 'place_marker', character: 'tavi', x: 2, y: 1 })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 5, y: 0 })).toMatchObject({ ok: false })
    s = run(s, { type: 'end_exploration' })
    expect(s).toMatchObject({ exploration: null, map: null, encounter: null, units: {} })
  })
})

describe('Nebel für Spieler (E-132)', () => {
  it('verdeckte Felder werden „unbekannt“, Objekte darauf fallen weg; nach dem Aufdecken ist alles da', () => {
    const k = c.maps.get('gang')!
    const n = mapInFog(k, [], new Set(['start']))
    expect(n.rows[0]).toBe('.....#????')
    expect(n.legend['?']).toBe('unbekannt')
    expect(n.zones.find((z) => z.id === 'ost')!.name).toBe('Verdeckt')
    expect(n.objects).toHaveLength(1) // Tür bei [5,1] liegt außerhalb des Bereichs
    expect(mapInFog(k, ['ost'])).toBe(k)
    expect(mapInFog(c.maps.get('arena')!, [])).toBe(c.maps.get('arena'))
    // Die maskierte Karte lädt (wie im Browser)
    expect(() => loadContent({ ...core, maps: [n], encounters: [] })).not.toThrow()
  })
})
