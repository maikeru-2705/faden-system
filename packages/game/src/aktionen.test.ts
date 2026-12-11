import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { apply, type GameEvent } from './events.ts'
import { executeCommand, type Actor, type Command } from './befehle.ts'
import { actionAbilities, dropCarried } from './aktionen.ts'
import { moveRange, combatUnit } from './einheiten.ts'
import { emptyCreation } from './figuren.ts'
import { requestedCheck } from './proben.ts'
import { emptyState, type UnitState, type GameState } from './state.ts'

// Halle: Spalte 3 ist Mauer bis auf eine geschlossene Tür bei [3,1]; Truhe (verschlossen, Elixier) bei [1,3]
// Nima als Schattenklinge (wie vor E-126): Schlossknacker als Klassenfähigkeit
const core = coreWithCharacters()
const c = loadContent({
  ...core,
  figuren: (core.figuren ?? []).map((f) =>
    (f as { id: string }).id === 'nima'
      ? {
          ...(f as object),
          pfad: ['rekrut', 'klingenlaeufer', 'spaeher', 'schattenklinge'],
          raenge: { schwert: 'B', wunschmagie: 'C' },
          inventar: ['seelenklinge'],
          kampfkuenste: [],
          ausgeruestet: ['beschleunigen_plus'],
        }
      : f,
  ),
  karten: [
    {
      id: 'halle',
      name: 'Halle',
      legende: { '.': 'ebene', '#': 'mauer' },
      beschreibung: '-',
      zeilen: ['...#....', '........', '...#....', '...#....'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [0, 1],
            [1, 1],
            [0, 2],
          ],
        },
      ],
      objekte: [
        { name: 'Tor', feld: [3, 1], art: 'tuer', geschlossen: true },
        { name: 'Truhe', feld: [1, 3], art: 'truhe', verschlossen: true, inhalt: 'elixier' },
        { name: 'Hebel', feld: [0, 3], art: 'hebel' },
      ],
    },
  ],
  begegnungen: [
    {
      id: 'halle',
      name: 'Halle',
      ort: '-',
      karte: 'halle',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [7, 3] }],
    },
  ],
})
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }

function game(commands: Command[], start: GameState = emptyState()) {
  let gameState = start
  const all: GameEvent[] = []
  for (const b of commands) {
    const r = executeCommand(c, gameState, GM_ROLE, b, seededRng(3))
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) gameState = apply(gameState, e)
    all.push(...r.ereignisse)
  }
  return { stand: gameState, alle: all }
}
const attempt = (s: GameState, b: Command) => executeCommand(c, s, GM_ROLE, b, seededRng(1))
const change = (s: GameState, id: string, p: Partial<UnitState>): GameState => ({
  ...s,
  einheiten: { ...s.einheiten, [id]: { ...s.einheiten[id]!, ...p } },
})
const start = () => game([{ typ: 'begegnung_starten', begegnung: 'halle', teilnehmer: ['bram', 'ysolde', 'nima'] }]).stand
// Bram [0,0], Ysolde [0,1], Nima [1,1]
const B = 'figur:bram'
const Y = 'figur:ysolde'
const N = 'figur:nima'

