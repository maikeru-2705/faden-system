import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
import { apply, type GameEvent } from './events.ts'
import { executeCommand, type Actor, type Command } from './befehle.ts'
import { emptyState, type GameState } from './state.ts'

const c = loadCoreContent()
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }
const ANNA: Actor = { rolle: 'spieler', id: 'p1', name: 'Anna' }

function game(commands: Array<[Actor, Command]>, start: GameState = emptyState()) {
  let gameState = start
  const all: GameEvent[] = []
  for (const [a, b] of commands) {
    const r = executeCommand(c, gameState, a, b, seededRng(1))
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) gameState = apply(gameState, e)
    all.push(...r.ereignisse)
  }
  return { stand: gameState, alle: all }
}
const attempt = (s: GameState, a: Actor, b: Command) => executeCommand(c, s, a, b, seededRng(1))

const start = () =>
  game([
    [GM_ROLE, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' }],
    [
      GM_ROLE,
      { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] },
    ],
  ]).stand
const enemyIds = (s: GameState) =>
  Object.values(s.einheiten)
    .filter((e) => e.seite === 'gegner')
    .map((e) => e.id)
const heroIds = (s: GameState) =>
  Object.values(s.einheiten)
    .filter((e) => e.seite === 'spieler')
    .map((e) => e.id)
const away = (ids: string[]): Array<[Actor, Command]> => ids.map((id) => [GM_ROLE, { typ: 'sl_einheit', id, patch: { aktiv: false, hp: 0 } }])

describe('Sieg und Niederlage (E-138)', () => {
  it('Siegbedingung erfüllt: der Sieg steht von selbst fest; dann geht auf der Karte nichts mehr, bis die SL abschließt', () => {
    let s = start()
    const ids = enemyIds(s)
    s = game(away(ids.slice(0, -1)), s).stand
    expect(s.ausgang ?? null).toBeNull()
    const r = game(away(ids.slice(-1)), s)
    expect(r.alle.at(-1)).toMatchObject({ typ: 'begegnung/ausgang', ausgang: { art: 'sieg', grund: 'Alle Gegner besiegen', auto: true } })
    s = r.stand
    expect(attempt(s, ANNA, { typ: 'warten', id: 'figur:ysolde' })).toMatchObject({ ok: false, fehler: expect.stringContaining('gewonnen') })
    expect(attempt(s, GM_ROLE, { typ: 'phase_beenden' })).toMatchObject({ ok: false })
    expect(attempt(s, ANNA, { typ: 'begegnung_beenden' })).toMatchObject({ ok: false })
    const end = game([[GM_ROLE, { typ: 'begegnung_beenden' }]], s)
    expect(end.alle.at(-1)).toEqual({ typ: 'begegnung/beendet', ausgang: 'sieg' })
    expect(end.stand.begegnung).toBeNull()
    expect(end.stand.ausgang).toBeNull()
  })

  it('kein Held steht mehr: Niederlage von selbst', () => {
    const s = start()
    const r = game(away(heroIds(s)), s)
    expect(r.stand.ausgang).toMatchObject({ art: 'niederlage', auto: true })
  })

  it('SL ruft aus, nimmt zurück (dann nicht mehr von selbst) und bricht ohne Ausgang ab', () => {
    let s = start()
    expect(attempt(s, ANNA, { typ: 'begegnung_ausgang', art: 'sieg' })).toMatchObject({ ok: false })
    s = game([[GM_ROLE, { typ: 'begegnung_ausgang', art: 'niederlage', grund: 'Die Brücke ist gefallen.' }]], s).stand
    expect(s.ausgang).toEqual({ art: 'niederlage', grund: 'Die Brücke ist gefallen.' })
    s = game([[GM_ROLE, { typ: 'begegnung_ausgang', art: null }]], s).stand
    expect(s.ausgang).toBeNull()
    expect(s.ausgangAus).toBe(true)
    // zurückgenommen: alle Gegner weg, aber kein automatischer Sieg mehr
    s = game(away(enemyIds(s)), s).stand
    expect(s.ausgang).toBeNull()
    const end = game([[GM_ROLE, { typ: 'begegnung_beenden' }]], s)
    expect(end.alle.at(-1)).toEqual({ typ: 'begegnung/beendet' })
    expect(end.stand.ausgangAus).toBe(false)
  })
})
