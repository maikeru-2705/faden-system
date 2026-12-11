/** Data of the encounter editor: difficulty and behavior labels, the empty encounter. */
import { type Encounter, BEHAVIORS } from '@faden/content'
import { content } from '../../../lib/content.ts'

export type Enemy = Encounter['enemies'][number]
export type Reinforcement = Encounter['reinforcement'][number]
export const DIFFICULTIES: Array<[Encounter['difficulty'], string]> = [
  ['easy', 'leicht'],
  ['medium', 'mittel'],
  ['hard', 'schwer'],
  ['boss', 'Bosskampf'],
  ['special', 'besonders (kein Budget)'],
]
export const BEHAVIOR_NAME: Record<(typeof BEHAVIORS)[number], string> = {
  attack: 'greift an',
  hold: 'hält die Stellung',
  guard_area: 'bewacht einen Bereich',
  ignore: 'greift nicht ein',
}
export const enemyName = (g: Pick<Enemy, 'template' | 'name'>) => g.name || content.enemies.get(g.template)?.name || g.template

export function emptyEncounter(id: string, name: string, map: string): Encounter {
  const k = content.maps.get(map)
  const start = k?.zones.filter((z) => z.kind === 'start').map((z) => z.id) ?? []
  return {
    id,
    name,
    place: '',
    map,
    difficulty: 'medium',
    startZones: start.slice(0, 1),
    enemies: [],
    reinforcement: [],
    victoryCondition: 'Alle Gegner sind besiegt.',
    victory: [{ kind: 'defeat_all' }],
    defeat: [],
    rules: [],
  }
}
