import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { kernMitFiguren } from '@faden/content/dateien'
import { anwenden, aufbauen, type Ereignis } from './events.ts'
import { befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { aurenBonus, kampfEinheit } from './einheiten.ts'
import { gegnerVorschlag, offeneGegner } from './gegnerKi.ts'
import { leererStand, type Spielstand } from './state.ts'

const kern = kernMitFiguren()
const soldat = (kern.gegner as Array<{ id: string; faehigkeiten: string[] }>).find((g) => g.id === 'geschriebener_soldat')!
const c = loadContent({
  ...kern,
  // Testfähigkeit: Heilung zu Beginn der eigenen Phase (seit E-117 nicht mehr im Kern)
  faehigkeiten: [
    ...kern.faehigkeiten,
    {
      id: 'erneuerung',
      name: 'Erneuerung',
      quelle: 'gegner',
      beschreibung: 'Zu Beginn der eigenen Phase: heilt 10 % der eigenen max HP.',
      effekte: [{ typ: 'phase', heilenProzent: 10 }],
    },
  ],
  gegner: [...kern.gegner, { ...soldat, id: 'heiler_test', name: 'Heiler (Test)', faehigkeiten: ['erneuerung'] }],
  karten: [
    {
      id: 'arena',
      name: 'Arena',
      legende: { '.': 'ebene', '#': 'mauer' },
      zeilen: ['..........', '..........', '..........', '..........', '.........#'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [0, 1],
            [0, 2],
            [0, 3],
          ],
        },
        { id: 'tor', name: 'Tor', art: 'verstaerkung', felder: [[8, 4]] },
      ],
      beschreibung: 'Test',
    },
  ],
  begegnungen: [
    {
      id: 'aura',
      name: 'Aura',
      ort: 'Test',
      karte: 'arena',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [
        { vorlage: 'geschriebener_soldat', stufe: 10, feld: [5, 1] },
        { vorlage: 'geschriebener_soldat', stufe: 10, feld: [5, 2] },
        { vorlage: 'geschriebener_soldat', stufe: 10, feld: [9, 0] },
      ],
    },
    {
      id: 'heilung',
      name: 'Heilung',
      ort: 'Test',
      karte: 'arena',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [{ vorlage: 'heiler_test', stufe: 10, feld: [9, 0] }],
      verstaerkung: [
        { runde: 1, vorlage: 'geschriebener_soldat', stufe: 5, anzahl: 2, felder: [[8, 4]] },
        { runde: 1, vorlage: 'geschriebener_soldat', stufe: 5, anzahl: 1, zone: 'tor', bedingung: 'wenn jemand das Tor öffnet' },
        { runde: 3, vorlage: 'geschriebener_soldat', stufe: 5, anzahl: 1, felder: [[9, 3]] },
      ],
    },
    {
      id: 'ki',
      name: 'KI',
      ort: 'Test',
      karte: 'arena',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [
        { vorlage: 'geschriebener_soldat', stufe: 30, feld: [3, 1], verhalten: 'angreifen', name: 'Angreifer' },
        { vorlage: 'geschriebener_soldat', stufe: 30, feld: [9, 0], verhalten: 'halten', name: 'Halter' },
        { vorlage: 'geschriebener_soldat', stufe: 30, feld: [9, 2], verhalten: 'ignoriert', name: 'Zuschauer' },
        { vorlage: 'geschriebener_soldat', stufe: 30, feld: [9, 3], verhalten: 'bereich_bewachen', name: 'Wache' },
        { vorlage: 'geschriebener_soldat', stufe: 30, feld: [9, 1], verhalten: 'angreifen', name: 'Läufer' },
      ],
    },
  ],
})
const SL: Akteur = { rolle: 'sl', name: 'SL' }

function spiel(befehle: Befehl[], start: Spielstand = leererStand(), rng = seededRng(5)) {
  let stand = start
  const alle: Ereignis[] = []
  for (const b of befehle) {
    const r = befehlAusfuehren(c, stand, SL, b, rng)
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) stand = anwenden(stand, e)
    alle.push(...r.ereignisse)
  }
  return { stand, alle }
}
const gegnerId = (s: Spielstand, name: string) => Object.values(s.einheiten).find((e) => e.name === name)!.id

