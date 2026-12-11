import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { apply } from './events.ts'
import { executeCommand, type Actor, type Command } from './befehle.ts'
import { explorationRange, mapInFog, hiddenTiles } from './erkundung.ts'
import { emptyState, SPONTANEOUS, type UnitState, type GameState } from './state.ts'

// Gang: Spalte 5 ist Mauer bis auf eine geschlossene Tür bei [5,1]; rechts davon der verdeckte Bereich „ost“
const core = coreWithCharacters()
const c = loadContent({
  ...core,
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
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }
const P1: Actor = { rolle: 'spieler', id: 'p1', name: 'Anna' }
const B = 'figur:bram'
const Y = 'figur:ysolde'

const attempt = (s: GameState, b: Command, who: Actor = GM_ROLE) => executeCommand(c, s, who, b, seededRng(2))
function run(s: GameState, b: Command, who: Actor = GM_ROLE): GameState {
  const r = attempt(s, b, who)
  if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
  return r.ereignisse.reduce(apply, s)
}
const change = (s: GameState, id: string, p: Partial<UnitState>): GameState => ({
  ...s,
  einheiten: { ...s.einheiten, [id]: { ...s.einheiten[id]!, ...p } },
})

function explore(): GameState {
  let s = run(emptyState(), { typ: 'zuteilen', figur: 'bram', spieler: 'p1' })
  s = run(s, { typ: 'erkundung_starten', karte: 'gang', teilnehmer: ['bram', 'ysolde'] })
  return s
}

describe('Erkundung (E-132)', () => {
  it('beginnt nur auf Erkundungskarten; die Helden stehen in der Startzone, ohne Begegnung', () => {
    expect(attempt(emptyState(), { typ: 'erkundung_starten', karte: 'arena' })).toMatchObject({ ok: false })
    const s = explore()
    expect(s.begegnung).toBeNull()
    expect(s.karte).toBe('gang')
    expect(s.erkundung).toEqual({ karte: 'gang', aufgedeckt: [], gesperrt: false })
    expect(s.einheiten[B]).toMatchObject({ x: 0, y: 0, spielerId: 'p1' })
    expect(s.einheiten[Y]).toMatchObject({ x: 0, y: 1 })
    expect(attempt(s, { typ: 'begegnung_starten', begegnung: 'ueberfall' })).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'erkundung_starten', karte: 'gang' })).toMatchObject({ ok: false })
  })

  it('frei ziehen ohne Züge: Wände, Türen und verdeckte Bereiche sperren; nur die eigene Figur', () => {
    let s = explore()
    expect(attempt(s, { typ: 'erkunden_ziehen', id: Y, x: 2, y: 2 }, P1)).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'erkunden_ziehen', id: B, x: 7, y: 0 }, P1)).toMatchObject({ ok: false })
    s = run(s, { typ: 'erkunden_ziehen', id: B, x: 4, y: 3 }, P1)
    s = run(s, { typ: 'erkunden_ziehen', id: B, x: 4, y: 1 }, P1)
    expect(s.einheiten[B]).toMatchObject({ x: 4, y: 1, hatBewegt: false })
    // Tür öffnen: danach darf Bram gleich weiter (keine Züge)
    s = run(s, { typ: 'interagieren', id: B, x: 5, y: 1 }, P1)
    expect(s.einheiten[B]!.hatGehandelt).toBe(false)
    s = run(s, { typ: 'erkunden_ziehen', id: B, x: 5, y: 1 }, P1)
    // Der Bereich ist noch verdeckt: Spieler kommen nicht hinein, die SL schon
    expect(hiddenTiles(c, s).has('6,1')).toBe(true)
    expect(explorationRange(c, s, B).has('6,1')).toBe(false)
    expect(explorationRange(c, s, B, true).has('6,1')).toBe(true)
    s = run(s, { typ: 'bereich_aufdecken', bereich: 'ost', aufgedeckt: true })
    s = run(s, { typ: 'erkunden_ziehen', id: B, x: 9, y: 3 }, P1)
    expect(s.einheiten[B]).toMatchObject({ x: 9, y: 3 })
    // Kein Kampf außerhalb des Kampfs
    expect(attempt(s, { typ: 'warten', id: B }, P1)).toMatchObject({ ok: false, fehler: 'Das geht nur im Kampf.' })
    expect(attempt(s, { typ: 'phase_beenden' })).toMatchObject({ ok: false })
    // SL hält die Bewegung an
    s = run(s, { typ: 'erkundung_sperren', an: true })
    expect(attempt(s, { typ: 'erkunden_ziehen', id: B, x: 8, y: 3 }, P1)).toMatchObject({ ok: false })
    s = run(s, { typ: 'erkunden_ziehen', id: B, x: 8, y: 3 })
    expect(s.einheiten[B]).toMatchObject({ x: 8, y: 3 })
  })

  it('Kampf hier: Begegnung der Karte plus Marken, alle bleiben stehen; Hinterhalt beginnt mit der Gegnerphase', () => {
    let s = explore()
    expect(attempt(s, { typ: 'kampf_hier', beginnt: 'spieler' })).toMatchObject({ ok: false })
    s = run(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 2, x: 3, y: 3 })
    const marker = Object.values(s.einheiten).find((e) => e.seite === 'gegner')!
    expect(marker).toMatchObject({ x: 3, y: 3, aktiv: true })
    expect(attempt(s, { typ: 'kampf_hier', begegnung: 'fremd', beginnt: 'spieler' })).toMatchObject({ ok: false })
    s = run(s, { typ: 'kampf_hier', begegnung: 'ueberfall', beginnt: 'gegner' })
    expect(s.begegnung).toBe('ueberfall')
    expect(s.zielAnsage).toBe(true)
    expect(s.runde).toBe(0)
    expect(s.phase).toBe('gegner')
    expect(s.einheiten[B]).toMatchObject({ x: 0, y: 0 })
    const enemy = Object.values(s.einheiten).filter((e) => e.seite === 'gegner')
    expect(enemy).toHaveLength(2)
    expect(new Set(enemy.map((e) => e.id)).size).toBe(2)
    expect(enemy.find((e) => e.id !== marker.id)).toMatchObject({ x: 8, y: 2 })
    // Gekämpft wird im Bereich: er ist jetzt aufgedeckt
    expect(s.erkundung!.aufgedeckt).toContain('ost')
    expect(attempt(s, { typ: 'erkunden_ziehen', id: B, x: 1, y: 1 })).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'erkundung_beenden' })).toMatchObject({ ok: false })
    s = run(s, { typ: 'phase_beenden' })
    expect(s.phase).toBe('spieler')
    expect(s.runde).toBe(1)
  })

  it('nach dem Kampf geht die Erkundung weiter: Positionen und HP bleiben, Besiegte sind weg, Erstarrung endet', () => {
    let s = explore()
    s = run(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 3, y: 3 })
    s = run(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 3, y: 0 })
    s = run(s, { typ: 'kampf_hier', beginnt: 'spieler' })
    expect(s.begegnung).toBe(SPONTANEOUS)
    // Spontan: keine Zielansage, es geht sofort los
    expect(s.zielAnsage).toBe(false)
    const [g1, g2] = Object.values(s.einheiten).filter((e) => e.seite === 'gegner')
    s = change(s, g1!.id, { aktiv: false, status: 'gefallen', hp: 0 })
    s = change(s, B, { x: 2, y: 2, hp: 5, erstarrung: 2, hatBewegt: true, hatGehandelt: true })
    s = run(s, { typ: 'begegnung_beenden' })
    expect(s.begegnung).toBeNull()
    expect(s.karte).toBe('gang')
    expect(s.erkundung).toBeTruthy()
    expect(s.einheiten[g1!.id]).toBeUndefined()
    expect(s.einheiten[g2!.id]).toMatchObject({ x: 3, y: 0, aktiv: true })
    expect(s.einheiten[B]).toMatchObject({ x: 2, y: 2, hp: 5, erstarrung: 0, hatBewegt: false, hatGehandelt: false })
    expect(s.figuren).toEqual({})
    // Marke entfernen, Lager: volle HP auf der Karte
    s = run(s, { typ: 'marke_entfernen', id: g2!.id })
    expect(s.einheiten[g2!.id]).toBeUndefined()
    s = run(s, { typ: 'lager_aufschlagen' })
    expect(s.einheiten[B]!.hp).toBe(s.einheiten[B]!.maxHp)
    expect(s.einheiten[B]!.hp).toBeGreaterThan(5)
  })

  it('Erkundung beenden: das Kapitel merkt sich HP der freigegebenen Figuren; Karte und Einheiten sind weg', () => {
    let s = explore()
    s = run(s, { typ: 'marke_setzen', figur: 'tavi', x: 2, y: 0 })
    expect(s.einheiten['figur:tavi']).toMatchObject({ x: 2, y: 0, seite: 'spieler' })
    expect(attempt(s, { typ: 'marke_setzen', figur: 'tavi', x: 2, y: 1 })).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 5, y: 0 })).toMatchObject({ ok: false })
    s = run(s, { typ: 'erkundung_beenden' })
    expect(s).toMatchObject({ erkundung: null, karte: null, begegnung: null, einheiten: {} })
  })
})

describe('Nebel für Spieler (E-132)', () => {
  it('verdeckte Felder werden „unbekannt“, Objekte darauf fallen weg; nach dem Aufdecken ist alles da', () => {
    const k = c.karten.get('gang')!
    const n = mapInFog(k, [], new Set(['start']))
    expect(n.zeilen[0]).toBe('.....#????')
    expect(n.legende['?']).toBe('unbekannt')
    expect(n.zonen.find((z) => z.id === 'ost')!.name).toBe('Verdeckt')
    expect(n.objekte).toHaveLength(1) // Tür bei [5,1] liegt außerhalb des Bereichs
    expect(mapInFog(k, ['ost'])).toBe(k)
    expect(mapInFog(c.karten.get('arena')!, [])).toBe(c.karten.get('arena'))
    // Die maskierte Karte lädt (wie im Browser)
    expect(() => loadContent({ ...core, karten: [n], begegnungen: [] })).not.toThrow()
  })
})
