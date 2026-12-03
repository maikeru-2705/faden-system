import { describe, expect, it } from 'vitest'
import { seededRng, type Rng } from '@faden/shared'
import { forecast } from '@faden/rules'
import { kernDaten, loadContent } from '@faden/content'
import { anwenden, type Ereignis } from './events.ts'
import { angriffVorhersage, befehlAusfuehren, type Akteur, type Befehl } from './befehle.ts'
import { bewegungsbereich, kampfEinheit, movVon, waffenVon } from './einheiten.ts'
import { gegnerVorschlag } from './gegnerKi.ts'
import { leererStand, type Spielstand } from './state.ts'
import { hatZustand, naechstesPhasenende } from './zustaende.ts'
import { aktiveFaehigkeiten } from './faehigkeiten.ts'

const kern = kernDaten()
const c = loadContent({
  ...kern,
  karten: [
    {
      id: 'feld',
      name: 'Feld',
      legende: { '.': 'ebene', A: 'abgrund' },
      zeilen: ['..........', '..........', 'A.........', '..........', '..........'],
      zonen: [{ id: 'start', name: 'Start', art: 'start', felder: [[0, 0], [1, 0], [2, 0], [3, 0]] }],
      beschreibung: 'Test',
    },
  ],
  begegnungen: [
    {
      id: 'test', name: 'Test', ort: 'Test', karte: 'feld', schwierigkeit: 'leicht', startzonen: ['start'], siegbedingung: '-',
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
const SL: Akteur = { rolle: 'sl', name: 'SL' }
const IMMER: Rng = () => 0 // jeder Wurf eine 1: trifft, krit, löst aus

function spiel(befehle: Befehl[], start: Spielstand = leererStand(), rng: Rng = seededRng(3)) {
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
const start = () => spiel([{ typ: 'begegnung_starten', begegnung: 'test', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] }]).stand
const setze = (s: Spielstand, id: string, x: number, y: number) => anwenden(s, { typ: 'sl/einheit', id, patch: { x, y } })
const chance = (s: Spielstand, a: string, d: string) => {
  const fc = angriffVorhersage(c, s, a, d)
  if (typeof fc === 'string') throw new Error(fc)
  return fc.attacker.status?.find((z) => z.zustand === 'erstarrung')?.chance
}

describe('Zustände per Treffer (E-95)', () => {
  it('Erstarrender Griff: Chance = 30 + ⌊(Mag − Res)/2⌋ steht in der Vorhersage; Brams Laterne senkt sie für ihn und Nachbarn um 20', () => {
    let s = setze(setze(setze(start(), 'g1', 5, 2), 'figur:ysolde', 5, 1), 'figur:bram', 8, 0)
    const t = kampfEinheit(c, s, 'g1')
    const y = kampfEinheit(c, s, 'figur:ysolde')
    const roh = 30 + Math.floor((t.stats.mag - y.stats.res) / 2)
    expect(chance(s, 'g1', 'figur:ysolde')).toBe(roh)
    // Bram neben Ysolde: Laterne
    s = setze(s, 'figur:bram', 4, 1)
    expect(chance(s, 'g1', 'figur:ysolde')).toBe(Math.max(0, roh - 20))
    // auch für Bram selbst
    const b = kampfEinheit(c, s, 'figur:bram')
    s = setze(s, 'g1', 4, 2)
    expect(chance(s, 'g1', 'figur:bram')).toBe(Math.max(0, 30 + Math.floor((t.stats.mag - b.stats.res) / 2) - 20))
  })

  it('ein Treffer, der auslöst, erhöht die Erstarrung des Ziels', () => {
    const s = setze(setze(start(), 'g1', 5, 2), 'figur:ysolde', 5, 1)
    const r = spiel([{ typ: 'angreifen', id: 'g1', ziel: 'figur:ysolde' }], anwenden(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] }), IMMER)
    const kampf = r.alle.find((e) => e.typ === 'kampf') as Extract<Ereignis, { typ: 'kampf' }>
    expect(kampf.schlaege[0]!.status).toEqual([{ zustand: 'erstarrung', stufen: 1 }])
    expect(r.stand.einheiten['figur:ysolde']!.erstarrung).toBe(1)
  })

  it('Wegstoßen: 1 Feld zurück; steht dahinter der Abgrund, stürzt das Ziel', () => {
    let s = anwenden(start(), { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    s = setze(setze(s, 'g2', 3, 3), 'figur:nima', 2, 3)
    let r = spiel([{ typ: 'angreifen', id: 'g2', ziel: 'figur:nima' }], s, IMMER)
    const nima = r.stand.einheiten['figur:nima']!
    if (nima.hp > 0) expect([nima.x, nima.y]).toEqual([1, 3])
    // Bram vor dem Abgrund (0,2) – Nima aus dem Weg
    s = setze(setze(setze(s, 'figur:nima', 6, 0), 'g2', 2, 2), 'figur:bram', 1, 2)
    r = spiel([{ typ: 'angreifen', id: 'g2', ziel: 'figur:bram' }], s, IMMER)
    const bram = r.stand.einheiten['figur:bram']!
    expect([bram.x, bram.y]).toEqual([0, 2])
    expect(bram.hp).toBe(0)
    expect(bram.amBoden).not.toBeNull()
  })
})

describe('Zustände mit Dauer, Mov und Auren (E-99)', () => {
  it('festgesetzt bis zum Ende der nächsten eigenen Phase: Mov 0, danach wieder frei', () => {
    let s = start()
    s = anwenden(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    const bis = naechstesPhasenende(s, 'spieler')
    expect(bis).toEqual({ runde: 2, phase: 'spieler' })
    s = anwenden(s, { typ: 'einheit/zustand', id: 'figur:nima', zustaende: [{ art: 'festgesetzt', bis }] })
    expect(movVon(c, s.einheiten['figur:nima']!, s)).toBe(0)
    s = spiel([{ typ: 'phase_beenden' }], s).stand // → Runde 2, Spielerphase
    expect(hatZustand(s.einheiten['figur:nima']!, 'festgesetzt')).toBe(true)
    expect([...bewegungsbereich(c, s, 'figur:nima').keys()]).toEqual([`${s.einheiten['figur:nima']!.x},${s.einheiten['figur:nima']!.y}`])
    s = spiel([{ typ: 'phase_beenden' }], s).stand // Ende der Spielerphase
    expect(hatZustand(s.einheiten['figur:nima']!, 'festgesetzt')).toBe(false)
    expect(movVon(c, s.einheiten['figur:nima']!, s)).toBeGreaterThan(0)
  })

  it('Mov-Auren: Hohlgänger (Nachbarn −2) und Gewissheit (2 Felder −2) wirken auf Gegner', () => {
    let s = setze(start(), 'figur:nima', 5, 0)
    const frei = movVon(c, s.einheiten['figur:nima']!, s)
    s = setze(s, 'g3', 5, 1)
    expect(movVon(c, s.einheiten['figur:nima']!, s)).toBe(frei - 2)
    s = setze(s, 'g2', 7, 0)
    expect(movVon(c, s.einheiten['figur:nima']!, s)).toBe(frei - 4)
  })

  it('Körperlos: physischer Schaden halbiert', () => {
    const s = setze(setze(start(), 'g4', 5, 2), 'figur:bram', 5, 1)
    const fc = angriffVorhersage(c, s, 'figur:bram', 'g4')
    if (typeof fc === 'string') throw new Error(fc)
    const ohne = { ...kampfEinheit(c, s, 'g4'), effects: kampfEinheit(c, s, 'g4').effects!.filter((e) => !(e.typ === 'regel' && e.regel === 'koerperlos')) }
    const voll = forecast(kampfEinheit(c, s, 'figur:bram'), ohne, 1)
    expect(fc.attacker.damage).toBe(Math.floor(voll.attacker.damage / 2))
  })

  it('Auren mit Werten (FW Bindung): Gegner neben Tavi hat Spd −3, sonst nicht', () => {
    const weit = setze(setze(start(), 'g1', 8, 8), 'figur:tavi', 5, 1)
    const nah = setze(setze(start(), 'g1', 5, 2), 'figur:tavi', 5, 1)
    expect(kampfEinheit(c, nah, 'g1').stats.spd).toBe(Math.max(0, kampfEinheit(c, weit, 'g1').stats.spd - 3))
  })

  it('Tiergestalt (E-119): Krallen statt Waffen, Str +5 / Spd +3 / Def +3, Mov +1; Gegner greifen normal an', () => {
    let s = setze(setze(start(), 'g1', 5, 2), 'figur:tavi', 5, 1)
    const vorher = kampfEinheit(c, s, 'figur:tavi')
    const movVorher = movVon(c, s.einheiten['figur:tavi']!, s)
    s = anwenden(s, { typ: 'einheit/zustand', id: 'figur:tavi', zustaende: [{ art: 'tiergestalt' }] })
    const tier = kampfEinheit(c, s, 'figur:tavi')
    expect(tier.weapon?.id).toBe('krallen')
    expect(tier.stats.str - vorher.stats.str).toBe(5)
    expect(tier.stats.spd - vorher.stats.spd).toBe(3)
    expect(tier.stats.def - vorher.stats.def).toBe(3)
    expect(movVon(c, s.einheiten['figur:tavi']!, s)).toBe(movVorher + 1)
    expect(waffenVon(c, s.einheiten['figur:tavi']!)).toEqual(['krallen'])
    expect(typeof angriffVorhersage(c, s, 'figur:tavi', 'g1')).not.toBe('string')
    expect(typeof angriffVorhersage(c, s, 'figur:tavi', 'g1', 'morgenlicht')).not.toBe('string') // Waffenwahl der Oberfläche zählt nicht
    expect(typeof angriffVorhersage(c, s, 'g1', 'figur:tavi')).not.toBe('string')
  })
})

describe('Canto und Doppelzug (E-99)', () => {
  it('Verschwinden: nach dem Angriff 2 Felder Restbewegung, dann ist Schluss', () => {
    let s = anwenden(start(), { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    s = setze(setze(s, 'g5', 5, 2), 'figur:bram', 5, 1)
    const r = spiel([{ typ: 'angreifen', id: 'g5', ziel: 'figur:bram' }], s)
    expect(r.alle).toContainEqual({ typ: 'einheit/rest', id: 'g5', rest: 2 })
    const bereich = bewegungsbereich(c, r.stand, 'g5')
    expect(bereich.size).toBeGreaterThan(1)
    expect(Math.max(...bereich.values())).toBeLessThanOrEqual(2)
    const r2 = spiel([{ typ: 'bewegen', id: 'g5', x: 7, y: 2 }], r.stand)
    expect(r2.stand.einheiten.g5!.rest).toBe(0)
    expect(bewegungsbereich(c, r2.stand, 'g5').size).toBe(1)
  })

  it('Der Herold handelt zweimal je Gegnerphase', () => {
    let s = spiel([{ typ: 'phase_beenden' }], start()).stand
    expect(s.einheiten.g6!.zuegeUebrig).toBe(1)
    s = spiel([{ typ: 'warten', id: 'g6' }], s).stand
    expect(s.einheiten.g6!.hatGehandelt).toBe(false)
    s = spiel([{ typ: 'warten', id: 'g6' }], s).stand
    expect(s.einheiten.g6!.hatGehandelt).toBe(true)
    expect(() => spiel([{ typ: 'warten', id: 'g6' }], s)).toThrow(/schon gehandelt/)
    // nächste Gegnerphase: wieder zwei
    s = spiel([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }], s).stand
    expect(s.einheiten.g6!.zuegeUebrig).toBe(1)
  })
})

describe('Aktive Fähigkeiten mit Wirkung und Nutzungen (E-97, E-98)', () => {
  const gegnerphase = (s: Spielstand) => anwenden(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: s.runde, amBoden: [] })

  it('Tiergestalt: 3 Runden, dann endet sie; erst nach dem Abklingen wieder', () => {
    let s = start()
    s = spiel([{ typ: 'faehigkeit_einsetzen', id: 'figur:tavi', faehigkeit: 'tiergestalt' }], s).stand
    expect(hatZustand(s.einheiten['figur:tavi']!, 'tiergestalt')).toBe(true)
    expect(aktiveFaehigkeiten(c, s, 'figur:tavi').find((f) => f.id === 'tiergestalt')?.gesperrt).toBe('wieder ab Runde 5')
    for (let r = 0; r < 2; r++) s = spiel([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }], s).stand // Runde 3
    expect(hatZustand(s.einheiten['figur:tavi']!, 'tiergestalt')).toBe(true)
    s = spiel([{ typ: 'phase_beenden' }], s).stand // Ende der Spielerphase von Runde 3
    expect(hatZustand(s.einheiten['figur:tavi']!, 'tiergestalt')).toBe(false)
  })

  it('Wort der Ruhe: Ziel mit Chance in der Auswahl; Erfolg erhöht die Erstarrung', () => {
    let s = gegnerphase(setze(setze(start(), 'g6', 5, 3), 'figur:nima', 5, 0))
    const wort = aktiveFaehigkeiten(c, s, 'g6').find((f) => f.id === 'wort_der_ruhe')!
    expect(wort.ziele).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'figur:nima', text: expect.stringMatching(/Erstarrung \+1: \d+ %/) })]))
    const r = spiel([{ typ: 'faehigkeit_einsetzen', id: 'g6', faehigkeit: 'wort_der_ruhe', ziel: 'figur:nima' }], s, IMMER)
    expect(r.alle[0]).toMatchObject({ typ: 'aktion/wirkung', wurf: { erfolg: true } })
    expect(r.stand.einheiten['figur:nima']!.erstarrung).toBe(1)
    // Der Herold hat zwei Züge: danach darf er noch einmal
    expect(r.stand.einheiten.g6!.hatGehandelt).toBe(false)
  })

  it('Tröstende Hand heilt einen Geschriebenen 15 HP', () => {
    let s = gegnerphase(setze(start(), 'g7', 8, 1))
    s = anwenden(s, { typ: 'sl/einheit', id: 'g7', patch: { hp: 5 } })
    const r = spiel([{ typ: 'faehigkeit_einsetzen', id: 'g6', faehigkeit: 'troestende_hand', ziel: 'g7' }], s)
    expect(r.stand.einheiten.g7!.hp).toBe(20)
  })

  it('Vorbestimmter Schlag: wer in seiner nächsten Phase stehen bleibt, nimmt 30 % seiner max HP; Abklingzeit 2 Runden', () => {
    let s = gegnerphase(setze(start(), 'g7', 6, 0))
    s = spiel([{ typ: 'faehigkeit_einsetzen', id: 'g7', faehigkeit: 'vorbestimmter_schlag', ziel: 'figur:bram' }], s).stand
    expect(hatZustand(s.einheiten['figur:bram']!, 'markiert')).toBe(true)
    s = spiel([{ typ: 'phase_beenden' }], s).stand // Runde 2, Spielerphase: Bram bleibt stehen
    const vorher = s.einheiten['figur:bram']!.hp
    const r = spiel([{ typ: 'phase_beenden' }], s)
    expect(r.alle[0]).toMatchObject({ typ: 'phase/effekte', aenderungen: [expect.objectContaining({ id: 'figur:bram', grund: expect.stringMatching(/Vorbestimmter Schlag/) })] })
    expect(r.stand.einheiten['figur:bram']!.hp).toBe(vorher - Math.floor((r.stand.einheiten['figur:bram']!.maxHp * 30) / 100))
    expect(hatZustand(r.stand.einheiten['figur:bram']!, 'markiert')).toBe(false)
    expect(aktiveFaehigkeiten(c, r.stand, 'g7').find((f) => f.id === 'vorbestimmter_schlag')?.gesperrt).toBe('wieder ab Runde 3')
  })
})