describe('Auren (E-83)', () => {
  it('„Gleichtakt“: benachbarte Geschriebene bekommen Treffer +5, entfernte nicht, sich selbst nie', () => {
    const { stand } = spiel([{ typ: 'begegnung_starten', begegnung: 'aura', teilnehmer: ['bram'] }])
    const [a, b, fern] = ['g1', 'g2', 'g3'].map((id) => stand.einheiten[id]!)
    expect(aurenBonus(c, stand, a!.id, kampfEinheit(c, stand, a!.id).tags).hit).toBe(5)
    expect(aurenBonus(c, stand, fern!.id, kampfEinheit(c, stand, fern!.id).tags).hit ?? 0).toBe(0)
    // Wird der Nachbar besiegt, fällt die Aura weg
    const ohne = anwenden(stand, { typ: 'sl/einheit', id: b!.id, patch: { aktiv: false, status: 'gefallen' } })
    expect(aurenBonus(c, ohne, a!.id, kampfEinheit(c, ohne, a!.id).tags).hit ?? 0).toBe(0)
    // und steckt in der Kampfeinheit (also in Vorhersage und Kampf)
    expect(kampfEinheit(c, stand, a!.id).bonus?.hit).toBe((kampfEinheit(c, ohne, a!.id).bonus?.hit ?? 0) + 5)
  })
})

describe('Phasen-Effekte und Verstärkung (E-80, E-83)', () => {
  it('„Erneuerung“ heilt zu Beginn der eigenen Phase 10 % der max HP', () => {
    let { stand } = spiel([{ typ: 'begegnung_starten', begegnung: 'heilung', teilnehmer: ['bram'] }])
    stand = anwenden(stand, { typ: 'sl/einheit', id: 'g1', patch: { hp: 1 } })
    const max = stand.einheiten.g1!.maxHp
    const r = spiel([{ typ: 'phase_beenden' }], stand)
    const effekt = r.alle.find((e) => e.typ === 'phase/effekte') as Extract<Ereignis, { typ: 'phase/effekte' }>
    expect(effekt.aenderungen[0]).toMatchObject({ id: 'g1', hp: 1 + Math.floor(max / 10), grund: expect.stringMatching(/Erneuerung/) })
    expect(r.stand.einheiten.g1!.hp).toBe(1 + Math.floor(max / 10))
  })

  it('Verstärkung ohne Bedingung kommt zu Beginn der Gegnerphase ihrer Runde, auf freie Felder; mit Bedingung bleibt sie bei der SL', () => {
    const start = spiel([{ typ: 'begegnung_starten', begegnung: 'heilung', teilnehmer: ['bram'] }]).stand
    const warten = Object.values(start.einheiten).filter((e) => e.status === 'wartet_auf_einsatz')
    expect(warten).toHaveLength(4)
    const r = spiel([{ typ: 'phase_beenden' }], start)
    const an = r.alle.find((e) => e.typ === 'verstaerkung/eingetroffen') as Extract<Ereignis, { typ: 'verstaerkung/eingetroffen' }>
    expect(an.einheiten).toHaveLength(2)
    const felder = an.einheiten.map((x) => `${x.x},${x.y}`)
    expect(felder[0]).toBe('8,4')
    expect(new Set(felder).size).toBe(2) // zweite Einheit auf ein anderes Feld
    expect(felder[1]).not.toBe('9,4') // Mauer ist nicht betretbar
    const nochDa = Object.values(r.stand.einheiten).filter((e) => e.status === 'wartet_auf_einsatz')
    expect(nochDa.map((e) => e.einsatz)).toEqual(expect.arrayContaining([{ runde: 1, bedingung: 'wenn jemand das Tor öffnet' }, { runde: 3 }]))
  })
})

