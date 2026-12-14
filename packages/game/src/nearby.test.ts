import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { executeCommand } from './commands/execute.ts'
import { combatUnit } from './units.ts'
import { emptyState, type GameState } from './state.ts'
import { apply } from './reducer/index.ts'

// Ysolde gets two custom abilities: one counts adjacent allies, the other weakens enemies within 2 tiles
const core = coreWithCharacters()
const c = loadContent({
  ...core,
  abilities: [
    ...(core.abilities ?? []),
    {
      id: 'rudeltaktik',
      name: 'Rudeltaktik',
      source: 'lore',
      description: 'Je benachbartem Verbündeten: Treffer +5, Str +1 (höchstens 2).',
      effects: [{ type: 'per_nearby', radius: 1, who: 'allies', bonus: { hit: 5 }, stats: { str: 1 }, max: 2 }],
    },
    {
      id: 'bedrueckende_naehe',
      name: 'Bedrückende Nähe',
      source: 'lore',
      description: 'Gegner bis 2 Felder entfernt: Def −2, Ausweichen −10.',
      effects: [{ type: 'aura', radius: 2, target: 'enemy', bonus: { avoid: -10 }, stats: { def: -2 } }],
    },
  ],
  characters: (core.characters as Array<Record<string, unknown>>).map((x) =>
    x.id === 'ysolde' ? { ...x, extraAbilities: ['rudeltaktik', 'bedrueckende_naehe'] } : x,
  ),
  maps: [
    {
      id: 'feld',
      name: 'Feld',
      legend: { '.': 'ebene' },
      rows: ['..........', '..........', '..........', '..........', '..........'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 0],
          ],
        },
      ],
      description: 'Test',
    },
  ],
  encounters: [
    {
      id: 'test',
      name: 'Test',
      place: 'Test',
      map: 'feld',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [{ template: 'soldat', level: 10, tile: [9, 4] }], // g1
    },
  ],
})

const start = () => {
  let s = emptyState()
  const r = executeCommand(
    c,
    s,
    { role: 'gm', name: 'SL' },
    { type: 'start_encounter', encounter: 'test', participants: ['ysolde', 'bram', 'nima', 'tavi'] },
    seededRng(1),
  )
  if (!r.ok) throw new Error(r.error)
  for (const e of r.events) s = apply(s, e)
  return s
}
const at = (s: GameState, id: string, x: number, y: number) => apply(s, { type: 'gm/unit', id, patch: { x, y } })
const apart = () => at(at(at(at(start(), 'figur:ysolde', 5, 2), 'figur:bram', 0, 4), 'figur:nima', 9, 0), 'figur:tavi', 0, 0)

describe('Effects that depend on who is near', () => {
  it('per adjacent ally: bonus and stats once per ally, capped at max; enemies and the unit itself do not count', () => {
    const alone = combatUnit(c, apart(), 'figur:ysolde')
    let s = at(apart(), 'g1', 5, 3) // an adjacent enemy does not count
    expect(combatUnit(c, s, 'figur:ysolde').bonus?.hit).toBe(alone.bonus?.hit)
    s = at(s, 'figur:bram', 4, 2)
    expect(combatUnit(c, s, 'figur:ysolde').bonus?.hit).toBe((alone.bonus?.hit ?? 0) + 5)
    expect(combatUnit(c, s, 'figur:ysolde').stats.str).toBe(alone.stats.str + 1)
    s = at(at(s, 'figur:nima', 6, 2), 'figur:tavi', 5, 1) // three allies, max 2
    expect(combatUnit(c, s, 'figur:ysolde').bonus?.hit).toBe((alone.bonus?.hit ?? 0) + 10)
    expect(combatUnit(c, s, 'figur:ysolde').stats.str).toBe(alone.stats.str + 2)
  })

  it('an aura weakens enemies in range even when its source is not in the fight', () => {
    const far = combatUnit(c, apart(), 'g1')
    const near = combatUnit(c, at(apart(), 'g1', 7, 2), 'g1') // 2 tiles from Ysolde
    expect(near.stats.def).toBe(far.stats.def - 2)
    expect(near.bonus?.avoid ?? 0).toBe((far.bonus?.avoid ?? 0) - 10)
  })
})
