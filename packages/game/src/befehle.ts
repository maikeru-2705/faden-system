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

export type Actor = { role: 'gm'; name: string } | { role: 'player'; id: string; name: string }

export type Command =
  /** beginnt: 'gegner' = Hinterhalt (E-132), die Gegnerphase kommt zuerst. */
  | { type: 'start_encounter'; encounter: string; startZone?: string; participants?: string[]; deployment?: boolean; starts?: 'player' | 'enemy' }
  | { type: 'deploy'; id: string; x: number; y: number }
  | { type: 'begin_combat' }
  /** Zielansage schließen (E-125): SL oder ein Spieler; startet die Musik der Begegnung. */
  | { type: 'close_target_announcement' }
  /** Barriere (E-124): Siegel lösen (die Wende) bzw. einen Kreis brechen (ein gesprochener Satz). */
  | { type: 'open_barrier'; id: string }
  | { type: 'break_circle'; id: string; reason?: string }
  /** Gambit ankündigen, angekündigtes ausführen oder verwerfen (E-124). */
  | { type: 'announce'; id: string; ability: string; option: string }
  | { type: 'execute_announced'; announcement: string }
  | { type: 'discard_announcement'; announcement: string }
  | { type: 'image_crop'; key: string; crop: Crop | null }
  | { type: 'request_check'; character: string; value: string; difficulty: Difficulty; skill?: string; bonus?: number; note?: string }
  | { type: 'cancel_check'; id: string }
  /** Abschließen bzw. abbrechen: steht ein Ausgang fest, schließt das die Begegnung damit ab; sonst Abbruch ohne Sieg/Niederlage (E-138). */
  | { type: 'end_encounter' }
  /** SL: Sieg oder Niederlage ausrufen; null = zurücknehmen und weiterkämpfen (E-138). */
  | { type: 'encounter_outcome'; kind: 'victory' | 'defeat' | null; reason?: string }
  | { type: 'make_camp' }
  | { type: 'show_scene'; scene: string; on?: string[] }
  | { type: 'end_scene' }
  | { type: 'assign'; character: string; player: string | null; playerName?: string }
  | { type: 'move'; id: string; x: number; y: number }
  /** Zug zurücknehmen, solange noch nicht gehandelt wurde (E-109). */
  | { type: 'undo_turn'; id: string }
  | { type: 'switch_weapon'; id: string; weapon: string }
  | { type: 'attack'; id: string; target: string; weapon?: string; art?: string }
  | { type: 'heal'; id: string; target: string; staff: string }
  | { type: 'rouse'; id: string; target: string }
  | { type: 'wait'; id: string }
  | { type: 'end_phase' }
  | { type: 'gm_unit'; id: string; patch: Extract<GameEvent, { type: 'gm/unit' }>['patch'] }
  | {
      type: 'check'
      who: string
      value: string
      number: number
      difficulty: Difficulty
      skill?: number
      helper?: number
      bonus?: number
      note?: string
      request?: string
    }
  | { type: 'chat'; text: string; gmOnly?: boolean; on?: string[]; toNames?: string[] }
  | { type: 'enemy_turn'; id?: string }
  | CharacterCommand
  | ActionCommand
  | ExplorationCommand

export type Result = { ok: true; events: GameEvent[] } | { ok: false; error: string }

const ok = (...events: GameEvent[]): Result => ({ ok: true, events: events })
const error = (f: string): Result => ({ ok: false, error: f })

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
  const pcs = Object.values(gameState.characters)
    .filter((f) => f.status === 'released' && (f.chapter?.wounds ?? 0) < WOUND_LIMIT)
    .map((f) => f.id)
  if (pcs.length) return pcs
  return [...c.characters.values()].filter((f) => !gameState.characters[f.id] && !f.companion).map((f) => f.id)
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
  source: UnitState['source'],
): UnitState {
  return {
    id,
    name,
    abbreviation: abbreviation,
    source: source,
    side: side,
    active: true,
    x,
    y,
    hp,
    maxHp: hp,
    weapon: weapon,
    durability: {},
    torpor: 0,
    downed: null,
    stoodUpUsed: false,
    hasMoved: false,
    hasActed: false,
    moved: 0,
    actions: [],
    playerId: null,
    status: 'ready',
  }
}

/** Heldeneinheiten auf die Felder (Begegnung oder Erkundung, E-132); Kapitel (E-100) und Wunden zählen. */
export function heroUnits(c: Content, gameState: GameState, ids: string[], tiles: Array<[number, number]>): UnitState[] | string {
  if (ids.length === 0) return 'Niemand kämpft mit: erst eine Figur freigeben oder Teilnehmer wählen.'
  if (ids.length > tiles.length) return `Die Startzone hat nur ${tiles.length} Felder für ${ids.length} Figuren.`
  const characters = ids.map((id) => c.characters.get(id))
  if (characters.some((f) => !f)) return 'Unbekannte Figur unter den Teilnehmern.'
  const wounded = ids.find((id) => (gameState.characters[id]?.chapter?.wounds ?? 0) >= WOUND_LIMIT)
  if (wounded) return `${c.characters.get(wounded)!.name} hat ${WOUND_LIMIT} Wunden und kann bis zum Lager nicht kämpfen.`
  return (characters as NonNullable<(typeof characters)[number]>[]).map((f, i) => {
    const tile = tiles[i]!
    const u = characterUnit(c, f.id)
    const firstWeapon = defaultWeapon(c, f) ?? f.inventory[0]!
    const e = baseUnit(`figur:${f.id}`, f.name.split(' ')[0]!, f.name[0]!, 'player', tile[0], tile[1], u.stats.hp, firstWeapon, { kind: 'character', id: f.id })
    // Waffen im Inventar und gelernte Zauber (Nutzungen je Begegnung, E-121)
    for (const wid of characterWeapons(c, f)) e.durability[wid] = c.weapons.get(wid)?.uses ?? 0
    // Inventar und Ladungen leben während der Begegnung an der Einheit (Tauschen, Verbrauch)
    e.inventory = [...f.inventory]
    const pc = gameState.characters[f.id]
    // Kapitel (E-100): HP und Haltbarkeit seit dem letzten Lager (Erstarrung endet mit dem Kampf, E-128); Wunden senken max HP
    if (pc?.chapter) {
      e.maxHp = maxHpWithWoundsOf(e.maxHp, pc.chapter.wounds)
      e.hp = Math.max(1, Math.min(e.maxHp, pc.chapter.hp))
      e.torpor = pc.chapter.torpor
      for (const [wid, rest] of Object.entries(pc.chapter.durability)) if (wid in e.durability && !c.weapons.get(wid)?.spell) e.durability[wid] = rest
    }
    e.charges = {}
    for (const id of f.inventory) {
      const g = c.items.get(id)
      if (g) e.charges[id] = pc?.charges?.[id] ?? g.charges
    }
    e.carries = null
    e.carriedBy = null
    e.playerId = gameState.assignment[f.id] ?? null
    return e
  })
}

