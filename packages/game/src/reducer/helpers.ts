import { type GameState, type UnitState } from '../state.ts'
import { type SlotChoice, type CharacterState } from '../characters/rules.ts'
/** Small state updates the reducer parts share. */

export const withUnit = (s: GameState, id: string, f: (e: UnitState) => UnitState): GameState => {
  const e = s.units[id]
  if (!e) return s
  return { ...s, units: { ...s.units, [id]: f(e) } }
}

export const rememberAction = (e: UnitState, key: string): string[] => [...e.actions, key].slice(-2)

/** Einheit für die Erkundung (E-132): alles, was nur im Kampf gilt, zurückgesetzt; HP bleiben. */
export function freshUnit(e: UnitState): UnitState {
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
      chapter: { hp, durability: { ...e.durability }, torpor: 0, wounds: wounds },
    }
  }
  return characters
}

/** Slots einer Spielerfigur ändern – oder, wenn es keine ist, die eines Erben (E-115). */
export function withSlots(s: GameState, id: string, f: <T extends SlotChoice>(old: T) => T): GameState {
  if (s.characters[id]) return withCharacter(s, id, f)
  return { ...s, heirSlots: { ...s.heirSlots, [id]: f(s.heirSlots?.[id] ?? {}) } }
}

export function withCharacter(s: GameState, id: string, f: (old: CharacterState) => CharacterState, newAllowed = false): GameState {
  const old = s.characters[id]
  if (!old && !newAllowed) return s
  return { ...s, characters: { ...s.characters, [id]: f(old as CharacterState) } }
}
