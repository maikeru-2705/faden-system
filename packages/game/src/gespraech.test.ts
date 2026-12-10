import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { kernMitFiguren } from '@faden/content/dateien'
import { anwenden, type Ereignis } from './events.ts'
import { befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { leererStand, type Spielstand } from './state.ts'

// Kampfgespräche (E-133): Vorlage mit allgemeinem Gespräch und einem mit Bram; die Begegnung ersetzt das mit Bram
const kern = kernMitFiguren()
const c = loadContent({
  ...kern,
  gegner: (kern.gegner ?? []).map((g) =>
    (g as { id: string }).id === 'geschriebener_soldat'
      ? {
          ...(g as object),
          gespraeche: [
            {
              zeilen: [
                { sprecher: 'gegner', text: 'Das Drehbuch kennt dich.' },
                { sprecher: 'held', text: '   ' },
              ],
            },
            { mit: 'bram', zeilen: [{ sprecher: 'gegner', text: 'Vorlage für Bram.' }] },
          ],
        }
      : g,
  ),
  karten: [
    {
      id: 'gang',
      name: 'Gang',
      legende: { '.': 'ebene' },
      beschreibung: '-',
      zeilen: ['....', '....'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [0, 1],
          ],
        },
      ],
      objekte: [],
    },
  ],
  begegnungen: [
    {
      id: 'gang',
      name: 'Gang',
      ort: '-',
      karte: 'gang',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [
        {
          vorlage: 'geschriebener_soldat',
          stufe: 1,
          feld: [1, 0],
          gespraeche: [
            {
              mit: 'bram',
              zeilen: [
                { sprecher: 'held', text: 'Du schon wieder.' },
                { sprecher: 'gegner', text: 'Immer.' },
              ],
            },
          ],
        },
        { vorlage: 'geschriebener_soldat', stufe: 1, feld: [1, 1] },
      ],
    },
  ],
})
const SL: Akteur = { rolle: 'sl', name: 'SL' }
const B = 'figur:bram'
const Y = 'figur:ysolde'

function lauf(s: Spielstand, b: Befehl): { s: Spielstand; ev: Ereignis[] } {
  const r = befehlAusfuehren(c, s, SL, b, seededRng(4))
  if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
  return { s: r.ereignisse.reduce(anwenden, s), ev: r.ereignisse }
}
const start = () => lauf(leererStand(), { typ: 'begegnung_starten', begegnung: 'gang', teilnehmer: ['bram', 'ysolde'] }).s
const gespraech = (ev: Ereignis[]) => ev.find((e) => e.typ === 'gespraech/gezeigt') as Extract<Ereignis, { typ: 'gespraech/gezeigt' }> | undefined
const frisch = (s: Spielstand, ...ids: string[]): Spielstand => ({
  ...s,
  einheiten: Object.fromEntries(
    Object.entries(s.einheiten).map(([k, e]) => [
      k,
      ids.includes(k) ? { ...e, hatGehandelt: false, hatBewegt: false, hp: e.maxHp, aktiv: true, status: 'kampfbereit' as const, amBoden: null } : e,
    ]),
  ),
})

describe('Kampfgespräche (E-133)', () => {
  it('vor dem ersten Kampf: das Gespräch der Begegnung mit Bram ersetzt das der Vorlage; danach nicht noch einmal', () => {
    let s = start()
    const r = lauf(s, { typ: 'angreifen', id: B, ziel: 'g1' })
    const g = gespraech(r.ev)!
    expect(r.ev[0]).toBe(g)
    expect(r.ev[1]!.typ).toBe('kampf')
    expect(g).toMatchObject({
      gegner: 'g1',
      held: B,
      zeilen: [
        { sprecher: 'held', text: 'Du schon wieder.' },
        { sprecher: 'gegner', text: 'Immer.' },
      ],
    })
    s = frisch(r.s, B, 'g1')
    expect(gespraech(lauf(s, { typ: 'angreifen', id: B, ziel: 'g1' }).ev)).toBeUndefined()
  })

  it('der zweite Gegner nutzt die Vorlage: mit Bram das besondere, sonst das allgemeine (leere Zeilen fallen weg)', () => {
    const s = start()
    const bramDaneben: Spielstand = { ...s, einheiten: { ...s.einheiten, [B]: { ...s.einheiten[B]!, x: 2, y: 1 } } }
    expect(gespraech(lauf(bramDaneben, { typ: 'angreifen', id: B, ziel: 'g2' }).ev)!.zeilen).toEqual([{ sprecher: 'gegner', text: 'Vorlage für Bram.' }])
    // Ysolde steht bei [0,1] neben g2 bei [1,1]
    expect(gespraech(lauf(s, { typ: 'angreifen', id: Y, ziel: 'g2' }).ev)!.zeilen).toEqual([{ sprecher: 'gegner', text: 'Das Drehbuch kennt dich.' }])
  })

  it('auch wenn der Gegner angreift; eine neue Begegnung beginnt wieder von vorn', () => {
    let s = start()
    s = { ...s, phase: 'gegner' }
    const r = lauf(s, { typ: 'angreifen', id: 'g2', ziel: Y })
    expect(gespraech(r.ev)).toMatchObject({ gegner: 'g2', held: Y })
    expect(r.s.gespraecheGefuehrt).toEqual(['g2|ysolde'])
    s = lauf(lauf(r.s, { typ: 'begegnung_beenden' }).s, { typ: 'begegnung_starten', begegnung: 'gang', teilnehmer: ['bram', 'ysolde'] }).s
    expect(s.gespraecheGefuehrt).toEqual([])
  })
})
