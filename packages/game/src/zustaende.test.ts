import { describe, expect, it } from 'vitest'
import { seededRng, type Rng } from '@faden/shared'
import { forecast } from '@faden/rules'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { apply, type GameEvent } from './events.ts'
import { attackForecast, executeCommand, type Actor, type Command } from './befehle.ts'
import { moveRange, combatUnit, movOfUnit } from './einheiten.ts'
import { enemySuggestion } from './gegnerKi.ts'
import { emptyState, type GameState } from './state.ts'
import { hasStatus, nextPhaseEnd } from './zustaende.ts'
import { activeAbilities } from './faehigkeiten.ts'

const core = coreWithCharacters()
const c = loadContent({
  ...core,
  karten: [
    {
      id: 'feld',
      name: 'Feld',
      legende: { '.': 'ebene', A: 'abgrund' },
      zeilen: ['..........', '..........', 'A.........', '..........', '..........'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 0],
          ],
        },
      ],
      beschreibung: 'Test',
    },
  ],
  begegnungen: [
    {
      id: 'test',
      name: 'Test',
      ort: 'Test',
      karte: 'feld',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [
        { vorlage: 'treibender', stufe: 30, feld: [9, 4] }, // g1
        { vorlage: 'gewissheitswaechter', stufe: 38, feld: [9, 3] }, // g2
        { vorlage: 'hohlgaenger', stufe: 36, feld: [9, 2] }, // g3
        { vorlage: 'traumfresser', stufe: 34, feld: [9, 1] }, // g4
        { vorlage: 'erfahrene_stille_hand', stufe: 34, feld: [8, 4] }, // g5
        { vorlage: 'herold_der_stille', stufe: 40, feld: [8, 3] }, // g6
        { vorlage: 'vollstrecker', stufe: 38, feld: [8, 2] }, // g7
        { vorlage: 'verhuellter_mund', stufe: 38, feld: [7, 4] }, // g8
        { vorlage: 'wunschbrunnen', stufe: 38, feld: [7, 3] }, // g9
      ],
    },
  ],
})
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }
const ALWAYS: Rng = () => 0 // jeder Wurf eine 1: trifft, krit, löst aus

function game(commands: Command[], start: GameState = emptyState(), rng: Rng = seededRng(3)) {
  let gameState = start
  const all: GameEvent[] = []
  for (const b of commands) {
    const r = executeCommand(c, gameState, GM_ROLE, b, rng)
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) gameState = apply(gameState, e)
    all.push(...r.ereignisse)
  }
  return { stand: gameState, alle: all }
}
const start = () => game([{ typ: 'begegnung_starten', begegnung: 'test', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] }]).stand
const set = (s: GameState, id: string, x: number, y: number) => apply(s, { typ: 'sl/einheit', id, patch: { x, y } })
const chance = (s: GameState, a: string, d: string) => {
  const fc = attackForecast(c, s, a, d)
  if (typeof fc === 'string') throw new Error(fc)
  return fc.attacker.status?.find((z) => z.zustand === 'erstarrung')?.chance
}