/** Gegnereinheit aus einer Vorlage (Begegnung, Marke auf der Erkundungskarte). */
export function enemyUnitOf(c: Content, id: string, template: string, level: number, x: number, y: number, name: string): UnitState {
  const g = c.enemies.get(template)!
  const step = [...g.line].reverse().find((l) => l.fromLevel <= level) ?? g.line[0]!
  const hp = enemyUnit(c, template, level).stats.hp
  const e = baseUnit(id, name, abbreviationOf(template), 'enemy', x, y, hp, step.weapon, { kind: 'enemy', template: template, level: level })
  for (const wid of new Set(g.line.map((l) => l.weapon))) e.durability[wid] = c.weapons.get(wid)?.uses ?? 0
  if (g.barrier) e.barrier = { circles: g.barrier.circles, points: g.barrier.points, max: g.barrier.points, sealed: g.barrier.sealed }
  if (g.everywhere) e.everywhere = true
  return e
}

/** Nächste freie Gegner-ID und Namensnummern, wenn schon Einheiten auf der Karte stehen (E-132). */
function enemyCounter(gameState: GameState) {
  let idx = 1
  const counter: Record<string, number> = {}
  for (const e of Object.values(gameState.units)) {
    const m = /^g(\d+)$/.exec(e.id)
    if (m) idx = Math.max(idx, Number(m[1]) + 1)
    if (e.source.kind === 'enemy') counter[e.source.template] = (counter[e.source.template] ?? 0) + 1
  }
  return { idx, counter: counter }
}

/** Die Gegner einer Begegnung (samt Verstärkung). Mit stand: IDs und Nummern nach den schon vorhandenen (E-132). */
export function encounterEnemies(c: Content, encounterId: string, gameState?: GameState): UnitState[] {
  const b = c.encounters.get(encounterId)!
  const map = c.maps.get(b.map)!
  const z = gameState ? enemyCounter(gameState) : { idx: 1, counter: {} as Record<string, number> }
  let idx = z.idx
  const isNew = (template: string, level: number, x: number, y: number, name?: string) => {
    z.counter[template] = (z.counter[template] ?? 0) + 1
    return enemyUnitOf(c, `g${idx++}`, template, level, x, y, name ?? `${c.enemies.get(template)!.name} ${z.counter[template]}`)
  }
  const units: UnitState[] = []
  for (const [nr, g] of b.enemies.entries()) {
    const e = isNew(g.template, g.level, g.tile[0], g.tile[1], g.name)
    if (g.dialogues?.length) e.enemyNo = nr
    e.behavior = g.behavior
    e.start = [g.tile[0], g.tile[1]]
    const turns = c.enemies.get(g.template)?.actionsPerPhase ?? 1
    if (turns > 1) {
      e.turnsPerPhase = turns
      e.turnsLeft = turns - 1
    }
    units.push(e)
  }
  for (const v of b.reinforcement) {
    for (let n = 0; n < v.count; n++) {
      const tile = v.tiles[n] ?? v.tiles[0] ?? map.zones.find((zz) => zz.id === v.zone)?.tiles[n] ?? [0, 0]
      const e = isNew(v.template, v.level, tile[0], tile[1])
      e.active = false
      e.status = 'awaiting_deployment'
      e.start = [tile[0], tile[1]]
      e.use = { round: v.round, ...(v.condition ? { condition: v.condition } : {}) }
      units.push(e)
    }
  }
  return units
}

/** Neue Marke aus einer Gegnervorlage (E-132), mit fortlaufender ID und Nummer. */
export function newMarker(c: Content, gameState: GameState, template: string, level: number, x: number, y: number, name?: string): UnitState {
  const z = enemyCounter(gameState)
  return enemyUnitOf(c, `g${z.idx}`, template, level, x, y, name ?? `${c.enemies.get(template)!.name} ${(z.counter[template] ?? 0) + 1}`)
}

export function encounterUnits(c: Content, gameState: GameState, encounterId: string, startZone?: string, participants?: string[]): UnitState[] | string {
  const b = c.encounters.get(encounterId)
  if (!b) return `Begegnung ${encounterId} gibt es nicht.`
  const map = c.maps.get(b.map)!
  const zoneId = startZone ?? b.startZones[0]!
  const zone = map.zones.find((z) => z.id === zoneId)
  if (!zone || !b.startZones.includes(zoneId)) return `Startzone ${zoneId} passt nicht zu dieser Begegnung.`
  // Teilnehmer in die Startzone
  const heroes = heroUnits(c, gameState, participants ?? defaultParticipants(c, gameState), zone.tiles)
  if (typeof heroes === 'string') return heroes
  return [...heroes, ...encounterEnemies(c, encounterId)]
}

// ── Prüfungen ────────────────────────────────────────────────────────────────
function mayControl(gameState: GameState, actor: Actor, e: UnitState): string | null {
  if (actor.role === 'gm') return null
  if (e.side !== 'player' || e.playerId !== actor.id) return `${e.name} wird nicht von dir gesteuert.`
  if (gameState.phase !== 'player') return 'Es ist Gegnerphase.'
  return null
}

function checkCanAct(gameState: GameState, actor: Actor, id: string): UnitState | string {
  const e = gameState.units[id]
  if (!e) return 'Diese Einheit gibt es nicht.'
  if (gameState.deployment) return 'Erst aufstellen – die SL beginnt den Kampf.'
  const d = mayControl(gameState, actor, e)
  if (d) return d
  if (!canAct(e)) return `${e.name} kann nicht handeln.`
  if (e.hasActed) return `${e.name} hat in dieser Phase schon gehandelt.`
  return e
}