describe('Gegenstände (E-85)', () => {
  it('Heiltrank: +10 HP, eine Ladung weniger, verbraucht die Aktion; bei einer Einheit am Boden steht sie auf – einmal pro Kampf', () => {
    let s = change(start(), B, { hp: 20, inventar: ['eisenschwert', 'heiltrank'], ladungen: { heiltrank: 3 } })
    s = game([{ typ: 'gegenstand_benutzen', id: B, gegenstand: 'heiltrank' }], s).stand
    expect(s.einheiten[B]).toMatchObject({ hp: 30, ladungen: { heiltrank: 2 }, hatGehandelt: true })
    // Ysolde am Boden, Bram ist neben ihr
    s = change(s, B, { hatGehandelt: false })
    s = change(s, Y, { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false } })
    s = game([{ typ: 'gegenstand_benutzen', id: B, gegenstand: 'heiltrank', ziel: Y }], s).stand
    expect(s.einheiten[Y]).toMatchObject({ hp: 10, amBoden: null, aufgestandenGenutzt: true })
    s = change(change(s, B, { hatGehandelt: false }), Y, { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false } })
    expect(attempt(s, { typ: 'gegenstand_benutzen', id: B, gegenstand: 'heiltrank', ziel: Y })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/schon einmal/),
    })
    // letzte Ladung: Gegenstand verschwindet
    s = change(s, B, { hp: 20 })
    s = game([{ typ: 'gegenstand_benutzen', id: B, gegenstand: 'heiltrank' }], s).stand
    expect(s.einheiten[B]!.inventar).toEqual(['eisenschwert'])
  })

  it('Glutwasser senkt Erstarrung; ohne Erstarrung gibt es nichts zu tun', () => {
    let s = change(start(), N, { inventar: ['glutwasser'], ladungen: { glutwasser: 2 } })
    expect(attempt(s, { typ: 'gegenstand_benutzen', id: N, gegenstand: 'glutwasser' })).toMatchObject({ ok: false })
    s = change(s, N, { erstarrung: 2 })
    s = game([{ typ: 'gegenstand_benutzen', id: N, gegenstand: 'glutwasser' }], s).stand
    expect(s.einheiten[N]!.erstarrung).toBe(1)
  })
})

describe('Tauschen (frei, 01 §3.2)', () => {
  it('geben und nehmen mit dem Nachbarn, Ladungen wandern mit, kostet keine Aktion; ausgerüstete Waffe folgt', () => {
    let s = change(start(), B, { inventar: [...(start().einheiten[B]!.inventar ?? []), 'heiltrank'], ladungen: { heiltrank: 1 } })
    const brams = s.einheiten[B]!.inventar!
    s = game([{ typ: 'tauschen', id: B, mit: Y, gib: brams.indexOf('heiltrank') }], s).stand
    expect(s.einheiten[Y]!.inventar).toContain('heiltrank')
    expect(s.einheiten[Y]!.ladungen).toMatchObject({ heiltrank: 1 })
    expect(s.einheiten[B]!.hatGehandelt).toBe(false)
    // Bram gibt seine (einzige) ausgerüstete Waffe weg → Waffe wechselt auf die nächste, die er hat (oder bleibt)
    const weapon = s.einheiten[B]!.waffe
    s = game([{ typ: 'tauschen', id: B, mit: Y, gib: s.einheiten[B]!.inventar!.indexOf(weapon) }], s).stand
    expect(s.einheiten[Y]!.inventar).toContain(weapon)
    // Nicht benachbart
    expect(attempt(s, { typ: 'tauschen', id: B, mit: N, gib: 0 })).toMatchObject({ ok: false, fehler: expect.stringMatching(/nicht neben/) })
  })
})

describe('Retten und Absetzen', () => {
  it('Tragen: Getragene verschwindet von der Karte, Retter hat halbe Spd/Dex; Absetzen auf ein freies Nachbarfeld', () => {
    let s = start()
    // ohne Ysoldes Lied des Mutes (Aura auf Nachbarn), die beim Tragen nicht mehr wirkt
    const spd = combatUnit(c, change(s, Y, { aktiv: false }), B).stats.spd
    s = game([{ typ: 'retten', id: B, ziel: Y }], s).stand
    expect(s.einheiten[Y]).toMatchObject({ aktiv: false, getragenVon: B })
    expect(s.einheiten[B]!.traegt).toBe(Y)
    expect(combatUnit(c, s, B).stats.spd).toBe(Math.floor(spd / 2))
    s = change(s, B, { hatGehandelt: false })
    expect(attempt(s, { typ: 'absetzen', id: B, x: 3, y: 0 })).toMatchObject({ ok: false })
    s = game([{ typ: 'absetzen', id: B, x: 0, y: 1 }], s).stand
    expect(s.einheiten[Y]).toMatchObject({ aktiv: true, x: 0, y: 1, getragenVon: null })
    expect(s.einheiten[B]!.traegt).toBeNull()
  })

  it('fällt die Trägerin, landet die getragene Einheit auf dem nächsten freien Feld', () => {
    let s = game([{ typ: 'retten', id: B, ziel: Y }], start()).stand
    s = change(s, B, { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false } })
    const ev = dropCarried(c, s, [B])
    expect(ev).toHaveLength(1)
    s = apply(s, ev[0]!)
    expect(s.einheiten[Y]).toMatchObject({ aktiv: true, getragenVon: null })
  })
})