describe('Zustände per Treffer (E-95)', () => {
  it('Erstarrender Griff: Chance = 30 + ⌊(Mag − Res)/2⌋ steht in der Vorhersage; Brams Laterne senkt sie für ihn und Nachbarn um 20', () => {
    let s = set(set(set(start(), 'g1', 5, 2), 'figur:ysolde', 5, 1), 'figur:bram', 8, 0)
    const t = combatUnit(c, s, 'g1')
    const y = combatUnit(c, s, 'figur:ysolde')
    const raw = 30 + Math.floor((t.stats.mag - y.stats.res) / 2)
    expect(chance(s, 'g1', 'figur:ysolde')).toBe(raw)
    // Bram neben Ysolde: Laterne
    s = set(s, 'figur:bram', 4, 1)
    expect(chance(s, 'g1', 'figur:ysolde')).toBe(Math.max(0, raw - 20))
    // auch für Bram selbst
    const b = combatUnit(c, s, 'figur:bram')
    s = set(s, 'g1', 4, 2)
    expect(chance(s, 'g1', 'figur:bram')).toBe(Math.max(0, 30 + Math.floor((t.stats.mag - b.stats.res) / 2) - 20))
  })

  it('ein Treffer, der auslöst, erhöht die Erstarrung des Ziels', () => {
    const s = set(set(start(), 'g1', 5, 2), 'figur:ysolde', 5, 1)
    const r = game(
      [{ typ: 'angreifen', id: 'g1', ziel: 'figur:ysolde' }],
      apply(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] }),
      ALWAYS,
    )
    const combat = r.alle.find((e) => e.typ === 'kampf') as Extract<GameEvent, { typ: 'kampf' }>
    expect(combat.schlaege[0]!.status).toEqual([{ zustand: 'erstarrung', stufen: 1 }])
    expect(r.stand.einheiten['figur:ysolde']!.erstarrung).toBe(1)
  })

  it('Wegstoßen: 1 Feld zurück; steht dahinter der Abgrund, stürzt das Ziel', () => {
    let s = apply(start(), { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    s = set(set(s, 'g2', 3, 3), 'figur:nima', 2, 3)
    let r = game([{ typ: 'angreifen', id: 'g2', ziel: 'figur:nima' }], s, ALWAYS)
    const nima = r.stand.einheiten['figur:nima']!
    if (nima.hp > 0) expect([nima.x, nima.y]).toEqual([1, 3])
    // Bram vor dem Abgrund (0,2) – Nima aus dem Weg
    s = set(set(set(s, 'figur:nima', 6, 0), 'g2', 2, 2), 'figur:bram', 1, 2)
    r = game([{ typ: 'angreifen', id: 'g2', ziel: 'figur:bram' }], s, ALWAYS)
    const bram = r.stand.einheiten['figur:bram']!
    expect([bram.x, bram.y]).toEqual([0, 2])
    expect(bram.hp).toBe(0)
    expect(bram.amBoden).not.toBeNull()
  })
})

