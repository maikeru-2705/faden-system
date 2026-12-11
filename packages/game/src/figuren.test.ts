import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { characterAbilities, loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/dateien'
import { loadContentFiles } from '@faden/content/dateien'
import { apply, build, type GameEvent } from './events.ts'
import { executeCommand, hitStatuses, type Actor, type Command } from './befehle.ts'
import { combatProgress } from './figurBefehle.ts'
import { characterLearned, classUnlocked, emptyCreation, withCharacters, checkCreation, startValues, type Creation } from './figuren.ts'
import { emptyState, type GameState } from './state.ts'

// Spieldaten + eine kleine Testkarte mit schwachen Gegnern
const c = loadContent({
  ...coreWithCharacters(),
  karten: [
    ...loadContentFiles().karten,
    {
      id: 'uebungsplatz',
      name: 'Übungsplatz',
      legende: { '.': 'ebene' },
      zeilen: ['......', '......', '......'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [0, 1],
            [0, 2],
            [1, 1],
          ],
        },
      ],
      beschreibung: 'Test',
    },
  ],
  begegnungen: [
    ...loadContentFiles().begegnungen,
    {
      id: 'uebung',
      name: 'Übung',
      ort: 'Test',
      karte: 'uebungsplatz',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [1, 0] }],
      siegbedingung: 'egal',
    },
  ],
})
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }
const ANNA: Actor = { rolle: 'spieler', id: 'p1', name: 'Anna' }
const BEN: Actor = { rolle: 'spieler', id: 'p2', name: 'Ben' }

function game(commands: Array<[Actor, Command]>, rng = seededRng(7), start: GameState = emptyState()) {
  let gameState = start
  const all: GameEvent[] = []
  for (const [a, b] of commands) {
    const r = executeCommand(c, gameState, a, b, rng)
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) gameState = apply(gameState, e)
    all.push(...r.ereignisse)
  }
  return { stand: gameState, alle: all }
}
const attempt = (gameState: GameState, a: Actor, b: Command) => executeCommand(c, gameState, a, b, seededRng(1))

const mira = (): Creation => ({
  ...emptyCreation(),
  name: 'Mira Falk',
  beschreibung: 'Wildhüterin aus dem Norden.',
  herkunft: 'wille',
  hintergrund: 'wildhueter',
  grundklasse: 'rekrut',
  punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
  persoenlich: 'ruhige_hand',
  talente: ['schwert', 'bogen'],
})

describe('Erschaffung prüfen (02 §2)', () => {
  it('eine gültige Figur hat keine Probleme; Startwerte aus Grundlinie + Punkten', () => {
    expect(checkCreation(c, mira())).toEqual([])
    expect(startValues(mira())).toMatchObject({ hp: 22, str: 7, spd: 7, dex: 6, def: 6, mag: 4 })
  })

  it('meldet jede verletzte Grenze', () => {
    const p = (e: Partial<Creation>) => checkCreation(c, { ...mira(), ...e }).join(' | ')
    expect(p({ name: ' ' })).toMatch(/Namen/)
    expect(p({ punkte: { ...mira().punkte, str: 5, hp: 0 } })).toMatch(/0 bis 4/)
    expect(p({ punkte: { ...mira().punkte, str: 4 } })).toMatch(/Genau 12 Punkte/)
    expect(p({ wachstum: { ...mira().wachstum, hp: 95, str: 0 } })).toMatch(/Wachstum HP: 5–90/)
    expect(p({ wachstum: { ...mira().wachstum, hp: 60 } })).toMatch(/350 %/)
    expect(p({ anlagen: { wissen: 1, weisheit: 5, wille: 5, wunsch: 5 } })).toMatch(/Anlage wissen/)
    expect(p({ talente: ['schwert'] })).toMatch(/zwei verschiedene/)
    expect(p({ talente: ['wunschmagie', 'stab'] })).toMatch(/Kein Talent passt/)
    expect(p({ persoenlich: null })).toMatch(/Fähigkeit/)
    expect(p({ persoenlich: null, persoenlichText: 'Riecht Regen einen Tag vorher.' })).toBe('')
  })
})

