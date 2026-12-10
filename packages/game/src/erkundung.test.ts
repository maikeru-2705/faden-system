import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { kernMitFiguren } from '@faden/content/dateien'
import { anwenden } from './events.ts'
import { befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { erkundungsbereich, karteImNebel, verdeckteFelder } from './erkundung.ts'
import { leererStand, SPONTAN, type EinheitState, type Spielstand } from './state.ts'

// Gang: Spalte 5 ist Mauer bis auf eine geschlossene Tür bei [5,1]; rechts davon der verdeckte Bereich „ost“
const kern = kernMitFiguren()
const c = loadContent({
  ...kern,
  karten: [
    {
      id: 'gang',
      name: 'Gang',
      art: 'erkundung',
      legende: { '.': 'ebene', '#': 'mauer' },
      beschreibung: '-',
      zeilen: ['.....#....', '..........', '.....#....', '.....#....'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ],
        },
        { id: 'ost', name: 'Ostkammer', art: 'bereich', felder: [6, 7, 8, 9].flatMap((x) => [0, 1, 2, 3].map((y) => [x, y] as [number, number])) },
      ],
      objekte: [{ name: 'Tor', feld: [5, 1], art: 'tuer', geschlossen: true }],
    },
    {
      id: 'arena',
      name: 'Arena',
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
      id: 'ueberfall',
      name: 'Überfall',
      ort: '-',
      karte: 'gang',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [8, 2] }],
    },
  ],
})
const SL: Akteur = { rolle: 'sl', name: 'SL' }
const P1: Akteur = { rolle: 'spieler', id: 'p1', name: 'Anna' }
const B = 'figur:bram'
const Y = 'figur:ysolde'

const versuch = (s: Spielstand, b: Befehl, wer: Akteur = SL) => befehlAusfuehren(c, s, wer, b, seededRng(2))
function lauf(s: Spielstand, b: Befehl, wer: Akteur = SL): Spielstand {
  const r = versuch(s, b, wer)
  if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
  return r.ereignisse.reduce(anwenden, s)
}
const aendern = (s: Spielstand, id: string, p: Partial<EinheitState>): Spielstand => ({
  ...s,
  einheiten: { ...s.einheiten, [id]: { ...s.einheiten[id]!, ...p } },
})

function erkunden(): Spielstand {
  let s = lauf(leererStand(), { typ: 'zuteilen', figur: 'bram', spieler: 'p1' })
  s = lauf(s, { typ: 'erkundung_starten', karte: 'gang', teilnehmer: ['bram', 'ysolde'] })
  return s
}

