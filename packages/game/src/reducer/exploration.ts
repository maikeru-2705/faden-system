/** Events of an exploration map (E-132): moving freely, revealing areas, markers. */
import type { GameEvent } from '../events.ts'
import { type GameState } from '../state.ts'
import { withUnit, chapterFromUnits } from './helpers.ts'

const TYPES = new Set<GameEvent['type']>([
  'exploration/started',
  'unit/dragged',
  'area/revealed',
  'exploration/locked',
  'marker/placed',
  'marker/removed',
  'exploration/ended',
])
export type ExplorationEvent = Extract<
  GameEvent,
  { type: 'exploration/started' | 'unit/dragged' | 'area/revealed' | 'exploration/locked' | 'marker/placed' | 'marker/removed' | 'exploration/ended' }
>
export const isExplorationEvent = (ev: GameEvent): ev is ExplorationEvent => TYPES.has(ev.type)

/** `s` already has the next sequence number. */
export function applyExplorationEvent(s: GameState, ev: ExplorationEvent): GameState {
  switch (ev.type) {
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
  }
}
