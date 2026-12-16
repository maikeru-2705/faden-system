/** Events about player characters: drafts, release, progress, level-ups, inventory and slots. */
import { LEGACY_EXP_PER_LEVEL, type MovementRankType, type Stats, type WeaponType } from '@faden/rules'
import { SLOTS } from '@faden/content'
import type { GameEvent } from '../events.ts'
import { type GameState } from '../state.ts'
import { type CharacterState, type Slots } from '../characters/rules.ts'
import { withCharacter, withUnit, withSlots } from './helpers.ts'

const TYPES = new Set<GameEvent['type']>([
  'character/submitted',
  'character/returned',
  'character/released',
  'character/deleted',
  'character/progress',
  'character/leveled_up',
  'character/class',
  'character/story_unlocked',
  'character/inventory',
  'gold/changed',
  'character/learned',
  'character/equipped',
  'character/granted',
])
export type CharacterEvent = Extract<
  GameEvent,
  {
    type:
      | 'character/submitted'
      | 'character/returned'
      | 'character/released'
      | 'character/deleted'
      | 'character/progress'
      | 'character/leveled_up'
      | 'character/class'
      | 'character/story_unlocked'
      | 'character/inventory'
      | 'gold/changed'
      | 'character/learned'
      | 'character/equipped'
      | 'character/granted'
  }
>
export const isCharacterEvent = (ev: GameEvent): ev is CharacterEvent => TYPES.has(ev.type)

/** `s` already has the next sequence number. */
export function applyCharacterEvent(s: GameState, ev: CharacterEvent): GameState {
  switch (ev.type) {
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
      return { ...s, characters: rest, assignment }
    }
    case 'character/progress': {
      const next = withCharacter(s, ev.character, (f) => {
        const rankExp = { ...f.rankExp }
        for (const [kind, n] of Object.entries(ev.rankExp) as [WeaponType | MovementRankType, number][]) rankExp[kind] = (rankExp[kind] ?? 0) + n
        return { ...f, exp: f.exp + ev.exp, rankExp, classExp: { ...f.classExp, [f.classId]: (f.classExp[f.classId] ?? 0) + ev.classExp } }
      })
      return next.encounter ? { ...next, encounterExp: { ...next.encounterExp, [ev.character]: (next.encounterExp[ev.character] ?? 0) + ev.exp } } : next
    }
    case 'character/leveled_up': {
      let next = withCharacter(s, ev.character, (f) => {
        const stats = { ...f.stats }
        for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] += ev.gains[k]
        return { ...f, level: ev.level, exp: Math.max(0, f.exp - (ev.cost ?? LEGACY_EXP_PER_LEVEL)), stats }
      })
      // Mid-fight: max HP rises immediately
      next = withUnit(next, `figur:${ev.character}`, (e) => ({ ...e, maxHp: e.maxHp + ev.gains.hp, hp: e.downed ? e.hp : e.hp + ev.gains.hp }))
      return next
    }
    case 'character/class':
      return withCharacter(s, ev.character, (f) => ({ ...f, classId: ev.classId, stats: ev.stats }))
    case 'character/story_unlocked':
      return withCharacter(s, ev.character, (f) => ({ ...f, storyUnlocked: [...new Set([...f.storyUnlocked, ev.classId])] }))
    case 'gold/changed':
      return withCharacter(s, ev.character, (f) => ({ ...f, gold: Math.max(0, Math.min(99999, (f.gold ?? 0) + ev.delta)) }))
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
  }
}