describe('Einreichen und Freigeben (E-69)', () => {
  it('Spieler reicht ein, SL gibt zurück, Spieler überarbeitet, SL gibt frei', () => {
    let { stand: gameState } = game([[ANNA, { typ: 'figur_einreichen', erschaffung: mira() }]])
    const f = gameState.figuren.sf_mira_falk!
    expect(f).toMatchObject({ besitzer: 'p1', status: 'eingereicht' })
    // Ben darf Annas Figur nicht ändern
    expect(attempt(gameState, BEN, { typ: 'figur_einreichen', figur: f.id, erschaffung: mira() })).toMatchObject({
      ok: false,
      fehler: 'Das ist nicht deine Figur.',
    })
    // Nur die SL gibt zurück
    expect(attempt(gameState, ANNA, { typ: 'figur_zurueckgeben', figur: f.id, kommentar: 'x' }).ok).toBe(false)
    ;({ stand: gameState } = game([[GM_ROLE, { typ: 'figur_zurueckgeben', figur: f.id, kommentar: 'Bitte mehr Hintergrund.' }]], seededRng(1), gameState))
    expect(gameState.figuren[f.id]).toMatchObject({ status: 'zurueck', kommentar: 'Bitte mehr Hintergrund.' })
    ;({ stand: gameState } = game(
      [[ANNA, { typ: 'figur_einreichen', figur: f.id, erschaffung: { ...mira(), beschreibung: 'Länger.' } }]],
      seededRng(1),
      gameState,
    ))
    expect(gameState.figuren[f.id]!.status).toBe('eingereicht')
    expect(gameState.figuren[f.id]!.kommentar).toBeUndefined()
    ;({ stand: gameState } = game([[GM_ROLE, { typ: 'figur_freigeben', figur: f.id }]], seededRng(1), gameState))
    const free = gameState.figuren[f.id]!
    expect(free).toMatchObject({ status: 'freigegeben', stufe: 1, ep: 0, klasse: 'rekrut', inventar: ['eisenschwert'] })
    expect(free.werte).toEqual(startValues(mira()))
    expect(gameState.zuteilung[f.id]).toBe('p1')
    // Als Figur der Spieldaten: Anlagen mit Herkunftsbonus (+1 Wille), Ränge E
    const chr = withCharacters(c, gameState.figuren).figuren.get(f.id)!
    expect(chr.anlagen.wille).toBe(5)
    expect(chr.raenge.schwert).toBe('E')
  })

  it('Freitext-Fähigkeit: die SL ordnet bei der Freigabe eine vorhandene zu', () => {
    const { stand: gameState } = game([
      [ANNA, { typ: 'figur_einreichen', erschaffung: { ...mira(), persoenlich: null, persoenlichText: 'Sieht im Dunkeln.' } }],
      [GM_ROLE, { typ: 'figur_freigeben', figur: 'sf_mira_falk', persoenlich: 'wachsam' }],
    ])
    expect(gameState.figuren.sf_mira_falk!.erschaffung).toMatchObject({ persoenlich: 'wachsam', persoenlichText: 'Sieht im Dunkeln.' })
  })
})

const released = (): Array<[Actor, Command]> => [
  [ANNA, { typ: 'figur_einreichen', erschaffung: mira() }],
  [GM_ROLE, { typ: 'figur_freigeben', figur: 'sf_mira_falk' }],
]

