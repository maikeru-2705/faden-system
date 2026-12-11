import { describe, expect, it } from 'vitest'
import { scriptedRng, seededRng } from '@faden/shared'
import { loadCoreContent } from '@faden/content/dateien'
import { apply, build, type GameEvent } from './events.ts'
import { executeCommand, attackForecast, type Actor, type Command } from './befehle.ts'
import { attackRange, moveRange, healTargetsOf, combatUnit, staffRange, weaponsOf, spellsUsedUp } from './einheiten.ts'
import { levelAbilities } from '@faden/content'
import { isPredictable, emptyState, type GameState } from './state.ts'
import { victoryState } from './sieg.ts'

const c = loadCoreContent()
/** Würfel: jeder W100 eine 100 (Auslöser mit Chance greifen nie) bzw. eine 1 (greifen immer). */
const NEVER = () => 100
const ALWAYS = () => 1
const GM_ROLE: Actor = { rolle: 'sl', name: 'SL' }
const ANNA: Actor = { rolle: 'spieler', id: 'p1', name: 'Anna' }
const BEN: Actor = { rolle: 'spieler', id: 'p2', name: 'Ben' }

/** Führt Befehle nacheinander aus und gibt Stand und alle Ereignisse zurück; wirft bei Fehlern. */
function game(commands: Array<[Actor, Command]>, rng = seededRng(1), start: GameState = emptyState()) {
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

const act1: Array<[Actor, Command]> = [
  [GM_ROLE, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' }],
  [GM_ROLE, { typ: 'zuteilen', figur: 'bram', spieler: 'p2' }],
  [
    GM_ROLE,
    { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] },
  ],
]

describe('Begegnung starten', () => {
  it('stellt Erben in die Startzone und Gegner auf ihre Felder', () => {
    const { stand: gameState } = game(act1)
    expect(gameState.begegnung).toBe('oneshot_akt1_geschriebene')
    expect(gameState.runde).toBe(1)
    expect(gameState.phase).toBe('spieler')
    const ysolde = gameState.einheiten['figur:ysolde']!
    expect(ysolde.spielerId).toBe('p1')
    expect([ysolde.x, ysolde.y]).toEqual([0, 9])
    const enemy = Object.values(gameState.einheiten).filter((e) => e.seite === 'gegner')
    expect(enemy).toHaveLength(5)
    expect(enemy.find((g) => g.name === 'Osric')).toMatchObject({ x: 6, y: 9, kuerzel: 'GS' })
    expect(gameState.regeln.keinRueckzug).toBe(true)
  })

  it('nur die SL darf Begegnungen starten und zuteilen', () => {
    const r = executeCommand(c, emptyState(), ANNA, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene' }, seededRng(1))
    expect(r).toEqual({ ok: false, fehler: 'Das darf nur die Spielleitung.' })
  })
})

describe('Bewegen', () => {
  it('erreichbare Felder ja, unerreichbare nein, fremde Einheiten nein', () => {
    const { stand: gameState } = game(act1)
    // Ysolde (Mov 5) von [0,9]: [5,9] ist erreichbar, [10,9] nicht
    expect(moveRange(c, gameState, 'figur:ysolde').has('5,9')).toBe(true)
    expect(executeCommand(c, gameState, ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 10, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
    expect(executeCommand(c, gameState, BEN, { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }, seededRng(1))).toEqual({
      ok: false,
      fehler: 'Ysolde wird nicht von dir gesteuert.',
    })
    const after = game([[ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }]], seededRng(1), gameState).stand
    expect(after.einheiten['figur:ysolde']).toMatchObject({ x: 5, y: 9, hatBewegt: true, bewegt: 5 })
    // [3,9] ist von Tavi besetzt (Startzone) – dort darf niemand stehen bleiben
    expect(moveRange(c, gameState, 'figur:ysolde').has('3,9')).toBe(false)
    expect(executeCommand(c, after, ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 4, y: 9 }, seededRng(1))).toMatchObject({ ok: false })
  })

  it('Gegner blockieren Felder', () => {
    const { stand: gameState } = game(act1)
    // Osric steht auf [6,9]; dahinter [7,9] ist für Ysolde nicht erreichbar, weil der Weg über die Brücke blockiert ist
    expect(moveRange(c, gameState, 'figur:ysolde').has('7,9')).toBe(false)
  })
})

describe('Angreifen', () => {
  it('Ysolde greift Osric an: Ereignis mit Würfeln, HP sinken, Ysolde hat gehandelt', () => {
    const { stand: gameState } = game([...act1, [ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(gameState.einheiten).find((e) => e.name === 'Osric')!
    const fc = attackForecast(c, gameState, 'figur:ysolde', osric.id)
    expect(typeof fc).toBe('object')
    // Treffer 1, Krit 99 → Morgenlicht (effektiv gegen Geschriebene) trifft
    const r = executeCommand(c, gameState, ANNA, { typ: 'angreifen', id: 'figur:ysolde', ziel: osric.id }, scriptedRng([1, 99, 99, 1, 99, 99, 99, 99]))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const ev = r.ereignisse[0]!
    expect(ev.typ).toBe('kampf')
    const after = apply(gameState, ev)
    expect(after.einheiten['figur:ysolde']).toMatchObject({ hatGehandelt: true, aktionen: ['waffe:morgenlicht'] })
    expect(after.einheiten[osric.id]!.hp).toBeLessThan(osric.hp)
  })

  it('außer Reichweite gibt einen klaren Fehler', () => {
    const { stand: gameState } = game(act1)
    const executioner = Object.values(gameState.einheiten).find((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === 'vollstrecker')!
    const r = executeCommand(c, gameState, ANNA, { typ: 'angreifen', id: 'figur:ysolde', ziel: executioner.id }, seededRng(1))
    expect(r.ok).toBe(false)
  })

  it('Angriffsbereich deckt Bewegung plus Reichweite ab', () => {
    const { stand: gameState } = game(act1)
    const area = attackRange(c, gameState, 'figur:ysolde')
    expect(area.has('6,9')).toBe(true) // Osric: in Reichweite nach Bewegung
  })
})

describe('Vorhersehbar und Kampfkünste', () => {
  it('zweimal dieselbe Waffe macht vorhersehbar, Warten setzt zurück', () => {
    let s = game(act1).stand
    s = apply(s, { typ: 'sl/einheit', id: 'figur:ysolde', patch: {} })
    const e = s.einheiten['figur:ysolde']!
    expect(isPredictable({ ...e, aktionen: ['waffe:morgenlicht', 'waffe:morgenlicht'] })).toBe(true)
    expect(isPredictable({ ...e, aktionen: ['waffe:morgenlicht', 'keine'] })).toBe(false)
    expect(isPredictable({ ...e, aktionen: ['waffe:morgenlicht', 'kunst:leuchtfunke'] })).toBe(false)
  })

  it('Kampfkunst kostet Haltbarkeit', () => {
    const { stand: gameState } = game([...act1, [ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 4, y: 9 }]])
    const osric = Object.values(gameState.einheiten).find((e) => e.name === 'Osric')!
    const r = executeCommand(
      c,
      gameState,
      ANNA,
      { typ: 'angreifen', id: 'figur:ysolde', ziel: osric.id, waffe: 'dolchpaar', kunst: 'zornesschlag' },
      seededRng(3),
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const after = apply(gameState, r.ereignisse[0]!)
    expect(after.einheiten['figur:ysolde']!.haltbarkeit['dolchpaar']).toBe(25 - 2)
    expect(after.einheiten['figur:ysolde']!.aktionen).toEqual(['kunst:zornesschlag'])
  })
})

describe('Phasen, Am Boden, Heilen', () => {
  it('Phasenwechsel setzt die Züge der neuen Seite zurück und zählt Runden', () => {
    let { stand: gameState } = game([...act1, [ANNA, { typ: 'warten', id: 'figur:ysolde' }]])
    expect(gameState.einheiten['figur:ysolde']!.hatGehandelt).toBe(true)
    gameState = game([[ANNA, { typ: 'phase_beenden' }]], seededRng(1), gameState).stand
    expect(gameState.phase).toBe('gegner')
    expect(executeCommand(c, gameState, ANNA, { typ: 'phase_beenden' }, seededRng(1))).toMatchObject({ ok: false })
    gameState = game([[GM_ROLE, { typ: 'phase_beenden' }]], seededRng(1), gameState).stand
    expect(gameState).toMatchObject({ phase: 'spieler', runde: 2 })
    expect(gameState.einheiten['figur:ysolde']!.hatGehandelt).toBe(false)
  })

  it('One-Shot: Countdown läuft ab → kein Rückzug, sondern Erstarrung 4; Heilen erst nach Wachrütteln', () => {
    let { stand: gameState } = game(act1)
    // SL legt Bram zu Boden (Countdown 2) direkt neben Tavi
    gameState = game(
      [
        [GM_ROLE, { typ: 'sl_einheit', id: 'figur:bram', patch: { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false }, x: 1, y: 9 } }],
        [GM_ROLE, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      ],
      seededRng(1),
      gameState,
    ).stand
    // zwei Spielerphasen: Countdown 2 → 1 → 0
    for (let i = 0; i < 4; i++) gameState = game([[GM_ROLE, { typ: 'phase_beenden' }]], seededRng(1), gameState).stand
    const bram = gameState.einheiten['figur:bram']!
    expect(bram).toMatchObject({ aktiv: true, erstarrung: 4 })
    expect(bram.amBoden).toMatchObject({ kind: 'countdown', remaining: 0 })
    const heal = executeCommand(c, gameState, GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }, seededRng(1))
    expect(heal).toMatchObject({ ok: false })
    gameState = game(
      [
        [GM_ROLE, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { x: 0, y: 9 } }],
        [GM_ROLE, { typ: 'wachruetteln', id: 'figur:ysolde', ziel: 'figur:bram' }],
      ],
      seededRng(1),
      gameState,
    ).stand
    expect(gameState.einheiten['figur:bram']!.erstarrung).toBe(3)
    gameState = game([[GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }]], NEVER, gameState).stand
    expect(gameState.einheiten['figur:bram']).toMatchObject({ amBoden: null, aufgestandenGenutzt: true })
    expect(gameState.einheiten['figur:bram']!.hp).toBeGreaterThan(20)
  })

  it('Stand lässt sich aus den Ereignissen neu aufbauen (Rückgängig)', () => {
    const { stand: gameState, alle: all } = game([...act1, [ANNA, { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }]])
    const withoutLast = build(all.slice(0, -1))
    expect(withoutLast.einheiten['figur:ysolde']).toMatchObject({ x: 0, y: 9, hatBewegt: false })
    expect(build(all)).toEqual(gameState)
  })
})

describe('Proben und Chat', () => {
  it('Probe würfelt und meldet die Chance', () => {
    const r = executeCommand(c, emptyState(), ANNA, { typ: 'probe', wer: 'Ysolde', wert: 'Wunsch', zahl: 31, schwierigkeit: 'schwer' }, scriptedRng([50]))
    expect(r).toMatchObject({ ok: true, ereignisse: [{ typ: 'probe', chance: 72, wurf: 50, erfolg: true }] })
  })

  it('Chat: leere Nachrichten werden abgelehnt; Spieler dürfen nur an die SL oder flüsternd schreiben (E-103)', () => {
    expect(executeCommand(c, emptyState(), ANNA, { typ: 'chat', text: '  ' }, seededRng(1)).ok).toBe(false)
    expect(executeCommand(c, emptyState(), ANNA, { typ: 'chat', text: 'hi', nurSl: true }, seededRng(1))).toMatchObject({
      ok: true,
      ereignisse: [{ typ: 'chat', nurSl: true, vonId: ANNA.id }],
    })
    expect(executeCommand(c, emptyState(), ANNA, { typ: 'chat', text: 'psst', an: ['p2'], anNamen: ['Ben'] }, seededRng(1))).toMatchObject({
      ok: true,
      ereignisse: [{ typ: 'chat', an: ['p2'], anNamen: ['Ben'] }],
    })
  })
})

describe('Heilen: Ziele und Grund (Stab)', () => {
  const start = () =>
    game([
      ...act1,
      [GM_ROLE, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [GM_ROLE, { typ: 'sl_einheit', id: 'figur:bram', patch: { x: 3, y: 9 } }],
      [GM_ROLE, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { x: 8, y: 9 } }],
    ]).stand
  it('niemand verwundet → Grund statt Ziele', () => {
    const r = healTargetsOf(c, start(), 'figur:tavi')
    expect(r).toMatchObject({ hatStab: true, ziele: [], grund: 'Niemand ist verwundet.' })
  })
  it('nur der Heiler selbst verwundet → Stäbe heilen nur andere', () => {
    const s = game([[GM_ROLE, { typ: 'sl_einheit', id: 'figur:tavi', patch: { hp: 10 } }]], seededRng(1), start()).stand
    expect(healTargetsOf(c, s, 'figur:tavi').grund).toMatch(/nur andere/)
  })
  it('Verwundete außer Reichweite → Grund nennt Entfernung; in Reichweite → Ziele', () => {
    let s = game([[GM_ROLE, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { hp: 10 } }]], seededRng(1), start()).stand
    expect(healTargetsOf(c, s, 'figur:tavi').grund).toMatch(/Ysolde.*6 Felder entfernt/)
    expect(staffRange(c, s, 'figur:tavi').size).toBeGreaterThan(0)
    s = game([[GM_ROLE, { typ: 'sl_einheit', id: 'figur:bram', patch: { hp: 10 } }]], seededRng(1), s).stand
    const r = healTargetsOf(c, s, 'figur:tavi')
    expect(r.grund).toBeNull()
    expect(r.ziele.map((z) => `${z.stab}:${z.ziel.name}`)).toEqual(expect.arrayContaining(['genesung:Bram', 'fernheilung:Bram']))
  })
  it('ohne Stab: kein Heilen-Eintrag', () => {
    expect(healTargetsOf(c, start(), 'figur:bram').hatStab).toBe(false)
  })
})

describe('Zauber (E-121): gelernt über den Rang, Nutzungen je Begegnung', () => {
  const start = () =>
    game([
      ...act1,
      [GM_ROLE, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 2, y: 9 } }],
      [GM_ROLE, { typ: 'sl_einheit', id: 'figur:bram', patch: { x: 3, y: 9, hp: 5 } }],
    ]).stand
  it('Tavi kennt Angriffs- und Heilzauber seiner Ränge, ohne sie im Inventar zu tragen', () => {
    const s = start()
    const tavi = s.einheiten['figur:tavi']!
    expect(tavi.inventar).toEqual(['heiltrank'])
    expect(tavi.waffe).toBe('morgenlicht')
    expect(weaponsOf(c, tavi)).toEqual(expect.arrayContaining(['funke', 'lichtstrahl', 'morgenlicht', 'heilung', 'genesung', 'fernheilung']))
    expect(weaponsOf(c, tavi)).not.toContain('erstes_licht')
    expect(tavi.haltbarkeit.genesung).toBe(3)
  })
  it('Heilen kostet eine Nutzung; aufgebraucht → nicht mehr wählbar', () => {
    let s = start()
    for (let i = 0; i < 3; i++) {
      s = game([[GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }]], NEVER, s).stand
      s = game(
        [
          [GM_ROLE, { typ: 'sl_einheit', id: 'figur:tavi', patch: { hatGehandelt: false } }],
          [GM_ROLE, { typ: 'sl_einheit', id: 'figur:bram', patch: { hp: 5 } }],
        ],
        seededRng(1),
        s,
      ).stand
    }
    const tavi = s.einheiten['figur:tavi']!
    expect(tavi.haltbarkeit.genesung).toBe(0)
    expect(spellsUsedUp(c, tavi, 'genesung')).toBe(true)
    expect(weaponsOf(c, tavi)).not.toContain('genesung')
    const r = executeCommand(c, s, GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }, seededRng(1))
    expect(r.ok).toBe(false)
    expect(healTargetsOf(c, s, 'figur:tavi').ziele.map((z) => z.stab)).not.toContain('genesung')
  })
  it('nach dem Kampf sind die Nutzungen wieder voll (zählen nicht zum Kapitel)', () => {
    let s = game([[GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'genesung' }]], NEVER, start()).stand
    expect(s.einheiten['figur:tavi']!.haltbarkeit.genesung).toBe(2)
    s = game(
      [
        [GM_ROLE, { typ: 'begegnung_beenden' }],
        [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west' }],
      ],
      seededRng(1),
      s,
    ).stand
    expect(s.einheiten['figur:tavi']!.haltbarkeit.genesung).toBe(3)
  })
})

