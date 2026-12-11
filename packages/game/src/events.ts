/**
 * Ereignisse und Reducer. Ereignisse sind Fakten mit allen Würfelergebnissen;
 * der Reducer ist rein und deterministisch, damit Server und Browser denselben Stand haben.
 */
import type { DownedState, MovementRankType, Stats, Strike, WeaponType } from '@faden/rules'
import type { Creation, CharacterState, Slots, SlotChoice } from './characters/rules.ts'
import { SLOTS } from '@faden/content'
import type { Announcement, Crop, UnitState, CheckRequest, Side, GameState } from './state.ts'
import { type Outcome, exploredFree, emptyState, SPONTANEOUS } from './state.ts'
import { afterPhaseEnd, type StatusEntry } from './statuses.ts'
import type { Cloud } from './combat/areas.ts'

export interface CombatSequence {
  id: string
  hp: number
  /** Auf 0 HP gefallen: Spielerseite → am Boden, Gegner → gefallen. */
  downed: DownedState | null
  fallen: boolean
  /** Neue Erstarrung durch Treffer (E-95). */
  torpor?: number
  /** Neue Zustände durch Treffer (E-95). */
  statuses?: StatusEntry[]
  /** Zurückgestoßen auf dieses Feld. */
  x?: number
  y?: number
}

