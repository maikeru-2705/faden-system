import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { apply, build, type GameEvent } from './events.ts'
import { executeCommand, type Actor, type Command } from './befehle.ts'
import { aurasBonus, combatUnit } from './einheiten.ts'
import { enemySuggestion, openEnemies } from './gegnerKi.ts'
import { emptyState, type GameState } from './state.ts'

const core = coreWithCharacters()
const soldier = (core.gegner as Array<{ id: string; faehigkeiten: string[] }>).find((g) => g.id === 'geschriebener_soldat')!
const c = loadContent({
  ...core,
  // Testfähigkeit: Heilung zu Beginn der eigenen Phase (seit E-117 nicht mehr im Kern)
  faehigkeiten: [
    ...core.faehigkeiten,
    {
      id: 'erneuerung',
      name: 'Erneuerung',
      quelle: 'gegner',
      beschreibung: 'Zu Beginn der eigenen Phase: heilt 10 % der eigenen max HP.',
      effekte: [{ typ: 'phase', heilenProzent: 10 }],
    },
  ],
  gegner: [...core.gegner, { ...soldier, id: 'heiler_test', name: 'Heiler (Test)', faehigkeiten: ['erneuerung'] }],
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
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }

function game(commands: Command[], start: GameState = emptyState(), rng = seededRng(5)) {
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
const enemyId = (s: GameState, name: string) => Object.values(s.einheiten).find((e) => e.name === name)!.id

describe('Auren (E-83)', () => {
  it('„Gleichtakt“: benachbarte Geschriebene bekommen Treffer +5, entfernte nicht, sich selbst nie', () => {
    const { stand: gameState } = game([{ typ: 'begegnung_starten', begegnung: 'aura', teilnehmer: ['bram'] }])
    const [a, b, ranged] = ['g1', 'g2', 'g3'].map((id) => gameState.einheiten[id]!)
    expect(aurasBonus(c, gameState, a!.id, combatUnit(c, gameState, a!.id).tags).hit).toBe(5)
    expect(aurasBonus(c, gameState, ranged!.id, combatUnit(c, gameState, ranged!.id).tags).hit ?? 0).toBe(0)
    // Wird der Nachbar besiegt, fällt die Aura weg
    const without = apply(gameState, { typ: 'sl/einheit', id: b!.id, patch: { aktiv: false, status: 'gefallen' } })
    expect(aurasBonus(c, without, a!.id, combatUnit(c, without, a!.id).tags).hit ?? 0).toBe(0)
    // und steckt in der Kampfeinheit (also in Vorhersage und Kampf)
    expect(combatUnit(c, gameState, a!.id).bonus?.hit).toBe((combatUnit(c, without, a!.id).bonus?.hit ?? 0) + 5)
  })
})

describe('Phasen-Effekte und Verstärkung (E-80, E-83)', () => {
  it('„Erneuerung“ heilt zu Beginn der eigenen Phase 10 % der max HP', () => {
    let { stand: gameState } = game([{ typ: 'begegnung_starten', begegnung: 'heilung', teilnehmer: ['bram'] }])
    gameState = apply(gameState, { typ: 'sl/einheit', id: 'g1', patch: { hp: 1 } })
    const max = gameState.einheiten.g1!.maxHp
    const r = game([{ typ: 'phase_beenden' }], gameState)
    const effect = r.alle.find((e) => e.typ === 'phase/effekte') as Extract<GameEvent, { typ: 'phase/effekte' }>
    expect(effect.aenderungen[0]).toMatchObject({ id: 'g1', hp: 1 + Math.floor(max / 10), grund: expect.stringMatching(/Erneuerung/) })
    expect(r.stand.einheiten.g1!.hp).toBe(1 + Math.floor(max / 10))
  })

  it('Verstärkung ohne Bedingung kommt zu Beginn der Gegnerphase ihrer Runde, auf freie Felder; mit Bedingung bleibt sie bei der SL', () => {
    const start = game([{ typ: 'begegnung_starten', begegnung: 'heilung', teilnehmer: ['bram'] }]).stand
    const wait = Object.values(start.einheiten).filter((e) => e.status === 'wartet_auf_einsatz')
    expect(wait).toHaveLength(4)
    const r = game([{ typ: 'phase_beenden' }], start)
    const an = r.alle.find((e) => e.typ === 'verstaerkung/eingetroffen') as Extract<GameEvent, { typ: 'verstaerkung/eingetroffen' }>
    expect(an.einheiten).toHaveLength(2)
    const tiles = an.einheiten.map((x) => `${x.x},${x.y}`)
    expect(tiles[0]).toBe('8,4')
    expect(new Set(tiles).size).toBe(2) // zweite Einheit auf ein anderes Feld
    expect(tiles[1]).not.toBe('9,4') // Mauer ist nicht betretbar
    const stillThere = Object.values(r.stand.einheiten).filter((e) => e.status === 'wartet_auf_einsatz')
    expect(stillThere.map((e) => e.einsatz)).toEqual(expect.arrayContaining([{ runde: 1, bedingung: 'wenn jemand das Tor öffnet' }, { runde: 3 }]))
  })
})

describe('Gegnerphase: Vorschläge (E-78, E-79)', () => {
  const enemyPhase = () => {
    const s = game([{ typ: 'begegnung_starten', begegnung: 'ki', teilnehmer: ['bram', 'ysolde'] }]).stand
    return game([{ typ: 'phase_beenden' }], s).stand
  }

  it('je nach Verhalten: angreifen, halten, ignorieren, Bereich bewachen, vorrücken', () => {
    const s = enemyPhase()
    const v = (name: string) => enemySuggestion(c, s, enemyId(s, name))!
    expect(v('Angreifer').angriff).not.toBeNull()
    expect(v('Angreifer').text).toMatch(/greift (Bram|Ysolde) an/)
    expect(v('Halter')).toMatchObject({ angriff: null, feld: [9, 0], text: expect.stringMatching(/hält die Stellung/) })
    expect(v('Zuschauer')).toMatchObject({ angriff: null, text: 'greift nicht ein' })
    expect(v('Wache')).toMatchObject({ angriff: null, feld: [9, 3], text: 'bewacht seinen Bereich' })
    const runner = v('Läufer')
    expect(runner.feld[0]).toBeLessThan(9) // rückt näher
  })

  it('Gegner greifen niemanden am Boden an', () => {
    let s = enemyPhase()
    for (const id of ['figur:bram', 'figur:ysolde'])
      s = apply(s, { typ: 'sl/einheit', id, patch: { amBoden: { kind: 'countdown', remaining: 2, carried: false }, hp: 0 } })
    expect(enemySuggestion(c, s, enemyId(s, 'Angreifer'))!.angriff).toBeNull()
  })

  it('„Alle ausführen“ zieht jeden offenen Gegner genau einmal; „Rückgängig“ geht Ereignis für Ereignis zurück', () => {
    const s = enemyPhase()
    expect(openEnemies(s)).toHaveLength(5)
    const r = executeCommand(c, s, GM_ROLE, { typ: 'gegner_zug' }, seededRng(9))
    if (!r.ok) throw new Error(r.fehler)
    let after = s
    for (const e of r.ereignisse) after = apply(after, e)
    expect(openEnemies(after)).toHaveLength(0)
    expect(r.ereignisse.filter((e) => e.typ === 'kampf').length).toBeGreaterThanOrEqual(1)
    expect(executeCommand(c, after, GM_ROLE, { typ: 'gegner_zug' }, seededRng(1))).toMatchObject({ ok: false })
    // nur in der Gegnerphase, nur die SL
    expect(
      executeCommand(c, game([{ typ: 'begegnung_starten', begegnung: 'ki', teilnehmer: ['bram'] }]).stand, GM_ROLE, { typ: 'gegner_zug' }, seededRng(1)),
    ).toMatchObject({ ok: false, fehler: expect.stringMatching(/Gegnerphase/) })
    expect(executeCommand(c, s, { rolle: 'spieler', id: 'p1', name: 'P' }, { typ: 'gegner_zug' }, seededRng(1)).ok).toBe(false)
    // Reducer ist rein: ohne die letzten Ereignisse wieder der Stand davor
    const all = [...game([{ typ: 'begegnung_starten', begegnung: 'ki', teilnehmer: ['bram', 'ysolde'] }, { typ: 'phase_beenden' }]).alle, ...r.ereignisse]
    expect(build(all.slice(0, -r.ereignisse.length)).einheiten).toEqual(s.einheiten)
  })
})

describe('Siegbedingungen (E-84)', () => {
  it('Standard „alle besiegen“ zählt erstarrte mit; „besiegen“ nur die Vorlage; Feld erreichen mit Frist; Überleben', async () => {
    const { victoryState } = await import('./sieg.ts')
    const c2 = loadContent({
      ...core,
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
      const r = executeCommand(c2, emptyState(), GM_ROLE, { typ: 'begegnung_starten', begegnung: id, teilnehmer: ['bram', 'ysolde'] }, seededRng(1))
      if (!r.ok) throw new Error(r.fehler)
      return r.ereignisse.reduce(apply, emptyState())
    }
    // Standard
    let d = start('d')
    expect(victoryState(c2, d)!.zeilen).toEqual([{ text: 'Alle Gegner besiegen', fortschritt: '0/1 besiegt', erfuellt: false }])
    d = apply(d, { typ: 'sl/einheit', id: 'g1', patch: { erstarrung: 4 } })
    expect(victoryState(c2, d)!.erfuellt).toBe(true)
    // Mehrere Bedingungen
    let s = start('s')
    const st = victoryState(c2, s)!
    expect(st.zeilen.map((z) => z.text)).toEqual([
      'Alle Figuren: Das Tor erreichen bis zum Ende von Runde 2',
      'Vollstrecker besiegen',
      'Bis zum Ende von Runde 3 durchhalten',
    ])
    expect(st.erfuellt).toBe(false)
    s = apply(s, { typ: 'sl/einheit', id: 'figur:bram', patch: { x: 5, y: 0 } })
    expect(victoryState(c2, s)!.zeilen[0]).toMatchObject({ fortschritt: '1/2 dort · Runde 1/2', erfuellt: false })
    s = apply(s, { typ: 'sl/einheit', id: 'figur:ysolde', patch: { x: 5, y: 1 } })
    expect(victoryState(c2, s)!.zeilen[0]!.erfuellt).toBe(true)
    // Frist vorbei → nicht mehr erfüllt; „besiegen“ gilt nur für die Vorlage
    s = { ...s, runde: 3 }
    expect(victoryState(c2, s)!.zeilen[0]!.erfuellt).toBe(false)
    s = apply(s, { typ: 'sl/einheit', id: 'g1', patch: { aktiv: false, status: 'gefallen' } })
    expect(victoryState(c2, s)!.zeilen[1]!.erfuellt).toBe(false)
    s = apply(s, { typ: 'sl/einheit', id: 'g2', patch: { aktiv: false, status: 'gefallen' } })
    expect(victoryState(c2, s)!.zeilen[1]).toMatchObject({ fortschritt: 'besiegt', erfuellt: true })
    expect(victoryState(c2, { ...s, runde: 4 })!.zeilen[2]!.erfuellt).toBe(true)
  })

  it('ungültige Siegbedingungen meldet die Prüfung', () => {
    expect(() =>
      loadContent({
        ...core,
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
