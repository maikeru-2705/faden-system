/**
 * Befehle: Wer darf was, und was folgt daraus? Ergebnis sind Ereignisse (mit allen Würfen) oder ein Fehler.
 * Der Server ruft das auf; der Browser darf es für Vorschauen nutzen, verbindlich ist der Server.
 */
import { rollD100, type Rng } from '@faden/shared'
import {
  chanceOf,
  downed,
  forecast,
  healAmount,
  healingBonus,
  manhattan,
  probeChance,
  resolveCombat,
  rollProbe,
  tickCountdown,
  type Difficulty,
  type DownedState,
  type Forecast,
  type SkillEffect,
  type Strike,
} from '@faden/rules'
import { enemyUnit, characterUnit, characterWeapons, movementGrid, defaultWeapon, terrainAt, toArt, toWeapon, type Content } from '@faden/content'
import { apply, type GameEvent, type CombatSequence } from './events.ts'
import { moveRange, closedDoors, combatDistance, remainingAfterAction, combatUnit, NO_COUNTER, artsOf, withoutCounter, range, weaponsOf } from './einheiten.ts'
import { resolveAnnounced, gambitAnnounceable } from './faehigkeiten.ts'
import { hasStatus, withStatus, nextPhaseEnd, type StatusKind } from './zustaende.ts'
import { auraRolls, phaseStart, cloudAt, cloudRoll } from './flaeche.ts'
import { exploredFree, canAct, type Crop, type UnitState, type Side, type GameState } from './state.ts'
import { requestedCheck } from './proben.ts'
import { checkOutcome } from './sieg.ts'
import { CHARACTER_COMMANDS, characterCommand, healProgress, combatProgress, idleProgress, type CharacterCommand } from './figurBefehle.ts'
import { maxHpWithWoundsOf, withCharacters, WOUND_LIMIT } from './figuren.ts'
import { enemySuggestion, openEnemies } from './gegnerKi.ts'
import { ACTION_COMMANDS, actionCommand, dropCarried, type ActionCommand } from './aktionen.ts'
import { EXPLORATION_COMMANDS, explorationCommand, ALLOWED_IN_EXPLORATION, campHp, type ExplorationCommand } from './erkundung.ts'

export type Actor = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }

export type Command =
  /** beginnt: 'gegner' = Hinterhalt (E-132), die Gegnerphase kommt zuerst. */
  | { typ: 'begegnung_starten'; begegnung: string; startzone?: string; teilnehmer?: string[]; aufstellung?: boolean; beginnt?: 'spieler' | 'gegner' }
  | { typ: 'aufstellen'; id: string; x: number; y: number }
  | { typ: 'kampf_beginnen' }
  /** Zielansage schließen (E-125): SL oder ein Spieler; startet die Musik der Begegnung. */
  | { typ: 'ziel_ansage_schliessen' }
  /** Barriere (E-124): Siegel lösen (die Wende) bzw. einen Kreis brechen (ein gesprochener Satz). */
  | { typ: 'barriere_oeffnen'; id: string }
  | { typ: 'kreis_brechen'; id: string; grund?: string }
  /** Gambit ankündigen, angekündigtes ausführen oder verwerfen (E-124). */
  | { typ: 'ankuendigen'; id: string; faehigkeit: string; option: string }
  | { typ: 'angekuendigtes_ausfuehren'; ankuendigung: string }
  | { typ: 'ankuendigung_verwerfen'; ankuendigung: string }
  | { typ: 'bild_ausschnitt'; schluessel: string; ausschnitt: Crop | null }
  | { typ: 'probe_anfordern'; figur: string; wert: string; schwierigkeit: Difficulty; fertigkeit?: string; bonus?: number; notiz?: string }
  | { typ: 'probe_abbrechen'; id: string }
  /** Abschließen bzw. abbrechen: steht ein Ausgang fest, schließt das die Begegnung damit ab; sonst Abbruch ohne Sieg/Niederlage (E-138). */
  | { typ: 'begegnung_beenden' }
  /** SL: Sieg oder Niederlage ausrufen; null = zurücknehmen und weiterkämpfen (E-138). */
  | { typ: 'begegnung_ausgang'; art: 'sieg' | 'niederlage' | null; grund?: string }
  | { typ: 'lager_aufschlagen' }
  | { typ: 'szene_zeigen'; szene: string; an?: string[] }
  | { typ: 'szene_beenden' }
  | { typ: 'zuteilen'; figur: string; spieler: string | null; spielerName?: string }
  | { typ: 'bewegen'; id: string; x: number; y: number }
  /** Zug zurücknehmen, solange noch nicht gehandelt wurde (E-109). */
  | { typ: 'zug_zuruecknehmen'; id: string }
  | { typ: 'waffe_wechseln'; id: string; waffe: string }
  | { typ: 'angreifen'; id: string; ziel: string; waffe?: string; kunst?: string }
  | { typ: 'heilen'; id: string; ziel: string; stab: string }
  | { typ: 'wachruetteln'; id: string; ziel: string }
  | { typ: 'warten'; id: string }
  | { typ: 'phase_beenden' }
  | { typ: 'sl_einheit'; id: string; patch: Extract<GameEvent, { typ: 'sl/einheit' }>['patch'] }
  | {
      typ: 'probe'
      wer: string
      wert: string
      zahl: number
      schwierigkeit: Difficulty
      fertigkeit?: number
      helfer?: number
      bonus?: number
      notiz?: string
      anfrage?: string
    }
  | { typ: 'chat'; text: string; nurSl?: boolean; an?: string[]; anNamen?: string[] }
  | { typ: 'gegner_zug'; id?: string }
  | CharacterCommand
  | ActionCommand
  | ExplorationCommand

export type Result = { ok: true; ereignisse: GameEvent[] } | { ok: false; fehler: string }

const ok = (...events: GameEvent[]): Result => ({ ok: true, ereignisse: events })
const error = (f: string): Result => ({ ok: false, fehler: f })

const ABBREVIATIONS: Record<string, string> = {
  geschriebener_soldat: 'GS',
  geschriebener_brecher: 'GB',
  vollstrecker: 'GV',
  gewissheitswaechter: 'GW',
  herold_der_stille: 'HS',
}
/** Kürzel einer Gegnervorlage für die Marke auf der Karte. */
export const abbreviationOf = (template: string) => ABBREVIATIONS[template] ?? template.slice(0, 2).toUpperCase()

// ── Begegnung aufbauen ───────────────────────────────────────────────────────
/**
 * Wer kämpft mit (E-74)? Ohne Angabe: alle freigegebenen Spielerfiguren; gibt es keine, die vorgefertigten Figuren (Erben).
 * Begleiter (Lio, Jorin) nimmt die SL von Hand dazu (E-129).
 */
export function defaultParticipants(c: Content, gameState: GameState): string[] {
  const pcs = Object.values(gameState.figuren)
    .filter((f) => f.status === 'freigegeben' && (f.kapitel?.wunden ?? 0) < WOUND_LIMIT)
    .map((f) => f.id)
  if (pcs.length) return pcs
  return [...c.figuren.values()].filter((f) => !gameState.figuren[f.id] && !f.begleiter).map((f) => f.id)
}

