import { legacyCounters } from '@faden/content'
import { type GameState, type UnitState } from '../state.ts'
import { type SlotChoice, type CharacterState } from '../characters/rules.ts'
/** Small state updates the reducer parts share. */

export const withUnit = (s: GameState, id: string, f: (e: UnitState) => UnitState): GameState => {
  const e = s.units[id]
  if (!e) return s
  return { ...s, units: { ...s.units, [id]: f(e) } }
}

/**
 * Counters after an event: the event's `counters`, or for stored events from before counters their `torpor`
 * value. Without either, the unit keeps its counters.
 */
export function countersAfter(e: UnitState, ev: { counters?: Record<string, number>; torpor?: number }): Pick<UnitState, 'counters'> {
  if (ev.counters) return { counters: ev.counters }
  const old = legacyCounters(ev.torpor)
  return old ? { counters: { ...e.counters, ...old } } : {}
}

export const rememberAction = (e: UnitState, key: string): string[] => [...e.actions, key].slice(-2)

/** Unit for exploration (E-132): everything that only applies in combat is reset; HP stay. */
export function freshUnit(e: UnitState): UnitState {
  return {
    ...e,
    active: true,
    status: 'ready',
    downed: null,
    hp: e.downed || e.hp <= 0 || e.status === 'retreated' ? 1 : e.hp,
    counters: {},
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

/** Chapter (E-100) from the player units: HP, durability, inventory; retreat = 1 wound. Counters end with the fight (E-128). */
export function chapterFromUnits(s: GameState): GameState['characters'] {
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
      chapter: { hp, durability: { ...e.durability }, wounds },
    }
  }
  return characters
}

/** Change the slots of a player character – or, if it is not one, those of an heir (E-115). */
export function withSlots(s: GameState, id: string, f: <T extends SlotChoice>(old: T) => T): GameState {
  if (s.characters[id]) return withCharacter(s, id, f)
  return { ...s, heirSlots: { ...s.heirSlots, [id]: f(s.heirSlots?.[id] ?? {}) } }
}

export function withCharacter(s: GameState, id: string, f: (old: CharacterState) => CharacterState, newAllowed = false): GameState {
  const old = s.characters[id]
  if (!old && !newAllowed) return s
  return { ...s, characters: { ...s.characters, [id]: f(old as CharacterState) } }
}