export type GameEvent =
  | {
      type: 'encounter/started'
      encounter: string
      map: string
      units: UnitState[]
      noRetreat: boolean
      deployment?: string[]
      /** Hinterhalt (E-132): Der Kampf beginnt mit der Gegnerphase (Runde 0, danach Runde 1 mit der Spielerphase). */
      starts?: 'enemy'
      /** Auf der Erkundungskarte begonnen (E-132): Diese Bereiche werden dabei aufgedeckt. */
      reveal?: string[]
    }
  /** Kampfgespräch vor dem ersten Kampf eines Helden mit einem Gegner (E-133). */
  | { type: 'dialogue/shown'; enemies: string; hero: string; key: string; rows: Array<{ speaker: 'enemy' | 'hero'; text: string }> }
  /** Erkundung (E-132): beginnen, frei ziehen, Bereiche aufdecken, Bewegung sperren, Marken setzen, beenden. */
  | { type: 'exploration/started'; map: string; units: UnitState[] }
  | { type: 'unit/dragged'; id: string; x: number; y: number }
  | { type: 'area/revealed'; area: string; revealed: boolean }
  | { type: 'exploration/locked'; locked: boolean }
  | { type: 'marker/placed'; unit: UnitState }
  | { type: 'marker/removed'; id: string }
  | { type: 'exploration/ended' }
  /** Aufstellung (E-104): eine Einheit auf ein Startfeld, ggf. Tausch mit einer anderen; Kampfbeginn. */
  | { type: 'unit/deployed'; id: string; x: number; y: number; swap?: { id: string; x: number; y: number } }
  | { type: 'combat/started' }
  /** Zielansage geschlossen (E-125): danach startet die Musik der Begegnung. */
  | { type: 'target/announcement_cleared' }
  /** Bildausschnitt für die Krit-Einblendung (E-107); null = entfernen. */
  | { type: 'image/crop'; key: string; crop: Crop | null }
  /** Angeforderte Probe (E-103) und ihr Abbruch. */
  | { type: 'check/requested'; request: CheckRequest }
  | { type: 'check/cancelled'; id: string }
  /** Ausgang festgestellt bzw. zurückgenommen (E-138): ausgang null = weiterkämpfen. */
  | { type: 'encounter/outcome'; outcome: Outcome | null }
  /** ausgang: so ging sie aus (E-138); fehlt = von der SL abgebrochen. */
  | { type: 'encounter/ended'; outcome?: Outcome['kind'] }
  /** Lager (E-33, E-100): alle Spielerfiguren wieder voll, Wunden und Erstarrung weg. hp: volle HP der Einheiten auf der Erkundungskarte (E-132). */
  | { type: 'camp/made'; hp?: Record<string, number> }
  /** Szene/Handout zeigen und beenden (E-102). */
  | { type: 'scene/shown'; scene: string; on: string[] | null }
  | { type: 'scene/ended' }
  | { type: 'assignment/set'; character: string; player: string | null; playerName?: string }
  /** endgueltig: der Zug hat etwas ausgelöst (Wolke …) und lässt sich nicht zurücknehmen. */
  | { type: 'unit/moved'; id: string; x: number; y: number; cost: number; final?: boolean }
  /** Zug zurückgenommen (E-109): zurück aufs alte Feld, die Einheit darf wieder ziehen. */
  | { type: 'unit/withdrawn'; id: string; x: number; y: number }
  /** Unterstützende Befehle (E-110): Stoßen, Umstellen, Platztausch, Zurückziehen. */
  | { type: 'unit/relocated'; from: string; target: string; kind: Support; tiles: Array<{ id: string; x: number; y: number }> }
  | { type: 'unit/weapon'; id: string; weapon: string }
  | {
      type: 'combat'
      attacker: string
      defender: string
      dist: number
      art: string | null
      weapon: string
      strikes: Strike[]
      follow: CombatSequence[]
      /** Haltbarkeitsverbrauch durch die Kampfkunst. */
      durability: number
    }
  | {
      type: 'healing'
      from: string
      target: string
      staff: string
      amount: number
      hpAfter: number
      standsUp: boolean
      selfHpAfter?: number
      /** Nutzungen des Heilzaubers (E-121). */
      consumption?: number
      /** Ausgelöste Heil-Fähigkeiten (E-123), z. B. „Gnadenlicht (12 gegen 38 %)“. */
      triggered?: string[]
    }
  | { type: 'roused'; from: string; target: string; torporAfter: number }
  | { type: 'waited'; id: string }
  | {
      type: 'phase/changed'
      phase: Side
      round: number
      /** Countdown-Ergebnisse zu Beginn der neuen Phase (01 §5.1). */
      downed: Array<{ id: string; downedState: DownedState | null; torpor: number; active: boolean; status: UnitState['status'] }>
    }
  | {
      type: 'gm/unit'
      id: string
      patch: Partial<Pick<UnitState, 'x' | 'y' | 'hp' | 'torpor' | 'active' | 'hasActed' | 'hasMoved' | 'downed' | 'status' | 'weapon' | 'statuses'>>
    }
  /** Restbewegung nach der Aktion (Canto, E-99). */
  | { type: 'unit/rest'; id: string; rest: number }
  /** Zustände und Erstarrung einer Einheit ändern sich (Fähigkeiten, Phasen-Wirkungen). */
  | { type: 'unit/status'; id: string; statuses: StatusEntry[]; torpor?: number; reason?: string }
  | {
      type: 'check'
      from: string
      who: string
      value: string
      chance: number
      roll: number
      success: boolean
      large: boolean
      patzer: boolean
      note?: string
      request?: string
    }
  /** Chat: nurSl = nur an die SL; an = Flüstern an Spieler (E-103); vonId = Absender (null = SL). */
  | { type: 'chat'; from: string; text: string; gmOnly?: boolean; on?: string[]; toNames?: string[]; fromId?: string | null }
  /** Barriere (E-124): Treffer oder ein gebrochener Kreis (`grund`, z. B. ein gesprochener Satz); `geoeffnet`: das Siegel fällt. */
  | { type: 'barrier/hit'; id: string; damage: number; circles: number; points: number; broken: number; sealed: boolean; reason?: string }
  | { type: 'barrier/opened'; id: string }
  /** Angekündigte Gambits (E-124). */
  | { type: 'gambit/announced'; announcement: Announcement }
  | { type: 'gambit/announcement_cleared'; id: string }
  /** Auren mit Chance zu Beginn der eigenen Phase (E-123): je Einheit Wurf und Ergebnis. */
  | { type: 'aura/rolled'; rolls: Array<{ id: string; ability: string; roll: number; chance: number; active: boolean }> }
  | { type: 'phase/effects'; changes: Array<{ id: string; hp: number; torpor: number; reason: string; downed?: DownedState; fallen?: boolean }> }
  /** Aktive Fähigkeit mit Wirkung (E-98): alle Änderungen und ggf. der Wurf. */
  | {
      type: 'action/effect'
      from: string
      ability: string
      target?: string
      changes: Array<{
        id: string
        hp?: number
        torpor?: number
        statuses?: StatusEntry[]
        hasMoved?: boolean
        hasActed?: boolean
        moved?: number
        rest?: number
        downed?: DownedState
        active?: boolean
        status?: UnitState['status']
      }>
      roll?: { roll: number; chance: number; success: boolean }
      text: string
      /** Gambit (E-96): getroffene Felder und je Ziel Wurf, Treffer, Schaden, Zustand. */
      tiles?: string[]
      hits?: Array<{ id: string; roll: number; chance: number; hit: boolean; damage: number; status?: string }>
      /** Neue Kristallwolke. */
      cloud?: Cloud
    }
  /** Herbeigerufene Einheit (Ruf der Leere, E-98). */
  | { type: 'unit/appeared'; unit: UnitState; source: string }
  | { type: 'reinforcement/arrived'; units: Array<{ id: string; x: number; y: number }> }
  // ── Aktionen (2c-3a) ──
  | { type: 'item/used'; from: string; target: string; item: string; rest: number; hpAfter: number; torporAfter: number; standsUp: boolean }
  | {
      type: 'unit/swapped'
      a: string
      b: string
      inventoryA: string[]
      inventoryB: string[]
      chargesA: Record<string, number>
      chargesB: Record<string, number>
      weaponA: string
      weaponB: string
    }
  | { type: 'unit/rescued'; from: string; target: string }
  | { type: 'unit/dropped'; from: string; target: string; x: number; y: number; action: boolean }
  | {
      type: 'object/opened'
      from: string
      x: number
      y: number
      kind: string
      item?: string
      into?: 'inventory' | 'konvoi'
      used?: { item: string; rest: number }
    }
  | { type: 'action/used'; from: string; ability: string; target?: string; used: boolean }
  | { type: 'unit/item'; id: string; item: string; charges: number }
  // ── Spielerfiguren (Meilenstein 2b) ──
  | { type: 'character/submitted'; character: string; owner: string | null; ownerName: string; creation: Creation }
  | { type: 'character/returned'; character: string; comment: string }
  | {
      type: 'character/released'
      character: string
      creation: Creation
      start: Pick<CharacterState, 'level' | 'exp' | 'stats' | 'classId' | 'rankExp' | 'classExp' | 'inventory' | 'storyUnlocked'>
    }
  | { type: 'character/deleted'; character: string }
  | {
      type: 'character/progress'
      character: string
      exp: number
      rankExp: Partial<Record<WeaponType | MovementRankType, number>>
      classExp: number
      reason: string
    }
  | { type: 'character/leveled_up'; character: string; level: number; gains: Stats; attempts: number }
  | { type: 'character/class'; character: string; classId: string; stats: Stats }
  | { type: 'character/story_unlocked'; character: string; classId: string }
  | { type: 'character/inventory'; character: string; inventory: string[]; konvoi: string[] }
  /** Neu gelernt (E-112); legt das Neue in freie Slots, wenn die Figur schon eine Wahl getroffen hat. */
  | { type: 'character/learned'; character: string; abilities: string[]; arts: string[]; reason: string; artSlots?: number }
  /** Slots neu belegt (E-111). */
  | { type: 'character/equipped'; character: string; abilities: string[]; arts: string[] }
  /** Die SL verleiht oder entzieht eine Fähigkeit bzw. Kampfkunst (E-111). */
  | { type: 'character/granted'; character: string; kind: 'ability' | 'art'; id: string; revoke: boolean }