describe('Im Kampf: EP, Rang-EP, Aufstieg (02 §5–§7)', () => {
  it('ohne Angabe kämpfen die freigegebenen Spielerfiguren, nicht die Erben', () => {
    const { stand: gameState } = game([...released(), [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    const characters = Object.values(gameState.einheiten).filter((e) => e.seite === 'spieler')
    expect(characters.map((e) => e.id)).toEqual(['figur:sf_mira_falk'])
    expect(characters[0]!.spielerId).toBe('p1')
  })

  it('Schlagabtausch mit Schaden gibt EP und Rang-EP (Talent +2, Hauptwaffe +1); 100 EP → Aufstieg', () => {
    const { stand: gameState } = game([
      ...released(),
      [GM_ROLE, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 95 }],
      [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }],
    ])
    const combat: Extract<GameEvent, { typ: 'kampf' }> = {
      typ: 'kampf',
      angreifer: 'figur:sf_mira_falk',
      verteidiger: 'g1',
      distanz: 1,
      kunst: null,
      waffe: 'eisenschwert',
      schlaege: [{ by: 'attacker', followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 5, healed: 0, targetHpAfter: 10 }],
      folgen: [],
      haltbarkeit: 0,
    }
    const ev = combatProgress(withCharacters(c, gameState.figuren), gameState, combat, seededRng(3))
    expect(ev[0]).toMatchObject({ typ: 'figur/fortschritt', ep: 10, rangEp: { schwert: 4 }, klassenEp: 1 })
    expect(ev[1]).toMatchObject({ typ: 'figur/aufstieg', stufe: 2 })
    const laterOn = ev.reduce(apply, gameState)
    const f = laterOn.figuren.sf_mira_falk!
    expect(f).toMatchObject({ stufe: 2, ep: 5 })
    const g = (ev[1] as Extract<GameEvent, { typ: 'figur/aufstieg' }>).gewinne
    expect(f.werte.str).toBe(gameState.figuren.sf_mira_falk!.werte.str + g.str)
    // max. HP der Einheit steigt mit
    expect(laterOn.einheiten['figur:sf_mira_falk']!.maxHp).toBe(gameState.einheiten['figur:sf_mira_falk']!.maxHp + g.hp)
    // Mindestgewinn: mindestens 2 Werte (bis zu 3 Neuwürfe)
    expect(Object.values(g).filter((n) => n > 0).length).toBeGreaterThanOrEqual(2)
  })

  it('echter Angriff über den Befehl: irgendwann trifft Mira und bekommt EP', () => {
    let { stand: gameState } = game([...released(), [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    let ep = 0
    for (let i = 0; i < 15 && ep === 0; i++) {
      const r = executeCommand(c, gameState, ANNA, { typ: 'angreifen', id: 'figur:sf_mira_falk', ziel: 'g1' }, seededRng(100 + i))
      if (!r.ok) throw new Error(r.fehler)
      ep = r.ereignisse.filter((e) => e.typ === 'figur/fortschritt').length
      // Zug zurückgeben, HP auffüllen, nochmal
      gameState = apply(gameState, { typ: 'sl/einheit', id: 'figur:sf_mira_falk', patch: { hatGehandelt: false } })
    }
    expect(ep).toBe(1)
  })

  it('wer nicht mitkämpft, bekommt beim Beenden die Hälfte des Schnitts', () => {
    const ben: Creation = { ...mira(), name: 'Ben Ruß', talente: ['axt', 'lanze'] }
    let { stand: gameState } = game([
      ...released(),
      [BEN, { typ: 'figur_einreichen', erschaffung: ben }],
      [GM_ROLE, { typ: 'figur_freigeben', figur: 'sf_ben_russ' }],
      [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung', teilnehmer: ['sf_mira_falk'] }],
      [GM_ROLE, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 40 }],
    ])
    expect(gameState.begegnungEp).toEqual({ sf_mira_falk: 40 })
    ;({ stand: gameState } = game([[GM_ROLE, { typ: 'begegnung_beenden' }]], seededRng(1), gameState))
    expect(gameState.figuren.sf_ben_russ!.ep).toBe(20)
  })
})

describe('Lager: Klassenwechsel und Inventar (E-73)', () => {
  it('Bewegungsränge können wie Waffenränge trainiert werden', () => {
    const { stand: gameState } = game([
      ...released(),
      [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'beritten', menge: 20 }],
      [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'flieger', menge: 10 }],
    ])
    expect(gameState.figuren.sf_mira_falk!.rangEp.beritten).toBe(20)
    expect(gameState.figuren.sf_mira_falk!.rangEp.flieger).toBe(10)
  })

  it('Klassen sind erst mit Stufe und Rang frei; die SL darf trotzdem; nicht während einer Begegnung', () => {
    let { stand: gameState } = game(released())
    const f = () => gameState.figuren.sf_mira_falk!
    expect(classUnlocked(c, f(), 'klingenlaeufer')).toEqual({ frei: false, grund: 'ab Stufe 5' })
    expect(attempt(gameState, ANNA, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' })).toMatchObject({ ok: false })
    // Stufe 5 und Rang D im Schwert
    ;({ stand: gameState } = game(
      [
        [GM_ROLE, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 400 }],
        [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
      ],
      seededRng(1),
      gameState,
    ))
    expect(f().stufe).toBe(5)
    expect(classUnlocked(c, f(), 'klingenlaeufer').frei).toBe(true)
    expect(classUnlocked(c, f(), 'jaeger')).toMatchObject({ frei: false, grund: expect.stringMatching(/Rang D in bogen/) })
    ;({ stand: gameState } = game([[ANNA, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' }]], seededRng(1), gameState))
    expect(f().klasse).toBe('klingenlaeufer')
    // SL darf auch gesperrte Klassen setzen
    ;({ stand: gameState } = game([[GM_ROLE, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'jaeger' }]], seededRng(1), gameState))
    expect(f().klasse).toBe('jaeger')
    // Nicht im Kampf
    ;({ stand: gameState } = game([[GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }]], seededRng(1), gameState))
    expect(attempt(gameState, ANNA, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/Lager/),
    })
  })

  it('Inventar: ablegen in den Konvoi, nehmen, ausrüsten; mindestens 1, höchstens 5', () => {
    let { stand: gameState } = game([...released(), [GM_ROLE, { typ: 'gegenstand_geben', figur: 'sf_mira_falk', gegenstand: 'eisenbogen' }]])
    expect(gameState.figuren.sf_mira_falk!.inventar).toEqual(['eisenschwert', 'eisenbogen'])
    ;({ stand: gameState } = game([[ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ausruesten', index: 1 }]], seededRng(1), gameState))
    expect(gameState.figuren.sf_mira_falk!.inventar).toEqual(['eisenbogen', 'eisenschwert'])
    ;({ stand: gameState } = game([[ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ablegen', index: 1 }]], seededRng(1), gameState))
    expect(gameState.konvoi).toEqual(['eisenschwert'])
    expect(attempt(gameState, ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ablegen', index: 0 })).toMatchObject({ ok: false })
    ;({ stand: gameState } = game([[ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'nehmen', index: 0 }]], seededRng(1), gameState))
    expect(gameState.konvoi).toEqual([])
    expect(attempt(gameState, BEN, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ablegen', index: 0 })).toMatchObject({
      ok: false,
      fehler: 'Das ist nicht deine Figur.',
    })
  })

  it('Rückgängig: Stand ohne das letzte Ereignis ist der Stand davor', () => {
    const { alle: all } = game([...released(), [GM_ROLE, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 150 }]])
    const before = build(all.slice(0, -1))
    const withoutLevelUp = build(all.slice(0, -2))
    expect(before.figuren.sf_mira_falk!.stufe).toBe(1)
    expect(before.figuren.sf_mira_falk!.ep).toBe(150)
    expect(withoutLevelUp.figuren.sf_mira_falk!.ep).toBe(0)
  })
})

describe('Fähigkeiten und Kampfkünste lernen und ausrüsten (E-111, E-112)', () => {
  const learned = (all: GameEvent[]) => all.filter((e): e is Extract<GameEvent, { typ: 'figur/gelernt' }> => e.typ === 'figur/gelernt')
  const strike: Extract<GameEvent, { typ: 'kampf' }> = {
    typ: 'kampf',
    angreifer: 'figur:sf_mira_falk',
    verteidiger: 'g1',
    distanz: 1,
    kunst: null,
    waffe: 'eisenschwert',
    schlaege: [{ by: 'attacker', followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 5, healed: 0, targetHpAfter: 10 }],
    folgen: [],
    haltbarkeit: 0,
  }

  it('Rang D und C im Training: Künste und Waffenrang-Fähigkeit werden gelernt und gemeldet; ohne Wahl automatisch ausgerüstet', () => {
    let { stand: gameState, alle: all } = game([...released(), [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }]])
    expect(learned(all)).toEqual([expect.objectContaining({ kuenste: ['zornesschlag', 'nebelschlitzer'], grund: 'Training im Lager' })])
    let chr = withCharacters(c, gameState.figuren).figuren.get('sf_mira_falk')!
    expect(chr.kampfkuenste).toEqual(['zornesschlag', 'nebelschlitzer'])
    ;({ stand: gameState, alle: all } = game(
      [
        [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
        [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 10 }],
      ],
      seededRng(1),
      gameState,
    ))
    const isNew = learned(all)
    expect(isNew).toHaveLength(1)
    expect(isNew[0]!.faehigkeiten).toContain('rang_schwert_c')
    expect(isNew[0]!.kuenste).toEqual(['tiefer_fall', 'ruestungsriss', 'tigerhieb'])
    chr = withCharacters(c, gameState.figuren).figuren.get('sf_mira_falk')!
    expect(chr.kampfkuenste[0]).toBe('tiefer_fall') // höchster Rang zuerst
    expect(chr.ausgeruestet).toContain('rang_schwert_c')
    // Persönliche und Klassenfähigkeit gelten immer und belegen keinen Slot
    expect(characterLearned(c, gameState.figuren.sf_mira_falk!).faehigkeiten).not.toContain('ruhige_hand')
  })

  it('Ausrüsten: nur Gelerntes, keine Doppelten; Spieler nur im Lager, die SL immer; Neues füllt freie Slots', () => {
    let { stand: gameState } = game([
      ...released(),
      [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
      [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'bogen', menge: 20 }],
    ])
    const off = (b: { faehigkeiten?: string[]; kuenste?: string[] }, a: Actor = ANNA) =>
      attempt(gameState, a, { typ: 'faehigkeiten_ausruesten', figur: 'sf_mira_falk', faehigkeiten: [], kuenste: [], ...b })
    expect(off({ kuenste: ['rasender_hieb'] })).toMatchObject({ ok: false, fehler: expect.stringMatching(/nicht gelernt/) })
    expect(off({ kuenste: ['zornesschlag', 'zornesschlag'] })).toMatchObject({ ok: false, fehler: expect.stringMatching(/doppelt/) })
    expect(off({ kuenste: ['zornesschlag'] }, BEN)).toMatchObject({ ok: false })
    ;({ stand: gameState } = game(
      [[ANNA, { typ: 'faehigkeiten_ausruesten', figur: 'sf_mira_falk', faehigkeiten: [], kuenste: ['schweifschuss'] }]],
      seededRng(1),
      gameState,
    ))
    expect(withCharacters(c, gameState.figuren).figuren.get('sf_mira_falk')!.kampfkuenste).toEqual(['schweifschuss'])
    // Neu Gelerntes kommt in die freien Slots dazu
    ;({ stand: gameState } = game(
      [
        [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
        [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 10 }],
      ],
      seededRng(1),
      gameState,
    ))
    expect(gameState.figuren.sf_mira_falk!.ausgeruestet!.kuenste).toEqual(['schweifschuss', 'tiefer_fall', 'ruestungsriss'])
    expect(gameState.figuren.sf_mira_falk!.ausgeruestet!.faehigkeiten).toContain('rang_schwert_c')
    // Während einer Begegnung nur die SL
    ;({ stand: gameState } = game([[GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }]], seededRng(1), gameState))
    expect(off({ kuenste: ['zornesschlag'] })).toMatchObject({ ok: false, fehler: expect.stringMatching(/Lager/) })
    expect(off({ kuenste: ['zornesschlag'] }, GM_ROLE)).toMatchObject({ ok: true })
  })

  it('Ausgerüstete Kunst ist im Angriff nutzbar, abgelegte nicht', () => {
    let { stand: gameState } = game([
      ...released(),
      [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
      [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }],
    ])
    const r = executeCommand(c, gameState, ANNA, { typ: 'angreifen', id: 'figur:sf_mira_falk', ziel: 'g1', kunst: 'zornesschlag' }, seededRng(4))
    expect(r).toMatchObject({ ok: true })
    const combat = (r as { ereignisse: GameEvent[] }).ereignisse.find((e) => e.typ === 'kampf')
    expect(combat).toMatchObject({ kunst: 'zornesschlag', haltbarkeit: 2 })
    ;({ stand: gameState } = game(
      [[GM_ROLE, { typ: 'faehigkeiten_ausruesten', figur: 'sf_mira_falk', faehigkeiten: [], kuenste: [] }]],
      seededRng(1),
      gameState,
    ))
    expect(attempt(gameState, ANNA, { typ: 'angreifen', id: 'figur:sf_mira_falk', ziel: 'g1', kunst: 'zornesschlag' })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/kennt/),
    })
  })

  it('Die SL verleiht und entzieht; Klassenfähigkeiten nicht; Spieler dürfen es nicht; Lore gilt ohne Slot', () => {
    let { stand: gameState, alle: all } = game([
      ...released(),
      [GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'crescendo' }],
    ])
    expect(learned(all)).toEqual([expect.objectContaining({ faehigkeiten: ['crescendo'] })])
    expect(withCharacters(c, gameState.figuren).figuren.get('sf_mira_falk')!.ausgeruestet).toContain('crescendo')
    ;({ stand: gameState } = game(
      [[GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'ungeschrieben' }]],
      seededRng(1),
      gameState,
    ))
    expect(characterAbilities(withCharacters(c, gameState.figuren), 'sf_mira_falk')).toContain('ungeschrieben')
    expect(characterLearned(c, gameState.figuren.sf_mira_falk!).faehigkeiten).not.toContain('ungeschrieben')
    expect(attempt(gameState, GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'schwert_krit_3' })).toMatchObject({
      ok: false,
    })
    expect(attempt(gameState, ANNA, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'sammeln' })).toMatchObject({ ok: false })
    ;({ stand: gameState } = game(
      [[GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'kunst', id: 'rasender_sturm' }]],
      seededRng(1),
      gameState,
    ))
    expect(characterLearned(c, gameState.figuren.sf_mira_falk!).kuenste).toContain('rasender_sturm')
    // Entziehen wirkt auch auf Abgeleitetes (Rang)
    ;({ stand: gameState } = game(
      [
        [GM_ROLE, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
        [GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'kunst', id: 'zornesschlag', entziehen: true }],
        [GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'crescendo', entziehen: true }],
      ],
      seededRng(1),
      gameState,
    ))
    const g = characterLearned(c, gameState.figuren.sf_mira_falk!)
    expect(g.kuenste).not.toContain('zornesschlag')
    expect(g.faehigkeiten).not.toContain('crescendo')
  })

  it('Meisterung nach genug Klassen-EP wird gemeldet und bleibt nach dem Klassenwechsel', () => {
    let { stand: gameState } = game([...released(), [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    const all: GameEvent[] = []
    for (let i = 0; i < 10; i++) {
      const ev = combatProgress(withCharacters(c, gameState.figuren), gameState, strike, seededRng(i))
      for (const e of ev) gameState = apply(gameState, e)
      all.push(...ev)
    }
    expect(learned(all).flatMap((e) => e.faehigkeiten)).toContain('kampfgrundlagen')
    ;({ stand: gameState } = game(
      [
        [GM_ROLE, { typ: 'begegnung_beenden' }],
        [GM_ROLE, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' }],
      ],
      seededRng(1),
      gameState,
    ))
    expect(characterLearned(c, gameState.figuren.sf_mira_falk!).faehigkeiten).toContain('kampfgrundlagen')
  })
})

describe('Erben: Slots, Verleihen, Entziehen (E-115)', () => {
  const ysolde = (gameState: GameState) => withCharacters(c, gameState.figuren, gameState.erbenSlots).figuren.get('ysolde')!

  it('ohne Wahl gelten die Slots aus den Daten; die SL und der zugeteilte Spieler rüsten um, andere nicht', () => {
    expect(ysolde(emptyState()).ausgeruestet).toEqual(c.figuren.get('ysolde')!.ausgeruestet)
    let { stand: gameState } = game([[GM_ROLE, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1', spielerName: 'Anna' }]])
    const choice: Command = {
      typ: 'faehigkeiten_ausruesten',
      figur: 'ysolde',
      faehigkeiten: ['rang_wunschmagie_b', 'lied_des_mutes'],
      kuenste: ['tiefer_fall'],
    }
    expect(attempt(gameState, BEN, choice).ok).toBe(false)
    ;({ stand: gameState } = game([[ANNA, choice]], seededRng(1), gameState))
    expect(ysolde(gameState).ausgeruestet).toEqual(['rang_wunschmagie_b', 'lied_des_mutes'])
    expect(ysolde(gameState).kampfkuenste).toEqual(['tiefer_fall'])
    // Nicht Gelerntes geht nicht
    expect(attempt(gameState, GM_ROLE, { ...choice, faehigkeiten: ['rang_axt_d'] } as Command).ok).toBe(false)
  })

  it('Verleihen hält die Slots fest, legt Neues in freie Slots; Entziehen nimmt es wieder heraus', () => {
    let { stand: gameState, alle: all } = game([
      [GM_ROLE, { typ: 'faehigkeiten_ausruesten', figur: 'ysolde', faehigkeiten: ['lied_des_mutes'], kuenste: [] }],
      [GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'ysolde', art: 'faehigkeit', id: 'crescendo' }],
    ])
    expect(all.at(-1)).toMatchObject({ typ: 'figur/gelernt', figur: 'ysolde', faehigkeiten: ['crescendo'] })
    expect(ysolde(gameState).ausgeruestet).toEqual(['lied_des_mutes', 'crescendo'])
    ;({ stand: gameState } = game(
      [[GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'ysolde', art: 'faehigkeit', id: 'crescendo', entziehen: true }]],
      seededRng(1),
      gameState,
    ))
    expect(ysolde(gameState).ausgeruestet).toEqual(['lied_des_mutes'])
    // Ohne eigene Wahl: die Daten-Slots werden beim Verleihen festgehalten (volle Slots bleiben voll)
    ;({ stand: gameState, alle: all } = game([[GM_ROLE, { typ: 'faehigkeit_verleihen', figur: 'bram', art: 'kunst', id: 'rasender_hieb' }]]))
    expect(all.map((e) => e.typ)).toEqual(['figur/ausgeruestet', 'figur/verliehen', 'figur/gelernt'])
    expect(withCharacters(c, gameState.figuren, gameState.erbenSlots).figuren.get('bram')!.kampfkuenste).toEqual(c.figuren.get('bram')!.kampfkuenste)
    // Spieler dürfen nicht verleihen
    expect(attempt(gameState, ANNA, { typ: 'faehigkeit_verleihen', figur: 'bram', art: 'kunst', id: 'rasender_hieb' }).ok).toBe(false)
  })
})

describe('Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust)', () => {
  it('stößt das Ziel 1 Feld vom Angreifer weg, wenn frei; sonst bleibt es stehen', () => {
    let { stand: gameState } = game([...released(), [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    gameState = apply(gameState, { typ: 'sl/einheit', id: 'figur:sf_mira_falk', patch: { x: 0, y: 0 } })
    const cc = withCharacters(c, gameState.figuren)
    const hits = [
      { by: 'attacker' as const, followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 1, healed: 0, targetHpAfter: 10 },
    ]
    const g1 = gameState.einheiten.g1!
    expect(hitStatuses(cc, gameState, g1, gameState.einheiten['figur:sf_mira_falk']!, hits, 1)).toMatchObject({ x: 2, y: 0 })
    expect(hitStatuses(cc, gameState, g1, gameState.einheiten['figur:sf_mira_falk']!, hits, 0)).not.toHaveProperty('x')
    // Feld dahinter besetzt → kein Stoß
    const taken = apply(gameState, { typ: 'sl/einheit', id: 'figur:sf_mira_falk', patch: { x: 2, y: 0 } })
    expect(hitStatuses(cc, taken, g1, { ...taken.einheiten['figur:sf_mira_falk']!, x: 0, y: 0 }, hits, 1)).not.toHaveProperty('x')
  })
})