describe('Türen, Truhen, Hebel (E-86)', () => {
  it('eine geschlossene Tür sperrt den Weg, bis sie jemand öffnet', () => {
    let s = change(start(), N, { x: 2, y: 1 })
    expect(moveRange(c, s, N).has('4,1')).toBe(false)
    s = game([{ typ: 'interagieren', id: N, x: 3, y: 1 }], s).stand
    expect(s.geoeffnet).toEqual(['3,1'])
    s = change(s, N, { hatGehandelt: false, hatBewegt: false })
    expect(moveRange(c, s, N).has('4,1')).toBe(true)
  })

  it('verschlossene Truhe: ohne Schlüssel nein, mit Dietrich ja (eine Ladung), Inhalt ins Inventar; Schlossknacker braucht nichts', () => {
    let s = change(change(start(), B, { x: 1, y: 2 }), N, { x: 6, y: 6 })
    expect(attempt(s, { typ: 'interagieren', id: B, x: 1, y: 3 })).toMatchObject({ ok: false, fehler: expect.stringMatching(/verschlossen/) })
    // Nima hat hier Schlossknacker (siehe oben)
    expect(attempt(change(change(s, B, { x: 6, y: 6 }), N, { x: 1, y: 2 }), { typ: 'interagieren', id: N, x: 1, y: 3 })).toMatchObject({ ok: true })
    s = change(s, B, { inventar: ['jorins_grossschwert', 'dietrich'], ladungen: { dietrich: 3 } })
    s = game([{ typ: 'interagieren', id: B, x: 1, y: 3 }], s).stand
    expect(s.einheiten[B]!.inventar).toContain('elixier')
    expect(s.einheiten[B]!.ladungen).toMatchObject({ dietrich: 2 })
    expect(attempt(change(s, B, { hatGehandelt: false }), { typ: 'interagieren', id: B, x: 1, y: 3 })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/schon offen/),
    })
  })

  it('Hebel: wird umgelegt und steht im Protokoll (die Wirkung bestimmt die SL)', () => {
    const s = change(start(), B, { x: 0, y: 2 })
    const r = game([{ typ: 'interagieren', id: B, x: 0, y: 3 }], s)
    expect(r.alle[0]).toMatchObject({ typ: 'objekt/geoeffnet', art: 'hebel' })
  })
})

describe('Fähigkeiten mit Wirkung (E-98)', () => {
  it('Singen: nur auf Nachbarn, die schon gehandelt haben; sie dürfen noch einmal; Mamas Lied senkt die Erstarrung', () => {
    let s = start()
    expect(actionAbilities(c, s, Y)).toContain('lied')
    expect(attempt(s, { typ: 'faehigkeit_einsetzen', id: Y, faehigkeit: 'lied', ziel: B })).toMatchObject({ ok: false })
    s = game([{ typ: 'warten', id: B }], s).stand
    s = apply(s, { typ: 'sl/einheit', id: B, patch: { erstarrung: 2 } })
    const r = game([{ typ: 'faehigkeit_einsetzen', id: Y, faehigkeit: 'lied', ziel: B }], s)
    expect(r.alle[0]).toMatchObject({ typ: 'aktion/wirkung', von: Y, faehigkeit: 'lied', ziel: B })
    expect(r.stand.einheiten[B]).toMatchObject({ hatGehandelt: false, hatBewegt: false, erstarrung: 1 })
    expect(r.stand.einheiten[Y]!.hatGehandelt).toBe(true)
    expect(attempt(s, { typ: 'faehigkeit_einsetzen', id: B, faehigkeit: 'kristallwolke_zuenden' })).toMatchObject({ ok: false })
  })
})

