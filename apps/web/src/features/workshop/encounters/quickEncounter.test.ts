import { describe, expect, it } from 'vitest'
import { coreData, loadContent, withOwnContent, type GameMap } from '@faden/content'
import { freeTiles, layOut, placeEnemies, suggestCount } from './quickEncounter.ts'

const c = loadContent(withOwnContent(coreData(), {}))
const map = (rows: string[], extra: Partial<GameMap> = {}): GameMap =>
  ({
    id: 'm',
    name: 'M',
    kind: 'battle',
    legend: { '.': 'ebene', '#': 'mauer' },
    rows,
    objects: [],
    zones: [{ id: 'start', name: 'Start', kind: 'start', tiles: [[0, 0]] }],
    description: '',
    ...extra,
  }) as unknown as GameMap

describe('quick encounter', () => {
  it('free tiles leave out walls, objects and the start zone', () => {
    const m = map(['.#.', '...'], { objects: [{ name: 'T', tile: [2, 0], kind: 'chest' }] as GameMap['objects'] })
    const free = freeTiles(c, m, [[0, 0]]).map((t) => t.join(','))
    expect(free).not.toContain('1,0')
    expect(free).not.toContain('2,0')
    expect(free).not.toContain('0,0')
    expect(free).toContain('1,1')
  })
  it('places enemies far from the start, on distinct free tiles', () => {
    const m = map(['..........', '..........', '..........'])
    const t = placeEnemies(c, m, ['start'], 3)
    expect(t).toHaveLength(3)
    expect(new Set(t.map((x) => x.join(','))).size).toBe(3)
    for (const [x, y] of t) expect(x + y).toBeGreaterThanOrEqual(3)
  })
  it('places fewer enemies than wanted only when the map is full', () => {
    expect(placeEnemies(c, map(['..']), ['start'], 5)).toHaveLength(1)
  })
  it('suggests a count from the difficulty target, between 1 and the maximum', () => {
    const template = { id: 'g' }
    const enemies = { enemies: new Map([['g', { role: 'standard' }]]) } as never
    expect(suggestCount(enemies, { template: template.id, level: 10 }, 'medium', 40)).toBe(5)
    expect(suggestCount(enemies, { template: template.id, level: 10 }, 'medium', 1)).toBe(1)
    expect(suggestCount(enemies, { template: template.id, level: 1 }, 'hard', 1000, 6)).toBe(6)
  })
  it('lays out one entry per enemy with an attack behaviour', () => {
    const m = map(['.....', '.....'])
    const out = layOut(
      c,
      m,
      ['start'],
      [
        { template: 'x', level: 3 },
        { template: 'y', level: 4 },
      ],
    )
    expect(out.map((e) => e.template)).toEqual(['x', 'y'])
    expect(out.every((e) => e.behavior === 'attack')).toBe(true)
  })
})
