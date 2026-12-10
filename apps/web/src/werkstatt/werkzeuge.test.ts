import { describe, expect, it } from 'vitest'
import { KarteSchema, type Begegnung, type Karte } from '@faden/content'
import {
  begegnungVerschieben,
  fuellFelder,
  gelaendeAuf,
  groesseAendern,
  idAusName,
  leereKarte,
  malen,
  objektUmschalten,
  rechteckFelder,
  zeichenFuer,
  zoneFeldUmschalten,
} from './werkzeuge.ts'

const basis = () => leereKarte('test', 'Test', 4, 3)

describe('Werkstatt-Werkzeuge', () => {
  it('leere Karte ist gültig', () => {
    expect(KarteSchema.safeParse(basis()).success).toBe(true)
    expect(basis().zeilen).toEqual(['....', '....', '....'])
  })

  it('malen setzt Felder und nutzt die Standardlegende', () => {
    const k = malen(
      basis(),
      [
        [0, 0],
        [3, 2],
        [9, 9],
      ],
      'mauer',
    )
    expect(k.zeilen).toEqual(['#...', '....', '...#'])
    expect(gelaendeAuf(k, [3, 2])).toBe('mauer')
  })

  it('malen ohne Änderung gibt dieselbe Karte zurück (kein leerer Rückgängig-Schritt)', () => {
    const k = basis()
    expect(malen(k, [[0, 0]], 'ebene')).toBe(k)
  })

  it('fehlt eine Geländeart in der Legende, kommt ein freies Zeichen dazu', () => {
    const k = { ...basis(), legende: { '.': 'ebene' } }
    const { karte, zeichen } = zeichenFuer(k, 'wald')
    expect(zeichen).toBe('W')
    expect(karte.legende.W).toBe('wald')
    const zweite = zeichenFuer({ ...k, legende: { '.': 'ebene', W: 'mauer' } }, 'wald')
    expect(zweite.zeichen).not.toBe('W')
  })

  it('Rechteck in beliebiger Richtung', () => {
    expect(rechteckFelder([2, 1], [1, 0])).toEqual([
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ])
  })

  it('Füllen bleibt innerhalb der zusammenhängenden Fläche', () => {
    let k = malen(
      basis(),
      [
        [1, 0],
        [1, 1],
        [1, 2],
      ],
      'mauer',
    ) // Wand in Spalte 1
    const felder = fuellFelder(k, [0, 0])
    expect(felder).toHaveLength(3)
    k = malen(k, felder, 'abgrund')
    expect(k.zeilen).toEqual(['~#..', '~#..', '~#..'])
  })

  it('Größe ändern: oben/links anfügen verschiebt Zonen und Objekte, abschneiden entfernt sie', () => {
    let k = basis()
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
    const groesser = groesseAendern(k, { oben: 1, unten: 0, links: 2, rechts: 0 }, 'abgrund')
    expect(groesser.zeilen).toEqual(['~~~~~~', '~~....', '~~....', '~~....'])
    expect(groesser.zonen[0]!.felder).toEqual([
      [2, 1],
      [5, 3],
    ])
    expect(groesser.objekte[0]!.feld).toEqual([5, 3])
    const kleiner = groesseAendern(k, { oben: 0, unten: 0, links: 0, rechts: -1 }, 'ebene')
    expect(kleiner.zeilen).toEqual(['...', '...', '...'])
    expect(kleiner.zonen[0]!.felder).toEqual([[0, 0]])
    expect(kleiner.objekte).toEqual([])
    expect(KarteSchema.safeParse(groesser).success).toBe(true)
    expect(() => groesseAendern(k, { oben: 0, unten: -3, links: 0, rechts: 0 }, 'ebene')).toThrow(/mindestens/)
  })

  it('Begegnung verschiebt sich mit; was herausfällt, wird gemeldet', () => {
    const b = {
      gegner: [
        { vorlage: 'a', stufe: 1, feld: [0, 0], verhalten: 'angreifen' },
        { vorlage: 'b', stufe: 1, feld: [3, 2], verhalten: 'angreifen', name: 'Bert' },
      ],
      verstaerkung: [{ runde: 2, vorlage: 'a', stufe: 1, anzahl: 1, felder: [[3, 0]] }],
    } as unknown as Begegnung
    const { begegnung, entfernt } = begegnungVerschieben(b, 1, 0, 4, 3)
    expect(begegnung.gegner.map((g) => g.feld)).toEqual([[1, 0]])
    expect(entfernt).toEqual(['Bert'])
    expect(begegnung.verstaerkung[0]!.felder).toEqual([])
  })

  it('Zonenfeld an/aus und Objekt setzen/entfernen', () => {
    let k: Karte = { ...basis(), zonen: [{ id: 'z', name: 'Z', art: 'start', felder: [[0, 0]] }] }
    k = zoneFeldUmschalten(k, 'z', [1, 1])
    expect(k.zonen[0]!.felder).toEqual([
      [0, 0],
      [1, 1],
    ])
    k = zoneFeldUmschalten(k, 'z', [0, 0])
    expect(k.zonen[0]!.felder).toEqual([[1, 1]])
    k = objektUmschalten(k, [2, 2], { name: 'Truhe', art: 'gegenstand' })
    expect(k.objekte).toHaveLength(1)
    k = objektUmschalten(k, [2, 2], { name: 'egal', art: 'tuer' })
    expect(k.objekte).toHaveLength(0)
  })

  it('IDs aus Namen', () => {
    expect(idAusName('Die Träumergärten!', [])).toBe('die_traeumergaerten')
    expect(idAusName('Feste Varnholt', ['feste_varnholt'])).toBe('feste_varnholt_2')
    expect(idAusName('???', [])).toBe('neu')
  })
})