describe('Inventar der Spielerfiguren übersteht die Begegnung', () => {
  it('verbrauchte Ladungen gelten danach weiter', () => {
    const PIA: Actor = { rolle: 'spieler', id: 'p1', name: 'Pia' }
    let gameState = emptyState()
    const run = (a: Actor, b: Command) => {
      const r = executeCommand(c, gameState, a, b, seededRng(2))
      if (!r.ok) throw new Error(r.fehler)
      for (const e of r.ereignisse) gameState = apply(gameState, e)
    }
    run(PIA, {
      typ: 'figur_einreichen',
      erschaffung: {
        ...emptyCreation(),
        name: 'Pia',
        punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
        persoenlich: 'ruhige_hand',
        talente: ['schwert', 'bogen'],
      },
    })
    run(GM_ROLE, { typ: 'figur_freigeben', figur: 'sf_pia' })
    run(GM_ROLE, { typ: 'gegenstand_geben', figur: 'sf_pia', gegenstand: 'heiltrank' })
    run(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
    gameState = change(gameState, 'figur:sf_pia', { hp: 5 })
    run(PIA, { typ: 'gegenstand_benutzen', id: 'figur:sf_pia', gegenstand: 'heiltrank' })
    run(GM_ROLE, { typ: 'begegnung_beenden' })
    expect(gameState.figuren.sf_pia).toMatchObject({ inventar: ['eisenschwert', 'heiltrank'], ladungen: { heiltrank: 2 } })
  })
})

describe('Kapitel, Wunden und Lager (E-33, E-100)', () => {
  const PIA: Actor = { rolle: 'spieler', id: 'p1', name: 'Pia' }
  function mitPia() {
    let gameState = emptyState()
    const run = (a: Actor, b: Command) => {
      const r = executeCommand(c, gameState, a, b, seededRng(2))
      if (!r.ok) throw new Error(r.fehler)
      for (const e of r.ereignisse) gameState = apply(gameState, e)
    }
    run(PIA, {
      typ: 'figur_einreichen',
      erschaffung: {
        ...emptyCreation(),
        name: 'Pia',
        punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
        persoenlich: 'ruhige_hand',
        talente: ['schwert', 'bogen'],
      },
    })
    run(GM_ROLE, { typ: 'figur_freigeben', figur: 'sf_pia' })
    return { lauf: run, get: () => gameState, set: (s: GameState) => (gameState = s) }
  }

  it('HP bleiben zwischen Begegnungen, Erstarrung endet mit dem Kampf (E-128); das Lager stellt alles wieder her', () => {
    const p = mitPia()
    p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
    const max = p.get().einheiten['figur:sf_pia']!.maxHp
    p.set(change(p.get(), 'figur:sf_pia', { hp: 7, erstarrung: 1 }))
    p.lauf(GM_ROLE, { typ: 'begegnung_beenden' })
    expect(p.get().figuren.sf_pia!.kapitel).toMatchObject({ hp: 7, erstarrung: 0, wunden: 0 })
    p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
    expect(p.get().einheiten['figur:sf_pia']).toMatchObject({ hp: 7, erstarrung: 0, maxHp: max })
    expect(attempt(p.get(), { typ: 'lager_aufschlagen' })).toMatchObject({ ok: false })
    p.lauf(GM_ROLE, { typ: 'begegnung_beenden' })
    p.lauf(GM_ROLE, { typ: 'lager_aufschlagen' })
    expect(p.get().figuren.sf_pia!.kapitel).toBeUndefined()
    p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
    expect(p.get().einheiten['figur:sf_pia']).toMatchObject({ hp: max, erstarrung: 0 })
  })

  it('Rückzug: 1 Wunde (−20 % max HP), mit 2 Wunden bis zum Lager nicht einsetzbar', () => {
    const p = mitPia()
    p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
    const max = p.get().einheiten['figur:sf_pia']!.maxHp
    p.lauf(GM_ROLE, { typ: 'begegnung_beenden' })
    for (let w = 1; w <= 2; w++) {
      p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
      p.set(change(p.get(), 'figur:sf_pia', { hp: 0, aktiv: false, status: 'zurueckgezogen' }))
      p.lauf(GM_ROLE, { typ: 'begegnung_beenden' })
      expect(p.get().figuren.sf_pia!.kapitel).toMatchObject({ hp: 1, wunden: w })
      if (w === 1) {
        p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle' })
        const e = p.get().einheiten['figur:sf_pia']!
        expect(e.maxHp).toBe(Math.floor(max * 0.8))
        expect(e.hp).toBe(1)
        p.lauf(GM_ROLE, { typ: 'begegnung_beenden' })
      }
    }
    expect(attempt(p.get(), { typ: 'begegnung_starten', begegnung: 'halle', teilnehmer: ['sf_pia'] })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/2 Wunden/),
    })
    p.lauf(GM_ROLE, { typ: 'lager_aufschlagen' })
    p.lauf(GM_ROLE, { typ: 'begegnung_starten', begegnung: 'halle', teilnehmer: ['sf_pia'] })
  })
})

