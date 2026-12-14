import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { executeCommand } from './commands/execute.ts'
import { explorationRange, mapInFog, hiddenTiles } from './exploration.ts'
import { emptyState, SPONTANEOUS, type UnitState, type GameState } from './state.ts'
import { type Actor } from './result.ts'
import { type Command } from './commands/types.ts'
import { apply } from './reducer/index.ts'

// Corridor: column 5 is a wall except for one closed door at [5,1]; to the right of it the hidden area "ost"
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

describe('Exploration (E-132)', () => {
  it('begins only on exploration maps; the heroes stand in the start zone, without an encounter', () => {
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

  it('move freely without turns: walls, doors and hidden areas block; only the own character', () => {
    let s = explore()
    expect(attempt(s, { type: 'explore_move', id: Y, x: 2, y: 2 }, P1)).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'explore_move', id: B, x: 7, y: 0 }, P1)).toMatchObject({ ok: false })
    s = run(s, { type: 'explore_move', id: B, x: 4, y: 3 }, P1)
    s = run(s, { type: 'explore_move', id: B, x: 4, y: 1 }, P1)
    expect(s.units[B]).toMatchObject({ x: 4, y: 1, hasMoved: false })
    // Open door: afterwards Bram may continue right away (no turns)
    s = run(s, { type: 'interact', id: B, x: 5, y: 1 }, P1)
    expect(s.units[B]!.hasActed).toBe(false)
    s = run(s, { type: 'explore_move', id: B, x: 5, y: 1 }, P1)
    // The area is still hidden: players cannot enter, the GM can
    expect(hiddenTiles(c, s).has('6,1')).toBe(true)
    expect(explorationRange(c, s, B).has('6,1')).toBe(false)
    expect(explorationRange(c, s, B, true).has('6,1')).toBe(true)
    s = run(s, { type: 'reveal_area', area: 'ost', revealed: true })
    s = run(s, { type: 'explore_move', id: B, x: 9, y: 3 }, P1)
    expect(s.units[B]).toMatchObject({ x: 9, y: 3 })
    // No fight outside of combat
    expect(attempt(s, { type: 'wait', id: B }, P1)).toMatchObject({ ok: false, error: 'Das geht nur im Kampf.' })
    expect(attempt(s, { type: 'end_phase' })).toMatchObject({ ok: false })
    // GM stops the movement
    s = run(s, { type: 'lock_exploration', on: true })
    expect(attempt(s, { type: 'explore_move', id: B, x: 8, y: 3 }, P1)).toMatchObject({ ok: false })
    s = run(s, { type: 'explore_move', id: B, x: 8, y: 3 })
    expect(s.units[B]).toMatchObject({ x: 8, y: 3 })
  })

  it('Fight here: the encounter of the map plus markers, everyone stays put; ambush begins with the enemy phase', () => {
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
    // Fighting takes place in the area: it is now revealed
    expect(s.exploration!.revealed).toContain('ost')
    expect(attempt(s, { type: 'explore_move', id: B, x: 1, y: 1 })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'end_exploration' })).toMatchObject({ ok: false })
    s = run(s, { type: 'end_phase' })
    expect(s.phase).toBe('player')
    expect(s.round).toBe(1)
  })

  it('after the fight the exploration continues: positions and HP stay, the defeated are gone, torpor ends', () => {
    let s = explore()
    s = run(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 3, y: 3 })
    s = run(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 3, y: 0 })
    s = run(s, { type: 'combat_here', starts: 'player' })
    expect(s.encounter).toBe(SPONTANEOUS)
    // Spontaneous: no target announcement, it starts right away
    expect(s.targetAnnouncement).toBe(false)
    const [g1, g2] = Object.values(s.units).filter((e) => e.side === 'enemy')
    s = change(s, g1!.id, { active: false, status: 'fallen', hp: 0 })
    s = change(s, B, { x: 2, y: 2, hp: 5, counters: { torpor: 2 }, hasMoved: true, hasActed: true })
    s = run(s, { type: 'end_encounter' })
    expect(s.encounter).toBeNull()
    expect(s.map).toBe('gang')
    expect(s.exploration).toBeTruthy()
    expect(s.units[g1!.id]).toBeUndefined()
    expect(s.units[g2!.id]).toMatchObject({ x: 3, y: 0, active: true })
    expect(s.units[B]).toMatchObject({ x: 2, y: 2, hp: 5, counters: {}, hasMoved: false, hasActed: false })
    expect(s.characters).toEqual({})
    // Remove marker, camp: full HP on the map
    s = run(s, { type: 'remove_marker', id: g2!.id })
    expect(s.units[g2!.id]).toBeUndefined()
    s = run(s, { type: 'make_camp' })
    expect(s.units[B]!.hp).toBe(s.units[B]!.maxHp)
    expect(s.units[B]!.hp).toBeGreaterThan(5)
  })

  it('End exploration: the chapter remembers HP of the released characters; map and units are gone', () => {
    let s = explore()
    s = run(s, { type: 'place_marker', character: 'tavi', x: 2, y: 0 })
    expect(s.units['figur:tavi']).toMatchObject({ x: 2, y: 0, side: 'player' })
    expect(attempt(s, { type: 'place_marker', character: 'tavi', x: 2, y: 1 })).toMatchObject({ ok: false })
    expect(attempt(s, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 5, y: 0 })).toMatchObject({ ok: false })
    s = run(s, { type: 'end_exploration' })
    expect(s).toMatchObject({ exploration: null, map: null, encounter: null, units: {} })
  })
})

describe('Fog for players (E-132)', () => {
  it('hidden tiles become "unbekannt" (unknown), objects on them are dropped; after revealing everything is there', () => {
    const k = c.maps.get('gang')!
    const n = mapInFog(k, [], new Set(['start']))
    expect(n.rows[0]).toBe('.....#????')
    expect(n.legend['?']).toBe('unbekannt')
    expect(n.zones.find((z) => z.id === 'ost')!.name).toBe('Verdeckt')
    expect(n.objects).toHaveLength(1) // door at [5,1] lies outside the area
    expect(mapInFog(k, ['ost'])).toBe(k)
    expect(mapInFog(c.maps.get('arena')!, [])).toBe(c.maps.get('arena'))
    // The masked map loads (as in the browser)
    expect(() => loadContent({ ...core, maps: [n], encounters: [] })).not.toThrow()
  })
})
