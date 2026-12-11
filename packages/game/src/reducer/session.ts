/** Events of the session: encounters starting and ending, scenes, dialogues, checks, chat, image crops, assignments. */
import type { GameEvent } from '../events.ts'
import { type GameState, SPONTANEOUS, type UnitState } from '../state.ts'
import { chapterFromUnits, freshUnit, withUnit } from './helpers.ts'

const TYPES = new Set<GameEvent['type']>([
  'encounter/started',
  'encounter/outcome',
  'encounter/ended',
  'dialogue/shown',
  'unit/deployed',
  'image/crop',
  'combat/started',
  'target/announcement_cleared',
  'check/requested',
  'check/cancelled',
  'scene/shown',
  'scene/ended',
  'camp/made',
  'assignment/set',
  'check',
  'chat',
])
export type SessionEvent = Extract<
  GameEvent,
  {
    type:
      | 'encounter/started'
      | 'encounter/outcome'
      | 'encounter/ended'
      | 'dialogue/shown'
      | 'unit/deployed'
      | 'image/crop'
      | 'combat/started'
      | 'target/announcement_cleared'
      | 'check/requested'
      | 'check/cancelled'
      | 'scene/shown'
      | 'scene/ended'
      | 'camp/made'
      | 'assignment/set'
      | 'check'
      | 'chat'
  }
>
export const isSessionEvent = (ev: GameEvent): ev is SessionEvent => TYPES.has(ev.type)

/** `s` already has the next sequence number. */
export function applySessionEvent(s: GameState, ev: SessionEvent): GameState {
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
    case 'check':
      return ev.request ? { ...s, checkRequests: (s.checkRequests ?? []).filter((a) => a.id !== ev.request) } : s
    case 'chat':
      return s
  }
}
