import { describe, expect, it } from 'vitest'
import { scriptedRng, seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
import { anwenden, aufbauen, type Ereignis } from './events.ts'
import { befehlAusfuehren, angriffVorhersage, type Akteur, type Befehl } from './befehle.ts'
import { angriffsbereich, bewegungsbereich, heilZiele, kampfEinheit, stabbereich, waffenVon, zauberAufgebraucht } from './einheiten.ts'
import { stufenFaehigkeiten } from '@faden/content'
import { istVorhersehbar, leererStand, type Spielstand } from './state.ts'
import { siegStand } from './sieg.ts'

const c = loadCoreContent()
/** Würfel: jeder W100 eine 100 (Auslöser mit Chance greifen nie) bzw. eine 1 (greifen immer). */
const NIE = () => 100
const IMMER = () => 1
const SL: Akteur = { rolle: 'sl', name: 'SL' }
const ANNA: Akteur = { rolle: 'spieler', id: 'p1', name: 'Anna' }
const BEN: Akteur = { rolle: 'spieler', id: 'p2', name: 'Ben' }

/** Führt Befehle nacheinander aus und gibt Stand und alle Ereignisse zurück; wirft bei Fehlern. */
function spiel(befehle: Array<[Akteur, Befehl]>, rng = seededRng(1), start: Spielstand = leererStand()) {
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

const akt1: Array<[Akteur, Befehl]> = [
  [SL, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' }],
  [SL, { typ: 'zuteilen', figur: 'bram', spieler: 'p2' }],
  [SL, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] }],
]

describe('Begegnung starten', () => {
  it('stellt Erben in die Startzone und Gegner auf ihre Felder', () => {
    const { stand } = spiel(akt1)
    expect(stand.begegnung).toBe('oneshot_akt1_geschriebene')
    expect(stand.runde).toBe(1)
    expect(stand.phase).toBe('spieler')
    const ysolde = stand.einheiten['figur:ysolde']!
    expect(ysolde.spielerId).toBe('p1')
    expect([ysolde.x, ysolde.y]).toEqual([0, 9])
    const gegner = Object.values(stand.einheiten).filter((e) => e.seite === 'gegner')
    expect(gegner).toHaveLength(5)
    expect(gegner.find((g) => g.name === 'Osric')).toMatchObject({ x: 6, y: 9, kuerzel: 'GS' })
    expect(stand.regeln.keinRueckzug).toBe(true)
  })

  it('nur die SL darf Begegnungen starten und zuteilen', () => {
    const r = befehlAusfuehren(c, leererStand(), ANNA, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene' }, seededRng(1))
    expect(r).toEqual({ ok: false, fehler: 'Das darf nur die Spielleitung.' })
  })
})

describe('Bewegen', () => {
  it('erreichbare Felder ja, unerreichbare nein, fremde Einheiten nein', () => {
    const { stand } = spiel(akt1)
    // Ysolde (Mov 5) von [0,9]: [5,9] ist erreichbar, [10,9] nicht
    expect(bewegungsbereich(c, stand, 'figur:ysolde').has('5,9')).toBe(true)
    expect(befehlAusfuehren(c, stand, ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 10, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
    expect(befehlAusfuehren(c, stand, BEN, { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }, seededRng(1))).toEqual({
      ok: false,
      fehler: 'Ysolde wird nicht von dir gesteuert.',
    })
    const nach = spiel([[ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }]], seededRng(1), stand).stand
    expect(nach.einheiten['figur:ysolde']).toMatchObject({ x: 5, y: 9, hatBewegt: true, bewegt: 5 })
    // [3,9] ist von Tavi besetzt (Startzone) – dort darf niemand stehen bleiben
    expect(bewegungsbereich(c, stand, 'figur:ysolde').has('3,9')).toBe(false)
    expect(befehlAusfuehren(c, nach, ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 4, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
  })

  it('Gegner blockieren Felder', () => {
    const { stand } = spiel(akt1)
    // Osric steht auf [6,9]; dahinter [7,9] ist für Ysolde nicht erreichbar, weil der Weg über die Brücke blockiert ist
    expect(bewegungsbereich(c, stand, 'figur:ysolde').has('7,9')).toBe(false)
  })
})

describe('Angreifen', () => {
  it('Ysolde greift Osric an: Ereignis mit Würfeln, HP sinken, Ysolde hat gehandelt', () => {
    const { stand } = spiel([...akt1, [ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(stand.einheiten).find((e) => e.name === 'Osric')!
    const fc = angriffVorhersage(c, stand, 'figur:ysolde', osric.id)
    expect(typeof fc).toBe('object')
    // Treffer 1, Krit 99 → Morgenlicht (effektiv gegen Geschriebene) trifft
    const r = befehlAusfuehren(c, stand, ANNA, { typ: 'angreifen', id: 'figur:ysolde', ziel: osric.id }, scriptedRng([1, 99, 99, 1, 99, 99, 99, 99]))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const ev = r.ereignisse[0]!
    expect(ev.typ).toBe('kampf')
    const nach = anwenden(stand, ev)
    expect(nach.einheiten['figur:ysolde']).toMatchObject({ hatGehandelt: true, aktionen: ['waffe:morgenlicht'] })
    expect(nach.einheiten[osric.id]!.hp).toBeLessThan(osric.hp)
  })

  it('außer Reichweite gibt einen klaren Fehler', () => {
    const { stand } = spiel(akt1)
    const vollstrecker = Object.values(stand.einheiten).find((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === 'vollstrecker')!
    const r = befehlAusfuehren(c, stand, ANNA, { typ: 'angreifen', id: 'figur:ysolde', ziel: vollstrecker.id }, seededRng(1))
    expect(r.ok).toBe(false)
  })

  it('Angriffsbereich deckt Bewegung plus Reichweite ab', () => {
    const { stand } = spiel(akt1)
    const bereich = angriffsbereich(c, stand, 'figur:ysolde')
    expect(bereich.has('6,9')).toBe(true) // Osric: in Reichweite nach Bewegung
  })
})

describe('Vorhersehbar und Kampfkünste', () => {
  it('zweimal dieselbe Waffe macht vorhersehbar, Warten setzt zurück', () => {
    let s = spiel(akt1).stand
    s = anwenden(s, { typ: 'sl/einheit', id: 'figur:ysolde', patch: {} })
    const e = s.einheiten['figur:ysolde']!
    expect(istVorhersehbar({ ...e, aktionen: ['waffe:morgenlicht', 'waffe:morgenlicht'] })).toBe(true)
    expect(istVorhersehbar({ ...e, aktionen: ['waffe:morgenlicht', 'keine'] })).toBe(false)
    expect(istVorhersehbar({ ...e, aktionen: ['waffe:morgenlicht', 'kunst:leuchtfunke'] })).toBe(false)
  })

  it('Kampfkunst kostet Haltbarkeit', () => {
    const { stand } = spiel([...akt1, [ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(stand.einheiten).find((e) => e.name === 'Osric')!
    const r = befehlAusfuehren(
      c,
      stand,
      ANNA,
      { typ: 'angreifen', id: 'figur:ysolde', ziel: osric.id, waffe: 'dolchpaar', kunst: 'zornesschlag' },
      seededRng(3),
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const nach = anwenden(stand, r.ereignisse[0]!)
    expect(nach.einheiten['figur:ysolde']!.haltbarkeit['dolchpaar']).toBe(25 - 2)
    expect(nach.einheiten['figur:ysolde']!.aktionen).toEqual(['kunst:zornesschlag'])
  })
})

describe('Phasen, Am Boden, Heilen', () => {
  it('Phasenwechsel setzt die Züge der neuen Seite zurück und zählt Runden', () => {
    let { stand } = spiel([...akt1, [ANNA, { typ: 'warten', id: 'figur:ysolde' }]])
    expect(stand.einheiten['figur:ysolde']!.hatGehandelt).toBe(true)
    stand = spiel([[ANNA, { typ: 'phase_beenden' }]], seededRng(1), stand).stand
    expect(stand.phase).toBe('gegner')
    expect(befehlAusfuehren(c, stand, ANNA, { typ: 'phase_beenden' }, seededRng(1))).toMatchObject({ ok: false })
    stand = spiel([[SL, { typ: 'phase_beenden' }]], seededRng(1), stand).stand
    expect(stand).toMatchObject({ phase: 'spieler', runde: 2 })
    expect(stand.einheiten['figur:ysolde']!.hatGehandelt).toBe(false)
  })

  it('One-Shot: Countdown läuft ab → kein Rückzug, sondern Erstarrung 4; Heilen erst nach Wachrütteln', () => {
    let { stand } = spiel(akt1)
    // SL legt Bram zu Boden (Countdown 2) direkt neben Tavi
    stand = spiel(
      [
        [SL, { typ: 'sl_einheit', id: 'figur:bram', patch: { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false }, x: 1, y: 9 } }],
        [SL, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      ],
      seededRng(1),
      stand,
    ).stand
    // zwei Spielerphasen: Countdown 2 → 1 → 0
    for (let i = 0; i < 4; i++) stand = spiel([[SL, { typ: 'phase_beenden' }]], seededRng(1), stand).stand
    const bram = stand.einheiten['figur:bram']!
    expect(bram).toMatchObject({ aktiv: true, erstarrung: 4 })
    expect(bram.amBoden).toMatchObject({ kind: 'countdown', remaining: 0 })
    const heil = befehlAusfuehren(c, stand, SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }, seededRng(1))
    expect(heil).toMatchObject({ ok: false })
    stand = spiel(
      [
        [SL, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { x: 0, y: 9 } }],
        [SL, { typ: 'wachruetteln', id: 'figur:ysolde', ziel: 'figur:bram' }],
      ],
      seededRng(1),
      stand,
    ).stand
    expect(stand.einheiten['figur:bram']!.erstarrung).toBe(3)
    stand = spiel([[SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }]], NIE, stand).stand
    expect(stand.einheiten['figur:bram']).toMatchObject({ amBoden: null, aufgestandenGenutzt: true })
    expect(stand.einheiten['figur:bram']!.hp).toBeGreaterThan(20)
  })

  it('Stand lässt sich aus den Ereignissen neu aufbauen (Rückgängig)', () => {
    const { stand, alle } = spiel([...akt1, [ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }]])
    const ohneLetztes = aufbauen(alle.slice(0, -1))
    expect(ohneLetztes.einheiten['figur:ysolde']).toMatchObject({ x: 0, y: 9, hatBewegt: false })
    expect(aufbauen(alle)).toEqual(stand)
  })
})

describe('Proben und Chat', () => {
  it('Probe würfelt und meldet die Chance', () => {
    const r = befehlAusfuehren(c, leererStand(), ANNA, { typ: 'probe', wer: 'Ysolde', wert: 'Wunsch', zahl: 31, schwierigkeit: 'schwer' }, scriptedRng([50]))
    expect(r).toMatchObject({ ok: true, ereignisse: [{ typ: 'probe', chance: 72, wurf: 50, erfolg: true }] })
  })

  it('Chat: leere Nachrichten werden abgelehnt; Spieler dürfen nur an die SL oder flüsternd schreiben (E-103)', () => {
    expect(befehlAusfuehren(c, leererStand(), ANNA, { typ: 'chat', text: '  ' }, seededRng(1)).ok).toBe(false)
    expect(befehlAusfuehren(c, leererStand(), ANNA, { typ: 'chat', text: 'hi', nurSl: true }, seededRng(1))).toMatchObject({
      ok: true,
      ereignisse: [{ typ: 'chat', nurSl: true, vonId: ANNA.id }],
    })
    expect(befehlAusfuehren(c, leererStand(), ANNA, { typ: 'chat', text: 'psst', an: ['p2'], anNamen: ['Ben'] }, seededRng(1))).toMatchObject({
      ok: true,
      ereignisse: [{ typ: 'chat', an: ['p2'], anNamen: ['Ben'] }],
    })
  })
})

describe('Heilen: Ziele und Grund (Stab)', () => {
  const start = () =>
    spiel([
      ...akt1,
      [SL, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [SL, { typ: 'sl_einheit', id: 'figur:bram', patch: { x: 3, y: 9 } }],
      [SL, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { x: 8, y: 9 } }],
    ]).stand
  it('niemand verwundet → Grund statt Ziele', () => {
    const r = heilZiele(c, start(), 'figur:tavi')
    expect(r).toMatchObject({ hatStab: true, ziele: [], grund: 'Niemand ist verwundet.' })
  })
  it('nur der Heiler selbst verwundet → Stäbe heilen nur andere', () => {
    const s = spiel([[SL, { typ: 'sl_einheit', id: 'figur:tavi', patch: { hp: 10 } }]], seededRng(1), start()).stand
    expect(heilZiele(c, s, 'figur:tavi').grund).toMatch(/nur andere/)
  })
  it('Verwundete außer Reichweite → Grund nennt Entfernung; in Reichweite → Ziele', () => {
    let s = spiel([[SL, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { hp: 10 } }]], seededRng(1), start()).stand
    expect(heilZiele(c, s, 'figur:tavi').grund).toMatch(/Ysolde.*6 Felder entfernt/)
    expect(stabbereich(c, s, 'figur:tavi').size).toBeGreaterThan(0)
    s = spiel([[SL, { typ: 'sl_einheit', id: 'figur:bram', patch: { hp: 10 } }]], seededRng(1), s).stand
    const r = heilZiele(c, s, 'figur:tavi')
    expect(r.grund).toBeNull()
    expect(r.ziele.map((z) => `${z.stab}:${z.ziel.name}`)).toEqual(expect.arrayContaining(['genesung:Bram', 'fernheilung:Bram']))
  })
  it('ohne Stab: kein Heilen-Eintrag', () => {
    expect(heilZiele(c, start(), 'figur:bram').hatStab).toBe(false)
  })
})

describe('Zauber (E-121): gelernt über den Rang, Nutzungen je Begegnung', () => {
  const start = () =>
    spiel([
      ...akt1,
      [SL, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [SL, { typ: 'sl_einheit', id: 'figur:bram', patch: { x: 3, y: 9, hp: 5 } }],
    ]).stand
  it('Tavi kennt Angriffs- und Heilzauber seiner Ränge, ohne sie im Inventar zu tragen', () => {
    const s = start()
    const tavi = s.einheiten['figur:tavi']!
    expect(tavi.inventar).toEqual(['heiltrank'])
    expect(tavi.waffe).toBe('morgenlicht')
    expect(waffenVon(c, tavi)).toEqual(expect.arrayContaining(['funke', 'lichtstrahl', 'morgenlicht', 'heilung', 'genesung', 'fernheilung']))
    expect(waffenVon(c, tavi)).not.toContain('erstes_licht')
    expect(tavi.haltbarkeit.genesung).toBe(3)
  })
  it('Heilen kostet eine Nutzung; aufgebraucht → nicht mehr wählbar', () => {
    let s = start()
    for (let i = 0; i < 3; i++) {
      s = spiel([[SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }]], NIE, s).stand
      s = spiel(
        [
          [SL, { typ: 'sl_einheit', id: 'figur:tavi', patch: { hatGehandelt: false } }],
          [SL, { typ: 'sl_einheit', id: 'figur:bram', patch: { hp: 5 } }],
        ],
        seededRng(1),
        s,
      ).stand
    }
    const tavi = s.einheiten['figur:tavi']!
    expect(tavi.haltbarkeit.genesung).toBe(0)
    expect(zauberAufgebraucht(c, tavi, 'genesung')).toBe(true)
    expect(waffenVon(c, tavi)).not.toContain('genesung')
    const r = befehlAusfuehren(c, s, SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }, seededRng(1))
    expect(r.ok).toBe(false)
    expect(heilZiele(c, s, 'figur:tavi').ziele.map((z) => z.stab)).not.toContain('genesung')
  })
  it('nach dem Kampf sind die Nutzungen wieder voll (zählen nicht zum Kapitel)', () => {
    let s = spiel([[SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }]], NIE, start()).stand
    expect(s.einheiten['figur:tavi']!.haltbarkeit.genesung).toBe(2)
    s = spiel(
      [
        [SL, { typ: 'begegnung_beenden' }],
        [SL, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west' }],
      ],
      seededRng(1),
      s,
    ).stand
    expect(s.einheiten['figur:tavi']!.haltbarkeit.genesung).toBe(3)
  })
})

describe('Persönliche Linien (E-123)', () => {
  it('Stufenfähigkeiten: ab 20 die erste, ab 35 die stärkere statt ihrer', () => {
    expect(stufenFaehigkeiten(c, { persoenlich: 'gnadenlicht', stufe: 19 })).toEqual([])
    expect(stufenFaehigkeiten(c, { persoenlich: 'gnadenlicht', stufe: 20 })).toEqual(['gabe_des_glaubens'])
    expect(stufenFaehigkeiten(c, { persoenlich: 'gnadenlicht', stufe: 38 })).toEqual(['gabe_des_glaubens_plus'])
  })
  const nah = (rng: () => number) =>
    spiel(
      [
        [SL, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' }],
        [SL, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west' }],
        [SL, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { x: 2, y: 9 } }],
        [SL, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 3, y: 9 } }],
        [SL, { typ: 'sl_einheit', id: 'figur:bram', patch: { x: 4, y: 9, hp: 5 } }],
      ],
      rng,
    ).stand
  it('Regieanweisung: gewürfelt bei Kampfbeginn; gelingt der Wurf, wirkt sie mit dem Dramatischen Effekt+ auf Verbündete bis 2 Felder', () => {
    const an = nah(IMMER)
    expect(an.einheiten['figur:ysolde']!.auraAktiv).toBe(true)
    expect(kampfEinheit(c, an, 'figur:tavi').bonus).toMatchObject({ critAvoid: 10, crit: 10 })
    const aus = nah(NIE)
    expect(aus.einheiten['figur:ysolde']!.auraAktiv).toBe(false)
    expect(kampfEinheit(c, aus, 'figur:tavi').bonus?.critAvoid ?? 0).toBe(0)
  })
  it('Gnadenlicht und Gabe des Glaubens+: mit Glück keine Nutzung und +30 HP, sonst normal', () => {
    const s = nah(NIE)
    const mit = spiel([[SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'heilung' }]], IMMER, s)
    const ohne = spiel([[SL, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'heilung' }]], NIE, s)
    const h = (r: typeof mit) => r.alle.find((e) => e.typ === 'heilung') as Extract<Ereignis, { typ: 'heilung' }>
    expect(h(mit).verbrauch).toBeUndefined()
    expect(h(mit).ausgeloest?.length).toBe(2)
    expect(h(ohne).verbrauch).toBe(1)
    expect(Math.min(68, 5 + h(ohne).menge + 30)).toBe(h(mit).hpDanach)
    expect(mit.stand.einheiten['figur:tavi']!.haltbarkeit.heilung).toBe(6)
  })
  it('Beschleunigen+: Siege zählen, Spd +2 je Sieg', () => {
    const s = spiel([...akt1, [SL, { typ: 'sl_einheit', id: 'figur:nima', patch: { x: 2, y: 9 } }]], NIE).stand
    const vorher = kampfEinheit(c, s, 'figur:nima').stats.spd
    const ziel = Object.values(s.einheiten).find((e) => e.seite === 'gegner' && e.aktiv)!
    const danach = anwenden(s, {
      typ: 'kampf',
      angreifer: 'figur:nima',
      verteidiger: ziel.id,
      distanz: 1,
      kunst: null,
      waffe: 'seelenklinge',
      schlaege: [],
      folgen: [{ id: ziel.id, hp: 0, amBoden: null, gefallen: true }],
      haltbarkeit: 0,
    })
    expect(danach.einheiten['figur:nima']!.siege).toBe(1)
    expect(kampfEinheit(c, danach, 'figur:nima').stats.spd).toBe(vorher + 2)
  })
})

describe('Omnis (E-124): Kreise, überall, angekündigte Seiten', () => {
  const akt3 = () => spiel([[SL, { typ: 'begegnung_starten', begegnung: 'oneshot_akt3_omnis', startzone: 'insel_2' }]], NIE).stand
  const omnisId = (s: Spielstand) => Object.values(s.einheiten).find((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === 'omnis')!.id
  it('steht mit 6 versiegelten Kreisen an der Naht; Angriffe von jedem Feld, ohne Gegenangriff, ohne HP-Verlust', () => {
    const s = akt3()
    const o = s.einheiten[omnisId(s)]!
    expect(o.barriere).toMatchObject({ kreise: 6, punkte: 30, versiegelt: true })
    const r = spiel([[SL, { typ: 'angreifen', id: 'figur:nima', ziel: o.id }]], IMMER, s)
    const k = r.alle.find((e) => e.typ === 'kampf') as Extract<Ereignis, { typ: 'kampf' }>
    expect(k.schlaege.every((x) => x.by === 'attacker')).toBe(true)
    expect(r.stand.einheiten[o.id]!.hp).toBe(o.hp)
    expect(r.stand.einheiten[o.id]!.barriere).toMatchObject({ kreise: 6, punkte: 30 })
  })
  it('nach der Wende: Schaden trifft den äußeren Kreis, ein Satz bricht einen ganz', () => {
    let s = akt3()
    const id = omnisId(s)
    s = spiel([[SL, { typ: 'barriere_oeffnen', id }]], NIE, s).stand
    s = spiel([[SL, { typ: 'angreifen', id: 'figur:nima', ziel: id }]], IMMER, s).stand
    const b = s.einheiten[id]!.barriere!
    expect(b.kreise * 100 + b.punkte).toBeLessThan(6 * 100 + 30)
    const vorher = b.kreise
    s = spiel([[SL, { typ: 'kreis_brechen', id, grund: 'Ysolde spricht ihren Satz' }]], NIE, s).stand
    expect(s.einheiten[id]!.barriere!.kreise).toBe(vorher - 1)
  })
  it('Insel 5 zählt erst, wenn alle Kreise gebrochen sind', () => {
    let s = akt3()
    const id = omnisId(s)
    const insel5 = c.karten.get('momentinseln')!.zonen.find((z) => z.id === 'insel_5')!.felder
    const erben = Object.values(s.einheiten).filter((e) => e.seite === 'spieler')
    erben.forEach((e, i) => (s = spiel([[SL, { typ: 'sl_einheit', id: e.id, patch: { x: insel5[i]![0], y: insel5[i]![1] } }]], NIE, s).stand))
    expect(siegStand(c, s)!.erfuellt).toBe(false)
    for (let i = 0; i < 6; i++) s = spiel([[SL, { typ: 'kreis_brechen', id }]], NIE, s).stand
    expect(siegStand(c, s)!.erfuellt).toBe(true)
  })
  it('Seite ankündigen: Felder für alle; ausgeführt trifft sie dort, auch wenn das Ziel weggezogen ist', () => {
    let s = akt3()
    const id = omnisId(s)
    const nima = s.einheiten['figur:nima']!
    s = spiel([[SL, { typ: 'ankuendigen', id, faehigkeit: 'satz_der_gewissheit', option: `${nima.x},${nima.y}` }]], NIE, s).stand
    const a = s.ankuendigungen![0]!
    expect(a.felder).toContain(`${nima.x},${nima.y}`)
    s = spiel([[SL, { typ: 'phase_beenden' }]], NIE, s).stand
    const r = spiel([[SL, { typ: 'angekuendigtes_ausfuehren', ankuendigung: a.id }]], IMMER, s)
    expect(r.stand.ankuendigungen).toEqual([])
    const w = r.alle.find((e) => e.typ === 'aktion/wirkung') as Extract<Ereignis, { typ: 'aktion/wirkung' }>
    expect(w.felder).toEqual(a.felder)
  })
})
