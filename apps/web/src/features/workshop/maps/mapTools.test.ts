import { describe, expect, it } from 'vitest'
import { MapSchema, type Encounter, type GameMap } from '@faden/content'
import { moveEncounter, fillTiles, terrainAt, resize, idFromName, emptyMap, paint, toggleObject, rectTiles, charFor, toggleZoneTile } from './mapTools.ts'

const base = () => emptyMap('test', 'Test', 4, 3)

describe('workshop tools', () => {
  it('empty map is valid', () => {
    expect(MapSchema.safeParse(base()).success).toBe(true)
    expect(base().rows).toEqual(['....', '....', '....'])
  })

  it('painting sets tiles and uses the default legend', () => {
    const k = paint(
      base(),
      [
        [0, 0],
        [3, 2],
        [9, 9],
      ],
      'mauer',
    )
    expect(k.rows).toEqual(['#...', '....', '...#'])
    expect(terrainAt(k, [3, 2])).toBe('mauer')
  })

  it('painting without a change returns the same map (no empty undo step)', () => {
    const k = base()
    expect(paint(k, [[0, 0]], 'ebene')).toBe(k)
  })

  it('if a terrain type is missing from the legend, a free character is added', () => {
    const k = { ...base(), legend: { '.': 'ebene' } }
    const { map, char } = charFor(k, 'wald')
    expect(char).toBe('W')
    expect(map.legend.W).toBe('wald')
    const second = charFor({ ...k, legend: { '.': 'ebene', W: 'mauer' } }, 'wald')
    expect(second.char).not.toBe('W')
  })

  it('rectangle in any direction', () => {
    expect(rectTiles([2, 1], [1, 0])).toEqual([
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ])
  })

  it('fill stays within the connected area', () => {
    let k = paint(
      base(),
      [
        [1, 0],
        [1, 1],
        [1, 2],
      ],
      'mauer',
    ) // wall in column 1
    const tiles = fillTiles(k, [0, 0])
    expect(tiles).toHaveLength(3)
    k = paint(k, tiles, 'abgrund')
    expect(k.rows).toEqual(['~#..', '~#..', '~#..'])
  })

  it('resizing: adding at top/left shifts zones and objects, cropping removes them', () => {
    let k = base()
    k = {
      ...k,
      zones: [
        {
          id: 'z',
          name: 'Z',
          kind: 'start',
          tiles: [
            [0, 0],
            [3, 2],
          ],
        },
      ],
      objects: [{ name: 'Tür', tile: [3, 2], kind: 'door' }],
    }
    const bigger = resize(k, { top: 1, bottom: 0, left: 2, right: 0 }, 'abgrund')
    expect(bigger.rows).toEqual(['~~~~~~', '~~....', '~~....', '~~....'])
    expect(bigger.zones[0]!.tiles).toEqual([
      [2, 1],
      [5, 3],
    ])
    expect(bigger.objects[0]!.tile).toEqual([5, 3])
    const smaller = resize(k, { top: 0, bottom: 0, left: 0, right: -1 }, 'ebene')
    expect(smaller.rows).toEqual(['...', '...', '...'])
    expect(smaller.zones[0]!.tiles).toEqual([[0, 0]])
    expect(smaller.objects).toEqual([])
    expect(MapSchema.safeParse(bigger).success).toBe(true)
    expect(() => resize(k, { top: 0, bottom: -3, left: 0, right: 0 }, 'ebene')).toThrow(/mindestens/)
  })

  it('encounter moves along; whatever falls out is reported', () => {
    const b = {
      enemies: [
        { template: 'a', level: 1, tile: [0, 0], behavior: 'attack' },
        { template: 'b', level: 1, tile: [3, 2], behavior: 'attack', name: 'Bert' },
      ],
      reinforcement: [{ round: 2, template: 'a', level: 1, count: 1, tiles: [[3, 0]] }],
    } as unknown as Encounter
    const { encounter, removed } = moveEncounter(b, 1, 0, 4, 3)
    expect(encounter.enemies.map((g) => g.tile)).toEqual([[1, 0]])
    expect(removed).toEqual(['Bert'])
    expect(encounter.reinforcement[0]!.tiles).toEqual([])
  })

  it('zone tile on/off and place/remove object', () => {
    let k: GameMap = { ...base(), zones: [{ id: 'z', name: 'Z', kind: 'start', tiles: [[0, 0]] }] }
    k = toggleZoneTile(k, 'z', [1, 1])
    expect(k.zones[0]!.tiles).toEqual([
      [0, 0],
      [1, 1],
    ])
    k = toggleZoneTile(k, 'z', [0, 0])
    expect(k.zones[0]!.tiles).toEqual([[1, 1]])
    k = toggleObject(k, [2, 2], { name: 'Truhe', kind: 'item' })
    expect(k.objects).toHaveLength(1)
    k = toggleObject(k, [2, 2], { name: 'any', kind: 'door' })
    expect(k.objects).toHaveLength(0)
  })

  it('IDs from names', () => {
    expect(idFromName('Die Träumergärten!', [])).toBe('die_traeumergaerten')
    expect(idFromName('Feste Varnholt', ['feste_varnholt'])).toBe('feste_varnholt_2')
    expect(idFromName('???', [])).toBe('neu')
  })
})

describe('emptyMap', () => {
  it('keeps only terrain the campaign knows in the legend (no pack terrain without its pack)', () => {
    const k = emptyMap('neu', 'Neu', 2, 2, 'ebene', new Set(['ebene', 'wald']))
    expect(Object.values(k.legend).sort()).toEqual(['ebene', 'wald'])
    expect(k.rows).toEqual(['..', '..'])
  })
})