describe('Erkundung (E-132)', () => {
  it('beginnt nur auf Erkundungskarten; die Helden stehen in der Startzone, ohne Begegnung', () => {
    expect(versuch(leererStand(), { typ: 'erkundung_starten', karte: 'arena' })).toMatchObject({ ok: false })
    const s = erkunden()
    expect(s.begegnung).toBeNull()
    expect(s.karte).toBe('gang')
    expect(s.erkundung).toEqual({ karte: 'gang', aufgedeckt: [], gesperrt: false })
    expect(s.einheiten[B]).toMatchObject({ x: 0, y: 0, spielerId: 'p1' })
    expect(s.einheiten[Y]).toMatchObject({ x: 0, y: 1 })
    expect(versuch(s, { typ: 'begegnung_starten', begegnung: 'ueberfall' })).toMatchObject({ ok: false })
    expect(versuch(s, { typ: 'erkundung_starten', karte: 'gang' })).toMatchObject({ ok: false })
  })

  it('frei ziehen ohne Züge: Wände, Türen und verdeckte Bereiche sperren; nur die eigene Figur', () => {
    let s = erkunden()
    expect(versuch(s, { typ: 'erkunden_ziehen', id: Y, x: 2, y: 2 }, P1)).toMatchObject({ ok: false })
    expect(versuch(s, { typ: 'erkunden_ziehen', id: B, x: 7, y: 0 }, P1)).toMatchObject({ ok: false })
    s = lauf(s, { typ: 'erkunden_ziehen', id: B, x: 4, y: 3 }, P1)
    s = lauf(s, { typ: 'erkunden_ziehen', id: B, x: 4, y: 1 }, P1)
    expect(s.einheiten[B]).toMatchObject({ x: 4, y: 1, hatBewegt: false })
    // Tür öffnen: danach darf Bram gleich weiter (keine Züge)
    s = lauf(s, { typ: 'interagieren', id: B, x: 5, y: 1 }, P1)
    expect(s.einheiten[B]!.hatGehandelt).toBe(false)
    s = lauf(s, { typ: 'erkunden_ziehen', id: B, x: 5, y: 1 }, P1)
    // Der Bereich ist noch verdeckt: Spieler kommen nicht hinein, die SL schon
    expect(verdeckteFelder(c, s).has('6,1')).toBe(true)
    expect(erkundungsbereich(c, s, B).has('6,1')).toBe(false)
    expect(erkundungsbereich(c, s, B, true).has('6,1')).toBe(true)
    s = lauf(s, { typ: 'bereich_aufdecken', bereich: 'ost', aufgedeckt: true })
    s = lauf(s, { typ: 'erkunden_ziehen', id: B, x: 9, y: 3 }, P1)
    expect(s.einheiten[B]).toMatchObject({ x: 9, y: 3 })
    // Kein Kampf außerhalb des Kampfs
    expect(versuch(s, { typ: 'warten', id: B }, P1)).toMatchObject({ ok: false, fehler: 'Das geht nur im Kampf.' })
    expect(versuch(s, { typ: 'phase_beenden' })).toMatchObject({ ok: false })
    // SL hält die Bewegung an
    s = lauf(s, { typ: 'erkundung_sperren', an: true })
    expect(versuch(s, { typ: 'erkunden_ziehen', id: B, x: 8, y: 3 }, P1)).toMatchObject({ ok: false })
    s = lauf(s, { typ: 'erkunden_ziehen', id: B, x: 8, y: 3 })
    expect(s.einheiten[B]).toMatchObject({ x: 8, y: 3 })
  })

  it('Kampf hier: Begegnung der Karte plus Marken, alle bleiben stehen; Hinterhalt beginnt mit der Gegnerphase', () => {
    let s = erkunden()
    expect(versuch(s, { typ: 'kampf_hier', beginnt: 'spieler' })).toMatchObject({ ok: false })
    s = lauf(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 2, x: 3, y: 3 })
    const marke = Object.values(s.einheiten).find((e) => e.seite === 'gegner')!
    expect(marke).toMatchObject({ x: 3, y: 3, aktiv: true })
    expect(versuch(s, { typ: 'kampf_hier', begegnung: 'fremd', beginnt: 'spieler' })).toMatchObject({ ok: false })
    s = lauf(s, { typ: 'kampf_hier', begegnung: 'ueberfall', beginnt: 'gegner' })
    expect(s.begegnung).toBe('ueberfall')
    expect(s.zielAnsage).toBe(true)
    expect(s.runde).toBe(0)
    expect(s.phase).toBe('gegner')
    expect(s.einheiten[B]).toMatchObject({ x: 0, y: 0 })
    const gegner = Object.values(s.einheiten).filter((e) => e.seite === 'gegner')
    expect(gegner).toHaveLength(2)
    expect(new Set(gegner.map((e) => e.id)).size).toBe(2)
    expect(gegner.find((e) => e.id !== marke.id)).toMatchObject({ x: 8, y: 2 })
    // Gekämpft wird im Bereich: er ist jetzt aufgedeckt
    expect(s.erkundung!.aufgedeckt).toContain('ost')
    expect(versuch(s, { typ: 'erkunden_ziehen', id: B, x: 1, y: 1 })).toMatchObject({ ok: false })
    expect(versuch(s, { typ: 'erkundung_beenden' })).toMatchObject({ ok: false })
    s = lauf(s, { typ: 'phase_beenden' })
    expect(s.phase).toBe('spieler')
    expect(s.runde).toBe(1)
  })

  it('nach dem Kampf geht die Erkundung weiter: Positionen und HP bleiben, Besiegte sind weg, Erstarrung endet', () => {
    let s = erkunden()
    s = lauf(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 3, y: 3 })
    s = lauf(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 3, y: 0 })
    s = lauf(s, { typ: 'kampf_hier', beginnt: 'spieler' })
    expect(s.begegnung).toBe(SPONTAN)
    // Spontan: keine Zielansage, es geht sofort los
    expect(s.zielAnsage).toBe(false)
    const [g1, g2] = Object.values(s.einheiten).filter((e) => e.seite === 'gegner')
    s = aendern(s, g1!.id, { aktiv: false, status: 'gefallen', hp: 0 })
    s = aendern(s, B, { x: 2, y: 2, hp: 5, erstarrung: 2, hatBewegt: true, hatGehandelt: true })
    s = lauf(s, { typ: 'begegnung_beenden' })
    expect(s.begegnung).toBeNull()
    expect(s.karte).toBe('gang')
    expect(s.erkundung).toBeTruthy()
    expect(s.einheiten[g1!.id]).toBeUndefined()
    expect(s.einheiten[g2!.id]).toMatchObject({ x: 3, y: 0, aktiv: true })
    expect(s.einheiten[B]).toMatchObject({ x: 2, y: 2, hp: 5, erstarrung: 0, hatBewegt: false, hatGehandelt: false })
    expect(s.figuren).toEqual({})
    // Marke entfernen, Lager: volle HP auf der Karte
    s = lauf(s, { typ: 'marke_entfernen', id: g2!.id })
    expect(s.einheiten[g2!.id]).toBeUndefined()
    s = lauf(s, { typ: 'lager_aufschlagen' })
    expect(s.einheiten[B]!.hp).toBe(s.einheiten[B]!.maxHp)
    expect(s.einheiten[B]!.hp).toBeGreaterThan(5)
  })

  it('Erkundung beenden: das Kapitel merkt sich HP der freigegebenen Figuren; Karte und Einheiten sind weg', () => {
    let s = erkunden()
    s = lauf(s, { typ: 'marke_setzen', figur: 'tavi', x: 2, y: 0 })
    expect(s.einheiten['figur:tavi']).toMatchObject({ x: 2, y: 0, seite: 'spieler' })
    expect(versuch(s, { typ: 'marke_setzen', figur: 'tavi', x: 2, y: 1 })).toMatchObject({ ok: false })
    expect(versuch(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 5, y: 0 })).toMatchObject({ ok: false })
    s = lauf(s, { typ: 'erkundung_beenden' })
    expect(s).toMatchObject({ erkundung: null, karte: null, begegnung: null, einheiten: {} })
  })
})

describe('Nebel für Spieler (E-132)', () => {
  it('verdeckte Felder werden „unbekannt“, Objekte darauf fallen weg; nach dem Aufdecken ist alles da', () => {
    const k = c.karten.get('gang')!
    const n = karteImNebel(k, [], new Set(['start']))
    expect(n.zeilen[0]).toBe('.....#????')
    expect(n.legende['?']).toBe('unbekannt')
    expect(n.zonen.find((z) => z.id === 'ost')!.name).toBe('Verdeckt')
    expect(n.objekte).toHaveLength(1) // Tür bei [5,1] liegt außerhalb des Bereichs
    expect(karteImNebel(k, ['ost'])).toBe(k)
    expect(karteImNebel(c.karten.get('arena')!, [])).toBe(c.karten.get('arena'))
    // Die maskierte Karte lädt (wie im Browser)
    expect(() => loadContent({ ...kern, karten: [n], begegnungen: [] })).not.toThrow()
  })
})
