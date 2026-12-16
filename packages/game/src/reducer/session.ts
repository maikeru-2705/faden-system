/** Events of the session: encounters starting and ending, scenes, dialogues, checks, chat, image crops, assignments. */
import type { GameEvent } from '../events.ts'
import { legacyOut } from '@faden/content'
import { BOND_MAX, bondKey } from '../bonds.ts'
import { CHRONICLE_MAX, DRAFTS_MAX } from '../chronicle.ts'
import { type GameState, CONVERSATION_MAX_LINES, SPONTANEOUS, type UnitState } from '../state.ts'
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
  'dice/rolled',
  'check/opposed',
  'check/helper',
  'check/group',
  'scene/shown',
  'conversation/started',
  'bond/grown',
  'bond/talk',
  'chapters/changed',
  'chronicle/draft_gone',
  'chronicle/drafted',
  'chronicle/removed',
  'chronicle/edited',
  'chronicle/added',
  'shop/closed',
  'shop/stock',
  'shop/opened',
  'loot/taken',
  'loot/added',
  'conversation/script',
  'conversation/line',
  'conversation/settings',
  'conversation/ended',
  'scene/ended',
  'camp/made',
  'camp/broken',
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
      | 'dice/rolled'
      | 'check/opposed'
      | 'check/helper'
      | 'check/group'
      | 'scene/shown'
      | 'conversation/started'
      | 'bond/grown'
      | 'bond/talk'
      | 'chapters/changed'
      | 'chronicle/draft_gone'
      | 'chronicle/drafted'
      | 'chronicle/removed'
      | 'chronicle/edited'
      | 'chronicle/added'
      | 'shop/closed'
      | 'shop/stock'
      | 'shop/opened'
      | 'loot/taken'
      | 'loot/added'
      | 'conversation/script'
      | 'conversation/line'
      | 'conversation/settings'
      | 'conversation/ended'
      | 'scene/ended'
      | 'camp/made'
      | 'camp/broken'
      | 'assignment/set'
      | 'check'
      | 'chat'
  }
>
export const isSessionEvent = (ev: GameEvent): ev is SessionEvent => TYPES.has(ev.type)

/** Only quests have a state. */
function withoutQuestUnlessQuest<T extends { kind: string; quest?: unknown }>(e: T): T {
  if (e.kind === 'quest') return e
  const { quest: _gone, ...rest } = e
  return rest as T
}