describe('Zustände mit Dauer, Mov und Auren (E-99)', () => {
  it('festgesetzt bis zum Ende der nächsten eigenen Phase: Mov 0, danach wieder frei', () => {
    let s = start()
    s = apply(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    const until = nextPhaseEnd(s, 'spieler')
    expect(until).toEqual({ runde: 2, phase: 'spieler' })
    s = apply(s, { typ: 'einheit/zustand', id: 'figur:nima', zustaende: [{ art: 'festgesetzt', bis: until }] })
    expect(movOfUnit(c, s.einheiten['figur:nima']!, s)).toBe(0)
    s = game([{ typ: 'phase_beenden' }], s).stand // → Runde 2, Spielerphase
    expect(hasStatus(s.einheiten['figur:nima']!, 'festgesetzt')).toBe(true)
    expect([...moveRange(c, s, 'figur:nima').keys()]).toEqual([`${s.einheiten['figur:nima']!.x},${s.einheiten['figur:nima']!.y}`])
    s = game([{ typ: 'phase_beenden' }], s).stand // Ende der Spielerphase
    expect(hasStatus(s.einheiten['figur:nima']!, 'festgesetzt')).toBe(false)
    expect(movOfUnit(c, s.einheiten['figur:nima']!, s)).toBeGreaterThan(0)
  })

  it('Mov-Auren: Hohlgänger (Nachbarn −2) und Gewissheit (2 Felder −2) wirken auf Gegner', () => {
    let s = set(start(), 'figur:nima', 5, 0)
    const free = movOfUnit(c, s.einheiten['figur:nima']!, s)
    s = set(s, 'g3', 5, 1)
    expect(movOfUnit(c, s.einheiten['figur:nima']!, s)).toBe(free - 2)
    s = set(s, 'g2', 7, 0)
    expect(movOfUnit(c, s.einheiten['figur:nima']!, s)).toBe(free - 4)
  })

  it('Körperlos: physischer Schaden halbiert', () => {
    const s = set(set(start(), 'g4', 5, 2), 'figur:bram', 5, 1)
    const fc = attackForecast(c, s, 'figur:bram', 'g4')
    if (typeof fc === 'string') throw new Error(fc)
    const without = { ...combatUnit(c, s, 'g4'), effects: combatUnit(c, s, 'g4').effects!.filter((e) => !(e.typ === 'regel' && e.regel === 'koerperlos')) }
    const full = forecast(combatUnit(c, s, 'figur:bram'), without, 1)
    expect(fc.attacker.damage).toBe(Math.floor(full.attacker.damage / 2))
  })

  it('Auren mit Werten (Bindung): Gegner neben Tavi hat Dex −3, sonst nicht', () => {
    const far = set(set(start(), 'g1', 8, 8), 'figur:tavi', 5, 1)
    const near = set(set(start(), 'g1', 5, 2), 'figur:tavi', 5, 1)
    expect(combatUnit(c, near, 'g1').stats.dex).toBe(Math.max(0, combatUnit(c, far, 'g1').stats.dex - 3))
  })
})

describe('Canto und Doppelzug (E-99)', () => {
  it('Verschwinden: nach dem Angriff 2 Felder Restbewegung, dann ist Schluss', () => {
    let s = apply(start(), { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    s = set(set(s, 'g5', 5, 2), 'figur:bram', 5, 1)
    // Der Gegenangriff darf den Angreifer nicht besiegen (Brams Vergeltungsschlag würfelt mit)
    s = { ...s, einheiten: { ...s.einheiten, g5: { ...s.einheiten.g5!, hp: 300, maxHp: 300 } } }
    const r = game([{ typ: 'angreifen', id: 'g5', ziel: 'figur:bram' }], s)
    expect(r.alle).toContainEqual({ typ: 'einheit/rest', id: 'g5', rest: 2 })
    const area = moveRange(c, r.stand, 'g5')
    expect(area.size).toBeGreaterThan(1)
    expect(Math.max(...area.values())).toBeLessThanOrEqual(2)
    const r2 = game([{ typ: 'bewegen', id: 'g5', x: 7, y: 2 }], r.stand)
    expect(r2.stand.einheiten.g5!.rest).toBe(0)
    expect(moveRange(c, r2.stand, 'g5').size).toBe(1)
  })

  it('Der Herold handelt zweimal je Gegnerphase', () => {
    let s = game([{ typ: 'phase_beenden' }], start()).stand
    expect(s.einheiten.g6!.zuegeUebrig).toBe(1)
    s = game([{ typ: 'warten', id: 'g6' }], s).stand
    expect(s.einheiten.g6!.hatGehandelt).toBe(false)
    s = game([{ typ: 'warten', id: 'g6' }], s).stand
    expect(s.einheiten.g6!.hatGehandelt).toBe(true)
    expect(() => game([{ typ: 'warten', id: 'g6' }], s)).toThrow(/schon gehandelt/)
    // nächste Gegnerphase: wieder zwei
    s = game([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }], s).stand
    expect(s.einheiten.g6!.zuegeUebrig).toBe(1)
  })
})

describe('Aktive Fähigkeiten mit Wirkung und Nutzungen (E-97, E-98)', () => {
  const enemyPhase = (s: GameState) => apply(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: s.runde, amBoden: [] })

  it('Wort der Ruhe: Ziel mit Chance in der Auswahl; Erfolg erhöht die Erstarrung', () => {
    const s = enemyPhase(set(set(start(), 'g6', 5, 3), 'figur:nima', 5, 0))
    const word = activeAbilities(c, s, 'g6').find((f) => f.id === 'wort_der_ruhe')!
    expect(word.ziele).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'figur:nima', text: expect.stringMatching(/Erstarrung \+1: \d+ %/) })]))
    const r = game([{ typ: 'faehigkeit_einsetzen', id: 'g6', faehigkeit: 'wort_der_ruhe', ziel: 'figur:nima' }], s, ALWAYS)
    expect(r.alle[0]).toMatchObject({ typ: 'aktion/wirkung', wurf: { erfolg: true } })
    expect(r.stand.einheiten['figur:nima']!.erstarrung).toBe(1)
    // Der Herold hat zwei Züge: danach darf er noch einmal
    expect(r.stand.einheiten.g6!.hatGehandelt).toBe(false)
  })

  it('Tröstende Hand heilt einen Geschriebenen 15 HP', () => {
    let s = enemyPhase(set(start(), 'g7', 8, 1))
    s = apply(s, { typ: 'sl/einheit', id: 'g7', patch: { hp: 5 } })
    const r = game([{ typ: 'faehigkeit_einsetzen', id: 'g6', faehigkeit: 'troestende_hand', ziel: 'g7' }], s)
    expect(r.stand.einheiten.g7!.hp).toBe(20)
  })

  it('Vorbestimmter Schlag: wer in seiner nächsten Phase stehen bleibt, nimmt 30 % seiner max HP; Abklingzeit 2 Runden', () => {
    let s = enemyPhase(set(start(), 'g7', 6, 0))
    s = game([{ typ: 'faehigkeit_einsetzen', id: 'g7', faehigkeit: 'vorbestimmter_schlag', ziel: 'figur:bram' }], s).stand
    expect(hasStatus(s.einheiten['figur:bram']!, 'markiert')).toBe(true)
    s = game([{ typ: 'phase_beenden' }], s).stand // Runde 2, Spielerphase: Bram bleibt stehen
    const before = s.einheiten['figur:bram']!.hp
    const r = game([{ typ: 'phase_beenden' }], s)
    expect(r.alle[0]).toMatchObject({
      typ: 'phase/effekte',
      aenderungen: [expect.objectContaining({ id: 'figur:bram', grund: expect.stringMatching(/Vorbestimmter Schlag/) })],
    })
    expect(r.stand.einheiten['figur:bram']!.hp).toBe(before - Math.floor((r.stand.einheiten['figur:bram']!.maxHp * 30) / 100))
    expect(hasStatus(r.stand.einheiten['figur:bram']!, 'markiert')).toBe(false)
    expect(activeAbilities(c, r.stand, 'g7').find((f) => f.id === 'vorbestimmter_schlag')?.gesperrt).toBe('wieder ab Runde 3')
  })
})

