/**
 * Characterization tests for the event log (refactoring safety net).
 *
 * The server stores every event and rebuilds the game state by replaying them (on start, on undo).
 * These tests pin down that replay is exact and that a fixed, seeded session keeps producing the
 * same events and state. The snapshot must stay identical through pure refactorings; if it changes,
 * the behavior changed.
 */
import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
import { anwenden, aufbauen, type Ereignis } from './events.ts'
import { angriffVorhersage, befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { bewegungsbereich, waffenVon } from './einheiten.ts'
import { leererStand, type Spielstand } from './state.ts'

const c = loadCoreContent()
const GM: Akteur = { rolle: 'sl', name: 'SL' }

/**
 * Greedy hero move for the test session: from every reachable field, the attack with the highest expected damage.
 * Returns the commands to issue (move, then attack). Without a target in reach: move as close to an enemy as possible.
 */
function heroTurn(state: Spielstand, id: string): Befehl[] {
  const hero = state.einheiten[id]!
  const enemies = Object.values(state.einheiten).filter((u) => u.seite === 'gegner' && u.aktiv && !u.gefallen)
  const distance = (x: number, y: number) => Math.min(...enemies.map((u) => Math.abs(u.x - x) + Math.abs(u.y - y)))
  let best: { value: number; commands: Befehl[] } = { value: 0, commands: [{ typ: 'warten', id }] }
  let closest = { distance: distance(hero.x, hero.y), commands: [{ typ: 'warten', id }] as Befehl[] }
  for (const [key, kosten] of bewegungsbereich(c, state, id)) {
    const [x, y] = key.split(',').map(Number) as [number, number]
    if (distance(x, y) < closest.distance)
      closest = {
        distance: distance(x, y),
        commands: [
          { typ: 'bewegen', id, x, y },
          { typ: 'warten', id },
        ],
      }
    const moved = x === hero.x && y === hero.y ? state : anwenden(state, { typ: 'einheit/bewegt', id, x, y, kosten })
    for (const target of enemies) {
      for (const waffe of waffenVon(c, hero)) {
        const fc = angriffVorhersage(c, moved, id, target.id, waffe)
        if (typeof fc === 'string') continue
        const value = (fc.attacker.damage * fc.attacker.attacks * fc.attacker.hit) / 100
        if (value > best.value) {
          const attack: Befehl = { typ: 'angreifen', id, ziel: target.id, waffe }
          best = { value, commands: moved === state ? [attack] : [{ typ: 'bewegen', id, x, y }, attack] }
        }
      }
    }
  }
  return best.value > 0 ? best.commands : closest.commands
}

/** A seeded session: act 1 of the one-shot; heroes attack greedily, the enemy AI answers, until an outcome or the round limit. */
function session(rounds = 4) {
  const rng = seededRng(7)
  let state: Spielstand = leererStand()
  const events: Ereignis[] = []
  const states: Spielstand[] = [state]
  const run = (actor: Akteur, command: Befehl) => {
    const r = befehlAusfuehren(c, state, actor, command, rng)
    if (!r.ok) return r.fehler
    for (const e of r.ereignisse) {
      state = anwenden(state, e)
      events.push(e)
      states.push(state)
    }
    return null
  }
  const setup: Befehl[] = [
    { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' },
    { typ: 'zuteilen', figur: 'bram', spieler: 'p2' },
    { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] },
  ]
  for (const b of setup) {
    const f = run(GM, b)
    if (f) throw new Error(`${b.typ}: ${f}`)
  }
  for (let i = 0; i < rounds && !state.ausgang; i++) {
    const heroes = Object.values(state.einheiten).filter((u) => u.seite === 'spieler' && u.aktiv && !u.amBoden)
    for (const hero of heroes) {
      if (state.ausgang) break
      for (const command of heroTurn(state, hero.id)) if (run(GM, command)) break
    }
    if (state.ausgang) break
    run(GM, { typ: 'phase_beenden' }) // player phase → enemy phase
    run(GM, { typ: 'gegner_zug' }) // all enemies act
    run(GM, { typ: 'phase_beenden' }) // enemy phase → next round
  }
  return { state, events, states }
}

const ROUNDS = 15

describe('event log replay', () => {
  const { state, events, states } = session(ROUNDS)

  it('produces a non-trivial log (combat happened)', () => {
    expect(events.length).toBeGreaterThan(10)
    expect(events.some((e) => e.typ === 'kampf')).toBe(true)
  })

  it('replaying the whole log gives exactly the incrementally built state', () => {
    expect(aufbauen(events)).toEqual(state)
  })

  it('the log survives a JSON round trip (as stored in SQLite)', () => {
    const stored = JSON.parse(JSON.stringify(events)) as Ereignis[]
    expect(aufbauen(stored)).toEqual(state)
  })

  it('every prefix replays to the matching intermediate state (the reducer is pure)', () => {
    for (let k = 0; k <= events.length; k++) expect(aufbauen(events.slice(0, k))).toEqual(states[k])
  })

  it('a seeded session is deterministic', () => {
    expect(session(ROUNDS).events).toEqual(events)
  })

  it('matches the recorded session (update the snapshot only for intended behavior changes)', () => {
    expect({ events, state }).toMatchSnapshot()
  })
})