/** Grundgerüst einer Einheit. */
function baseUnit(
  id: string,
  name: string,
  abbreviation: string,
  side: Side,
  x: number,
  y: number,
  hp: number,
  weapon: string,
  source: UnitState['quelle'],
): UnitState {
  return {
    id,
    name,
    kuerzel: abbreviation,
    quelle: source,
    seite: side,
    aktiv: true,
    x,
    y,
    hp,
    maxHp: hp,
    waffe: weapon,
    haltbarkeit: {},
    erstarrung: 0,
    amBoden: null,
    aufgestandenGenutzt: false,
    hatBewegt: false,
    hatGehandelt: false,
    bewegt: 0,
    aktionen: [],
    spielerId: null,
    status: 'kampfbereit',
  }
}

/** Heldeneinheiten auf die Felder (Begegnung oder Erkundung, E-132); Kapitel (E-100) und Wunden zählen. */
export function heroUnits(c: Content, gameState: GameState, ids: string[], tiles: Array<[number, number]>): UnitState[] | string {
  if (ids.length === 0) return 'Niemand kämpft mit: erst eine Figur freigeben oder Teilnehmer wählen.'
  if (ids.length > tiles.length) return `Die Startzone hat nur ${tiles.length} Felder für ${ids.length} Figuren.`
  const characters = ids.map((id) => c.figuren.get(id))
  if (characters.some((f) => !f)) return 'Unbekannte Figur unter den Teilnehmern.'
  const wounded = ids.find((id) => (gameState.figuren[id]?.kapitel?.wunden ?? 0) >= WOUND_LIMIT)
  if (wounded) return `${c.figuren.get(wounded)!.name} hat ${WOUND_LIMIT} Wunden und kann bis zum Lager nicht kämpfen.`
  return (characters as NonNullable<(typeof characters)[number]>[]).map((f, i) => {
    const tile = tiles[i]!
    const u = characterUnit(c, f.id)
    const firstWeapon = defaultWeapon(c, f) ?? f.inventar[0]!
    const e = baseUnit(`figur:${f.id}`, f.name.split(' ')[0]!, f.name[0]!, 'spieler', tile[0], tile[1], u.stats.hp, firstWeapon, { kind: 'figur', id: f.id })
    // Waffen im Inventar und gelernte Zauber (Nutzungen je Begegnung, E-121)
    for (const wid of characterWeapons(c, f)) e.haltbarkeit[wid] = c.waffen.get(wid)?.hb ?? 0
    // Inventar und Ladungen leben während der Begegnung an der Einheit (Tauschen, Verbrauch)
    e.inventar = [...f.inventar]
    const pc = gameState.figuren[f.id]
    // Kapitel (E-100): HP und Haltbarkeit seit dem letzten Lager (Erstarrung endet mit dem Kampf, E-128); Wunden senken max HP
    if (pc?.kapitel) {
      e.maxHp = maxHpWithWoundsOf(e.maxHp, pc.kapitel.wunden)
      e.hp = Math.max(1, Math.min(e.maxHp, pc.kapitel.hp))
      e.erstarrung = pc.kapitel.erstarrung
      for (const [wid, rest] of Object.entries(pc.kapitel.haltbarkeit)) if (wid in e.haltbarkeit && !c.waffen.get(wid)?.zauber) e.haltbarkeit[wid] = rest
    }
    e.ladungen = {}
    for (const id of f.inventar) {
      const g = c.gegenstaende.get(id)
      if (g) e.ladungen[id] = pc?.ladungen?.[id] ?? g.ladungen
    }
    e.traegt = null
    e.getragenVon = null
    e.spielerId = gameState.zuteilung[f.id] ?? null
    return e
  })
}

/** Gegnereinheit aus einer Vorlage (Begegnung, Marke auf der Erkundungskarte). */
export function enemyUnitOf(c: Content, id: string, template: string, level: number, x: number, y: number, name: string): UnitState {
  const g = c.gegner.get(template)!
  const step = [...g.linie].reverse().find((l) => l.abStufe <= level) ?? g.linie[0]!
  const hp = enemyUnit(c, template, level).stats.hp
  const e = baseUnit(id, name, abbreviationOf(template), 'gegner', x, y, hp, step.waffe, { kind: 'gegner', vorlage: template, stufe: level })
  for (const wid of new Set(g.linie.map((l) => l.waffe))) e.haltbarkeit[wid] = c.waffen.get(wid)?.hb ?? 0
  if (g.barriere) e.barriere = { kreise: g.barriere.kreise, punkte: g.barriere.punkte, max: g.barriere.punkte, versiegelt: g.barriere.versiegelt }
  if (g.ueberall) e.ueberall = true
  return e
}

/** Nächste freie Gegner-ID und Namensnummern, wenn schon Einheiten auf der Karte stehen (E-132). */
function enemyCounter(gameState: GameState) {
  let idx = 1
  const counter: Record<string, number> = {}
  for (const e of Object.values(gameState.einheiten)) {
    const m = /^g(\d+)$/.exec(e.id)
    if (m) idx = Math.max(idx, Number(m[1]) + 1)
    if (e.quelle.kind === 'gegner') counter[e.quelle.vorlage] = (counter[e.quelle.vorlage] ?? 0) + 1
  }
  return { idx, zaehler: counter }
}

/** Die Gegner einer Begegnung (samt Verstärkung). Mit stand: IDs und Nummern nach den schon vorhandenen (E-132). */
export function encounterEnemies(c: Content, encounterId: string, gameState?: GameState): UnitState[] {
  const b = c.begegnungen.get(encounterId)!
  const map = c.karten.get(b.karte)!
  const z = gameState ? enemyCounter(gameState) : { idx: 1, zaehler: {} as Record<string, number> }
  let idx = z.idx
  const isNew = (template: string, level: number, x: number, y: number, name?: string) => {
    z.zaehler[template] = (z.zaehler[template] ?? 0) + 1
    return enemyUnitOf(c, `g${idx++}`, template, level, x, y, name ?? `${c.gegner.get(template)!.name} ${z.zaehler[template]}`)
  }
  const units: UnitState[] = []
  for (const [nr, g] of b.gegner.entries()) {
    const e = isNew(g.vorlage, g.stufe, g.feld[0], g.feld[1], g.name)
    if (g.gespraeche?.length) e.gegnerNr = nr
    e.verhalten = g.verhalten
    e.start = [g.feld[0], g.feld[1]]
    const turns = c.gegner.get(g.vorlage)?.aktionenProPhase ?? 1
    if (turns > 1) {
      e.zuegeProPhase = turns
      e.zuegeUebrig = turns - 1
    }
    units.push(e)
  }
  for (const v of b.verstaerkung) {
    for (let n = 0; n < v.anzahl; n++) {
      const tile = v.felder[n] ?? v.felder[0] ?? map.zonen.find((zz) => zz.id === v.zone)?.felder[n] ?? [0, 0]
      const e = isNew(v.vorlage, v.stufe, tile[0], tile[1])
      e.aktiv = false
      e.status = 'wartet_auf_einsatz'
      e.start = [tile[0], tile[1]]
      e.einsatz = { runde: v.runde, ...(v.bedingung ? { bedingung: v.bedingung } : {}) }
      units.push(e)
    }
  }
  return units
}

/** Neue Marke aus einer Gegnervorlage (E-132), mit fortlaufender ID und Nummer. */
export function newMarker(c: Content, gameState: GameState, template: string, level: number, x: number, y: number, name?: string): UnitState {
  const z = enemyCounter(gameState)
  return enemyUnitOf(c, `g${z.idx}`, template, level, x, y, name ?? `${c.gegner.get(template)!.name} ${(z.zaehler[template] ?? 0) + 1}`)
}