describe('Gambits, Wolken und Phasen-Wirkungen (E-96, E-98)', () => {
  const gegnerphase = (s: Spielstand) => anwenden(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: s.runde, amBoden: [] })

  it('Strahl der Gewissheit: Linie mit Vorschau je Ziel; Treffer machen Schaden und setzen fest; Abklingzeit', () => {
    let s = gegnerphase(setze(setze(setze(start(), 'g2', 5, 2), 'figur:bram', 5, 1), 'figur:nima', 5, 0))
    const strahl = aktiveFaehigkeiten(c, s, 'g2').find((f) => f.id === 'strahl_der_gewissheit')!
    expect(strahl.automatisch).toBe(true)
    const nord = (strahl.ziele as Array<{ id: string; vorschau?: Array<{ id: string; schaden: number | null }> }>).find((o) => o.id === 'n')!
    expect(nord.vorschau?.map((v) => v.id).sort()).toEqual(['figur:bram', 'figur:nima'])
    const hp = { b: s.einheiten['figur:bram']!.hp, n: s.einheiten['figur:nima']!.hp }
    s = spiel([{ typ: 'faehigkeit_einsetzen', id: 'g2', faehigkeit: 'strahl_der_gewissheit', ziel: 'n' }], s, IMMER).stand
    expect(s.einheiten['figur:nima']!.hp).toBe(hp.n - nord.vorschau!.find((v) => v.id === 'figur:nima')!.schaden!)
    expect(hatZustand(s.einheiten['figur:nima']!, 'festgesetzt')).toBe(true)
    expect(s.einheiten['figur:bram']!.hp).toBeLessThanOrEqual(hp.b)
    expect(aktiveFaehigkeiten(c, s, 'g2').find((f) => f.id === 'strahl_der_gewissheit')!.gesperrt).toBe('wieder ab Runde 3')
  })

  it('Predigt der Erlösung (Kegel): handlungsunfähig – außer unter Brams Laterne', () => {
    let s = gegnerphase(start())
    s = setze(setze(setze(setze(s, 'g6', 5, 3), 'figur:nima', 5, 1), 'figur:bram', 5, 0), 'figur:tavi', 7, 1)
    s = setze(s, 'figur:ysolde', 4, 1)
    s = spiel([{ typ: 'faehigkeit_einsetzen', id: 'g6', faehigkeit: 'predigt_der_erloesung', ziel: 'n' }], s, IMMER).stand
    expect(hatZustand(s.einheiten['figur:ysolde']!, 'handlungsunfaehig') || s.einheiten['figur:ysolde']!.hp === 0).toBe(true)
    expect(hatZustand(s.einheiten['figur:nima']!, 'handlungsunfaehig')).toBe(false) // Nachbar von Bram
    expect(hatZustand(s.einheiten['figur:bram']!, 'handlungsunfaehig')).toBe(false) // Bram selbst
  })

  it('Kristallwolke: liegt 3 Runden; wer sie betritt oder darin eine Phase beginnt, würfelt auf Erstarrung; Treffer −10', () => {
    let s = gegnerphase(setze(setze(setze(start(), 'g5', 6, 3), 'figur:ysolde', 6, 1), 'figur:nima', 4, 1))
    const treffer = kampfEinheit(c, s, 'figur:ysolde').bonus?.hit ?? 0
    s = spiel([{ typ: 'faehigkeit_einsetzen', id: 'g5', faehigkeit: 'kristallwolke_zuenden', ziel: '6,1' }], s).stand
    expect(s.wolken).toHaveLength(1)
    expect(s.wolken![0]!.felder).toHaveLength(9)
    expect(kampfEinheit(c, s, 'figur:ysolde').bonus?.hit).toBe(treffer - 10)
    // Spielerphase Runde 2: Ysolde beginnt in der Wolke
    let r = spiel([{ typ: 'phase_beenden' }], s, IMMER)
    expect(r.alle).toContainEqual(expect.objectContaining({ typ: 'einheit/zustand', id: 'figur:ysolde', erstarrung: 1 }))
    // Nima betritt die Wolke
    r = spiel([{ typ: 'bewegen', id: 'figur:nima', x: 5, y: 1 }], r.stand, IMMER)
    expect(r.stand.einheiten['figur:nima']!.erstarrung).toBe(1)
    // nach Runde 3 löst sie sich auf
    s = spiel([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }, { typ: 'phase_beenden' }], r.stand).stand // Runde 3 Spieler
    expect(s.wolken).toHaveLength(1)
    s = spiel([{ typ: 'phase_beenden' }, { typ: 'phase_beenden' }], s).stand // Runde 4
    expect(s.wolken).toHaveLength(0)
  })

  it('Sog und Ruf der Leere zu Beginn der Gegnerphase; Gewicht der Gewissheit zu Beginn der Spielerphase', () => {
    let s = setze(setze(start(), 'g9', 7, 0), 'figur:tavi', 7, 2)
    s = setze(setze(s, 'g6', 3, 3), 'figur:nima', 3, 2)
    let r = spiel([{ typ: 'phase_beenden' }], s, IMMER) // Gegnerphase Runde 1
    expect(r.alle).toContainEqual(expect.objectContaining({ typ: 'einheit/zustand', id: 'figur:tavi', grund: expect.stringMatching(/Sog/) }))
    expect(r.alle.filter((e) => e.typ === 'einheit/erschienen')).toHaveLength(1)
    expect(r.stand.einheiten['figur:tavi']!.erstarrung).toBe(1)
    r = spiel([{ typ: 'phase_beenden' }], r.stand, IMMER) // Spielerphase Runde 2
    expect(hatZustand(r.stand.einheiten['figur:nima']!, 'beschwert')).toBe(true)
    const ende = spiel([{ typ: 'phase_beenden' }], r.stand).stand
    expect(hatZustand(ende.einheiten['figur:nima']!, 'beschwert')).toBe(false)
  })
})

describe('Gegner-KI mit Fähigkeiten (E-98)', () => {
  it('Der Wächter wählt den Strahl, wenn er mehrere Erben in einer Linie trifft; „Alle ausführen“ setzt ihn ein', () => {
    let s = setze(setze(setze(start(), 'g2', 5, 4), 'figur:bram', 5, 2), 'figur:nima', 5, 1)
    s = setze(setze(s, 'figur:ysolde', 5, 0), 'figur:tavi', 0, 4)
    s = anwenden(s, { typ: 'phase/gewechselt', phase: 'gegner', runde: 1, amBoden: [] })
    const t0 = performance.now()
    const v = gegnerVorschlag(c, s, 'g2')
    const dauer = performance.now() - t0
    expect(v?.faehigkeit?.id).toBe('strahl_der_gewissheit')
    expect(v?.text).toMatch(/Strahl der Gewissheit/)
    expect(dauer).toBeLessThan(1500)
    const r = spiel([{ typ: 'gegner_zug', id: 'g2' }], s)
    expect(r.alle).toContainEqual(expect.objectContaining({ typ: 'aktion/wirkung', von: 'g2', faehigkeit: 'strahl_der_gewissheit' }))
  })
})