/** `s` already has the next sequence number. */
export function applySessionEvent(s: GameState, ev: SessionEvent): GameState {
  switch (ev.type) {
    case 'encounter/started':
      return {
        ...s,
        outcome: null,
        outcomeOff: false,
        ...(s.camp ? { camp: false } : {}),
        encounter: ev.encounter,
        map: ev.map,
        round: ev.starts === 'enemy' ? 0 : 1,
        phase: ev.starts === 'enemy' ? 'enemy' : 'player',
        units: Object.fromEntries(ev.units.map((e) => [e.id, e])),
        rules: { noRetreat: ev.noRetreat },
        encounterExp: {},
        dialoguesHeld: [],
        // On the exploration map, opened doors stay open (E-132)
        opened: s.exploration ? s.opened : [],
        ...(s.exploration && ev.reveal?.length ? { exploration: { ...s.exploration, revealed: [...new Set([...s.exploration.revealed, ...ev.reveal])] } } : {}),
        clouds: [],
        deployment: ev.deployment ?? null,
        // Without a setup phase the fight starts immediately: then the target announcement right away (E-125)
        // Spontaneous fight on the exploration map (E-132): no goal to announce, it starts right away
        targetAnnouncement: !ev.deployment && ev.encounter !== SPONTANEOUS,
      }
    case 'encounter/outcome':
      return { ...s, outcome: ev.outcome, ...(ev.outcome ? {} : { outcomeOff: true }) }
    case 'encounter/ended': {
      // Chapter (E-100): inventory, charges, HP, durability stay; retreat = 1 wound and 1 HP; on the ground = 1 HP
      const characters = chapterFromUnits(s)
      const end = {
        ...s,
        characters,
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
        // Back to exploration on the same map (E-132): heroes stay put, as does whoever is still standing
        const units: Record<string, UnitState> = {}
        for (const e of Object.values(s.units)) {
          const remains =
            e.side === 'player' ? e.status !== 'awaiting_deployment' : e.active && e.status === 'ready' && !(ev.out ? ev.out.includes(e.id) : legacyOut(e))
          if (remains) units[e.id] = freshUnit(e)
        }
        return { ...end, units }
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
      return { ...s, crops }
    }
    case 'combat/started':
      return { ...s, deployment: null, targetAnnouncement: true }
    case 'target/announcement_cleared':
      return { ...s, targetAnnouncement: false }
    case 'check/requested': {
      const g = ev.request.group
      const groups = g && !s.checkGroups?.[g] ? { ...s.checkGroups, [g]: { size: ev.groupSize ?? 1, results: [] } } : s.checkGroups
      return { ...s, checkRequests: [...(s.checkRequests ?? []), ev.request], ...(groups ? { checkGroups: groups } : {}) }
    }
    case 'check/cancelled': {
      const gone = s.checkRequests?.find((a) => a.id === ev.id)
      const g = gone?.group
      const groups =
        g && s.checkGroups?.[g] ? { ...s.checkGroups, [g]: { ...s.checkGroups[g]!, size: Math.max(1, s.checkGroups[g]!.size - 1) } } : s.checkGroups
      return { ...s, checkRequests: (s.checkRequests ?? []).filter((a) => a.id !== ev.id), ...(groups ? { checkGroups: groups } : {}) }
    }
    case 'check/helper':
      return {
        ...s,
        checkRequests: (s.checkRequests ?? []).map((a) =>
          a.id !== ev.request
            ? a
            : { ...a, helpers: ev.add ? [...new Set([...(a.helpers ?? []), ev.helper])] : (a.helpers ?? []).filter((h) => h !== ev.helper) },
        ),
      }
    case 'check/group': {
      const { [ev.group]: _done, ...rest } = s.checkGroups ?? {}
      return { ...s, checkGroups: rest }
    }
    case 'check/opposed':
    case 'dice/rolled':
      return s
    case 'conversation/started':
      return {
        ...s,
        conversation: {
          id: ev.id,
          title: ev.title,
          backdrop: ev.backdrop,
          participants: ev.participants,
          playersMaySpeak: ev.playersMaySpeak,
          lines: [],
          ...(ev.script ? { script: ev.script } : {}),
        },
      }
    case 'bond/grown': {
      const key = bondKey(ev.pair[0], ev.pair[1])
      return { ...s, bonds: { ...s.bonds, [key]: Math.max(0, Math.min(BOND_MAX, (s.bonds?.[key] ?? 0) + ev.points)) } }
    }
    case 'loot/added':
      return { ...s, loot: [...(s.loot ?? []), ...ev.items].slice(-60) }
    case 'loot/taken':
      return { ...s, loot: (s.loot ?? []).filter((_, i) => i !== ev.index) }
    case 'shop/opened':
      return { ...s, shop: { name: ev.name, stock: ev.stock } }
    case 'shop/stock':
      return s.shop ? { ...s, shop: { ...s.shop, stock: ev.stock } } : s
    case 'shop/closed':
      return { ...s, shop: null }
    case 'chapters/changed':
      return { ...s, chapters: ev.chapters }
    case 'chronicle/added':
      return { ...s, chronicle: [...(s.chronicle ?? []), ev.entry].slice(-CHRONICLE_MAX) }
    case 'chronicle/edited':
      return { ...s, chronicle: (s.chronicle ?? []).map((e) => (e.id === ev.id ? withoutQuestUnlessQuest({ ...e, ...ev.patch }) : e)) }
    case 'chronicle/removed':
      return { ...s, chronicle: (s.chronicle ?? []).filter((e) => e.id !== ev.id) }
    case 'chronicle/drafted':
      return { ...s, chronicleDrafts: [...(s.chronicleDrafts ?? []), ev.draft].slice(-DRAFTS_MAX) }
    case 'chronicle/draft_gone':
      return { ...s, chronicleDrafts: (s.chronicleDrafts ?? []).filter((d) => d.id !== ev.id) }
    case 'bond/talk':
      return { ...s, bondTalks: [...new Set([...(s.bondTalks ?? []), ev.scene])] }
    case 'conversation/script':
      return s.conversation ? { ...s, conversation: { ...s.conversation, script: ev.script } } : s
    case 'conversation/line':
      return s.conversation
        ? {
            ...s,
            conversation: { ...s.conversation, lines: [...s.conversation.lines, { who: ev.who, text: ev.text, seq: s.seq }].slice(-CONVERSATION_MAX_LINES) },
          }
        : s
    case 'conversation/settings':
      return s.conversation ? { ...s, conversation: { ...s.conversation, playersMaySpeak: ev.playersMaySpeak } } : s
    case 'conversation/ended':
      return { ...s, conversation: null }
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
      // On the exploration map (E-132): the heroes there are fully restored
      const units = { ...s.units }
      for (const [id, hp] of Object.entries(ev.hp ?? {})) if (units[id]) units[id] = { ...units[id]!, hp, maxHp: hp, counters: {} }
      return { ...s, characters, units, camp: true }
    }
    case 'camp/broken':
      return { ...s, camp: false }
    case 'assignment/set': {
      const units = { ...s.units }
      const id = `figur:${ev.character}`
      if (units[id]) units[id] = { ...units[id]!, playerId: ev.player }
      return { ...s, assignment: { ...s.assignment, [ev.character]: ev.player }, units }
    }
    case 'check': {
      if (!ev.request) return s
      const g = ev.group
      const known = g ? s.checkGroups?.[g] : undefined
      const groups = g && known ? { ...s.checkGroups, [g]: { ...known, results: [...known.results, ev.success] } } : s.checkGroups
      return { ...s, checkRequests: (s.checkRequests ?? []).filter((a) => a.id !== ev.request), ...(groups ? { checkGroups: groups } : {}) }
    }
    case 'chat':
      return s
  }
}