describe('Aufstellung und angeforderte Proben (E-103, E-104)', () => {
  it('Aufstellung: nur auf Startfelder, Tausch mit Verbündeten; Handeln erst nach dem Kampfbeginn', () => {
    let s = game([{ typ: 'begegnung_starten', begegnung: 'halle', teilnehmer: ['bram', 'ysolde'], aufstellung: true }]).stand
    expect(s.aufstellung).toEqual(['0,0', '0,1', '1,1', '0,2'])
    expect(s.zielAnsage).toBe(false)
    const b0 = { x: s.einheiten[B]!.x, y: s.einheiten[B]!.y }
    const y0 = { x: s.einheiten[Y]!.x, y: s.einheiten[Y]!.y }
    expect(attempt(s, { typ: 'aufstellen', id: B, x: 5, y: 1 })).toMatchObject({ ok: false, fehler: 'Nur auf die Startfelder.' })
    s = game([{ typ: 'aufstellen', id: B, x: y0.x, y: y0.y }], s).stand
    expect(s.einheiten[B]).toMatchObject(y0)
    expect(s.einheiten[Y]).toMatchObject(b0)
    expect(attempt(s, { typ: 'warten', id: B })).toMatchObject({ ok: false, fehler: expect.stringMatching(/aufstellen/) })
    expect(attempt(s, { typ: 'phase_beenden' })).toMatchObject({ ok: false })
    s = game([{ typ: 'kampf_beginnen' }], s).stand
    expect(s.aufstellung).toBeNull()
    // Zielansage (E-125): erst nach der Aufstellung, schließen geht einmal
    expect(s.zielAnsage).toBe(true)
    s = game([{ typ: 'ziel_ansage_schliessen' }], s).stand
    expect(s.zielAnsage).toBe(false)
    expect(attempt(s, { typ: 'ziel_ansage_schliessen' })).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'aufstellen', id: B, x: 0, y: 2 })).toMatchObject({ ok: false })
    game([{ typ: 'warten', id: B }], s)
  })

  it('Probe anfordern: nur der gemeinte Spieler würfelt, die Chance rechnet der Server, die Anfrage ist danach weg', () => {
    const ANNA: Actor = { rolle: 'spieler', id: 'p1', name: 'Anna' }
    const BEN: Actor = { rolle: 'spieler', id: 'p2', name: 'Ben' }
    let s = game([
      { typ: 'zuteilen', figur: 'bram', spieler: 'p1' },
      { typ: 'probe_anfordern', figur: 'bram', wert: 'weisheit', schwierigkeit: 'schwer' },
    ]).stand
    const a = s.probenAnfragen![0]!
    expect(a).toMatchObject({ figur: 'bram', spieler: 'p1', wert: 'weisheit' })
    expect(executeCommand(c, s, BEN, { typ: 'probe', anfrage: a.id, wer: 'x', wert: 'x', zahl: 99, schwierigkeit: 'leicht' }, seededRng(1))).toMatchObject({
      ok: false,
    })
    const r = executeCommand(c, s, ANNA, { typ: 'probe', anfrage: a.id, wer: 'x', wert: 'x', zahl: 99, schwierigkeit: 'leicht' }, seededRng(1))
    if (!r.ok) throw new Error(r.fehler)
    expect(r.ereignisse[0]).toMatchObject({ typ: 'probe', wer: 'Bram', wert: 'Weisheit', chance: requestedCheck(c, s, a).chance, anfrage: a.id })
    for (const e of r.ereignisse) s = apply(s, e)
    expect(s.probenAnfragen).toEqual([])
  })
})