/** Ereignis mit Laufnummer und Zeitpunkt, wie es gespeichert und verschickt wird. */
export interface StoredEvent {
  seq: number
  time: string
  from: string
  event: GameEvent
}

const withUnit = (s: GameState, id: string, f: (e: UnitState) => UnitState): GameState => {
  const e = s.units[id]
  if (!e) return s
  return { ...s, units: { ...s.units, [id]: f(e) } }
}

const rememberAction = (e: UnitState, key: string): string[] => [...e.actions, key].slice(-2)

/** Unterstützende Befehle (E-110). */
export type Support = 'shove' | 'reposition' | 'swap_places' | 'pull_back'

export function apply(gameState: GameState, ev: GameEvent): GameState {
  const out = moreTurns(gameState, applyRaw(gameState, ev))
  return exploredFree(out) ? withoutTurns(out) : out
}

/** Erkundung (E-132): keine Züge – wer etwas getan hat (Tür geöffnet, gezogen), darf gleich weiter. */
function withoutTurns(s: GameState): GameState {
  let changed = false
  const units: Record<string, UnitState> = {}
  for (const [id, e] of Object.entries(s.units)) {
    if (e.hasMoved || e.hasActed || e.moved || e.before) {
      changed = true
      units[id] = { ...e, hasMoved: false, hasActed: false, moved: 0, before: null }
    } else units[id] = e
  }
  return changed ? { ...s, units: units } : s
}

/** Einheit für die Erkundung (E-132): alles, was nur im Kampf gilt, zurückgesetzt; HP bleiben. */
function freshUnit(e: UnitState): UnitState {
  return {
    ...e,
    active: true,
    status: 'ready',
    downed: null,
    hp: e.downed || e.hp <= 0 || e.status === 'retreated' ? 1 : e.hp,
    torpor: 0,
    statuses: [],
    actions: [],
    hasMoved: false,
    hasActed: false,
    moved: 0,
    rest: 0,
    before: null,
    carries: null,
    carriedBy: null,
    stoodUpUsed: false,
    auraActive: false,
  }
}

/** Kapitel (E-100) aus den Spielereinheiten: HP, Haltbarkeit, Inventar; Rückzug = 1 Wunde. Erstarrung endet mit dem Kampf (E-128). */
function chapterFromUnits(s: GameState): GameState['characters'] {
  const characters = { ...s.characters }
  for (const e of Object.values(s.units)) {
    if (e.source.kind !== 'character' || !e.inventory) continue
    const f = characters[e.source.id]
    if (!f || f.status !== 'released') continue
    const back = e.status === 'retreated'
    const wounds = (f.chapter?.wounds ?? 0) + (back ? 1 : 0)
    const hp = back || e.downed || e.hp <= 0 ? 1 : e.hp
    characters[f.id] = {
      ...f,
      inventory: e.inventory.length ? e.inventory : f.inventory,
      charges: { ...(e.charges ?? {}) },
      chapter: { hp, durability: { ...e.durability }, torpor: 0, wounds: wounds },
    }
  }
  return characters
}