describe('Gegnerphase: Vorschläge (E-78, E-79)', () => {
  const gegnerphase = () => {
    const s = spiel([{ typ: 'begegnung_starten', begegnung: 'ki', teilnehmer: ['bram', 'ysolde'] }]).stand
    return spiel([{ typ: 'phase_beenden' }], s).stand
  }

  it('je nach Verhalten: angreifen, halten, ignorieren, Bereich bewachen, vorrücken', () => {
    const s = gegnerphase()
    const v = (name: string) => gegnerVorschlag(c, s, gegnerId(s, name))!
    expect(v('Angreifer').angriff).not.toBeNull()
    expect(v('Angreifer').text).toMatch(/greift (Bram|Ysolde) an/)
    expect(v('Halter')).toMatchObject({ angriff: null, feld: [9, 0], text: expect.stringMatching(/hält die Stellung/) })
    expect(v('Zuschauer')).toMatchObject({ angriff: null, text: 'greift nicht ein' })
    expect(v('Wache')).toMatchObject({ angriff: null, feld: [9, 3], text: 'bewacht seinen Bereich' })
    const laeufer = v('Läufer')
    expect(laeufer.feld[0]).toBeLessThan(9) // rückt näher
  })

  it('Gegner greifen niemanden am Boden an', () => {
    let s = gegnerphase()
    for (const id of ['figur:bram', 'figur:ysolde'])
      s = anwenden(s, { typ: 'sl/einheit', id, patch: { amBoden: { kind: 'countdown', remaining: 2, carried: false }, hp: 0 } })
    expect(gegnerVorschlag(c, s, gegnerId(s, 'Angreifer'))!.angriff).toBeNull()
  })

  it('„Alle ausführen“ zieht jeden offenen Gegner genau einmal; „Rückgängig“ geht Ereignis für Ereignis zurück', () => {
    const s = gegnerphase()
    expect(offeneGegner(s)).toHaveLength(5)
    const r = befehlAusfuehren(c, s, SL, { typ: 'gegner_zug' }, seededRng(9))
    if (!r.ok) throw new Error(r.fehler)
    let nach = s
    for (const e of r.ereignisse) nach = anwenden(nach, e)
    expect(offeneGegner(nach)).toHaveLength(0)
    expect(r.ereignisse.filter((e) => e.typ === 'kampf').length).toBeGreaterThanOrEqual(1)
    expect(befehlAusfuehren(c, nach, SL, { typ: 'gegner_zug' }, seededRng(1))).toMatchObject({ ok: false })
    // nur in der Gegnerphase, nur die SL
    expect(
      befehlAusfuehren(c, spiel([{ typ: 'begegnung_starten', begegnung: 'ki', teilnehmer: ['bram'] }]).stand, SL, { typ: 'gegner_zug' }, seededRng(1)),
    ).toMatchObject({ ok: false, fehler: expect.stringMatching(/Gegnerphase/) })
    expect(befehlAusfuehren(c, s, { rolle: 'spieler', id: 'p1', name: 'P' }, { typ: 'gegner_zug' }, seededRng(1)).ok).toBe(false)
    // Reducer ist rein: ohne die letzten Ereignisse wieder der Stand davor
    const alle = [...spiel([{ typ: 'begegnung_starten', begegnung: 'ki', teilnehmer: ['bram', 'ysolde'] }, { typ: 'phase_beenden' }]).alle, ...r.ereignisse]
    expect(aufbauen(alle.slice(0, -r.ereignisse.length)).einheiten).toEqual(s.einheiten)
  })
})

