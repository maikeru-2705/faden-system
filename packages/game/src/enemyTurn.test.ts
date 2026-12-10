/**
 * Characterization tests for the enemy turn ("Alle ausführen"). See apps/server/src/characterization.test.ts
 * for the `it.fails` convention: the test describes the correct behavior and passes while the bug exists.
 */
import { describe, expect, it } from 'vitest'
import { loadCoreContent } from '@faden/content/dateien'
import { anwenden } from './events.ts'
import { befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { leererStand, type Spielstand } from './state.ts'

const c = loadCoreContent()
const GM: Akteur = { rolle: 'sl', name: 'SL' }
/** Every d100 roll is a 1: every attack hits. */
const ALWAYS_HIT = () => 1

function run(state: Spielstand, command: Befehl): Spielstand {
  const r = befehlAusfuehren(c, state, GM, command, ALWAYS_HIT)
  if (!r.ok) throw new Error(`${command.typ}: ${r.fehler}`)
  return r.ereignisse.reduce(anwenden, state)
}

describe('enemy turn: run all', () => {
  it.fails('keeps the events when an enemy decides the fight mid-batch, and ends with the outcome', () => {
    let s = run(leererStand(), { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['nima'] })
    // Nima alone at 1 HP next to g1, the first enemy in turn order: g1 downs her → defeat while g2…g5 still have to act
    s = anwenden(s, { typ: 'sl/einheit', id: 'figur:nima', patch: { x: 9, y: 3, hp: 1 } })
    s = run(s, { typ: 'phase_beenden' })
    const r = befehlAusfuehren(c, s, GM, { typ: 'gegner_zug' }, ALWAYS_HIT)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.ereignisse.some((e) => e.typ === 'kampf')).toBe(true)
    expect(r.ereignisse.at(-1)).toMatchObject({ typ: 'begegnung/ausgang', ausgang: { art: 'niederlage' } })
  })
})