/**
 * Bosse mit mehreren Handlungen je Phase (E-99): Wer gerade gehandelt hat und noch einen Zug übrig hat,
 * darf noch einmal handeln (Bewegung zählt für alle Züge zusammen).
 */
function moreTurns(before: GameState, laterOn: GameState): GameState {
  let out = laterOn
  for (const e of Object.values(laterOn.units)) {
    const old = before.units[e.id]
    if (!old || old.hasActed || !e.hasActed || !e.turnsLeft || !e.active) continue
    out = { ...out, units: { ...out.units, [e.id]: { ...e, hasActed: false, turnsLeft: e.turnsLeft - 1 } } }
  }
  return out
}

function applyRaw(gameState: GameState, ev: GameEvent): GameState {
  const s = { ...gameState, seq: gameState.seq + 1 }
  switch (ev.type) {
    case 'encounter/started':
      return {
        ...s,
        outcome: null,
        outcomeOff: false,
        encounter: ev.encounter,
        map: ev.map,
        round: ev.starts === 'enemy' ? 0 : 1,
        phase: ev.starts === 'enemy' ? 'enemy' : 'player',
        units: Object.fromEntries(ev.units.map((e) => [e.id, e])),
        rules: { noRetreat: ev.noRetreat },
        encounterExp: {},
        dialoguesHeld: [],
        // Auf der Erkundungskarte bleiben geöffnete Türen offen (E-132)
        opened: s.exploration ? s.opened : [],
        ...(s.exploration && ev.reveal?.length ? { exploration: { ...s.exploration, revealed: [...new Set([...s.exploration.revealed, ...ev.reveal])] } } : {}),
        clouds: [],
        deployment: ev.deployment ?? null,
        // Ohne Aufstellung beginnt der Kampf sofort: dann gleich die Zielansage (E-125)
        // Spontaner Kampf auf der Erkundungskarte (E-132): kein Ziel anzusagen, es geht sofort los
        targetAnnouncement: !ev.deployment && ev.encounter !== SPONTANEOUS,
      }
    case 'encounter/outcome':
      return { ...s, outcome: ev.outcome, ...(ev.outcome ? {} : { outcomeOff: true }) }
    case 'encounter/ended': {
      // Kapitel (E-100): Inventar, Ladungen, HP, Haltbarkeit bleiben; Rückzug = 1 Wunde und 1 HP; am Boden = 1 HP
      const characters = chapterFromUnits(s)
      const end = {
        ...s,
        characters: characters,
        encounter: null,
        round: 0,
        phase: 'player' as const,
        clouds: [],
        deployment: null,
        targetAnnouncement: false,
        announcements: [],
        outcome: null,
        outcomeOff: false,
      }
      if (s.exploration) {
        // Zurück in die Erkundung auf derselben Karte (E-132): Helden bleiben stehen, wer noch steht, auch
        const units: Record<string, UnitState> = {}
        for (const e of Object.values(s.units)) {
          const remains = e.side === 'player' ? e.status !== 'awaiting_deployment' : e.active && e.status === 'ready' && e.torpor < 4
          if (remains) units[e.id] = freshUnit(e)
        }
        return { ...end, units: units }
      }
      return { ...end, map: null, units: {}, opened: [] }
    }
    case 'dialogue/shown':
      return { ...s, dialoguesHeld: [...(s.dialoguesHeld ?? []), ev.key] }
    case 'exploration/started':
      return {
        ...s,
        encounter: null,
        map: ev.map,
        round: 0,
        phase: 'player',
        units: Object.fromEntries(ev.units.map((e) => [e.id, e])),
        opened: [],
        clouds: [],
        deployment: null,
        targetAnnouncement: false,
        exploration: { map: ev.map, revealed: [], locked: false },
      }
    case 'unit/dragged':
      return withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y }))
    case 'area/revealed': {
      if (!s.exploration) return s
      const rest = s.exploration.revealed.filter((b) => b !== ev.area)
      return { ...s, exploration: { ...s.exploration, revealed: ev.revealed ? [...rest, ev.area] : rest } }
    }
    case 'exploration/locked':
      return s.exploration ? { ...s, exploration: { ...s.exploration, locked: ev.locked } } : s
    case 'marker/placed':
      return { ...s, units: { ...s.units, [ev.unit.id]: ev.unit } }
    case 'marker/removed': {
      const { [ev.id]: _gone, ...units } = s.units
      return { ...s, units: units }
    }
    case 'exploration/ended':
      return { ...s, characters: chapterFromUnits(s), encounter: null, map: null, round: 0, units: {}, opened: [], clouds: [], exploration: null }
    case 'unit/deployed': {
      const next = withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y }))
      return ev.swap ? withUnit(next, ev.swap.id, (e) => ({ ...e, x: ev.swap!.x, y: ev.swap!.y })) : next
    }
    case 'image/crop': {
      const crops = { ...s.crops }
      if (ev.crop) crops[ev.key] = ev.crop
      else delete crops[ev.key]
      return { ...s, crops: crops }
    }
    case 'combat/started':
      return { ...s, deployment: null, targetAnnouncement: true }
    case 'target/announcement_cleared':
      return { ...s, targetAnnouncement: false }
    case 'check/requested':
      return { ...s, checkRequests: [...(s.checkRequests ?? []), ev.request] }
    case 'check/cancelled':
      return { ...s, checkRequests: (s.checkRequests ?? []).filter((a) => a.id !== ev.id) }
    case 'scene/shown':
      return { ...s, scene: { id: ev.scene, on: ev.on } }
    case 'scene/ended':
      return { ...s, scene: null }
    case 'camp/made': {
      const characters: typeof s.characters = {}
      for (const [id, f] of Object.entries(s.characters)) {
        const { chapter: _gone, ...rest } = f
        characters[id] = rest
      }
      // Auf der Erkundungskarte (E-132): Die Helden dort sind wieder voll
      const units = { ...s.units }
      for (const [id, hp] of Object.entries(ev.hp ?? {})) if (units[id]) units[id] = { ...units[id]!, hp, maxHp: hp, torpor: 0 }
      return { ...s, characters: characters, units: units }
    }
    case 'assignment/set': {
      const units = { ...s.units }
      const id = `figur:${ev.character}`
      if (units[id]) units[id] = { ...units[id]!, playerId: ev.player }
      return { ...s, assignment: { ...s.assignment, [ev.character]: ev.player }, units: units }
    }
    case 'unit/moved':
      // Nach der Aktion: Restbewegung (Canto) verbraucht
      return withUnit(s, ev.id, (e) => ({
        ...e,
        x: ev.x,
        y: ev.y,
        hasMoved: true,
        moved: e.moved + ev.cost,
        before: !e.hasMoved && !e.hasActed && !ev.final ? [e.x, e.y] : null,
        ...(e.hasActed ? { rest: 0 } : {}),
      }))
    case 'unit/withdrawn':
      return withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y, hasMoved: false, moved: 0, before: null }))
    case 'unit/relocated': {
      let next = withUnit(s, ev.from, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine'), before: null }))
      for (const f of ev.tiles) next = withUnit(next, f.id, (e) => ({ ...e, x: f.x, y: f.y, before: null }))
      return next
    }
    case 'unit/rest':
      return withUnit(s, ev.id, (e) => ({ ...e, rest: ev.rest }))
    case 'unit/status':
      return withUnit(s, ev.id, (e) => ({ ...e, statuses: ev.statuses, ...(ev.torpor !== undefined ? { torpor: ev.torpor } : {}) }))
    case 'unit/weapon':
      return withUnit(s, ev.id, (e) => ({ ...e, weapon: ev.weapon }))
    case 'combat': {
      let next = withUnit(s, ev.attacker, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, ev.art ? `kunst:${ev.art}` : `waffe:${ev.weapon}`),
        durability: ev.durability ? { ...e.durability, [ev.weapon]: Math.max(0, (e.durability[ev.weapon] ?? 0) - ev.durability) } : e.durability,
      }))
      for (const f of ev.follow) {
        next = withUnit(next, f.id, (e) => ({
          ...e,
          hp: f.hp,
          downed: f.downed ?? e.downed,
          ...(f.fallen ? { active: false, status: 'fallen' as const } : {}),
          ...(f.torpor !== undefined ? { torpor: f.torpor } : {}),
          ...(f.statuses ? { statuses: f.statuses } : {}),
          ...(f.x !== undefined && f.y !== undefined ? { x: f.x, y: f.y } : {}),
        }))
      }
      // Siege zählen (E-123): wer im Kampf auf 0 HP fällt, zählt für die andere Seite des Kampfs
      for (const f of ev.follow) {
        const before = s.units[f.id]
        if (!before || before.hp <= 0 || f.hp > 0) continue
        const winner = f.id === ev.attacker ? ev.defender : f.id === ev.defender ? ev.attacker : null
        if (winner) next = withUnit(next, winner, (e) => ({ ...e, victories: (e.victories ?? 0) + 1 }))
      }
      return next
    }
    case 'healing': {
      const next = withUnit(s, ev.from, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, 'keine'),
        ...(ev.selfHpAfter !== undefined ? { hp: ev.selfHpAfter } : {}),
        ...(ev.consumption ? { durability: { ...e.durability, [ev.staff]: Math.max(0, (e.durability[ev.staff] ?? 0) - ev.consumption) } } : {}),
      }))
      return withUnit(next, ev.target, (e) => ({
        ...e,
        hp: ev.hpAfter,
        ...(ev.standsUp ? { downed: null, stoodUpUsed: true, hasActed: true } : {}),
      }))
    }
    case 'roused': {
      const next = withUnit(s, ev.from, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine') }))
      return withUnit(next, ev.target, (e) => ({ ...e, torpor: ev.torporAfter }))
    }
    case 'waited':
      return withUnit(s, ev.id, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine') }))
    case 'phase/changed': {
      const units: Record<string, UnitState> = {}
      for (const e of Object.values(s.units)) {
        // Zustände, die mit der endenden Phase auslaufen, fallen weg; Restbewegung verfällt
        const statuses = afterPhaseEnd(e.statuses, s.round, s.phase)
        const base = { ...e, ...(statuses !== e.statuses ? { statuses: statuses } : {}), ...(e.rest ? { rest: 0 } : {}) }
        units[e.id] =
          e.side === ev.phase ? { ...base, hasMoved: false, hasActed: false, moved: 0, ...(e.turnsPerPhase ? { turnsLeft: e.turnsPerPhase - 1 } : {}) } : base
      }
      for (const b of ev.downed) {
        const e = units[b.id]
        if (e) units[b.id] = { ...e, downed: b.downedState, torpor: b.torpor, active: b.active, status: b.status }
      }
      // Kristallwolken lösen sich nach ihrer letzten Runde auf
      const clouds = s.clouds?.filter((w) => w.untilRound >= ev.round)
      return { ...s, phase: ev.phase, round: ev.round, units: units, ...(s.clouds ? { clouds: clouds } : {}) }
    }
    case 'unit/appeared': {
      return { ...s, units: { ...s.units, [ev.unit.id]: ev.unit } }
    }
    case 'gm/unit':
      return withUnit(s, ev.id, (e) => ({ ...e, ...ev.patch, ...(ev.patch.x !== undefined || ev.patch.y !== undefined ? { before: null } : {}) }))
    case 'barrier/hit':
      return withUnit(s, ev.id, (e) => (e.barrier ? { ...e, barrier: { ...e.barrier, circles: ev.circles, points: ev.points } } : e))
    case 'barrier/opened':
      return withUnit(s, ev.id, (e) => (e.barrier ? { ...e, barrier: { ...e.barrier, sealed: false } } : e))
    case 'gambit/announced':
      return { ...s, announcements: [...(s.announcements ?? []), ev.announcement] }
    case 'gambit/announcement_cleared':
      return { ...s, announcements: (s.announcements ?? []).filter((a) => a.id !== ev.id) }
    case 'aura/rolled': {
      let next = s
      for (const w of ev.rolls) next = withUnit(next, w.id, (e) => ({ ...e, auraActive: w.active }))
      return next
    }
    case 'phase/effects': {
      let next = s
      for (const a of ev.changes)
        next = withUnit(next, a.id, (e) => ({
          ...e,
          hp: a.hp,
          torpor: a.torpor,
          ...(a.downed ? { downed: a.downed } : {}),
          ...(a.fallen ? { active: false, status: 'fallen' as const } : {}),
        }))
      return next
    }
    case 'action/effect': {
      // Wer wirkt, hat gehandelt; Nutzung zählen (E-97). Danach die Änderungen (auch an sich selbst).
      let next = withUnit(s, ev.from, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, 'keine'),
        uses: { ...e.uses, [ev.ability]: { count: (e.uses?.[ev.ability]?.count ?? 0) + 1, round: s.round } },
      }))
      for (const a of ev.changes) {
        const { id, ...rest } = a
        next = withUnit(next, id, (e) => ({ ...e, ...rest }))
      }
      return ev.cloud ? { ...next, clouds: [...(next.clouds ?? []), ev.cloud] } : next
    }
    case 'reinforcement/arrived': {
      let next = s
      for (const a of ev.units)
        next = withUnit(next, a.id, (e) => ({ ...e, active: true, status: 'ready', x: a.x, y: a.y, hasMoved: false, hasActed: false, moved: 0 }))
      return next
    }
    case 'item/used': {
      let next = withUnit(s, ev.from, (e) => {
        const charges = { ...(e.charges ?? {}), [ev.item]: ev.rest }
        let inventory = e.inventory ?? []
        if (ev.rest <= 0) {
          const i = inventory.indexOf(ev.item)
          inventory = inventory.filter((_, j) => j !== i)
          delete charges[ev.item]
        }
        return { ...e, inventory: inventory, charges: charges, hasActed: true, actions: rememberAction(e, 'keine') }
      })
      next = withUnit(next, ev.target, (e) => ({
        ...e,
        hp: ev.hpAfter,
        torpor: ev.torporAfter,
        ...(ev.standsUp ? { downed: null, stoodUpUsed: true, hasActed: true } : {}),
      }))
      return next
    }
    case 'unit/swapped': {
      // Nach dem Tauschen lässt sich der Zug nicht mehr zurücknehmen
      const next = withUnit(s, ev.a, (e) => ({ ...e, inventory: ev.inventoryA, charges: ev.chargesA, weapon: ev.weaponA, before: null }))
      return withUnit(next, ev.b, (e) => ({ ...e, inventory: ev.inventoryB, charges: ev.chargesB, weapon: ev.weaponB, before: null }))
    }
    case 'unit/rescued': {
      const next = withUnit(s, ev.from, (e) => ({ ...e, carries: ev.target, hasActed: true, actions: rememberAction(e, 'keine') }))
      return withUnit(next, ev.target, (e) => ({ ...e, active: false, carriedBy: ev.from }))
    }
    case 'unit/dropped': {
      const next = withUnit(s, ev.from, (e) => ({ ...e, carries: null, ...(ev.action ? { hasActed: true, actions: rememberAction(e, 'keine') } : {}) }))
      return withUnit(next, ev.target, (e) => ({ ...e, active: true, carriedBy: null, x: ev.x, y: ev.y }))
    }
    case 'object/opened': {
      let next: GameState = { ...s, opened: [...s.opened, `${ev.x},${ev.y}`] }
      next = withUnit(next, ev.from, (e) => {
        let inventory = e.inventory ?? []
        const charges = { ...(e.charges ?? {}) }
        if (ev.used) {
          charges[ev.used.item] = ev.used.rest
          if (ev.used.rest <= 0) {
            const i = inventory.indexOf(ev.used.item)
            inventory = inventory.filter((_, j) => j !== i)
            delete charges[ev.used.item]
          }
        }
        if (ev.item && ev.into === 'inventory') inventory = [...inventory, ev.item]
        return { ...e, inventory: inventory, charges: charges, hasActed: true, actions: rememberAction(e, 'keine') }
      })
      if (ev.item && ev.into === 'konvoi') next = { ...next, konvoi: [...next.konvoi, ev.item] }
      return next
    }
    case 'unit/item':
      return withUnit(s, ev.id, (e) => ({
        ...e,
        inventory: [...(e.inventory ?? []), ev.item],
        charges: ev.charges ? { ...(e.charges ?? {}), [ev.item]: ev.charges } : e.charges,
        durability: ev.charges ? e.durability : { ...e.durability, [ev.item]: e.durability[ev.item] ?? 0 },
      }))
    case 'action/used':
      // Nutzung zählen (E-97); verbraucht = es war die Aktion der Einheit
      return withUnit(s, ev.from, (e) => ({
        ...e,
        ...(ev.used ? { hasActed: true, actions: rememberAction(e, `aktion:${ev.ability}`) } : {}),
        uses: { ...e.uses, [ev.ability]: { count: (e.uses?.[ev.ability]?.count ?? 0) + 1, round: s.round } },
      }))
    case 'check':
      return ev.request ? { ...s, checkRequests: (s.checkRequests ?? []).filter((a) => a.id !== ev.request) } : s
    case 'chat':
      return s
    case 'character/submitted': {
      const old = s.characters[ev.character]
      const base: CharacterState = old ?? {
        id: ev.character,
        owner: ev.owner,
        ownerName: ev.ownerName,
        status: 'submitted',
        creation: ev.creation,
        level: 1,
        exp: 0,
        stats: { hp: 0, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
        classId: ev.creation.baseClass,
        rankExp: {},
        classExp: {},
        inventory: [],
        storyUnlocked: [],
      }
      const { comment: _k, ...without } = base
      return withCharacter(s, ev.character, () => ({ ...without, creation: ev.creation, status: 'submitted' }), true)
    }
    case 'character/returned':
      return withCharacter(s, ev.character, (f) => ({ ...f, status: 'returned', comment: ev.comment }))
    case 'character/released':
      return withCharacter(s, ev.character, (f) => {
        const { comment: _k, ...without } = f
        return { ...without, status: 'released', creation: ev.creation, ...ev.start }
      })
    case 'character/deleted': {
      const { [ev.character]: _gone, ...rest } = s.characters
      const { [ev.character]: _z, ...assignment } = s.assignment
      return { ...s, characters: rest, assignment: assignment }
    }
    case 'character/progress': {
      const next = withCharacter(s, ev.character, (f) => {
        const rankExp = { ...f.rankExp }
        for (const [kind, n] of Object.entries(ev.rankExp) as [WeaponType | MovementRankType, number][]) rankExp[kind] = (rankExp[kind] ?? 0) + n
        return { ...f, exp: f.exp + ev.exp, rankExp: rankExp, classExp: { ...f.classExp, [f.classId]: (f.classExp[f.classId] ?? 0) + ev.classExp } }
      })
      return next.encounter ? { ...next, encounterExp: { ...next.encounterExp, [ev.character]: (next.encounterExp[ev.character] ?? 0) + ev.exp } } : next
    }
    case 'character/leveled_up': {
      let next = withCharacter(s, ev.character, (f) => {
        const stats = { ...f.stats }
        for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] += ev.gains[k]
        return { ...f, level: ev.level, exp: Math.max(0, f.exp - 100), stats: stats }
      })
      // Mitten im Kampf: max. HP steigen sofort mit
      next = withUnit(next, `figur:${ev.character}`, (e) => ({ ...e, maxHp: e.maxHp + ev.gains.hp, hp: e.downed ? e.hp : e.hp + ev.gains.hp }))
      return next
    }
    case 'character/class':
      return withCharacter(s, ev.character, (f) => ({ ...f, classId: ev.classId, stats: ev.stats }))
    case 'character/story_unlocked':
      return withCharacter(s, ev.character, (f) => ({ ...f, storyUnlocked: [...new Set([...f.storyUnlocked, ev.classId])] }))
    case 'character/inventory': {
      const next = withCharacter(s, ev.character, (f) => ({ ...f, inventory: ev.inventory }))
      return { ...next, konvoi: ev.konvoi }
    }
    case 'character/learned':
      return withSlots(s, ev.character, (f) => {
        if (!f.equipped) return f
        const abl = [...f.equipped.abilities]
        const art = [...f.equipped.arts]
        for (const id of ev.abilities) if (abl.length < SLOTS.abilities && !abl.includes(id)) abl.push(id)
        for (const id of ev.arts) if (art.length < (ev.artSlots ?? SLOTS.arts) && !art.includes(id)) art.push(id)
        return { ...f, equipped: { abilities: abl, arts: art } }
      })
    case 'character/equipped':
      return withSlots(s, ev.character, (f) => ({ ...f, equipped: { abilities: ev.abilities, arts: ev.arts } }))
    case 'character/granted':
      return withSlots(s, ev.character, (f) => {
        const slot = ev.kind === 'art' ? 'arts' : 'abilities'
        const empty = (): Slots => ({ abilities: [], arts: [] })
        const without = (gm: Slots | undefined): Slots => ({ ...(gm ?? empty()), [slot]: (gm?.[slot] ?? []).filter((x) => x !== ev.id) })
        const withValue = (gm: Slots | undefined): Slots => ({ ...(gm ?? empty()), [slot]: [...(gm?.[slot] ?? []).filter((x) => x !== ev.id), ev.id] })
        return ev.revoke
          ? { ...f, granted: without(f.granted), revoked: withValue(f.revoked), ...(f.equipped ? { equipped: without(f.equipped) } : {}) }
          : { ...f, granted: withValue(f.granted), revoked: without(f.revoked) }
      })
    default: {
      // Exhaustive: a new event type without a case here is a compile error.
      // At runtime, an unknown type (e.g. from an older or newer log) changes nothing but the count.
      const unknown: never = ev
      void unknown
      return s
    }
  }
}