describe('Siegbedingungen (E-84)', () => {
  it('Standard „alle besiegen“ zählt erstarrte mit; „besiegen“ nur die Vorlage; Feld erreichen mit Frist; Überleben', async () => {
    const { siegStand } = await import('./sieg.ts')
    const c2 = loadContent({
      ...kern,
      karten: [
        {
          id: 'platz',
          name: 'Platz',
          legende: { '.': 'ebene' },
          zeilen: ['......', '......'],
          beschreibung: '-',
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
            {
              id: 'ziel',
              name: 'Das Tor',
              art: 'ziel',
              felder: [
                [5, 0],
                [5, 1],
              ],
            },
          ],
        },
      ],
      begegnungen: [
        {
          id: 's',
          name: 'S',
          ort: '-',
          karte: 'platz',
          schwierigkeit: 'leicht',
          startzonen: ['start'],
          siegbedingung: 'Text für die SL',
          gegner: [
            { vorlage: 'geschriebener_soldat', stufe: 1, feld: [3, 0] },
            { vorlage: 'vollstrecker', stufe: 1, feld: [3, 1] },
          ],
          sieg: [
            { art: 'feld_erreichen', zone: 'ziel', wer: 'alle', bisRunde: 2 },
            { art: 'besiegen', vorlage: 'vollstrecker' },
            { art: 'ueberleben', runden: 3 },
          ],
        },
        {
          id: 'd',
          name: 'D',
          ort: '-',
          karte: 'platz',
          schwierigkeit: 'leicht',
          startzonen: ['start'],
          siegbedingung: '-',
          gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [3, 0] }],
        },
      ],
    })
    const start = (id: string) => {
      const r = befehlAusfuehren(c2, leererStand(), SL, { typ: 'begegnung_starten', begegnung: id, teilnehmer: ['bram', 'ysolde'] }, seededRng(1))
      if (!r.ok) throw new Error(r.fehler)
      return r.ereignisse.reduce(anwenden, leererStand())
    }
    // Standard
    let d = start('d')
    expect(siegStand(c2, d)!.zeilen).toEqual([{ text: 'Alle Gegner besiegen', fortschritt: '0/1 besiegt', erfuellt: false }])
    d = anwenden(d, { typ: 'sl/einheit', id: 'g1', patch: { erstarrung: 4 } })
    expect(siegStand(c2, d)!.erfuellt).toBe(true)
    // Mehrere Bedingungen
    let s = start('s')
    const st = siegStand(c2, s)!
    expect(st.zeilen.map((z) => z.text)).toEqual([
      'Alle Figuren: Das Tor erreichen bis zum Ende von Runde 2',
      'Vollstrecker besiegen',
      'Bis zum Ende von Runde 3 durchhalten',
    ])
    expect(st.erfuellt).toBe(false)
    s = anwenden(s, { typ: 'sl/einheit', id: 'figur:bram', patch: { x: 5, y: 0 } })
    expect(siegStand(c2, s)!.zeilen[0]).toMatchObject({ fortschritt: '1/2 dort · Runde 1/2', erfuellt: false })
    s = anwenden(s, { typ: 'sl/einheit', id: 'figur:ysolde', patch: { x: 5, y: 1 } })
    expect(siegStand(c2, s)!.zeilen[0]!.erfuellt).toBe(true)
    // Frist vorbei → nicht mehr erfüllt; „besiegen“ gilt nur für die Vorlage
    s = { ...s, runde: 3 }
    expect(siegStand(c2, s)!.zeilen[0]!.erfuellt).toBe(false)
    s = anwenden(s, { typ: 'sl/einheit', id: 'g1', patch: { aktiv: false, status: 'gefallen' } })
    expect(siegStand(c2, s)!.zeilen[1]!.erfuellt).toBe(false)
    s = anwenden(s, { typ: 'sl/einheit', id: 'g2', patch: { aktiv: false, status: 'gefallen' } })
    expect(siegStand(c2, s)!.zeilen[1]).toMatchObject({ fortschritt: 'besiegt', erfuellt: true })
    expect(siegStand(c2, { ...s, runde: 4 })!.zeilen[2]!.erfuellt).toBe(true)
  })

  it('ungültige Siegbedingungen meldet die Prüfung', () => {
    expect(() =>
      loadContent({
        ...kern,
        karten: [
          { id: 'k', name: 'K', legende: { '.': 'ebene' }, zeilen: ['..'], beschreibung: '-', zonen: [{ id: 'a', name: 'A', art: 'start', felder: [[0, 0]] }] },
        ],
        begegnungen: [
          {
            id: 'x',
            name: 'X',
            ort: '-',
            karte: 'k',
            schwierigkeit: 'leicht',
            startzonen: ['a'],
            siegbedingung: '-',
            sieg: [
              { art: 'feld_erreichen', zone: 'gibtsnicht' },
              { art: 'besiegen', vorlage: 'vollstrecker' },
            ],
          },
        ],
      }),
    ).toThrow(/unbekannte Zone gibtsnicht[\s\S]*vollstrecker kommt in dieser Begegnung nicht vor/)
  })
})