// ── Befehl ausführen ─────────────────────────────────────────────────────────
/** Was geht, wenn der Ausgang feststeht (E-138): nur noch abschließen, zurücknehmen und was nichts auf der Karte ändert. */
const AFTER_OUTCOME = new Set<Command['type']>([
  'end_encounter',
  'encounter_outcome',
  'image_crop',
  'show_scene',
  'end_scene',
  'assign',
  'chat',
  'request_check',
  'cancel_check',
  'check',
])

export function executeCommand(contentData: Content, gameState: GameState, actor: Actor, b: Command, rng: Rng): Result {
  if (gameState.outcome && !AFTER_OUTCOME.has(b.type))
    return error(
      gameState.outcome.kind === 'victory'
        ? 'Die Begegnung ist gewonnen – die Spielleitung schließt sie ab.'
        : 'Die Begegnung ist verloren – die Spielleitung schließt sie ab.',
    )
  const r = commandRaw(contentData, gameState, actor, b, rng)
  if (!r.ok || b.type === 'encounter_outcome') return r
  // Sieg oder Niederlage von selbst erkennen (E-138)
  let isNew = gameState
  for (const ev of r.events) isNew = apply(isNew, ev)
  const a = checkOutcome(withCharacters(contentData, isNew.characters, isNew.heirSlots), isNew)
  return a ? ok(...r.events, { type: 'encounter/outcome', outcome: a }) : r
}