describe('Gambits, Wolken und Phasen-Wirkungen (E-96, E-98)', () => {
  const enemyPhase = (s: GameState) => apply(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: s.runde, amBoden: [] })

  it('Strahl der Gewissheit: Linie mit Vorschau je Ziel; Treffer machen Schaden und setzen fest; Abklingzeit', () => {
    let s = enemyPhase(set(set(set(start(), 'g2', 5, 2), 'figur:bram', 5, 1), 'figur:nima', 5, 0))
    const beam = activeAbilities(c, s, 'g2').find((f) => f.id === 'strahl_der_gewissheit')!
    expect(beam.automatisch).toBe(true)
    const north = (beam.ziele as Array<{ id: string; vorschau?: Array<{ id: string; schaden: number | null }> }>).find((o) => o.id === 'n')!
    expect(north.vorschau?.map((v) => v.id).sort()).toEqual(['figur:bram', 'figur:nima'])
    const hp = { b: s.einheiten['figur:bram']!.hp, n: s.einheiten['figur:nima']!.hp }
    s = game([{ typ: 'faehigkeit_einsetzen', id: 'g2', faehigkeit: 'strahl_der_gewissheit', ziel: 'n' }], s, ALWAYS).stand
    expect(s.einheiten['figur:nima']!.hp).toBe(hp.n - north.vorschau!.find((v) => v.id === 'figur:nima')!.schaden!)
    expect(hasStatus(s.einheiten['figur:nima']!, 'festgesetzt')).toBe(true)
    expect(s.einheiten['figur:bram']!.hp).toBeLessThanOrEqual(hp.b)
    expect(activeAbilities(c, s, 'g2').find((f) => f.id === 'strahl_der_gewissheit')!.gesperrt).toBe('wieder ab Runde 3')
  })

  it('Predigt der Erlösung (Kegel): handlungsunfähig – außer unter Brams Laterne', () => {
    let s = enemyPhase(start())
    s = set(set(set(set(s, 'g6', 5, 3), 'figur:nima', 5, 1), 'figur:bram', 5, 0), 'figur:tavi', 7, 1)
    s = set(s, 'figur:ysolde', 4, 1)
    s = game([{ typ: 'faehigkeit_einsetzen', id: 'g6', faehigkeit: 'predigt_der_erloesung', ziel: 'n' }], s, ALWAYS).stand
    expect(hasStatus(s.einheiten['figur:ysolde']!, 'handlungsunfaehig') || s.einheiten['figur:ysolde']!.hp === 0).toBe(true)
    expect(hasStatus(s.einheiten['figur:nima']!, 'handlungsunfaehig')).toBe(false) // Nachbar von Bram
    expect(hasStatus(s.einheiten['figur:bram']!, 'handlungsunfaehig')).toBe(false) // Bram selbst
  })

  it('Kristallwolke: liegt 3 Runden; wer sie betritt oder darin eine Phase beginnt, würfelt auf Erstarrung; Treffer −10', () => {
    let s = enemyPhase(set(set(set(start(), 'g5', 6, 3), 'figur:ysolde', 6, 1), 'figur:nima', 4, 1))
    const hits = combatUnit(c, s, 'figur:ysolde').bonus?.hit ?? 0
    s = game([{ typ: 'faehigkeit_einsetzen', id: 'g5', faehigkeit: 'kristallwolke_zuenden', ziel: '6,1' }], s).stand
    expect(s.wolken).toHaveLength(1)
    expect(s.wolken![0]!.felder).toHaveLength(9)
    expect(combatUnit(c, s, 'figur:ysolde').bonus?.hit).toBe(hits - 10)
    // Spielerphase Runde 2: Ysolde beginnt in der Wolke
    let r = game([{ typ: 'phase_beenden' }], s, ALWAYS)
    expect(r.alle).toContainEqual(expect.objectContaining({ typ: 'einheit/zustand', id: 'figur:ysolde', erstarrung: 1 }))
    // Nima betritt die Wolke
    r = game([{ typ: 'bewegen', id: 'figur:nima', x: 5, y: 1 }], r.stand, ALWAYS)
    expect(r.stand.einheiten['figur:nima']!.erstarrung).toBe(1)
    // nach Runde 3 löst sie sich auf
    s = game([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }, { typ: 'phase_beenden' }], r.stand).stand // Runde 3 Spieler
    expect(s.wolken).toHaveLength(1)
    s = game([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }], s).stand // Runde 4
    expect(s.wolken).toHaveLength(0)
  })

  it('Sog und Ruf der Leere zu Beginn der Gegnerphase; Gewicht der Gewissheit zu Beginn der Spielerphase', () => {
    let s = set(set(start(), 'g9', 7, 0), 'figur:tavi', 7, 2)
    s = set(set(s, 'g6', 3, 3), 'figur:nima', 3, 2)
    let r = game([{ typ: 'phase_beenden' }], s, ALWAYS) // Gegnerphase Runde 1
    expect(r.alle).toContainEqual(expect.objectContaining({ typ: 'einheit/zustand', id: 'figur:tavi', grund: expect.stringMatching(/Sog/) }))
    expect(r.alle.filter((e) => e.typ === 'einheit/erschienen')).toHaveLength(1)
    expect(r.stand.einheiten['figur:tavi']!.erstarrung).toBe(1)
    r = game([{ typ: 'phase_beenden' }], r.stand, ALWAYS) // Spielerphase Runde 2
    expect(hasStatus(r.stand.einheiten['figur:nima']!, 'beschwert')).toBe(true)
    const end = game([{ typ: 'phase_beenden' }], r.stand).stand
    expect(hasStatus(end.einheiten['figur:nima']!, 'beschwert')).toBe(false)
  })
})

describe('Gegner-KI mit Fähigkeiten (E-98)', () => {
  it('Der Wächter wählt den Strahl, wenn er mehrere Erben in einer Linie trifft; „Alle ausführen“ setzt ihn ein', () => {
    let s = set(set(set(start(), 'g2', 5, 4), 'figur:bram', 5, 2), 'figur:nima', 5, 1)
    s = set(set(s, 'figur:ysolde', 5, 0), 'figur:tavi', 0, 4)
    s = apply(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    const t0 = performance.now()
    const v = enemySuggestion(c, s, 'g2')
    const duration = performance.now() - t0
    expect(v?.faehigkeit?.id).toBe('strahl_der_gewissheit')
    expect(v?.text).toMatch(/Strahl der Gewissheit/)
    expect(duration).toBeLessThan(1500)
    const r = game([{ typ: 'gegner_zug', id: 'g2' }], s)
    expect(r.alle).toContainEqual(expect.objectContaining({ typ: 'aktion/wirkung', von: 'g2', faehigkeit: 'strahl_der_gewissheit' }))
  })
})
