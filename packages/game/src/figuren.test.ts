import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { figurFaehigkeiten, loadContent } from '@faden/content'
import { kernMitFiguren } from '@faden/content/dateien'
import { ladeInhalte } from '@faden/content/dateien'
import { anwenden, aufbauen, type Ereignis } from './events.ts'
import { befehlAusfuehren, trefferZustaende, type Akteur, type Befehl } from './befehle.ts'
import { kampfFortschritt } from './figurBefehle.ts'
import { figurGelernt, klasseFrei, leereErschaffung, mitFiguren, pruefeErschaffung, startwerte, type Erschaffung } from './figuren.ts'
import { leererStand, type Spielstand } from './state.ts'

// Spieldaten + eine kleine Testkarte mit schwachen Gegnern
const c = loadContent({
  ...kernMitFiguren(),
  karten: [
    ...ladeInhalte().karten,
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
    ...ladeInhalte().begegnungen,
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
const SL: Akteur = { rolle: 'sl', name: 'SL' }
const ANNA: Akteur = { rolle: 'spieler', id: 'p1', name: 'Anna' }
const BEN: Akteur = { rolle: 'spieler', id: 'p2', name: 'Ben' }

function spiel(befehle: Array<[Akteur, Befehl]>, rng = seededRng(7), start: Spielstand = leererStand()) {
  let stand = start
  const alle: Ereignis[] = []
  for (const [a, b] of befehle) {
    const r = befehlAusfuehren(c, stand, a, b, rng)
    if (!r.ok) throw new Error(`${b.typ}: ${r.fehler}`)
    for (const e of r.ereignisse) stand = anwenden(stand, e)
    alle.push(...r.ereignisse)
  }
  return { stand, alle }
}
const versuch = (stand: Spielstand, a: Akteur, b: Befehl) => befehlAusfuehren(c, stand, a, b, seededRng(1))

const mira = (): Erschaffung => ({
  ...leereErschaffung(),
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
    expect(pruefeErschaffung(c, mira())).toEqual([])
    expect(startwerte(mira())).toMatchObject({ hp: 22, str: 7, spd: 7, dex: 6, def: 6, mag: 4 })
  })

  it('meldet jede verletzte Grenze', () => {
    const p = (e: Partial<Erschaffung>) => pruefeErschaffung(c, { ...mira(), ...e }).join(' | ')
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
    let { stand } = spiel([[ANNA, { typ: 'figur_einreichen', erschaffung: mira() }]])
    const f = stand.figuren.sf_mira_falk!
    expect(f).toMatchObject({ besitzer: 'p1', status: 'eingereicht' })
    // Ben darf Annas Figur nicht ändern
    expect(versuch(stand, BEN, { typ: 'figur_einreichen', figur: f.id, erschaffung: mira() })).toMatchObject({
      ok: false,
      fehler: 'Das ist nicht deine Figur.',
    })
    // Nur die SL gibt zurück
    expect(versuch(stand, ANNA, { typ: 'figur_zurueckgeben', figur: f.id, kommentar: 'x' }).ok).toBe(false)
    ;({ stand } = spiel([[SL, { typ: 'figur_zurueckgeben', figur: f.id, kommentar: 'Bitte mehr Hintergrund.' }]], seededRng(1), stand))
    expect(stand.figuren[f.id]).toMatchObject({ status: 'zurueck', kommentar: 'Bitte mehr Hintergrund.' })
    ;({ stand } = spiel([[ANNA, { typ: 'figur_einreichen', figur: f.id, erschaffung: { ...mira(), beschreibung: 'Länger.' } }]], seededRng(1), stand))
    expect(stand.figuren[f.id]!.status).toBe('eingereicht')
    expect(stand.figuren[f.id]!.kommentar).toBeUndefined()
    ;({ stand } = spiel([[SL, { typ: 'figur_freigeben', figur: f.id }]], seededRng(1), stand))
    const frei = stand.figuren[f.id]!
    expect(frei).toMatchObject({ status: 'freigegeben', stufe: 1, ep: 0, klasse: 'rekrut', inventar: ['eisenschwert'] })
    expect(frei.werte).toEqual(startwerte(mira()))
    expect(stand.zuteilung[f.id]).toBe('p1')
    // Als Figur der Spieldaten: Anlagen mit Herkunftsbonus (+1 Wille), Ränge E
    const fig = mitFiguren(c, stand.figuren).figuren.get(f.id)!
    expect(fig.anlagen.wille).toBe(5)
    expect(fig.raenge.schwert).toBe('E')
  })

  it('Freitext-Fähigkeit: die SL ordnet bei der Freigabe eine vorhandene zu', () => {
    const { stand } = spiel([
      [ANNA, { typ: 'figur_einreichen', erschaffung: { ...mira(), persoenlich: null, persoenlichText: 'Sieht im Dunkeln.' } }],
      [SL, { typ: 'figur_freigeben', figur: 'sf_mira_falk', persoenlich: 'wachsam' }],
    ])
    expect(stand.figuren.sf_mira_falk!.erschaffung).toMatchObject({ persoenlich: 'wachsam', persoenlichText: 'Sieht im Dunkeln.' })
  })
})

const freigegeben = (): Array<[Akteur, Befehl]> => [
  [ANNA, { typ: 'figur_einreichen', erschaffung: mira() }],
  [SL, { typ: 'figur_freigeben', figur: 'sf_mira_falk' }],
]

describe('Im Kampf: EP, Rang-EP, Aufstieg (02 §5–§7)', () => {
  it('ohne Angabe kämpfen die freigegebenen Spielerfiguren, nicht die Erben', () => {
    const { stand } = spiel([...freigegeben(), [SL, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    const figuren = Object.values(stand.einheiten).filter((e) => e.seite === 'spieler')
    expect(figuren.map((e) => e.id)).toEqual(['figur:sf_mira_falk'])
    expect(figuren[0]!.spielerId).toBe('p1')
  })

  it('Schlagabtausch mit Schaden gibt EP und Rang-EP (Talent +2, Hauptwaffe +1); 100 EP → Aufstieg', () => {
    const { stand } = spiel([
      ...freigegeben(),
      [SL, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 95 }],
      [SL, { typ: 'begegnung_starten', begegnung: 'uebung' }],
    ])
    const kampf: Extract<Ereignis, { typ: 'kampf' }> = {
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
    const ev = kampfFortschritt(mitFiguren(c, stand.figuren), stand, kampf, seededRng(3))
    expect(ev[0]).toMatchObject({ typ: 'figur/fortschritt', ep: 10, rangEp: { schwert: 4 }, klassenEp: 1 })
    expect(ev[1]).toMatchObject({ typ: 'figur/aufstieg', stufe: 2 })
    const nachher = ev.reduce(anwenden, stand)
    const f = nachher.figuren.sf_mira_falk!
    expect(f).toMatchObject({ stufe: 2, ep: 5 })
    const g = (ev[1] as Extract<Ereignis, { typ: 'figur/aufstieg' }>).gewinne
    expect(f.werte.str).toBe(stand.figuren.sf_mira_falk!.werte.str + g.str)
    // max. HP der Einheit steigt mit
    expect(nachher.einheiten['figur:sf_mira_falk']!.maxHp).toBe(stand.einheiten['figur:sf_mira_falk']!.maxHp + g.hp)
    // Mindestgewinn: mindestens 2 Werte (bis zu 3 Neuwürfe)
    expect(Object.values(g).filter((n) => n > 0).length).toBeGreaterThanOrEqual(2)
  })

  it('echter Angriff über den Befehl: irgendwann trifft Mira und bekommt EP', () => {
    let { stand } = spiel([...freigegeben(), [SL, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    let ep = 0
    for (let i = 0; i < 15 && ep === 0; i++) {
      const r = befehlAusfuehren(c, stand, ANNA, { typ: 'angreifen', id: 'figur:sf_mira_falk', ziel: 'g1' }, seededRng(100 + i))
      if (!r.ok) throw new Error(r.fehler)
      ep = r.ereignisse.filter((e) => e.typ === 'figur/fortschritt').length
      // Zug zurückgeben, HP auffüllen, nochmal
      stand = anwenden(stand, { typ: 'sl/einheit', id: 'figur:sf_mira_falk', patch: { hatGehandelt: false } })
    }
    expect(ep).toBe(1)
  })

  it('wer nicht mitkämpft, bekommt beim Beenden die Hälfte des Schnitts', () => {
    const ben: Erschaffung = { ...mira(), name: 'Ben Ruß', talente: ['axt', 'lanze'] }
    let { stand } = spiel([
      ...freigegeben(),
      [BEN, { typ: 'figur_einreichen', erschaffung: ben }],
      [SL, { typ: 'figur_freigeben', figur: 'sf_ben_russ' }],
      [SL, { typ: 'begegnung_starten', begegnung: 'uebung', teilnehmer: ['sf_mira_falk'] }],
      [SL, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 40 }],
    ])
    expect(stand.begegnungEp).toEqual({ sf_mira_falk: 40 })
    ;({ stand } = spiel([[SL, { typ: 'begegnung_beenden' }]], seededRng(1), stand))
    expect(stand.figuren.sf_ben_russ!.ep).toBe(20)
  })
})

describe('Lager: Klassenwechsel und Inventar (E-73)', () => {
  it('Bewegungsränge können wie Waffenränge trainiert werden', () => {
    const { stand } = spiel([
      ...freigegeben(),
      [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'beritten', menge: 20 }],
      [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'flieger', menge: 10 }],
    ])
    expect(stand.figuren.sf_mira_falk!.rangEp.beritten).toBe(20)
    expect(stand.figuren.sf_mira_falk!.rangEp.flieger).toBe(10)
  })

  it('Klassen sind erst mit Stufe und Rang frei; die SL darf trotzdem; nicht während einer Begegnung', () => {
    let { stand } = spiel(freigegeben())
    const f = () => stand.figuren.sf_mira_falk!
    expect(klasseFrei(c, f(), 'klingenlaeufer')).toEqual({ frei: false, grund: 'ab Stufe 5' })
    expect(versuch(stand, ANNA, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' })).toMatchObject({ ok: false })
    // Stufe 5 und Rang D im Schwert
    ;({ stand } = spiel(
      [
        [SL, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 400 }],
        [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
      ],
      seededRng(1),
      stand,
    ))
    expect(f().stufe).toBe(5)
    expect(klasseFrei(c, f(), 'klingenlaeufer').frei).toBe(true)
    expect(klasseFrei(c, f(), 'jaeger')).toMatchObject({ frei: false, grund: expect.stringMatching(/Rang D in bogen/) })
    ;({ stand } = spiel([[ANNA, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' }]], seededRng(1), stand))
    expect(f().klasse).toBe('klingenlaeufer')
    // SL darf auch gesperrte Klassen setzen
    ;({ stand } = spiel([[SL, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'jaeger' }]], seededRng(1), stand))
    expect(f().klasse).toBe('jaeger')
    // Nicht im Kampf
    ;({ stand } = spiel([[SL, { typ: 'begegnung_starten', begegnung: 'uebung' }]], seededRng(1), stand))
    expect(versuch(stand, ANNA, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/Lager/),
    })
  })

  it('Inventar: ablegen in den Konvoi, nehmen, ausrüsten; mindestens 1, höchstens 5', () => {
    let { stand } = spiel([...freigegeben(), [SL, { typ: 'gegenstand_geben', figur: 'sf_mira_falk', gegenstand: 'eisenbogen' }]])
    expect(stand.figuren.sf_mira_falk!.inventar).toEqual(['eisenschwert', 'eisenbogen'])
    ;({ stand } = spiel([[ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ausruesten', index: 1 }]], seededRng(1), stand))
    expect(stand.figuren.sf_mira_falk!.inventar).toEqual(['eisenbogen', 'eisenschwert'])
    ;({ stand } = spiel([[ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ablegen', index: 1 }]], seededRng(1), stand))
    expect(stand.konvoi).toEqual(['eisenschwert'])
    expect(versuch(stand, ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ablegen', index: 0 })).toMatchObject({ ok: false })
    ;({ stand } = spiel([[ANNA, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'nehmen', index: 0 }]], seededRng(1), stand))
    expect(stand.konvoi).toEqual([])
    expect(versuch(stand, BEN, { typ: 'inventar', figur: 'sf_mira_falk', aktion: 'ablegen', index: 0 })).toMatchObject({
      ok: false,
      fehler: 'Das ist nicht deine Figur.',
    })
  })

  it('Rückgängig: Stand ohne das letzte Ereignis ist der Stand davor', () => {
    const { alle } = spiel([...freigegeben(), [SL, { typ: 'ep_vergeben', figuren: ['sf_mira_falk'], menge: 150 }]])
    const vorher = aufbauen(alle.slice(0, -1))
    const ohneAufstieg = aufbauen(alle.slice(0, -2))
    expect(vorher.figuren.sf_mira_falk!.stufe).toBe(1)
    expect(vorher.figuren.sf_mira_falk!.ep).toBe(150)
    expect(ohneAufstieg.figuren.sf_mira_falk!.ep).toBe(0)
  })
})

describe('Fähigkeiten und Kampfkünste lernen und ausrüsten (E-111, E-112)', () => {
  const gelernt = (alle: Ereignis[]) => alle.filter((e): e is Extract<Ereignis, { typ: 'figur/gelernt' }> => e.typ === 'figur/gelernt')
  const schlag: Extract<Ereignis, { typ: 'kampf' }> = {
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
    let { stand, alle } = spiel([...freigegeben(), [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }]])
    expect(gelernt(alle)).toEqual([expect.objectContaining({ kuenste: ['zornesschlag', 'nebelschlitzer'], grund: 'Training im Lager' })])
    let fig = mitFiguren(c, stand.figuren).figuren.get('sf_mira_falk')!
    expect(fig.kampfkuenste).toEqual(['zornesschlag', 'nebelschlitzer'])
    ;({ stand, alle } = spiel(
      [
        [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
        [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 10 }],
      ],
      seededRng(1),
      stand,
    ))
    const neu = gelernt(alle)
    expect(neu).toHaveLength(1)
    expect(neu[0]!.faehigkeiten).toContain('rang_schwert_c')
    expect(neu[0]!.kuenste).toEqual(['tiefer_fall', 'ruestungsriss', 'tigerhieb'])
    fig = mitFiguren(c, stand.figuren).figuren.get('sf_mira_falk')!
    expect(fig.kampfkuenste[0]).toBe('tiefer_fall') // höchster Rang zuerst
    expect(fig.ausgeruestet).toContain('rang_schwert_c')
    // Persönliche und Klassenfähigkeit gelten immer und belegen keinen Slot
    expect(figurGelernt(c, stand.figuren.sf_mira_falk!).faehigkeiten).not.toContain('ruhige_hand')
  })

  it('Ausrüsten: nur Gelerntes, keine Doppelten; Spieler nur im Lager, die SL immer; Neues füllt freie Slots', () => {
    let { stand } = spiel([
      ...freigegeben(),
      [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
      [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'bogen', menge: 20 }],
    ])
    const aus = (b: { faehigkeiten?: string[]; kuenste?: string[] }, a: Akteur = ANNA) =>
      versuch(stand, a, { typ: 'faehigkeiten_ausruesten', figur: 'sf_mira_falk', faehigkeiten: [], kuenste: [], ...b })
    expect(aus({ kuenste: ['rasender_hieb'] })).toMatchObject({ ok: false, fehler: expect.stringMatching(/nicht gelernt/) })
    expect(aus({ kuenste: ['zornesschlag', 'zornesschlag'] })).toMatchObject({ ok: false, fehler: expect.stringMatching(/doppelt/) })
    expect(aus({ kuenste: ['zornesschlag'] }, BEN)).toMatchObject({ ok: false })
    ;({ stand } = spiel([[ANNA, { typ: 'faehigkeiten_ausruesten', figur: 'sf_mira_falk', faehigkeiten: [], kuenste: ['schweifschuss'] }]], seededRng(1), stand))
    expect(mitFiguren(c, stand.figuren).figuren.get('sf_mira_falk')!.kampfkuenste).toEqual(['schweifschuss'])
    // Neu Gelerntes kommt in die freien Slots dazu
    ;({ stand } = spiel(
      [
        [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
        [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 10 }],
      ],
      seededRng(1),
      stand,
    ))
    expect(stand.figuren.sf_mira_falk!.ausgeruestet!.kuenste).toEqual(['schweifschuss', 'tiefer_fall', 'ruestungsriss'])
    expect(stand.figuren.sf_mira_falk!.ausgeruestet!.faehigkeiten).toContain('rang_schwert_c')
    // Während einer Begegnung nur die SL
    ;({ stand } = spiel([[SL, { typ: 'begegnung_starten', begegnung: 'uebung' }]], seededRng(1), stand))
    expect(aus({ kuenste: ['zornesschlag'] })).toMatchObject({ ok: false, fehler: expect.stringMatching(/Lager/) })
    expect(aus({ kuenste: ['zornesschlag'] }, SL)).toMatchObject({ ok: true })
  })

  it('Ausgerüstete Kunst ist im Angriff nutzbar, abgelegte nicht', () => {
    let { stand } = spiel([
      ...freigegeben(),
      [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
      [SL, { typ: 'begegnung_starten', begegnung: 'uebung' }],
    ])
    const r = befehlAusfuehren(c, stand, ANNA, { typ: 'angreifen', id: 'figur:sf_mira_falk', ziel: 'g1', kunst: 'zornesschlag' }, seededRng(4))
    expect(r).toMatchObject({ ok: true })
    const kampf = (r as { ereignisse: Ereignis[] }).ereignisse.find((e) => e.typ === 'kampf')
    expect(kampf).toMatchObject({ kunst: 'zornesschlag', haltbarkeit: 2 })
    ;({ stand } = spiel([[SL, { typ: 'faehigkeiten_ausruesten', figur: 'sf_mira_falk', faehigkeiten: [], kuenste: [] }]], seededRng(1), stand))
    expect(versuch(stand, ANNA, { typ: 'angreifen', id: 'figur:sf_mira_falk', ziel: 'g1', kunst: 'zornesschlag' })).toMatchObject({
      ok: false,
      fehler: expect.stringMatching(/kennt/),
    })
  })

  it('Die SL verleiht und entzieht; Klassenfähigkeiten nicht; Spieler dürfen es nicht; Lore gilt ohne Slot', () => {
    let { stand, alle } = spiel([...freigegeben(), [SL, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'crescendo' }]])
    expect(gelernt(alle)).toEqual([expect.objectContaining({ faehigkeiten: ['crescendo'] })])
    expect(mitFiguren(c, stand.figuren).figuren.get('sf_mira_falk')!.ausgeruestet).toContain('crescendo')
    ;({ stand } = spiel([[SL, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'ungeschrieben' }]], seededRng(1), stand))
    expect(figurFaehigkeiten(mitFiguren(c, stand.figuren), 'sf_mira_falk')).toContain('ungeschrieben')
    expect(figurGelernt(c, stand.figuren.sf_mira_falk!).faehigkeiten).not.toContain('ungeschrieben')
    expect(versuch(stand, SL, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'schwert_krit_3' })).toMatchObject({ ok: false })
    expect(versuch(stand, ANNA, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'sammeln' })).toMatchObject({ ok: false })
    ;({ stand } = spiel([[SL, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'kunst', id: 'rasender_sturm' }]], seededRng(1), stand))
    expect(figurGelernt(c, stand.figuren.sf_mira_falk!).kuenste).toContain('rasender_sturm')
    // Entziehen wirkt auch auf Abgeleitetes (Rang)
    ;({ stand } = spiel(
      [
        [SL, { typ: 'training', figur: 'sf_mira_falk', art: 'schwert', menge: 20 }],
        [SL, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'kunst', id: 'zornesschlag', entziehen: true }],
        [SL, { typ: 'faehigkeit_verleihen', figur: 'sf_mira_falk', art: 'faehigkeit', id: 'crescendo', entziehen: true }],
      ],
      seededRng(1),
      stand,
    ))
    const g = figurGelernt(c, stand.figuren.sf_mira_falk!)
    expect(g.kuenste).not.toContain('zornesschlag')
    expect(g.faehigkeiten).not.toContain('crescendo')
  })

  it('Meisterung nach genug Klassen-EP wird gemeldet und bleibt nach dem Klassenwechsel', () => {
    let { stand } = spiel([...freigegeben(), [SL, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    const alle: Ereignis[] = []
    for (let i = 0; i < 10; i++) {
      const ev = kampfFortschritt(mitFiguren(c, stand.figuren), stand, schlag, seededRng(i))
      for (const e of ev) stand = anwenden(stand, e)
      alle.push(...ev)
    }
    expect(gelernt(alle).flatMap((e) => e.faehigkeiten)).toContain('kampfgrundlagen')
    ;({ stand } = spiel(
      [
        [SL, { typ: 'begegnung_beenden' }],
        [SL, { typ: 'klasse_wechseln', figur: 'sf_mira_falk', klasse: 'klingenlaeufer' }],
      ],
      seededRng(1),
      stand,
    ))
    expect(figurGelernt(c, stand.figuren.sf_mira_falk!).faehigkeiten).toContain('kampfgrundlagen')
  })
})

describe('Erben: Slots, Verleihen, Entziehen (E-115)', () => {
  const ysolde = (stand: Spielstand) => mitFiguren(c, stand.figuren, stand.erbenSlots).figuren.get('ysolde')!

  it('ohne Wahl gelten die Slots aus den Daten; die SL und der zugeteilte Spieler rüsten um, andere nicht', () => {
    expect(ysolde(leererStand()).ausgeruestet).toEqual(c.figuren.get('ysolde')!.ausgeruestet)
    let { stand } = spiel([[SL, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1', spielerName: 'Anna' }]])
    const wahl: Befehl = { typ: 'faehigkeiten_ausruesten', figur: 'ysolde', faehigkeiten: ['rang_wunschmagie_b', 'lied_des_mutes'], kuenste: ['tiefer_fall'] }
    expect(versuch(stand, BEN, wahl).ok).toBe(false)
    ;({ stand } = spiel([[ANNA, wahl]], seededRng(1), stand))
    expect(ysolde(stand).ausgeruestet).toEqual(['rang_wunschmagie_b', 'lied_des_mutes'])
    expect(ysolde(stand).kampfkuenste).toEqual(['tiefer_fall'])
    // Nicht Gelerntes geht nicht
    expect(versuch(stand, SL, { ...wahl, faehigkeiten: ['rang_axt_d'] } as Befehl).ok).toBe(false)
  })

  it('Verleihen hält die Slots fest, legt Neues in freie Slots; Entziehen nimmt es wieder heraus', () => {
    let { stand, alle } = spiel([
      [SL, { typ: 'faehigkeiten_ausruesten', figur: 'ysolde', faehigkeiten: ['lied_des_mutes'], kuenste: [] }],
      [SL, { typ: 'faehigkeit_verleihen', figur: 'ysolde', art: 'faehigkeit', id: 'crescendo' }],
    ])
    expect(alle.at(-1)).toMatchObject({ typ: 'figur/gelernt', figur: 'ysolde', faehigkeiten: ['crescendo'] })
    expect(ysolde(stand).ausgeruestet).toEqual(['lied_des_mutes', 'crescendo'])
    ;({ stand } = spiel([[SL, { typ: 'faehigkeit_verleihen', figur: 'ysolde', art: 'faehigkeit', id: 'crescendo', entziehen: true }]], seededRng(1), stand))
    expect(ysolde(stand).ausgeruestet).toEqual(['lied_des_mutes'])
    // Ohne eigene Wahl: die Daten-Slots werden beim Verleihen festgehalten (volle Slots bleiben voll)
    ;({ stand, alle } = spiel([[SL, { typ: 'faehigkeit_verleihen', figur: 'bram', art: 'kunst', id: 'rasender_hieb' }]]))
    expect(alle.map((e) => e.typ)).toEqual(['figur/ausgeruestet', 'figur/verliehen', 'figur/gelernt'])
    expect(mitFiguren(c, stand.figuren, stand.erbenSlots).figuren.get('bram')!.kampfkuenste).toEqual(c.figuren.get('bram')!.kampfkuenste)
    // Spieler dürfen nicht verleihen
    expect(versuch(stand, ANNA, { typ: 'faehigkeit_verleihen', figur: 'bram', art: 'kunst', id: 'rasender_hieb' }).ok).toBe(false)
  })
})

describe('Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust)', () => {
  it('stößt das Ziel 1 Feld vom Angreifer weg, wenn frei; sonst bleibt es stehen', () => {
    let { stand } = spiel([...freigegeben(), [SL, { typ: 'begegnung_starten', begegnung: 'uebung' }]])
    stand = anwenden(stand, { typ: 'sl/einheit', id: 'figur:sf_mira_falk', patch: { x: 0, y: 0 } })
    const cc = mitFiguren(c, stand.figuren)
    const treffer = [
      { by: 'attacker' as const, followUp: false, hitRoll: 1, hit: true, critRoll: null, crit: false, procs: [], damage: 1, healed: 0, targetHpAfter: 10 },
    ]
    const g1 = stand.einheiten.g1!
    expect(trefferZustaende(cc, stand, g1, stand.einheiten['figur:sf_mira_falk']!, treffer, 1)).toMatchObject({ x: 2, y: 0 })
    expect(trefferZustaende(cc, stand, g1, stand.einheiten['figur:sf_mira_falk']!, treffer, 0)).not.toHaveProperty('x')
    // Feld dahinter besetzt → kein Stoß
    const besetzt = anwenden(stand, { typ: 'sl/einheit', id: 'figur:sf_mira_falk', patch: { x: 2, y: 0 } })
    expect(trefferZustaende(cc, besetzt, g1, { ...besetzt.einheiten['figur:sf_mira_falk']!, x: 0, y: 0 }, treffer, 1)).not.toHaveProperty('x')
  })
})
