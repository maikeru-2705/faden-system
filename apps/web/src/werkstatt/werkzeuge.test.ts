import { describe, expect, it } from 'vitest'
import { MapSchema, type Encounter, type GameMap } from '@faden/content'
import { moveEncounter, fillTiles, terrainAt, resize, idFromName, emptyMap, paint, toggleObject, rectTiles, charFor, toggleZoneTile } from './werkzeuge.ts'

const base = () => emptyMap('test', 'Test', 4, 3)

describe('Werkstatt-Werkzeuge', () => {
  it('leere Karte ist gültig', () => {
    expect(MapSchema.safeParse(base()).success).toBe(true)
    expect(base().zeilen).toEqual(['....', '....', '....'])
  })

  it('malen setzt Felder und nutzt die Standardlegende', () => {
    const k = paint(
      base(),
      [
        [0, 0],
        [3, 2],
        [9, 9],
      ],
      'mauer',
    )
    expect(k.zeilen).toEqual(['#...', '....', '...#'])
    expect(terrainAt(k, [3, 2])).toBe('mauer')
  })

  it('malen ohne Änderung gibt dieselbe Karte zurück (kein leerer Rückgängig-Schritt)', () => {
    const k = base()
    expect(paint(k, [[0, 0]], 'ebene')).toBe(k)
  })

  it('fehlt eine Geländeart in der Legende, kommt ein freies Zeichen dazu', () => {
    const k = { ...base(), legende: { '.': 'ebene' } }
    const { karte: map, zeichen: char } = charFor(k, 'wald')
    expect(char).toBe('W')
    expect(map.legende.W).toBe('wald')
    const second = charFor({ ...k, legende: { '.': 'ebene', W: 'mauer' } }, 'wald')
    expect(second.zeichen).not.toBe('W')
  })

  it('Rechteck in beliebiger Richtung', () => {
    expect(rectTiles([2, 1], [1, 0])).toEqual([
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ])
  })

  it('Füllen bleibt innerhalb der zusammenhängenden Fläche', () => {
    let k = paint(
      base(),
      [
        [1, 0],
        [1, 1],
        [1, 2],
      ],
      'mauer',
    ) // Wand in Spalte 1
    const tiles = fillTiles(k, [0, 0])
    expect(tiles).toHaveLength(3)
    k = paint(k, tiles, 'abgrund')
    expect(k.zeilen).toEqual(['~#..', '~#..', '~#..'])
  })

  it('Größe ändern: oben/links anfügen verschiebt Zonen und Objekte, abschneiden entfernt sie', () => {
    let k = base()
    k = {
      ...k,
      zonen: [
        {
          id: 'z',
          name: 'Z',
          art: 'start',
          felder: [
            [0, 0],
            [3, 2],
          ],
        },
      ],
      objekte: [{ name: 'Tür', feld: [3, 2], art: 'tuer' }],
    }
    const bigger = resize(k, { oben: 1, unten: 0, links: 2, rechts: 0 }, 'abgrund')
    expect(bigger.zeilen).toEqual(['~~~~~~', '~~....', '~~....', '~~....'])
    expect(bigger.zonen[0]!.felder).toEqual([
      [2, 1],
      [5, 3],
    ])
    expect(bigger.objekte[0]!.feld).toEqual([5, 3])
    const smaller = resize(k, { oben: 0, unten: 0, links: 0, rechts: -1 }, 'ebene')
    expect(smaller.zeilen).toEqual(['...', '...', '...'])
    expect(smaller.zonen[0]!.felder).toEqual([[0, 0]])
    expect(smaller.objekte).toEqual([])
    expect(MapSchema.safeParse(bigger).success).toBe(true)
    expect(() => resize(k, { oben: 0, unten: -3, links: 0, rechts: 0 }, 'ebene')).toThrow(/mindestens/)
  })

  it('Begegnung verschiebt sich mit; was herausfällt, wird gemeldet', () => {
    const b = {
      gegner: [
        { vorlage: 'a', stufe: 1, feld: [0, 0], verhalten: 'angreifen' },
        { vorlage: 'b', stufe: 1, feld: [3, 2], verhalten: 'angreifen', name: 'Bert' },
      ],
      verstaerkung: [{ runde: 2, vorlage: 'a', stufe: 1, anzahl: 1, felder: [[3, 0]] }],
    } as unknown as Encounter
    const { begegnung: encounter, entfernt: removed } = moveEncounter(b, 1, 0, 4, 3)
    expect(encounter.gegner.map((g) => g.feld)).toEqual([[1, 0]])
    expect(removed).toEqual(['Bert'])
    expect(encounter.verstaerkung[0]!.felder).toEqual([])
  })

  it('Zonenfeld an/aus und Objekt setzen/entfernen', () => {
    let k: GameMap = { ...base(), zonen: [{ id: 'z', name: 'Z', art: 'start', felder: [[0, 0]] }] }
    k = toggleZoneTile(k, 'z', [1, 1])
    expect(k.zonen[0]!.felder).toEqual([
      [0, 0],
      [1, 1],
    ])
    k = toggleZoneTile(k, 'z', [0, 0])
    expect(k.zonen[0]!.felder).toEqual([[1, 1]])
    k = toggleObject(k, [2, 2], { name: 'Truhe', art: 'gegenstand' })
    expect(k.objekte).toHaveLength(1)
    k = toggleObject(k, [2, 2], { name: 'egal', art: 'tuer' })
    expect(k.objekte).toHaveLength(0)
  })

  it('IDs aus Namen', () => {
    expect(idFromName('Die Träumergärten!', [])).toBe('die_traeumergaerten')
    expect(idFromName('Feste Varnholt', ['feste_varnholt'])).toBe('feste_varnholt_2')
    expect(idFromName('???', [])).toBe('neu')
  })
})
