import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
import { anwenden, type Ereignis } from './events.ts'
import { befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { leererStand, type Spielstand } from './state.ts'

const c = loadCoreContent()
const SL: Akteur = { rolle: 'sl', name: 'SL' }
const ANNA: Akteur = { rolle: 'spieler', id: 'p1', name: 'Anna' }

function spiel(befehle: Array<[Akteur, Befehl]>, start: Spielstand = leererStand()) {
  let stand = start
  const alle: Ereignis[] = []
  for (const [a, b] of befehle) {
    const r = befehlAusfuehren(c, stand, a, b, seededRng(1))
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) stand = anwenden(stand, e)
    alle.push(...r.ereignisse)
  }
  return { stand, alle }
}
const versuch = (s: Spielstand, a: Akteur, b: Befehl) => befehlAusfuehren(c, s, a, b, seededRng(1))

const start = () =>
  spiel([
    [SL, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' }],
    [SL, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] }],
  ]).stand
const gegnerIds = (s: Spielstand) =>
  Object.values(s.einheiten)
    .filter((e) => e.seite === 'gegner')
    .map((e) => e.id)
const heldenIds = (s: Spielstand) =>
  Object.values(s.einheiten)
    .filter((e) => e.seite === 'spieler')
    .map((e) => e.id)
const weg = (ids: string[]): Array<[Akteur, Befehl]> => ids.map((id) => [SL, { typ: 'sl_einheit', id, patch: { aktiv: false, hp: 0 } }])

describe('Sieg und Niederlage (E-138)', () => {
  it('Siegbedingung erfüllt: der Sieg steht von selbst fest; dann geht auf der Karte nichts mehr, bis die SL abschließt', () => {
    let s = start()
    const ids = gegnerIds(s)
    s = spiel(weg(ids.slice(0, -1)), s).stand
    expect(s.ausgang ?? null).toBeNull()
    const r = spiel(weg(ids.slice(-1)), s)
    expect(r.alle.at(-1)).toMatchObject({ typ: 'begegnung/ausgang', ausgang: { art: 'sieg', grund: 'Alle Gegner besiegen', auto: true } })
    s = r.stand
    expect(versuch(s, ANNA, { typ: 'warten', id: 'figur:ysolde' })).toMatchObject({ ok: false, fehler: expect.stringContaining('gewonnen') })
    expect(versuch(s, SL, { typ: 'phase_beenden' })).toMatchObject({ ok: false })
    expect(versuch(s, ANNA, { typ: 'begegnung_beenden' })).toMatchObject({ ok: false })
    const ende = spiel([[SL, { typ: 'begegnung_beenden' }]], s)
    expect(ende.alle.at(-1)).toEqual({ typ: 'begegnung/beendet', ausgang: 'sieg' })
    expect(ende.stand.begegnung).toBeNull()
    expect(ende.stand.ausgang).toBeNull()
  })

  it('kein Held steht mehr: Niederlage von selbst', () => {
    const s = start()
    const r = spiel(weg(heldenIds(s)), s)
    expect(r.stand.ausgang).toMatchObject({ art: 'niederlage', auto: true })
  })

  it('SL ruft aus, nimmt zurück (dann nicht mehr von selbst) und bricht ohne Ausgang ab', () => {
    let s = start()
    expect(versuch(s, ANNA, { typ: 'begegnung_ausgang', art: 'sieg' })).toMatchObject({ ok: false })
    s = spiel([[SL, { typ: 'begegnung_ausgang', art: 'niederlage', grund: 'Die Brücke ist gefallen.' }]], s).stand
    expect(s.ausgang).toEqual({ art: 'niederlage', grund: 'Die Brücke ist gefallen.' })
    s = spiel([[SL, { typ: 'begegnung_ausgang', art: null }]], s).stand
    expect(s.ausgang).toBeNull()
    expect(s.ausgangAus).toBe(true)
    // zurückgenommen: alle Gegner weg, aber kein automatischer Sieg mehr
    s = spiel(weg(gegnerIds(s)), s).stand
    expect(s.ausgang).toBeNull()
    const ende = spiel([[SL, { typ: 'begegnung_beenden' }]], s)
    expect(ende.alle.at(-1)).toEqual({ typ: 'begegnung/beendet' })
    expect(ende.stand.ausgangAus).toBe(false)
  })
})