function commandRaw(contentData: Content, gameState: GameState, actor: Actor, b: Command, rng: Rng): Result {
  // Freigegebene Spielerfiguren gehören ab hier zu den Spieldaten (E-70)
  const c = withCharacters(contentData, gameState.characters, gameState.heirSlots)
  const gmOnly = () => (actor.role === 'gm' ? null : error('Das darf nur die Spielleitung.'))
  // Erkundung ohne Kampf (E-132): keine Züge, keine Angriffe – nur freie Handlungen
  if (
    exploredFree(gameState) &&
    'id' in b &&
    !ALLOWED_IN_EXPLORATION.has(b.type) &&
    !EXPLORATION_COMMANDS.has(b.type) &&
    !['gm_unit', 'cancel_check', 'image_crop'].includes(b.type)
  )
    return error('Das geht nur im Kampf.')
  if (exploredFree(gameState) && ['end_phase', 'enemy_turn', 'begin_combat', 'deploy'].includes(b.type)) return error('Das geht nur im Kampf.')
  if (EXPLORATION_COMMANDS.has(b.type))
    return explorationCommand(c, gameState, actor, b as ExplorationCommand, rng, {
      defaultParticipants: defaultParticipants,
      heroUnits: heroUnits,
      encounterEnemies: encounterEnemies,
      newMarker: newMarker,
    })
  switch (b.type) {
    case 'start_encounter': {
      const no = gmOnly()
      if (no) return no
      if (gameState.exploration) return error('Während der Erkundung beginnt der Kampf auf der Karte („Kampf hier beginnen“).')
      const units = encounterUnits(c, gameState, b.encounter, b.startZone, b.participants)
      if (typeof units === 'string') return error(units)
      const enc = c.encounters.get(b.encounter)!
      // Aufstellung (E-104): Startfelder der gewählten Zone; die Spieler stellen um, die SL beginnt den Kampf
      const zone = c.maps.get(enc.map)!.zones.find((z) => z.id === (b.startZone ?? enc.startZones[0]))
      const deployment = b.deployment && zone ? zone.tiles.map(([x, y]) => `${x},${y}`) : undefined
      const start: GameEvent = {
        type: 'encounter/started',
        encounter: b.encounter,
        map: enc.map,
        units: units,
        noRetreat: b.encounter.startsWith('oneshot'),
        ...(deployment ? { deployment: deployment } : {}),
        ...(b.starts === 'enemy' ? { starts: 'enemy' as const } : {}),
      }
      // Ohne Aufstellung beginnt der Kampf sofort: Auren mit Chance für die erste Phase (E-123)
      const auras = deployment ? null : auraRolls(c, apply(gameState, start), b.starts ?? 'player', rng)
      return ok(start, ...(auras ? [auras] : []))
    }
    case 'deploy': {
      if (!gameState.deployment) return error('Der Kampf läuft schon – aufstellen geht nur davor.')
      const e = gameState.units[b.id]
      if (!e || !e.active || e.side !== 'player') return error('Nur eigene Einheiten lassen sich aufstellen.')
      if (actor.role !== 'gm' && e.playerId !== actor.id) return error(`${e.name} wird nicht von dir gesteuert.`)
      if (!gameState.deployment.includes(`${b.x},${b.y}`)) return error('Nur auf die Startfelder.')
      const here = Object.values(gameState.units).find((u) => u.active && u.id !== e.id && u.x === b.x && u.y === b.y)
      if (here && here.side !== 'player') return error('Dort steht ein Gegner.')
      return ok({ type: 'unit/deployed', id: e.id, x: b.x, y: b.y, ...(here ? { swap: { id: here.id, x: e.x, y: e.y } } : {}) })
    }
    case 'image_crop': {
      // SL: jedes Bild; Spieler: nur Porträt/Nahaufnahme der eigenen Figur (wie beim Hochladen, E-94)
      const m = /^(?:krit_|gespraech_)?(figur|gegner)_([a-z0-9_]{1,60})$/.exec(b.key)
      if (!m) return error('Ausschnitte gibt es nur für Figuren- und Gegnerbilder.')
      if (actor.role !== 'gm' && (m[1] !== 'character' || gameState.characters[m[2]!]?.owner !== actor.id)) return error('Nur das Bild deiner eigenen Figur.')
      const a = b.crop
      if (a) {
        const valid =
          [a.x, a.y, a.w, a.h].every((v) => typeof v === 'number' && v >= 0 && v <= 1) && a.w > 0.02 && a.h > 0.02 && a.x + a.w <= 1.0001 && a.y + a.h <= 1.0001
        if (!valid || (a.form !== 'circle' && a.form !== 'square')) return error('Ungültiger Ausschnitt.')
      }
      return ok({ type: 'image/crop', key: b.key, crop: a ? { x: a.x, y: a.y, w: a.w, h: a.h, form: a.form } : null })
    }
    case 'open_barrier': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.units[b.id]
      if (!e?.barrier) return error('Diese Einheit hat keine Barriere.')
      if (!e.barrier.sealed) return error('Die Barriere ist schon offen.')
      return ok({ type: 'barrier/opened', id: e.id })
    }
    case 'break_circle': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.units[b.id]
      if (!e?.barrier) return error('Diese Einheit hat keine Barriere.')
      if (e.barrier.circles <= 0) return error('Alle Kreise sind schon gebrochen.')
      return ok({
        type: 'barrier/hit',
        id: e.id,
        damage: 0,
        circles: e.barrier.circles - 1,
        points: e.barrier.max,
        broken: 1,
        sealed: e.barrier.sealed,
        ...(b.reason ? { reason: b.reason } : {}),
      })
    }
    case 'announce': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.units[b.id]
      if (!e || !e.active) return error('Einheit nicht auf der Karte.')
      const o = gambitAnnounceable(c, gameState, e, b.ability).find((x) => x.id === b.option)
      if (!o) return error('Diese Richtung bzw. dieses Ziel ist nicht möglich.')
      return ok({
        type: 'gambit/announced',
        announcement: { id: `a${gameState.seq}`, from: e.id, ability: b.ability, option: b.option, tiles: o.tiles ?? [], round: gameState.round },
      })
    }
    case 'execute_announced': {
      const no = gmOnly()
      if (no) return no
      const a = gameState.announcements?.find((x) => x.id === b.announcement)
      if (!a) return error('Diese Ankündigung gibt es nicht mehr.')
      const e = checkCanAct(gameState, actor, a.from)
      if (typeof e === 'string') return error(e)
      const w = resolveAnnounced(c, gameState, e, a.ability, a.option, rng)
      if (typeof w === 'string') return error(w)
      return ok({ type: 'gambit/announcement_cleared', id: a.id }, w)
    }
    case 'discard_announcement': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.announcements?.some((x) => x.id === b.announcement)) return error('Diese Ankündigung gibt es nicht mehr.')
      return ok({ type: 'gambit/announcement_cleared', id: b.announcement })
    }
    case 'close_target_announcement':
      if (!gameState.encounter || !gameState.targetAnnouncement) return error('Gerade gibt es keine Zielansage.')
      return ok({ type: 'target/announcement_cleared' })
    case 'begin_combat': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.deployment) return error('Der Kampf läuft schon.')
      const auras = auraRolls(c, gameState, gameState.phase, rng)
      return ok({ type: 'combat/started' }, ...(auras ? [auras] : []))
    }
    case 'request_check': {
      const no = gmOnly()
      if (no) return no
      const f = c.characters.get(b.character)
      if (!f) return error('Diese Figur gibt es nicht.')
      const player = gameState.assignment[b.character] ?? gameState.characters[b.character]?.owner ?? null
      return ok({
        type: 'check/requested',
        request: {
          id: `pa${gameState.seq}`,
          character: b.character,
          player: player,
          value: b.value,
          difficulty: b.difficulty,
          ...(b.skill ? { skill: b.skill } : {}),
          ...(b.bonus ? { bonus: b.bonus } : {}),
          ...(b.note ? { note: b.note } : {}),
        },
      })
    }
    case 'cancel_check': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.checkRequests?.some((a) => a.id === b.id)) return error('Diese Anfrage gibt es nicht mehr.')
      return ok({ type: 'check/cancelled', id: b.id })
    }
    case 'show_scene': {
      const no = gmOnly()
      if (no) return no
      if (!c.scenes.has(b.scene)) return error('Diese Szene gibt es nicht.')
      const an = b.on && b.on.length ? [...new Set(b.on)] : null
      return ok({ type: 'scene/shown', scene: b.scene, on: an })
    }
    case 'end_scene': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.scene) return error('Es wird gerade keine Szene gezeigt.')
      return ok({ type: 'scene/ended' })
    }
    case 'make_camp': {
      const no = gmOnly()
      if (no) return no
      if (gameState.encounter) return error('Erst die Begegnung beenden, dann das Lager aufschlagen.')
      const hp = campHp(c, gameState)
      return ok({ type: 'camp/made', ...(hp ? { hp } : {}) })
    }
    case 'end_encounter':
      return gmOnly() ?? ok(...idleProgress(c, gameState, rng), { type: 'encounter/ended', ...(gameState.outcome ? { outcome: gameState.outcome.kind } : {}) })
    case 'encounter_outcome': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.encounter) return error('Es läuft keine Begegnung.')
      if (b.kind === null) return gameState.outcome ? ok({ type: 'encounter/outcome', outcome: null }) : error('Es steht noch kein Ausgang fest.')
      const reason = b.reason?.trim().slice(0, 200)
      return ok({ type: 'encounter/outcome', outcome: { kind: b.kind, ...(reason ? { reason: reason } : {}) } })
    }
    case 'assign': {
      const no = gmOnly()
      if (no) return no
      if (!c.characters.has(b.character)) return error(`Figur ${b.character} gibt es nicht.`)
      return ok({ type: 'assignment/set', character: b.character, player: b.player, ...(b.playerName ? { playerName: b.playerName } : {}) })
    }
    case 'move': {
      const canto = gameState.units[b.id]
      const e = canto?.hasActed && (canto.rest ?? 0) > 0 && canAct(canto) ? canto : checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      if (e === canto && e.hasActed) {
        const d = mayControl(gameState, actor, e)
        if (d) return error(d)
      } else if (e.hasMoved) return error(`${e.name} hat sich schon bewegt.`)
      const cost = moveRange(c, gameState, e.id).get(`${b.x},${b.y}`)
      if (cost === undefined) return error('Dieses Feld ist nicht erreichbar.')
      const cloud = cloudAt(gameState, b.x, b.y)
      const enters = cloud && cloudAt(gameState, e.x, e.y)?.id !== cloud.id
      // Wer eine Wolke betritt, hat gewürfelt: dieser Zug lässt sich nicht zurücknehmen
      const moved: GameEvent = { type: 'unit/moved', id: e.id, x: b.x, y: b.y, cost: cost, ...(enters ? { final: true } : {}) }
      return ok(moved, ...(enters ? cloudRoll(c, apply(gameState, moved), cloud, { ...e, x: b.x, y: b.y }, rng, 'betreten') : []))
    }
    case 'undo_turn': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      if (!e.hasMoved) return error(`${e.name} hat sich noch nicht bewegt.`)
      if (!e.before) return error(`Der Zug von ${e.name} lässt sich nicht mehr zurücknehmen.`)
      const [x, y] = e.before
      if (Object.values(gameState.units).some((u) => u.active && u.id !== e.id && u.x === x && u.y === y)) return error('Das alte Feld ist inzwischen besetzt.')
      return ok({ type: 'unit/withdrawn', id: e.id, x, y })
    }
    case 'switch_weapon': {
      const e = gameState.units[b.id]
      if (!e) return error('Diese Einheit gibt es nicht.')
      const d = mayControl(gameState, actor, e)
      if (d) return error(d)
      if (!weaponsOf(c, e).includes(b.weapon)) return error('Diese Waffe hat die Einheit nicht.')
      return ok({ type: 'unit/weapon', id: e.id, weapon: b.weapon })
    }
    case 'attack':
      return attack(c, gameState, actor, b, rng)
    case 'heal': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      const target = gameState.units[b.target]
      if (!target || target.side !== e.side || !target.active) return error('Nur verbündete Einheiten auf der Karte können geheilt werden.')
      const staff = c.weapons.get(b.staff)
      if (!staff || staff.kind !== 'staff' || !weaponsOf(c, e).includes(staff.id))
        return error(staff?.spell ? `${staff.name} ist für diese Begegnung aufgebraucht.` : 'Dafür braucht es einen Stab oder Heilzauber.')
      const [min, max] = range(c, gameState, e.id, staff.id)
      const d = manhattan(e, target)
      if (d < min || d > max) return error(`${target.name} ist außer Reichweite von ${staff.name} (${min}–${max}).`)
      if (target.downed && target.torpor >= 4) return error(`${target.name} ist ganz erstarrt. Erst Wachrütteln oder Benennen, dann heilen.`)
      if (target.downed && target.stoodUpUsed) return error(`${target.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
      if (!target.downed && target.hp >= target.maxHp) return error(`${target.name} hat volle HP.`)
      const healer = combatUnit(c, gameState, e.id, staff.id)
      // Heil-Fähigkeiten mit Chance (E-123): Bonus bzw. kostenloser Heilzauber
      const triggered: string[] = []
      let extra = 0
      let free = false
      for (const fx of healer.effects ?? []) {
        if (fx.type !== 'healing' || !fx.chance) continue
        if (fx.free && !staff.spell) continue
        const chance = chanceOf(fx.chance, healer.stats)
        const roll = rollD100(rng)
        if (roll > chance) continue
        extra += fx.plus
        if (fx.free) free = true
        triggered.push(`${abilityName(c, fx)} (${roll} gegen ${chance} %)`)
      }
      const amount = healAmount(healer, toWeapon(staff)) + healingBonus(healer.effects ?? []) + extra
      const hpAfter = Math.min(target.maxHp, target.hp + amount)
      // Fürsorge: Wer heilt, heilt sich um einen Anteil mit
      const self = (healer.effects ?? []).reduce((m, fx) => (fx.type === 'healing' ? Math.max(m, fx.selfPercent ?? 0) : m), 0)
      const plus = self && target.id !== e.id ? Math.floor(((hpAfter - target.hp) * self) / 100) : 0
      const healing: Extract<GameEvent, { type: 'healing' }> = {
        type: 'healing',
        from: e.id,
        target: target.id,
        staff: staff.id,
        amount: hpAfter - target.hp,
        hpAfter: hpAfter,
        standsUp: target.downed !== null,
        ...(staff.spell && staff.uses > 0 && e.source.kind === 'character' && !free ? { consumption: 1 } : {}),
        ...(triggered.length ? { triggered: triggered } : {}),
        ...(plus > 0 && e.hp < e.maxHp ? { selfHpAfter: Math.min(e.maxHp, e.hp + plus) } : {}),
      }
      return ok(healing, ...remainingAfterAction(c, e), ...healProgress(c, gameState, healing, rng))
    }
    case 'rouse': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      const target = gameState.units[b.target]
      if (!target || target.side !== e.side || !target.active) return error('Nur Verbündete lassen sich wachrütteln.')
      if (manhattan(e, target) !== 1) return error('Wachrütteln geht nur bei benachbarten Einheiten.')
      if (target.torpor <= 0) return error(`${target.name} ist nicht erstarrt.`)
      return ok({ type: 'roused', from: e.id, target: target.id, torporAfter: target.torpor - 1 })
    }
    case 'wait': {
      const e = checkCanAct(gameState, actor, b.id)
      if (typeof e === 'string') return error(e)
      return ok({ type: 'waited', id: e.id })
    }
    case 'end_phase': {
      if (!gameState.encounter) return error('Es läuft keine Begegnung.')
      if (actor.role !== 'gm' && gameState.phase !== 'player') return error('Die Gegnerphase beendet die Spielleitung.')
      if (gameState.deployment) return error('Erst den Kampf beginnen.')
      return ok(...changePhase(c, gameState, rng))
    }
    case 'gm_unit': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.units[b.id]) return error('Diese Einheit gibt es nicht.')
      return ok({ type: 'gm/unit', id: b.id, patch: b.patch })
    }
    case 'check': {
      if (b.request) {
        const a = gameState.checkRequests?.find((x) => x.id === b.request)
        if (!a) return error('Diese Probe ist nicht mehr offen.')
        if (actor.role !== 'gm' && a.player !== actor.id) return error('Diese Probe ist für jemand anderen.')
        const p = requestedCheck(c, gameState, a)
        const r = rollProbe(p.chance, rng)
        return ok({
          type: 'check',
          from: actor.name,
          who: p.who,
          value: p.statName,
          chance: p.chance,
          roll: r.roll,
          success: r.success,
          large: r.great,
          patzer: r.fumble,
          request: a.id,
          ...(p.note ? { note: p.note } : {}),
        })
      }
      const chance = probeChance({
        value: b.number,
        difficulty: b.difficulty,
        skill: b.skill ?? 0,
        helpers: b.helper ?? 0,
        bonus: b.bonus ?? 0,
      })
      const r = rollProbe(chance, rng)
      return ok({
        type: 'check',
        from: actor.name,
        who: b.who,
        value: b.value,
        chance,
        roll: r.roll,
        success: r.success,
        large: r.great,
        patzer: r.fumble,
        ...(b.note ? { note: b.note } : {}),
      })
    }
    case 'chat': {
      const text = b.text.trim().slice(0, 1000)
      if (!text) return error('Leere Nachricht.')
      const an = b.on?.length ? [...new Set(b.on)] : undefined
      return ok({
        type: 'chat',
        from: actor.name,
        fromId: actor.role === 'gm' ? null : actor.id,
        text,
        ...(b.gmOnly ? { gmOnly: true } : {}),
        ...(an && !b.gmOnly ? { on: an, ...(b.toNames ? { toNames: b.toNames.slice(0, an.length) } : {}) } : {}),
      })
    }
    case 'enemy_turn': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.encounter) return error('Es läuft keine Begegnung.')
      if (gameState.phase !== 'enemy') return error('Gegner ziehen in der Gegnerphase.')
      const ids = b.id ? [b.id] : openEnemies(gameState).map((e) => e.id)
      let s = gameState
      const out: GameEvent[] = []
      // Once the encounter is decided (e.g. the last hero falls), the remaining enemies stop; what happened so far stays
      enemy: for (const id of ids) {
        // Bosse mit mehreren Zügen (E-99): bei „Alle ausführen“ alle Züge, sonst einen
        const turns = b.id ? 1 : (s.units[id]?.turnsPerPhase ?? 1)
        for (let turn = 0; turn < turns; turn++) {
          const v = enemySuggestion(c, s, id)
          if (!v) {
            if (b.id && turn === 0) return error('Dieser Gegner kann nicht mehr handeln.')
            break
          }
          const e = s.units[id]!
          const steps: Command[] = []
          if (v.tile[0] !== e.x || v.tile[1] !== e.y) steps.push({ type: 'move', id, x: v.tile[0], y: v.tile[1] })
          steps.push(
            v.ability
              ? { type: 'use_ability', id, ability: v.ability.id, ...(v.ability.target ? { target: v.ability.target } : {}) }
              : v.attack
                ? { type: 'attack', id, target: v.attack.target, weapon: v.attack.weapon }
                : { type: 'wait', id },
          )
          for (const step of steps) {
            if (s.outcome) break enemy
            const r = executeCommand(contentData, s, actor, step, rng)
            if (!r.ok) return error(`${e.name}: ${r.error}`)
            for (const ev of r.events) {
              s = apply(s, ev)
              out.push(ev)
            }
          }
          if (s.outcome) break enemy
        }
      }
      return out.length ? ok(...out) : error('Kein Gegner kann in dieser Phase noch handeln.')
    }
    default:
      if (ACTION_COMMANDS.has(b.type)) return actionCommand(c, gameState, actor, b as ActionCommand, rng)
      if (CHARACTER_COMMANDS.has(b.type)) return characterCommand(c, gameState, actor, b as CharacterCommand, rng)
      return error('Unbekannter Befehl.')
  }
}

/** Vorhersage für einen geplanten Angriff (für die Anzeige im Browser und die Prüfung im Server). */
export function attackForecast(c: Content, gameState: GameState, id: string, target: string, weapon?: string, art?: string): Forecast | string {
  const e = gameState.units[id]
  const z = gameState.units[target]
  if (!e || !z) return 'Einheit nicht gefunden.'
  if (!z.active) return `${z.name} ist nicht auf der Karte.`
  if (z.side === e.side) return 'Verbündete kann man nicht angreifen.'
  if (z.downed && e.side === 'enemy') return `${z.name} liegt am Boden; Gegner greifen niemanden am Boden an.`
  const wid = weapon ?? e.weapon
  if (!weaponsOf(c, e).includes(wid)) return 'Diese Waffe hat die Einheit nicht.'
  const w = c.weapons.get(wid)!
  if (w.kind === 'staff') return 'Mit einem Stab kann man nicht angreifen.'
  let kind
  if (art) {
    if (!artsOf(c, e).includes(art)) return 'Diese Kampftechnik kennt die Einheit nicht.'
    const k = c.combatArts.get(art)!
    if (k.kind !== w.kind) return `${k.name} braucht eine Waffe der Art ${k.kind}.`
    if ((e.durability[wid] ?? 0) <= 0) return `${w.name} ist abgenutzt (Haltbarkeit 0) – keine Kampftechniken.`
    kind = toArt(k)
  }
  const a = combatUnit(c, gameState, id, wid)
  const d = combatUnit(c, gameState, target)
  const attacker = withoutCounter(z) ? { ...a, effects: [...(a.effects ?? []), NO_COUNTER] } : a
  try {
    return forecast(attacker, d, combatDistance(c, gameState, e, z, wid), kind ? { kind: kind } : {})
  } catch (err) {
    return (err as Error).message
  }
}

function attack(c: Content, gameState: GameState, actor: Actor, b: Extract<Command, { type: 'attack' }>, rng: Rng): Result {
  const e = checkCanAct(gameState, actor, b.id)
  if (typeof e === 'string') return error(e)
  const z = gameState.units[b.target]
  if (!z) return error('Ziel nicht gefunden.')
  const fc = attackForecast(c, gameState, b.id, b.target, b.weapon, b.art)
  if (typeof fc === 'string') return error(fc)
  const wid = b.weapon ?? e.weapon
  const kind = b.art ? toArt(c.combatArts.get(b.art)!) : undefined
  const a = combatUnit(c, gameState, e.id, wid)
  const d = combatUnit(c, gameState, z.id)
  const attacker = withoutCounter(z) ? { ...a, effects: [...(a.effects ?? []), NO_COUNTER] } : a
  const dist = combatDistance(c, gameState, e, z, wid)
  const r = resolveCombat(attacker, d, dist, rng, kind ? { kind: kind } : {})
  // Barriere (E-124): das Ziel verliert keine HP; der Schaden trifft den äußeren Kreis (versiegelt: gar nichts)
  const barrier = z.barrier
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
        ? { id: u.id, hp, downed: null, fallen: false }
        : u.side === 'enemy'
          ? { id: u.id, hp: 0, downed: null, fallen: true }
          : { id: u.id, hp: 0, downed: u.downed ?? downed(false), fallen: false }
    const strikesList = r.strikes.filter((s) => (s.by === 'attacker') === (u.id === z.id))
    // Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust …): wirkt, wenn ein Schlag des Angreifers trifft
    const thrust = u.id === z.id && kind?.knockback && strikesList.some((s) => s.hit) ? kind.knockback : 0
    return hp > 0 ? { ...base, ...hitStatuses(c, gameState, u, u.id === e.id ? z : e, strikesList, thrust) } : base
  }
  const combat: Extract<GameEvent, { type: 'combat' }> = {
    type: 'combat',
    attacker: e.id,
    defender: z.id,
    dist: dist,
    art: b.art ?? null,
    weapon: wid,
    strikes: r.strikes,
    follow: [sequence(e, r.attackerHp), sequence(z, r.defenderHp)],
    // Kampfkunst kostet Haltbarkeit; ein Zauber der Figur eine Nutzung (E-121)
    durability: (kind?.uses ?? 0) + (c.weapons.get(wid)?.spell && e.source.kind === 'character' && (c.weapons.get(wid)?.uses ?? 0) > 0 ? 1 : 0),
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
export function combatDialogue(c: Content, gameState: GameState, a: UnitState, b: UnitState): Extract<GameEvent, { type: 'dialogue/shown' }> | null {
  const hero = [a, b].find((u) => u.side === 'player' && u.source.kind === 'character')
  const enemy = [a, b].find((u) => u.side === 'enemy' && u.source.kind === 'enemy')
  if (!hero || !enemy || hero.source.kind !== 'character' || enemy.source.kind !== 'enemy') return null
  const character = hero.source.id
  const key = `${enemy.id}|${character}`
  if (gameState.dialoguesHeld?.includes(key)) return null
  const template = c.enemies.get(enemy.source.template)?.dialogues ?? []
  const own = enemy.enemyNo !== undefined && gameState.encounter ? (c.encounters.get(gameState.encounter)?.enemies[enemy.enemyNo]?.dialogues ?? []) : []
  const find = (withValue: string | undefined) => own.find((g) => g.withValue === withValue) ?? template.find((g) => g.withValue === withValue)
  const g = find(character) ?? find(undefined)
  const lines = (g?.rows ?? []).filter((z) => z.text.trim()).map((z) => ({ speaker: z.speaker, text: z.text.trim() }))
  if (!lines.length) return null
  return { type: 'dialogue/shown', enemies: enemy.id, hero: hero.id, key: key, rows: lines }
}

function barrierHit(z: UnitState, damage: number): Extract<GameEvent, { type: 'barrier/hit' }> {
  const b = z.barrier!
  if (b.sealed || b.circles <= 0) return { type: 'barrier/hit', id: z.id, damage: 0, circles: b.circles, points: b.points, broken: 0, sealed: b.sealed }
  const rest = b.points - damage
  return rest > 0
    ? { type: 'barrier/hit', id: z.id, damage: damage, circles: b.circles, points: rest, broken: 0, sealed: false }
    : { type: 'barrier/hit', id: z.id, damage: damage, circles: b.circles - 1, points: b.max, broken: 1, sealed: false }
}

/**
 * Was die Treffer eines Schlagabtauschs bei einem Ziel auslösen (E-95): Erstarrung, Zustände bis zum Ende seiner
 * nächsten Phase, Zurückstoßen (1 Feld vom Schlagenden weg, wenn frei und betretbar; Abgrund → Sturz, 04 §10).
 */
export function hitStatuses(c: Content, gameState: GameState, target: UnitState, from: UnitState, strikesList: Strike[], artPush = 0): Partial<CombatSequence> {
  const out: Partial<CombatSequence> = {}
  let torpor = target.torpor
  let statuses = target.statuses
  // Kampfkunst-Stoß; „Unverrückbar“ hält stand (die Zustands-Stöße prüft schon der Regelkern)
  let pushed = artPush > 0 && !(combatUnit(c, gameState, target.id).effects ?? []).some((fx) => fx.type === 'rule' && fx.rule === 'immovable')
  for (const s of strikesList) {
    for (const z of s.status ?? []) {
      if (z.status === 'torpor') torpor = Math.min(4, torpor + z.levels)
      else if (z.status === 'knockback') pushed = true
      else statuses = withStatus(statuses, { kind: z.status as StatusKind, until: nextPhaseEnd(gameState, target.side), source: from.name })
    }
  }
  if (torpor !== target.torpor) out.torpor = torpor
  if (statuses !== target.statuses) out.statuses = statuses
  if (pushed && gameState.map) {
    const dx = Math.sign(target.x - from.x)
    const dy = Math.sign(target.y - from.y)
    const [sx, sy] = Math.abs(target.x - from.x) >= Math.abs(target.y - from.y) ? [dx, 0] : [0, dy]
    const x = target.x + sx
    const y = target.y + sy
    const grid = movementGrid(c, gameState.map)
    const occupied =
      Object.values(gameState.units).some((u) => u.active && u.id !== target.id && u.x === x && u.y === y) || closedDoors(c, gameState).has(`${x},${y}`)
    const onField = x >= 0 && y >= 0 && x < grid.width && y < grid.height
    if (onField && !occupied) {
      const kind = combatUnit(c, gameState, target.id).movement
      if (grid.costAt(x, y, kind) !== null) Object.assign(out, { x, y })
      else if (terrainAt(c, c.maps.get(gameState.map)!, x, y)?.id === 'abgrund') {
        // Sturz in den Abgrund: Spielerseite geht zu Boden, Gegner fallen
        Object.assign(out, { x, y, hp: 0, ...(target.side === 'enemy' ? { fallen: true } : { downed: target.downed ?? downed(false) }) })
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
  const hit = Object.values(gameState.units)
    .filter((e) => e.active && e.side === gameState.phase && !e.downed && hasStatus(e, 'marked') && e.moved <= 1)
    .map((e) => {
      const hp = Math.max(0, e.hp - Math.max(1, Math.floor((e.maxHp * 30) / 100)))
      return {
        id: e.id,
        hp,
        torpor: e.torpor,
        reason: `Vorbestimmter Schlag (${e.statuses!.find((z) => z.kind === 'marked')!.source ?? 'marked'})`,
        ...(hp === 0 ? (e.side === 'enemy' ? { fallen: true } : { downed: downed(false) }) : {}),
      }
    })
  const before: GameEvent[] = hit.length ? [{ type: 'phase/effects', changes: hit }] : []
  const after = before.length ? apply(gameState, before[0]!) : gameState
  const change = changePhaseWithoutMarker(c, after)
  // Danach: Wolken, Phasen-Wirkungen mit Zustand, Beschwörungen (E-98)
  const afterwards = change.reduce((s, ev) => apply(s, ev), after)
  return [...before, ...change, ...phaseStart(c, afterwards, afterwards.phase, rng)]
}

function changePhaseWithoutMarker(c: Content, gameState: GameState): GameEvent[] {
  const phase: Side = gameState.phase === 'player' ? 'enemy' : 'player'
  const round = phase === 'player' ? gameState.round + 1 : gameState.round
  const isDowned: Extract<GameEvent, { type: 'phase/changed' }>['downed'] = []
  for (const e of Object.values(gameState.units)) {
    if (e.side !== phase || !e.active || !e.downed) continue
    let statusEntry: DownedState | null = e.downed
    let torpor = e.torpor
    let active = true
    let status: UnitState['status'] = e.status
    if (statusEntry.kind === 'countdown') {
      if (statusEntry.remaining <= 0) continue // liegt schon (One-Shot, Erstarrung 4)
      const t = tickCountdown(statusEntry)
      statusEntry = t.state
      if (t.outcome === 'retreat') {
        if (gameState.rules.noRetreat) {
          torpor = 4 // One-Shot: kein Rückzug, die Stille nimmt den Erben (04 §11)
        } else {
          active = false
          status = 'retreated'
        }
      }
    } else {
      // Todesproben (Todespunkt) würfelt im Meilenstein 1 die SL von Hand (Probe-Befehl) und setzt das Ergebnis.
      continue
    }
    isDowned.push({ id: e.id, downedState: statusEntry, torpor, active, status })
  }
  const out: GameEvent[] = [{ type: 'phase/changed', phase, round: round, downed: isDowned }]
  const afterChange = apply(gameState, out[0]!)
  const effects = phaseEffects(c, afterChange, phase)
  if (effects.length) out.push({ type: 'phase/effects', changes: effects })
  if (phase === 'enemy') {
    const isNew = effects.length ? apply(afterChange, out[1]!) : afterChange
    const arrival = reinforcementArrival(c, isNew, round)
    if (arrival.length) out.push({ type: 'reinforcement/arrived', units: arrival })
  }
  return out
}

/**
 * Phasen-Effekte zu Beginn der Phase einer Seite (E-83): Heilen in % (ohne Radius: sich selbst; mit Radius:
 * Verbündete darin) und Erstarrung −1 für Verbündete im Radius. Einheiten am Boden wirken nicht und werden nicht geheilt.
 */
export function phaseEffects(c: Content, gameState: GameState, side: Side): Array<{ id: string; hp: number; torpor: number; reason: string }> {
  const hp = new Map<string, number>()
  const first = new Map<string, number>()
  const reason = new Map<string, string[]>()
  const remember = (id: string, g: string) => reason.set(id, [...(reason.get(id) ?? []), g])
  const units = Object.values(gameState.units).filter((e) => e.active && e.side === side && !e.downed)
  for (const q of units) {
    const u = combatUnit(c, gameState, q.id)
    const source = (fx: { type: string }) => [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name
    for (const fx of u.effects ?? []) {
      if (fx.type !== 'phase') continue
      const targets = fx.radius ? units.filter((z) => z.id !== q.id && manhattan(z, q) <= fx.radius!) : [q]
      const name = source(fx) ?? 'Phasen-Effekt'
      for (const z of targets) {
        if (fx.healPercent) {
          const old = hp.get(z.id) ?? z.hp
          const isNew = Math.min(z.maxHp, old + Math.max(1, Math.floor((z.maxHp * fx.healPercent) / 100)))
          if (isNew > old) {
            hp.set(z.id, isNew)
            remember(z.id, `${name} (${q.name})`)
          }
        }
        if (fx.torporMinus) {
          const old = first.get(z.id) ?? z.torpor
          if (old > 0) {
            first.set(z.id, Math.max(0, old - fx.torporMinus))
            remember(z.id, `${name} (${q.name})`)
          }
        }
      }
    }
  }
  return [...reason.keys()].map((id) => ({
    id,
    hp: hp.get(id) ?? gameState.units[id]!.hp,
    torpor: first.get(id) ?? gameState.units[id]!.torpor,
    reason: [...new Set(reason.get(id))].join(', '),
  }))
}

/**
 * Verstärkung ohne Bedingung erscheint zu Beginn der Gegnerphase ihrer Runde (E-80) – auf ihrem Feld,
 * sonst auf dem nächsten freien, für sie betretbaren Feld.
 */
export function reinforcementArrival(c: Content, gameState: GameState, round: number): Array<{ id: string; x: number; y: number }> {
  if (!gameState.map) return []
  const grid = movementGrid(c, gameState.map)
  const occupied = new Set(
    Object.values(gameState.units)
      .filter((e) => e.active)
      .map((e) => `${e.x},${e.y}`),
  )
  const out: Array<{ id: string; x: number; y: number }> = []
  for (const e of Object.values(gameState.units)) {
    if (e.active || e.status !== 'awaiting_deployment' || !e.use || e.use.condition || e.use.round > round) continue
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
  [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Fähigkeit'