describe('Krit-Ausschnitt (E-107)', () => {
  it('SL setzt Ausschnitte für Figuren- und Gegnerbilder; ungültige Werte, fremde Schlüssel und fremde Figuren werden abgelehnt', () => {
    const a = { x: 0.3, y: 0.05, w: 0.4, h: 0.25, form: 'kreis' as const }
    let s = game([{ typ: 'bild_ausschnitt', schluessel: 'krit_figur_ysolde', ausschnitt: a }]).stand
    expect(s.ausschnitte?.krit_figur_ysolde).toEqual(a)
    // Gesicht im Kampfgespräch (E-137): eigener Ausschnitt über dem Porträt
    s = game([{ typ: 'bild_ausschnitt', schluessel: 'gespraech_gegner_soeldner', ausschnitt: { ...a, form: 'quadrat' } }], s).stand
    expect(s.ausschnitte?.gespraech_gegner_soeldner?.form).toBe('quadrat')
    expect(attempt(s, { typ: 'bild_ausschnitt', schluessel: 'gespraech_karte_halle', ausschnitt: a })).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'bild_ausschnitt', schluessel: 'karte_halle', ausschnitt: a })).toMatchObject({ ok: false })
    expect(attempt(s, { typ: 'bild_ausschnitt', schluessel: 'figur_ysolde', ausschnitt: { ...a, w: 0.9 } })).toMatchObject({ ok: false })
    const PIA: Actor = { rolle: 'spieler', id: 'p9', name: 'Pia' }
    expect(executeCommand(c, s, PIA, { typ: 'bild_ausschnitt', schluessel: 'figur_ysolde', ausschnitt: a }, seededRng(1))).toMatchObject({ ok: false })
    s = game([{ typ: 'bild_ausschnitt', schluessel: 'krit_figur_ysolde', ausschnitt: null }], s).stand
    expect(s.ausschnitte?.krit_figur_ysolde).toBeUndefined()
  })
})