describe('Persönliche Linien (E-123)', () => {
  it('Stufenfähigkeiten: ab 20 die erste, ab 35 die stärkere statt ihrer', () => {
    expect(levelAbilities(c, { persoenlich: 'gnadenlicht', stufe: 19 })).toEqual([])
    expect(levelAbilities(c, { persoenlich: 'gnadenlicht', stufe: 20 })).toEqual(['gabe_des_glaubens'])
    expect(levelAbilities(c, { persoenlich: 'gnadenlicht', stufe: 38 })).toEqual(['gabe_des_glaubens_plus'])
  })
  const near = (rng: () => number) =>
    game(
      [
        [GM_ROLE, { typ: 'zuteilen', figur: 'ysolde', spieler: 'p1' }],
        [GM_ROLE, { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west' }],
        [GM_ROLE, { typ: 'sl_einheit', id: 'figur:ysolde', patch: { x: 2, y: 9 } }],
        [GM_ROLE, { typ: 'sl_einheit', id: 'figur:tavi', patch: { x: 3, y: 9 } }],
        [GM_ROLE, { typ: 'sl_einheit', id: 'figur:bram', patch: { x: 4, y: 9, hp: 5 } }],
      ],
      rng,
    ).stand
  it('Regieanweisung: gewürfelt bei Kampfbeginn; gelingt der Wurf, wirkt sie mit dem Dramatischen Effekt+ auf Verbündete bis 2 Felder', () => {
    const an = near(ALWAYS)
    expect(an.einheiten['figur:ysolde']!.auraAktiv).toBe(true)
    expect(combatUnit(c, an, 'figur:tavi').bonus).toMatchObject({ critAvoid: 10, crit: 10 })
    const off = near(NEVER)
    expect(off.einheiten['figur:ysolde']!.auraAktiv).toBe(false)
    expect(combatUnit(c, off, 'figur:tavi').bonus?.critAvoid ?? 0).toBe(0)
  })
  it('Gnadenlicht und Gabe des Glaubens+: mit Glück keine Nutzung und +30 HP, sonst normal', () => {
    const s = near(NEVER)
    const withValue = game([[GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'heilung' }]], ALWAYS, s)
    const without = game([[GM_ROLE, { typ: 'heilen', id: 'figur:tavi', ziel: 'figur:bram', stab: 'heilung' }]], NEVER, s)
    const h = (r: typeof withValue) => r.alle.find((e) => e.typ === 'heilung') as Extract<GameEvent, { typ: 'heilung' }>
    expect(h(withValue).verbrauch).toBeUndefined()
    expect(h(withValue).ausgeloest?.length).toBe(2)
    expect(h(without).verbrauch).toBe(1)
    expect(Math.min(68, 5 + h(without).menge + 30)).toBe(h(withValue).hpDanach)
    expect(withValue.stand.einheiten['figur:tavi']!.haltbarkeit.heilung).toBe(6)
  })
  it('Beschleunigen+: Siege zählen, Spd +2 je Sieg', () => {
    const s = game([...act1, [GM_ROLE, { typ: 'sl_einheit', id: 'figur:nima', patch: { x: 2, y: 9 } }]], NEVER).stand
    const before = combatUnit(c, s, 'figur:nima').stats.spd
    const target = Object.values(s.einheiten).find((e) => e.seite === 'gegner' && e.aktiv)!
    const afterwards = apply(s, {
      typ: 'kampf',
      angreifer: 'figur:nima',
      verteidiger: target.id,
      distanz: 1,
      kunst: null,
      waffe: 'seelenklinge',
      schlaege: [],
      folgen: [{ id: target.id, hp: 0, amBoden: null, gefallen: true }],
      haltbarkeit: 0,
    })
    expect(afterwards.einheiten['figur:nima']!.siege).toBe(1)
    expect(combatUnit(c, afterwards, 'figur:nima').stats.spd).toBe(before + 2)
  })
})

describe('Omnis (E-124): Kreise, überall, angekündigte Seiten', () => {
  const act3 = () => game([[GM_ROLE, { typ: 'begegnung_starten', begegnung: 'oneshot_akt3_omnis', startzone: 'insel_2' }]], NEVER).stand
  const omnisId = (s: GameState) => Object.values(s.einheiten).find((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === 'omnis')!.id
  it('steht mit 6 versiegelten Kreisen an der Naht; Angriffe von jedem Feld, ohne Gegenangriff, ohne HP-Verlust', () => {
    const s = act3()
    const o = s.einheiten[omnisId(s)]!
    expect(o.barriere).toMatchObject({ kreise: 6, punkte: 30, versiegelt: true })
    const r = game([[GM_ROLE, { typ: 'angreifen', id: 'figur:nima', ziel: o.id }]], ALWAYS, s)
    const k = r.alle.find((e) => e.typ === 'kampf') as Extract<GameEvent, { typ: 'kampf' }>
    expect(k.schlaege.every((x) => x.by === 'attacker')).toBe(true)
    expect(r.stand.einheiten[o.id]!.hp).toBe(o.hp)
    expect(r.stand.einheiten[o.id]!.barriere).toMatchObject({ kreise: 6, punkte: 30 })
  })
  it('nach der Wende: Schaden trifft den äußeren Kreis, ein Satz bricht einen ganz', () => {
    let s = act3()
    const id = omnisId(s)
    s = game([[GM_ROLE, { typ: 'barriere_oeffnen', id }]], NEVER, s).stand
    s = game([[GM_ROLE, { typ: 'angreifen', id: 'figur:nima', ziel: id }]], ALWAYS, s).stand
    const b = s.einheiten[id]!.barriere!
    expect(b.kreise * 100 + b.punkte).toBeLessThan(6 * 100 + 30)
    const before = b.kreise
    s = game([[GM_ROLE, { typ: 'kreis_brechen', id, grund: 'Ysolde spricht ihren Satz' }]], NEVER, s).stand
    expect(s.einheiten[id]!.barriere!.kreise).toBe(before - 1)
  })
  it('Insel 5 zählt erst, wenn alle Kreise gebrochen sind', () => {
    let s = act3()
    const id = omnisId(s)
    const insel5 = c.karten.get('momentinseln')!.zonen.find((z) => z.id === 'insel_5')!.felder
    const heirs = Object.values(s.einheiten).filter((e) => e.seite === 'spieler')
    heirs.forEach((e, i) => (s = game([[GM_ROLE, { typ: 'sl_einheit', id: e.id, patch: { x: insel5[i]![0], y: insel5[i]![1] } }]], NEVER, s).stand))
    expect(victoryState(c, s)!.erfuellt).toBe(false)
    for (let i = 0; i < 6; i++) s = game([[GM_ROLE, { typ: 'kreis_brechen', id }]], NEVER, s).stand
    expect(victoryState(c, s)!.erfuellt).toBe(true)
  })
  it('Seite ankündigen: Felder für alle; ausgeführt trifft sie dort, auch wenn das Ziel weggezogen ist', () => {
    let s = act3()
    const id = omnisId(s)
    const nima = s.einheiten['figur:nima']!
    s = game([[GM_ROLE, { typ: 'ankuendigen', id, faehigkeit: 'satz_der_gewissheit', option: `${nima.x},${nima.y}` }]], NEVER, s).stand
    const a = s.ankuendigungen![0]!
    expect(a.felder).toContain(`${nima.x},${nima.y}`)
    s = game([[GM_ROLE, { typ: 'phase_beenden' }]], NEVER, s).stand
    const r = game([[GM_ROLE, { typ: 'angekuendigtes_ausfuehren', ankuendigung: a.id }]], ALWAYS, s)
    expect(r.stand.ankuendigungen).toEqual([])
    const w = r.alle.find((e) => e.typ === 'aktion/wirkung') as Extract<GameEvent, { typ: 'aktion/wirkung' }>
    expect(w.felder).toEqual(a.felder)
  })
})