export function encounterUnits(c: Content, gameState: GameState, encounterId: string, startZone?: string, participants?: string[]): UnitState[] | string {
  const b = c.begegnungen.get(encounterId)
  if (!b) return `Begegnung ${encounterId} gibt es nicht.`
  const map = c.karten.get(b.karte)!
  const zoneId = startZone ?? b.startzonen[0]!
  const zone = map.zonen.find((z) => z.id === zoneId)
  if (!zone || !b.startzonen.includes(zoneId)) return `Startzone ${zoneId} passt nicht zu dieser Begegnung.`
  // Teilnehmer in die Startzone
  const heroes = heroUnits(c, gameState, participants ?? defaultParticipants(c, gameState), zone.felder)
  if (typeof heroes === 'string') return heroes
  return [...heroes, ...encounterEnemies(c, encounterId)]
}

// ── Prüfungen ────────────────────────────────────────────────────────────────
function mayControl(gameState: GameState, actor: Actor, e: UnitState): string | null {
  if (actor.rolle === 'sl') return null
  if (e.seite !== 'spieler' || e.spielerId !== actor.id) return `${e.name} wird nicht von dir gesteuert.`
  if (gameState.phase !== 'spieler') return 'Es ist Gegnerphase.'
  return null
}

function checkCanAct(gameState: GameState, actor: Actor, id: string): UnitState | string {
  const e = gameState.einheiten[id]
  if (!e) return 'Diese Einheit gibt es nicht.'
  if (gameState.aufstellung) return 'Erst aufstellen – die SL beginnt den Kampf.'
  const d = mayControl(gameState, actor, e)
  if (d) return d
  if (!canAct(e)) return `${e.name} kann nicht handeln.`
  if (e.hatGehandelt) return `${e.name} hat in dieser Phase schon gehandelt.`
  return e
}

// ── Befehl ausführen ─────────────────────────────────────────────────────────
/** Was geht, wenn der Ausgang feststeht (E-138): nur noch abschließen, zurücknehmen und was nichts auf der Karte ändert. */
const AFTER_OUTCOME = new Set<Command['typ']>([
  'begegnung_beenden',
  'begegnung_ausgang',
  'bild_ausschnitt',
  'szene_zeigen',
  'szene_beenden',
  'zuteilen',
  'chat',
  'probe_anfordern',
  'probe_abbrechen',
  'probe',
])

export function executeCommand(contentData: Content, gameState: GameState, actor: Actor, b: Command, rng: Rng): Result {
  if (gameState.ausgang && !AFTER_OUTCOME.has(b.typ))
    return error(
      gameState.ausgang.art === 'sieg'
        ? 'Die Begegnung ist gewonnen – die Spielleitung schließt sie ab.'
        : 'Die Begegnung ist verloren – die Spielleitung schließt sie ab.',
    )
  const r = commandRaw(contentData, gameState, actor, b, rng)
  if (!r.ok || b.typ === 'begegnung_ausgang') return r
  // Sieg oder Niederlage von selbst erkennen (E-138)
  let isNew = gameState
  for (const ev of r.ereignisse) isNew = apply(isNew, ev)
  const a = checkOutcome(withCharacters(contentData, isNew.figuren, isNew.erbenSlots), isNew)
  return a ? ok(...r.ereignisse, { typ: 'begegnung/ausgang', ausgang: a }) : r
}