describe('Zug zurücknehmen (E-109)', () => {
  const P1: Actor = { rolle: 'spieler', id: 'p1', name: 'Anna' }
  const asRole = (s: GameState, b: Command, who: Actor = P1) => {
    const r = executeCommand(c, s, who, b, seededRng(1))
    if (!r.ok) return r.fehler
    return r.ereignisse.reduce((x, e) => apply(x, e), s)
  }
  it('Spieler nehmen den Zug ihrer Einheit zurück und ziehen neu – nicht nach der Aktion, nicht für fremde Einheiten', () => {
    const s0 = change(start(), Y, { spielerId: 'p1' })
    const s1 = asRole(s0, { typ: 'bewegen', id: Y, x: 1, y: 2 }) as GameState
    expect(s1.einheiten[Y]).toMatchObject({ x: 1, y: 2, hatBewegt: true, vorher: [0, 1] })
    expect(asRole(s1, { typ: 'zug_zuruecknehmen', id: B })).toMatch(/nicht von dir gesteuert/)
    const s2 = asRole(s1, { typ: 'zug_zuruecknehmen', id: Y }) as GameState
    expect(s2.einheiten[Y]).toMatchObject({ x: 0, y: 1, hatBewegt: false, bewegt: 0, vorher: null })
    const s3 = asRole(s2, { typ: 'bewegen', id: Y, x: 2, y: 1 }) as GameState
    expect(s3.einheiten[Y]).toMatchObject({ x: 2, y: 1 })
    const s4 = asRole(s3, { typ: 'warten', id: Y }) as GameState
    expect(asRole(s4, { typ: 'zug_zuruecknehmen', id: Y })).toMatch(/schon gehandelt/)
  })
  it('besetztes altes Feld oder Tauschen danach sperren das Zurücknehmen', () => {
    let s = game([{ typ: 'bewegen', id: Y, x: 1, y: 2 }], start()).stand
    s = change(s, B, { x: 0, y: 1 })
    expect(attempt(s, { typ: 'zug_zuruecknehmen', id: Y })).toMatchObject({ ok: false, fehler: 'Das alte Feld ist inzwischen besetzt.' })
    s = change(s, B, { x: 0, y: 0 })
    s = game([{ typ: 'tauschen', id: Y, mit: N, gib: 0 }], s).stand
    expect(attempt(s, { typ: 'zug_zuruecknehmen', id: Y })).toMatchObject({ ok: false })
  })
})

describe('Unterstützende Befehle (E-110)', () => {
  // Bram [0,0], Ysolde [0,1], Nima [1,1]
  it('Stoßen schiebt den Verbündeten ein Feld weiter; nur der Stoßende hat gehandelt', () => {
    const s = game([{ typ: 'unterstuetzen', id: B, ziel: Y, art: 'stossen' }], start()).stand
    expect(s.einheiten[Y]).toMatchObject({ x: 0, y: 2, hatGehandelt: false })
    expect(s.einheiten[B]).toMatchObject({ x: 0, y: 0, hatGehandelt: true })
  })
  it('Umstellen setzt den Verbündeten auf die andere Seite', () => {
    const s = game([{ typ: 'unterstuetzen', id: N, ziel: Y, art: 'umstellen' }], start()).stand
    expect(s.einheiten[Y]).toMatchObject({ x: 2, y: 1 })
    expect(s.einheiten[N]).toMatchObject({ x: 1, y: 1 })
  })
  it('Platztausch und Zurückziehen', () => {
    let s = game([{ typ: 'unterstuetzen', id: B, ziel: Y, art: 'platztausch' }], start()).stand
    expect([s.einheiten[B]!.y, s.einheiten[Y]!.y]).toEqual([1, 0])
    s = game([{ typ: 'unterstuetzen', id: N, ziel: Y, art: 'zurueckziehen' }], start()).stand
    expect(s.einheiten[N]).toMatchObject({ x: 2, y: 1 })
    expect(s.einheiten[Y]).toMatchObject({ x: 1, y: 1 })
  })
  it('kein Feld frei, kein Nachbar oder ein Gegner → Fehler', () => {
    expect(attempt(start(), { typ: 'unterstuetzen', id: N, ziel: Y, art: 'stossen' })).toMatchObject({ ok: false })
    expect(attempt(start(), { typ: 'unterstuetzen', id: B, ziel: N, art: 'stossen' })).toMatchObject({ ok: false })
    const g = Object.values(start().einheiten).find((u) => u.seite === 'gegner')!
    const s = change(start(), g.id, { x: 1, y: 0 })
    expect(attempt(s, { typ: 'unterstuetzen', id: B, ziel: g.id, art: 'stossen' })).toMatchObject({ ok: false })
  })
})