/** Slots einer Spielerfigur ändern – oder, wenn es keine ist, die eines Erben (E-115). */
function withSlots(s: GameState, id: string, f: <T extends SlotChoice>(old: T) => T): GameState {
  if (s.characters[id]) return withCharacter(s, id, f)
  return { ...s, heirSlots: { ...s.heirSlots, [id]: f(s.heirSlots?.[id] ?? {}) } }
}

function withCharacter(s: GameState, id: string, f: (old: CharacterState) => CharacterState, newAllowed = false): GameState {
  const old = s.characters[id]
  if (!old && !newAllowed) return s
  return { ...s, characters: { ...s.characters, [id]: f(old as CharacterState) } }
}

/** Stand aus einer Ereignisfolge neu aufbauen (z. B. nach „Rückgängig“). */
export function build(events: readonly GameEvent[], start: GameState = emptyState()): GameState {
  return events.reduce(apply, start)
}

/**
 * Like `aufbauen`, but an event that throws is skipped and reported instead of stopping the replay,
 * so one bad entry in a stored log cannot keep the server from starting.
 */
export function replayTolerant(events: readonly GameEvent[], onError: (index: number, error: unknown) => void, start: GameState = emptyState()): GameState {
  let gameState = start
  events.forEach((ev, index) => {
    try {
      gameState = apply(gameState, ev)
    } catch (error) {
      onError(index, error)
    }
  })
  return gameState
}