function commandRaw(contentData: Content, gameState: GameState, actor: Actor, b: Command, rng: Rng): Result {
  // Freigegebene Spielerfiguren gehören ab hier zu den Spieldaten (E-70)
  const c = withCharacters(contentData, gameState.figuren, gameState.erbenSlots)
  const gmOnly = () => (actor.rolle === 'sl' ? null : error('Das darf nur die Spielleitung.'))
  // Erkundung ohne Kampf (E-132): keine Züge, keine Angriffe – nur freie Handlungen
  if (
    exploredFree(gameState) &&
    'id' in b &&
    !ALLOWED_IN_EXPLORATION.has(b.typ) &&
    !EXPLORATION_COMMANDS.has(b.typ) &&
    !['sl_einheit', 'probe_abbrechen', 'bild_ausschnitt'].includes(b.typ)
  )
    return error('Das geht nur im Kampf.')
  if (exploredFree(gameState) && ['phase_beenden', 'gegner_zug', 'kampf_beginnen', 'aufstellen'].includes(b.typ)) return error('Das geht nur im Kampf.')
  if (EXPLORATION_COMMANDS.has(b.typ))
    return explorationCommand(c, gameState, actor, b as ExplorationCommand, rng, {
      standardTeilnehmer: defaultParticipants,
      heldenEinheiten: heroUnits,
      begegnungsGegner: encounterEnemies,
      neueMarke: newMarker,
    })
  switch (b.typ) {
    case 'begegnung_starten': {
      const no = gmOnly()
      if (no) return no
      if (gameState.erkundung) return error('Während der Erkundung beginnt der Kampf auf der Karte („Kampf hier beginnen“).')
      const units = encounterUnits(c, gameState, b.begegnung, b.startzone, b.teilnehmer)
      if (typeof units === 'string') return error(units)
      const enc = c.begegnungen.get(b.begegnung)!
      // Aufstellung (E-104): Startfelder der gewählten Zone; die Spieler stellen um, die SL beginnt den Kampf
      const zone = c.karten.get(enc.karte)!.zonen.find((z) => z.id === (b.startzone ?? enc.startzonen[0]))
      const deployment = b.aufstellung && zone ? zone.felder.map(([x, y]) => `${x},${y}`) : undefined
      const start: GameEvent = {
        typ: 'begegnung/gestartet',
        begegnung: b.begegnung,
        karte: enc.karte,
        einheiten: units,
        keinRueckzug: b.begegnung.startsWith('oneshot'),
        ...(deployment ? { aufstellung: deployment } : {}),
        ...(b.beginnt === 'gegner' ? { beginnt: 'gegner' as const } : {}),
      }
      // Ohne Aufstellung beginnt der Kampf sofort: Auren mit Chance für die erste Phase (E-123)
      const auras = deployment ? null : auraRolls(c, apply(gameState, start), b.beginnt ?? 'spieler', rng)
      return ok(start, ...(auras ? [auras] : []))
    }
    case 'aufstellen': {
      if (!gameState.aufstellung) return error('Der Kampf läuft schon – aufstellen geht nur davor.')
      const e = gameState.einheiten[b.id]
      if (!e || !e.aktiv || e.seite !== 'spieler') return error('Nur eigene Einheiten lassen sich aufstellen.')
      if (actor.rolle !== 'sl' && e.spielerId !== actor.id) return error(`${e.name} wird nicht von dir gesteuert.`)
      if (!gameState.aufstellung.includes(`${b.x},${b.y}`)) return error('Nur auf die Startfelder.')
      const here = Object.values(gameState.einheiten).find((u) => u.aktiv && u.id !== e.id && u.x === b.x && u.y === b.y)
      if (here && here.seite !== 'spieler') return error('Dort steht ein Gegner.')
      return ok({ typ: 'einheit/aufgestellt', id: e.id, x: b.x, y: b.y, ...(here ? { tausch: { id: here.id, x: e.x, y: e.y } } : {}) })
    }
    case 'bild_ausschnitt': {
      // SL: jedes Bild; Spieler: nur Porträt/Nahaufnahme der eigenen Figur (wie beim Hochladen, E-94)
      const m = /^(?:krit_|gespraech_)?(figur|gegner)_([a-z0-9_]{1,60})$/.exec(b.schluessel)
      if (!m) return error('Ausschnitte gibt es nur für Figuren- und Gegnerbilder.')
      if (actor.rolle !== 'sl' && (m[1] !== 'figur' || gameState.figuren[m[2]!]?.besitzer !== actor.id)) return error('Nur das Bild deiner eigenen Figur.')
      const a = b.ausschnitt
      if (a) {
        const valid =
          [a.x, a.y, a.w, a.h].every((v) => typeof v === 'number' && v >= 0 && v <= 1) && a.w > 0.02 && a.h > 0.02 && a.x + a.w <= 1.0001 && a.y + a.h <= 1.0001
        if (!valid || (a.form !== 'kreis' && a.form !== 'quadrat')) return error('Ungültiger Ausschnitt.')
      }
      return ok({ typ: 'bild/ausschnitt', schluessel: b.schluessel, ausschnitt: a ? { x: a.x, y: a.y, w: a.w, h: a.h, form: a.form } : null })
    }
    case 'barriere_oeffnen': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.einheiten[b.id]
      if (!e?.barriere) return error('Diese Einheit hat keine Barriere.')
      if (!e.barriere.versiegelt) return error('Die Barriere ist schon offen.')
      return ok({ typ: 'barriere/geoeffnet', id: e.id })
    }
    case 'kreis_brechen': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.einheiten[b.id]
      if (!e?.barriere) return error('Diese Einheit hat keine Barriere.')
      if (e.barriere.kreise <= 0) return error('Alle Kreise sind schon gebrochen.')
      return ok({
        typ: 'barriere/getroffen',
        id: e.id,
        schaden: 0,
        kreise: e.barriere.kreise - 1,
        punkte: e.barriere.max,
        gebrochen: 1,
        versiegelt: e.barriere.versiegelt,
        ...(b.grund ? { grund: b.grund } : {}),
      })
    }
    case 'ankuendigen': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.einheiten[b.id]
      if (!e || !e.aktiv) return error('Einheit nicht auf der Karte.')
      const o = gambitAnnounceable(c, gameState, e, b.faehigkeit).find((x) => x.id === b.option)
      if (!o) return error('Diese Richtung bzw. dieses Ziel ist nicht möglich.')
      return ok({
        typ: 'gambit/angekuendigt',
        ankuendigung: { id: `a${gameState.seq}`, von: e.id, faehigkeit: b.faehigkeit, option: b.option, felder: o.felder ?? [], runde: gameState.runde },
      })
    }
    case 'angekuendigtes_ausfuehren': {
      const no = gmOnly()
      if (no) return no
      const a = gameState.ankuendigungen?.find((x) => x.id === b.ankuendigung)
      if (!a) return error('Diese Ankündigung gibt es nicht mehr.')
      const e = checkCanAct(gameState, actor, a.von)
      if (typeof e === 'string') return error(e)
      const w = resolveAnnounced(c, gameState, e, a.faehigkeit, a.option, rng)
      if (typeof w === 'string') return error(w)
      return ok({ typ: 'gambit/ankuendigung_weg', id: a.id }, w)
    }
    case 'ankuendigung_verwerfen': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.ankuendigungen?.some((x) => x.id === b.ankuendigung)) return error('Diese Ankündigung gibt es nicht mehr.')
      return ok({ typ: 'gambit/ankuendigung_weg', id: b.ankuendigung })
    }
    case 'ziel_ansage_schliessen':
      if (!gameState.begegnung || !gameState.zielAnsage) return error('Gerade gibt es keine Zielansage.')
      return ok({ typ: 'ziel/ansage_weg' })
    case 'kampf_beginnen': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.aufstellung) return error('Der Kampf läuft schon.')
      const auras = auraRolls(c, gameState, gameState.phase, rng)
      return ok({ typ: 'kampf/begonnen' }, ...(auras ? [auras] : []))
    }
    case 'probe_anfordern': {
      const no = gmOnly()
      if (no) return no
      const f = c.figuren.get(b.figur)
      if (!f) return error('Diese Figur gibt es nicht.')
      const player = gameState.zuteilung[b.figur] ?? gameState.figuren[b.figur]?.besitzer ?? null
      return ok({
        typ: 'probe/angefordert',
        anfrage: {
          id: `pa${gameState.seq}`,
          figur: b.figur,
          spieler: player,
          wert: b.wert,
          schwierigkeit: b.schwierigkeit,
          ...(b.fertigkeit ? { fertigkeit: b.fertigkeit } : {}),
          ...(b.bonus ? { bonus: b.bonus } : {}),
          ...(b.notiz ? { notiz: b.notiz } : {}),
        },
      })
    }
    case 'probe_abbrechen': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.probenAnfragen?.some((a) => a.id === b.id)) return error('Diese Anfrage gibt es nicht mehr.')
      return ok({ typ: 'probe/abgebrochen', id: b.id })
    }
    case 'szene_zeigen': {
      const no = gmOnly()
      if (no) return no
      if (!c.szenen.has(b.szene)) return error('Diese Szene gibt es nicht.')
      const an = b.an && b.an.length ? [...new Set(b.an)] : null
      return ok({ typ: 'szene/gezeigt', szene: b.szene, an })
    }
    case 'szene_beenden': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.szene) return error('Es wird gerade keine Szene gezeigt.')
      return ok({ typ: 'szene/beendet' })
    }
    case 'lager_aufschlagen': {
      const no = gmOnly()
      if (no) return no
      if (gameState.begegnung) return error('Erst die Begegnung beenden, dann das Lager aufschlagen.')
      const hp = campHp(c, gameState)
      return ok({ typ: 'lager/aufgeschlagen', ...(hp ? { hp } : {}) })
    }
    case 'begegnung_beenden':
      return gmOnly() ?? ok(...idleProgress(c, gameState, rng), { typ: 'begegnung/beendet', ...(gameState.ausgang ? { ausgang: gameState.ausgang.art } : {}) })
    case 'begegnung_ausgang': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.begegnung) return error('Es läuft keine Begegnung.')
      if (b.art === null) return gameState.ausgang ? ok({ typ: 'begegnung/ausgang', ausgang: null }) : error('Es steht noch kein Ausgang fest.')
      const reason = b.grund?.trim().slice(0, 200)
      return ok({ typ: 'begegnung/ausgang', ausgang: { art: b.art, ...(reason ? { grund: reason } : {}) } })
    }
    case 'zuteilen': {
      const no = gmOnly()
      if (no) return no
      if (!c.figuren.has(b.figur)) return error(`Figur ${b.figur} gibt es nicht.`)
      return ok({ typ: 'zuteilung/gesetzt', figur: b.figur, spieler: b.spieler, ...(b.spielerName ? { spielerName: b.spielerName } : {}) })
    }
    case 'bewegen': {
      const canto = gameState.einheiten[b.id]
      const e = canto?.hatGehandelt && (canto.rest ?? 0) > 0 && canAct(canto) ? canto : checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      if (e === canto && e.hatGehandelt) {
        const d = mayControl(gameState, actor, e)
        if (d) return error(d)
      } else if (e.hatBewegt) return error(`${e.name} hat sich schon bewegt.`)
      const cost = moveRange(c, gameState, e.id).get(`${b.x},${b.y}`)
      if (cost === undefined) return error('Dieses Feld ist nicht erreichbar.')
      const cloud = cloudAt(gameState, b.x, b.y)
      const enters = cloud && cloudAt(gameState, e.x, e.y)?.id !== cloud.id
      // Wer eine Wolke betritt, hat gewürfelt: dieser Zug lässt sich nicht zurücknehmen
      const moved: GameEvent = { typ: 'einheit/bewegt', id: e.id, x: b.x, y: b.y, kosten: cost, ...(enters ? { endgueltig: true } : {}) }
      return ok(moved, ...(enters ? cloudRoll(c, apply(gameState, moved), cloud, { ...e, x: b.x, y: b.y }, rng, 'betreten') : []))
    }
    case 'zug_zuruecknehmen': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      if (!e.hatBewegt) return error(`${e.name} hat sich noch nicht bewegt.`)
      if (!e.vorher) return error(`Der Zug von ${e.name} lässt sich nicht mehr zurücknehmen.`)
      const [x, y] = e.vorher
      if (Object.values(gameState.einheiten).some((u) => u.aktiv && u.id !== e.id && u.x === x && u.y === y))
        return error('Das alte Feld ist inzwischen besetzt.')
      return ok({ typ: 'einheit/zurueckgenommen', id: e.id, x, y })
    }
    case 'waffe_wechseln': {
      const e = gameState.einheiten[b.id]
      if (!e) return error('Diese Einheit gibt es nicht.')
      const d = mayControl(gameState, actor, e)
      if (d) return error(d)
      if (!weaponsOf(c, e).includes(b.waffe)) return error('Diese Waffe hat die Einheit nicht.')
      return ok({ typ: 'einheit/waffe', id: e.id, waffe: b.waffe })
    }
    case 'angreifen':
      return attack(c, gameState, actor, b, rng)
    case 'heilen': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      const target = gameState.einheiten[b.ziel]
      if (!target || target.seite !== e.seite || !target.aktiv) return error('Nur verbündete Einheiten auf der Karte können geheilt werden.')
      const staff = c.waffen.get(b.stab)
      if (!staff || staff.art !== 'stab' || !weaponsOf(c, e).includes(staff.id))
        return error(staff?.zauber ? `${staff.name} ist für diese Begegnung aufgebraucht.` : 'Dafür braucht es einen Stab oder Heilzauber.')
      const [min, max] = range(c, gameState, e.id, staff.id)
      const d = manhattan(e, target)
      if (d < min || d > max) return error(`${target.name} ist außer Reichweite von ${staff.name} (${min}–${max}).`)
      if (target.amBoden && target.erstarrung >= 4) return error(`${target.name} ist ganz erstarrt. Erst Wachrütteln oder Benennen, dann heilen.`)
      if (target.amBoden && target.aufgestandenGenutzt) return error(`${target.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
      if (!target.amBoden && target.hp >= target.maxHp) return error(`${target.name} hat volle HP.`)
      const healer = combatUnit(c, gameState, e.id, staff.id)
      // Heil-Fähigkeiten mit Chance (E-123): Bonus bzw. kostenloser Heilzauber
      const triggered: string[] = []
      let extra = 0
      let free = false
      for (const fx of healer.effects ?? []) {
        if (fx.typ !== 'heilung' || !fx.chance) continue
        if (fx.kostenlos && !staff.zauber) continue
        const chance = chanceOf(fx.chance, healer.stats)
        const roll = rollD100(rng)
        if (roll > chance) continue
        extra += fx.plus
        if (fx.kostenlos) free = true
        triggered.push(`${abilityName(c, fx)} (${roll} gegen ${chance} %)`)
      }
      const amount = healAmount(healer, toWeapon(staff)) + healingBonus(healer.effects ?? []) + extra
      const hpAfter = Math.min(target.maxHp, target.hp + amount)
      // Fürsorge: Wer heilt, heilt sich um einen Anteil mit
      const self = (healer.effects ?? []).reduce((m, fx) => (fx.typ === 'heilung' ? Math.max(m, fx.selbstProzent ?? 0) : m), 0)
      const plus = self && target.id !== e.id ? Math.floor(((hpAfter - target.hp) * self) / 100) : 0
      const healing: Extract<GameEvent, { typ: 'heilung' }> = {
        typ: 'heilung',
        von: e.id,
        ziel: target.id,
        stab: staff.id,
        menge: hpAfter - target.hp,
        hpDanach: hpAfter,
        stehtAuf: target.amBoden !== null,
        ...(staff.zauber && staff.hb > 0 && e.quelle.kind === 'figur' && !free ? { verbrauch: 1 } : {}),
        ...(triggered.length ? { ausgeloest: triggered } : {}),
        ...(plus > 0 && e.hp < e.maxHp ? { selbstHpDanach: Math.min(e.maxHp, e.hp + plus) } : {}),
      }
      return ok(healing, ...remainingAfterAction(c, e), ...healProgress(c, gameState, healing, rng))
    }
    case 'wachruetteln': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      const target = gameState.einheiten[b.ziel]
      if (!target || target.seite !== e.seite || !target.aktiv) return error('Nur Verbündete lassen sich wachrütteln.')
      if (manhattan(e, target) !== 1) return error('Wachrütteln geht nur bei benachbarten Einheiten.')
      if (target.erstarrung <= 0) return error(`${target.name} ist nicht erstarrt.`)
      return ok({ typ: 'wachgeruettelt', von: e.id, ziel: target.id, erstarrungDanach: target.erstarrung - 1 })
    }
    case 'warten': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      return ok({ typ: 'gewartet', id: e.id })
    }
    case 'phase_beenden': {
      if (!gameState.begegnung) return error('Es läuft keine Begegnung.')
      if (actor.rolle !== 'sl' && gameState.phase !== 'spieler') return error('Die Gegnerphase beendet die Spielleitung.')
      if (gameState.aufstellung) return error('Erst den Kampf beginnen.')
      return ok(...changePhase(c, gameState, rng))
    }
    case 'sl_einheit': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.einheiten[b.id]) return error('Diese Einheit gibt es nicht.')
      return ok({ typ: 'sl/einheit', id: b.id, patch: b.patch })
    }
    case 'probe': {
      if (b.anfrage) {
        const a = gameState.probenAnfragen?.find((x) => x.id === b.anfrage)
        if (!a) return error('Diese Probe ist nicht mehr offen.')
        if (actor.rolle !== 'sl' && a.spieler !== actor.id) return error('Diese Probe ist für jemand anderen.')
        const p = requestedCheck(c, gameState, a)
        const r = rollProbe(p.chance, rng)
        return ok({
          typ: 'probe',
          von: actor.name,
          wer: p.wer,
          wert: p.wertName,
          chance: p.chance,
          wurf: r.roll,
          erfolg: r.success,
          gross: r.great,
          patzer: r.fumble,
          anfrage: a.id,
          ...(p.notiz ? { notiz: p.notiz } : {}),
        })
      }
      const chance = probeChance({
        value: b.zahl,
        difficulty: b.schwierigkeit,
        skill: b.fertigkeit ?? 0,
        helpers: b.helfer ?? 0,
        bonus: b.bonus ?? 0,
      })
      const r = rollProbe(chance, rng)
      return ok({
        typ: 'probe',
        von: actor.name,
        wer: b.wer,
        wert: b.wert,
        chance,
        wurf: r.roll,
        erfolg: r.success,
        gross: r.great,
        patzer: r.fumble,
        ...(b.notiz ? { notiz: b.notiz } : {}),
      })
    }
    case 'chat': {
      const text = b.text.trim().slice(0, 1000)
      if (!text) return error('Leere Nachricht.')
      const an = b.an?.length ? [...new Set(b.an)] : undefined
      return ok({
        typ: 'chat',
        von: actor.name,
        vonId: actor.rolle === 'sl' ? null : actor.id,
        text,
        ...(b.nurSl ? { nurSl: true } : {}),
        ...(an && !b.nurSl ? { an, ...(b.anNamen ? { anNamen: b.anNamen.slice(0, an.length) } : {}) } : {}),
      })
    }
    case 'gegner_zug': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.begegnung) return error('Es läuft keine Begegnung.')
      if (gameState.phase !== 'gegner') return error('Gegner ziehen in der Gegnerphase.')
      const ids = b.id ? [b.id] : openEnemies(gameState).map((e) => e.id)
      let s = gameState
      const out: GameEvent[] = []
      // Once the encounter is decided (e.g. the last hero falls), the remaining enemies stop; what happened so far stays
      enemy: for (const id of ids) {
        // Bosse mit mehreren Zügen (E-99): bei „Alle ausführen“ alle Züge, sonst einen
        const turns = b.id ? 1 : (s.einheiten[id]?.zuegeProPhase ?? 1)
        for (let turn = 0; turn < turns; turn++) {
          const v = enemySuggestion(c, s, id)
          if (!v) {
            if (b.id && turn === 0) return error('Dieser Gegner kann nicht mehr handeln.')
            break
          }
          const e = s.einheiten[id]!
          const steps: Command[] = []
          if (v.feld[0] !== e.x || v.feld[1] !== e.y) steps.push({ typ: 'bewegen', id, x: v.feld[0], y: v.feld[1] })
          steps.push(
            v.faehigkeit
              ? { typ: 'faehigkeit_einsetzen', id, faehigkeit: v.faehigkeit.id, ...(v.faehigkeit.ziel ? { ziel: v.faehigkeit.ziel } : {}) }
              : v.angriff
                ? { typ: 'angreifen', id, ziel: v.angriff.ziel, waffe: v.angriff.waffe }
                : { typ: 'warten', id },
          )
          for (const step of steps) {
            if (s.ausgang) break enemy
            const r = executeCommand(contentData, s, actor, step, rng)
            if (!r.ok) return error(`${e.name}: ${r.fehler}`)
            for (const ev of r.ereignisse) {
              s = apply(s, ev)
              out.push(ev)
            }
          }
          if (s.ausgang) break enemy
        }
      }
      return out.length ? ok(...out) : error('Kein Gegner kann in dieser Phase noch handeln.')
    }
    default:
      if (ACTION_COMMANDS.has(b.typ)) return actionCommand(c, gameState, actor, b as ActionCommand, rng)
      if (CHARACTER_COMMANDS.has(b.typ)) return characterCommand(c, gameState, actor, b as CharacterCommand, rng)
      return error('Unbekannter Befehl.')
  }
}

/** Vorhersage für einen geplanten Angriff (für die Anzeige im Browser und die Prüfung im Server). */
export function attackForecast(c: Content, gameState: GameState, id: string, target: string, weapon?: string, art?: string): Forecast | string {
  const e = gameState.einheiten[id]
  const z = gameState.einheiten[target]
  if (!e || !z) return 'Einheit nicht gefunden.'
  if (!z.aktiv) return `${z.name} ist nicht auf der Karte.`
  if (z.seite === e.seite) return 'Verbündete kann man nicht angreifen.'
  if (z.amBoden && e.seite === 'gegner') return `${z.name} liegt am Boden; Gegner greifen niemanden am Boden an.`
  const wid = weapon ?? e.waffe
  if (!weaponsOf(c, e).includes(wid)) return 'Diese Waffe hat die Einheit nicht.'
  const w = c.waffen.get(wid)!
  if (w.art === 'stab') return 'Mit einem Stab kann man nicht angreifen.'
  let kind
  if (art) {
    if (!artsOf(c, e).includes(art)) return 'Diese Kampftechnik kennt die Einheit nicht.'
    const k = c.kampfkuenste.get(art)!
    if (k.art !== w.art) return `${k.name} braucht eine Waffe der Art ${k.art}.`
    if ((e.haltbarkeit[wid] ?? 0) <= 0) return `${w.name} ist abgenutzt (Haltbarkeit 0) – keine Kampftechniken.`
    kind = toArt(k)
  }
  const a = combatUnit(c, gameState, id, wid)
  const d = combatUnit(c, gameState, target)
  const attacker = withoutCounter(z) ? { ...a, effects: [...(a.effects ?? []), NO_COUNTER] } : a
  try {
    return forecast(attacker, d, combatDistance(c, gameState, e, z, wid), kind ? { art: kind } : {})
  } catch (err) {
    return (err as Error).message
  }
}

function attack(c: Content, gameState: GameState, actor: Actor, b: Extract<Command, { typ: 'angreifen' }>, rng: Rng): Result {
  const e = checkCanAct(gameState, actor, b.id)
  if (typeof e === 'string') return error(e)
  const z = gameState.einheiten[b.ziel]
  if (!z) return error('Ziel nicht gefunden.')
  const fc = attackForecast(c, gameState, b.id, b.ziel, b.waffe, b.kunst)
  if (typeof fc === 'string') return error(fc)
  const wid = b.waffe ?? e.waffe
  const kind = b.kunst ? toArt(c.kampfkuenste.get(b.kunst)!) : undefined
  const a = combatUnit(c, gameState, e.id, wid)
  const d = combatUnit(c, gameState, z.id)
  const attacker = withoutCounter(z) ? { ...a, effects: [...(a.effects ?? []), NO_COUNTER] } : a
  const dist = combatDistance(c, gameState, e, z, wid)
  const r = resolveCombat(attacker, d, dist, rng, kind ? { art: kind } : {})
  // Barriere (E-124): das Ziel verliert keine HP; der Schaden trifft den äußeren Kreis (versiegelt: gar nichts)
  const barrier = z.barriere
    ? barrierHit(
        z,
        r.strikes.filter((s) => s.by === 'attacker').reduce((n, s) => n + s.damage, 0),
      )
    : null
  if (barrier) {
    r.defenderHp = z.hp
    r.strikes = r.strikes.map((s) => (s.by === 'attacker' ? { ...s, targetHpAfter: z.hp } : s))
  }
  const sequence = (u: UnitState, hp: number): CombatSequence => {
    const base: CombatSequence =
      hp > 0
        ? { id: u.id, hp, amBoden: null, gefallen: false }
        : u.seite === 'gegner'
          ? { id: u.id, hp: 0, amBoden: null, gefallen: true }
          : { id: u.id, hp: 0, amBoden: u.amBoden ?? downed(false), gefallen: false }
    const strikesList = r.strikes.filter((s) => (s.by === 'attacker') === (u.id === z.id))
    // Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust …): wirkt, wenn ein Schlag des Angreifers trifft
    const thrust = u.id === z.id && kind?.zurueckstossen && strikesList.some((s) => s.hit) ? kind.zurueckstossen : 0
    return hp > 0 ? { ...base, ...hitStatuses(c, gameState, u, u.id === e.id ? z : e, strikesList, thrust) } : base
  }
  const combat: Extract<GameEvent, { typ: 'kampf' }> = {
    typ: 'kampf',
    angreifer: e.id,
    verteidiger: z.id,
    distanz: dist,
    kunst: b.kunst ?? null,
    waffe: wid,
    schlaege: r.strikes,
    folgen: [sequence(e, r.attackerHp), sequence(z, r.defenderHp)],
    // Kampfkunst kostet Haltbarkeit; ein Zauber der Figur eine Nutzung (E-121)
    haltbarkeit: (kind?.hb ?? 0) + (c.waffen.get(wid)?.zauber && e.quelle.kind === 'figur' && (c.waffen.get(wid)?.hb ?? 0) > 0 ? 1 : 0),
  }
  // Fällt jemand, der eine Einheit trägt, landet die getragene auf dem nächsten freien Feld
  const fall = dropCarried(c, apply(gameState, combat), [e.id, z.id])
  const rest = r.attackerHp > 0 ? remainingAfterAction(c, e) : []
  // Kampfgespräch (E-133): beim ersten Kampf dieses Paares, vor dem Kampf
  const dialogue = combatDialogue(c, gameState, e, z)
  return ok(...(dialogue ? [dialogue] : []), combat, ...(barrier ? [barrier] : []), ...fall, ...rest, ...combatProgress(c, gameState, combat, rng))
}

/** Schaden gegen eine Barriere (E-124): äußerer Kreis verliert Punkte, ein leerer zerbricht (Überschuss verfällt). */
/**
 * Kampfgespräch für dieses Paar (E-133): eines mit genau diesem Helden vor dem allgemeinen; die Begegnung ersetzt
 * die Vorlage mit gleichem `mit`. Nur beim ersten Kampf des Paares in dieser Begegnung.
 */
export function combatDialogue(c: Content, gameState: GameState, a: UnitState, b: UnitState): Extract<GameEvent, { typ: 'gespraech/gezeigt' }> | null {
  const hero = [a, b].find((u) => u.seite === 'spieler' && u.quelle.kind === 'figur')
  const enemy = [a, b].find((u) => u.seite === 'gegner' && u.quelle.kind === 'gegner')
  if (!hero || !enemy || hero.quelle.kind !== 'figur' || enemy.quelle.kind !== 'gegner') return null
  const character = hero.quelle.id
  const key = `${enemy.id}|${character}`
  if (gameState.gespraecheGefuehrt?.includes(key)) return null
  const template = c.gegner.get(enemy.quelle.vorlage)?.gespraeche ?? []
  const own = enemy.gegnerNr !== undefined && gameState.begegnung ? (c.begegnungen.get(gameState.begegnung)?.gegner[enemy.gegnerNr]?.gespraeche ?? []) : []
  const find = (withValue: string | undefined) => own.find((g) => g.mit === withValue) ?? template.find((g) => g.mit === withValue)
  const g = find(character) ?? find(undefined)
  const lines = (g?.zeilen ?? []).filter((z) => z.text.trim()).map((z) => ({ sprecher: z.sprecher, text: z.text.trim() }))
  if (!lines.length) return null
  return { typ: 'gespraech/gezeigt', gegner: enemy.id, held: hero.id, schluessel: key, zeilen: lines }
}

function barrierHit(z: UnitState, damage: number): Extract<GameEvent, { typ: 'barriere/getroffen' }> {
  const b = z.barriere!
  if (b.versiegelt || b.kreise <= 0)
    return { typ: 'barriere/getroffen', id: z.id, schaden: 0, kreise: b.kreise, punkte: b.punkte, gebrochen: 0, versiegelt: b.versiegelt }
  const rest = b.punkte - damage
  return rest > 0
    ? { typ: 'barriere/getroffen', id: z.id, schaden: damage, kreise: b.kreise, punkte: rest, gebrochen: 0, versiegelt: false }
    : { typ: 'barriere/getroffen', id: z.id, schaden: damage, kreise: b.kreise - 1, punkte: b.max, gebrochen: 1, versiegelt: false }
}

/**
 * Was die Treffer eines Schlagabtauschs bei einem Ziel auslösen (E-95): Erstarrung, Zustände bis zum Ende seiner
 * nächsten Phase, Zurückstoßen (1 Feld vom Schlagenden weg, wenn frei und betretbar; Abgrund → Sturz, 04 §10).
 */
export function hitStatuses(c: Content, gameState: GameState, target: UnitState, from: UnitState, strikesList: Strike[], artPush = 0): Partial<CombatSequence> {
  const out: Partial<CombatSequence> = {}
  let torpor = target.erstarrung
  let statuses = target.zustaende
  // Kampfkunst-Stoß; „Unverrückbar“ hält stand (die Zustands-Stöße prüft schon der Regelkern)
  let pushed = artPush > 0 && !(combatUnit(c, gameState, target.id).effects ?? []).some((fx) => fx.typ === 'regel' && fx.regel === 'unverrueckbar')
  for (const s of strikesList) {
    for (const z of s.status ?? []) {
      if (z.zustand === 'erstarrung') torpor = Math.min(4, torpor + z.stufen)
      else if (z.zustand === 'zurueckstossen') pushed = true
      else statuses = withStatus(statuses, { art: z.zustand as StatusKind, bis: nextPhaseEnd(gameState, target.seite), quelle: from.name })
    }
  }
  if (torpor !== target.erstarrung) out.erstarrung = torpor
  if (statuses !== target.zustaende) out.zustaende = statuses
  if (pushed && gameState.karte) {
    const dx = Math.sign(target.x - from.x)
    const dy = Math.sign(target.y - from.y)
    const [sx, sy] = Math.abs(target.x - from.x) >= Math.abs(target.y - from.y) ? [dx, 0] : [0, dy]
    const x = target.x + sx
    const y = target.y + sy
    const grid = movementGrid(c, gameState.karte)
    const occupied =
      Object.values(gameState.einheiten).some((u) => u.aktiv && u.id !== target.id && u.x === x && u.y === y) || closedDoors(c, gameState).has(`${x},${y}`)
    const onField = x >= 0 && y >= 0 && x < grid.width && y < grid.height
    if (onField && !occupied) {
      const kind = combatUnit(c, gameState, target.id).movement
      if (grid.costAt(x, y, kind) !== null) Object.assign(out, { x, y })
      else if (terrainAt(c, c.karten.get(gameState.karte)!, x, y)?.id === 'abgrund') {
        // Sturz in den Abgrund: Spielerseite geht zu Boden, Gegner fallen
        Object.assign(out, { x, y, hp: 0, ...(target.seite === 'gegner' ? { gefallen: true } : { amBoden: target.amBoden ?? downed(false) }) })
      }
    }
  }
  return out
}

/**
 * Phasenwechsel: Spielerphase → Gegnerphase → (Runde + 1) Spielerphase.
 * Zu Beginn der neuen Phase läuft der Rettungs-Countdown der Einheiten dieser Seite (01 §5.1).
 */
export function changePhase(c: Content, gameState: GameState, rng: Rng): GameEvent[] {
  // Vorbestimmter Schlag (E-98): Wer markiert ist und sich in dieser Phase höchstens 1 Feld bewegt hat, nimmt 30 % seiner max HP
  const hit = Object.values(gameState.einheiten)
    .filter((e) => e.aktiv && e.seite === gameState.phase && !e.amBoden && hasStatus(e, 'markiert') && e.bewegt <= 1)
    .map((e) => {
      const hp = Math.max(0, e.hp - Math.max(1, Math.floor((e.maxHp * 30) / 100)))
      return {
        id: e.id,
        hp,
        erstarrung: e.erstarrung,
        grund: `Vorbestimmter Schlag (${e.zustaende!.find((z) => z.art === 'markiert')!.quelle ?? 'markiert'})`,
        ...(hp === 0 ? (e.seite === 'gegner' ? { gefallen: true } : { amBoden: downed(false) }) : {}),
      }
    })
  const before: GameEvent[] = hit.length ? [{ typ: 'phase/effekte', aenderungen: hit }] : []
  const after = before.length ? apply(gameState, before[0]!) : gameState
  const change = changePhaseWithoutMarker(c, after)
  // Danach: Wolken, Phasen-Wirkungen mit Zustand, Beschwörungen (E-98)
  const afterwards = change.reduce((s, ev) => apply(s, ev), after)
  return [...before, ...change, ...phaseStart(c, afterwards, afterwards.phase, rng)]
}

function changePhaseWithoutMarker(c: Content, gameState: GameState): GameEvent[] {
  const phase: Side = gameState.phase === 'spieler' ? 'gegner' : 'spieler'
  const round = phase === 'spieler' ? gameState.runde + 1 : gameState.runde
  const isDowned: Extract<GameEvent, { typ: 'phase/gewechselt' }>['amBoden'] = []
  for (const e of Object.values(gameState.einheiten)) {
    if (e.seite !== phase || !e.aktiv || !e.amBoden) continue
    let statusEntry: DownedState | null = e.amBoden
    let torpor = e.erstarrung
    let active = true
    let status: UnitState['status'] = e.status
    if (statusEntry.kind === 'countdown') {
      if (statusEntry.remaining <= 0) continue // liegt schon (One-Shot, Erstarrung 4)
      const t = tickCountdown(statusEntry)
      statusEntry = t.state
      if (t.outcome === 'retreat') {
        if (gameState.regeln.keinRueckzug) {
          torpor = 4 // One-Shot: kein Rückzug, die Stille nimmt den Erben (04 §11)
        } else {
          active = false
          status = 'zurueckgezogen'
        }
      }
    } else {
      // Todesproben (Todespunkt) würfelt im Meilenstein 1 die SL von Hand (Probe-Befehl) und setzt das Ergebnis.
      continue
    }
    isDowned.push({ id: e.id, zustand: statusEntry, erstarrung: torpor, aktiv: active, status })
  }
  const out: GameEvent[] = [{ typ: 'phase/gewechselt', phase, runde: round, amBoden: isDowned }]
  const afterChange = apply(gameState, out[0]!)
  const effects = phaseEffects(c, afterChange, phase)
  if (effects.length) out.push({ typ: 'phase/effekte', aenderungen: effects })
  if (phase === 'gegner') {
    const isNew = effects.length ? apply(afterChange, out[1]!) : afterChange
    const arrival = reinforcementArrival(c, isNew, round)
    if (arrival.length) out.push({ typ: 'verstaerkung/eingetroffen', einheiten: arrival })
  }
  return out
}

/**
 * Phasen-Effekte zu Beginn der Phase einer Seite (E-83): Heilen in % (ohne Radius: sich selbst; mit Radius:
 * Verbündete darin) und Erstarrung −1 für Verbündete im Radius. Einheiten am Boden wirken nicht und werden nicht geheilt.
 */
export function phaseEffects(c: Content, gameState: GameState, side: Side): Array<{ id: string; hp: number; erstarrung: number; grund: string }> {
  const hp = new Map<string, number>()
  const first = new Map<string, number>()
  const reason = new Map<string, string[]>()
  const remember = (id: string, g: string) => reason.set(id, [...(reason.get(id) ?? []), g])
  const units = Object.values(gameState.einheiten).filter((e) => e.aktiv && e.seite === side && !e.amBoden)
  for (const q of units) {
    const u = combatUnit(c, gameState, q.id)
    const source = (fx: { typ: string }) => [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name
    for (const fx of u.effects ?? []) {
      if (fx.typ !== 'phase') continue
      const targets = fx.radius ? units.filter((z) => z.id !== q.id && manhattan(z, q) <= fx.radius!) : [q]
      const name = source(fx) ?? 'Phasen-Effekt'
      for (const z of targets) {
        if (fx.heilenProzent) {
          const old = hp.get(z.id) ?? z.hp
          const isNew = Math.min(z.maxHp, old + Math.max(1, Math.floor((z.maxHp * fx.heilenProzent) / 100)))
          if (isNew > old) {
            hp.set(z.id, isNew)
            remember(z.id, `${name} (${q.name})`)
          }
        }
        if (fx.erstarrungMinus) {
          const old = first.get(z.id) ?? z.erstarrung
          if (old > 0) {
            first.set(z.id, Math.max(0, old - fx.erstarrungMinus))
            remember(z.id, `${name} (${q.name})`)
          }
        }
      }
    }
  }
  return [...reason.keys()].map((id) => ({
    id,
    hp: hp.get(id) ?? gameState.einheiten[id]!.hp,
    erstarrung: first.get(id) ?? gameState.einheiten[id]!.erstarrung,
    grund: [...new Set(reason.get(id))].join(', '),
  }))
}

/**
 * Verstärkung ohne Bedingung erscheint zu Beginn der Gegnerphase ihrer Runde (E-80) – auf ihrem Feld,
 * sonst auf dem nächsten freien, für sie betretbaren Feld.
 */
export function reinforcementArrival(c: Content, gameState: GameState, round: number): Array<{ id: string; x: number; y: number }> {
  if (!gameState.karte) return []
  const grid = movementGrid(c, gameState.karte)
  const occupied = new Set(
    Object.values(gameState.einheiten)
      .filter((e) => e.aktiv)
      .map((e) => `${e.x},${e.y}`),
  )
  const out: Array<{ id: string; x: number; y: number }> = []
  for (const e of Object.values(gameState.einheiten)) {
    if (e.aktiv || e.status !== 'wartet_auf_einsatz' || !e.einsatz || e.einsatz.bedingung || e.einsatz.runde > round) continue
    const kind = combatUnit(c, gameState, e.id).movement
    const free = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < grid.width && y < grid.height && !occupied.has(`${x},${y}`) && grid.costAt(x, y, kind) !== null
    let target: [number, number] | null = free(e.x, e.y) ? [e.x, e.y] : null
    for (let r = 1; !target && r <= 6; r++) {
      for (let dx = -r; dx <= r && !target; dx++) {
        const dy = r - Math.abs(dx)
        for (const [x, y] of [
          [e.x + dx, e.y + dy],
          [e.x + dx, e.y - dy],
        ] as const)
          if (!target && free(x, y)) target = [x, y]
      }
    }
    if (!target) continue // kein Platz: bleibt bei der SL
    occupied.add(`${target[0]},${target[1]}`)
    out.push({ id: e.id, x: target[0], y: target[1] })
  }
  return out
}

/** Name der Fähigkeit, zu der ein Effekt gehört (für das Protokoll). */
const abilityName = (c: Content, fx: SkillEffect): string =>
  [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Fähigkeit'
