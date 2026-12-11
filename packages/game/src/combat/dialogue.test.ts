import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContent } from '@faden/content'
import { coreWithCharacters } from '@faden/content/contentFiles'
import { type GameEvent } from '../events.ts'
import { executeCommand } from '../commands/execute.ts'
import { emptyState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { apply } from '../reducer/index.ts'

// Combat dialogues (E-133): template with a general dialogue and one with Bram; the encounter replaces the one with Bram
const core = coreWithCharacters()
const c = loadContent({
  ...core,
  enemies: (core.enemies ?? []).map((g) =>
    (g as { id: string }).id === 'geschriebener_soldat'
      ? {
          ...(g as object),
          dialogues: [
            {
              rows: [
                { speaker: 'enemy', text: 'Das Drehbuch kennt dich.' },
                { speaker: 'hero', text: '   ' },
              ],
            },
            { withValue: 'bram', rows: [{ speaker: 'enemy', text: 'Vorlage für Bram.' }] },
          ],
        }
      : g,
  ),
  maps: [
    {
      id: 'gang',
      name: 'Gang',
      legend: { '.': 'ebene' },
      description: '-',
      rows: ['....', '....'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [0, 1],
          ],
        },
      ],
      objects: [],
    },
  ],
  encounters: [
    {
      id: 'gang',
      name: 'Gang',
      place: '-',
      map: 'gang',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [
        {
          template: 'geschriebener_soldat',
          level: 1,
          tile: [1, 0],
          dialogues: [
            {
              withValue: 'bram',
              rows: [
                { speaker: 'hero', text: 'Du schon wieder.' },
                { speaker: 'enemy', text: 'Immer.' },
              ],
            },
          ],
        },
        { template: 'geschriebener_soldat', level: 1, tile: [1, 1] },
      ],
    },
  ],
})
const GM_ROLE: Actor = { role: 'gm', name: 'SL' }
const B = 'figur:bram'
const Y = 'figur:ysolde'

function run(s: GameState, b: Command): { s: GameState; ev: GameEvent[] } {
  const r = executeCommand(c, s, GM_ROLE, b, seededRng(4))
  if (!r.ok) throw new Error(`${b.type}: ${r.error}`)
  return { s: r.events.reduce(apply, s), ev: r.events }
}
const start = () => run(emptyState(), { type: 'start_encounter', encounter: 'gang', participants: ['bram', 'ysolde'] }).s
const dialogue = (ev: GameEvent[]) => ev.find((e) => e.type === 'dialogue/shown') as Extract<GameEvent, { type: 'dialogue/shown' }> | undefined
const fresh = (s: GameState, ...ids: string[]): GameState => ({
  ...s,
  units: Object.fromEntries(
    Object.entries(s.units).map(([k, e]) => [
      k,
      ids.includes(k) ? { ...e, hasActed: false, hasMoved: false, hp: e.maxHp, active: true, status: 'ready' as const, downed: null } : e,
    ]),
  ),
})

describe('Combat dialogues (E-133)', () => {
  it('before the first fight: the dialogue of the encounter with Bram replaces that of the template; not again afterwards', () => {
    let s = start()
    const r = run(s, { type: 'attack', id: B, target: 'g1' })
    const g = dialogue(r.ev)!
    expect(r.ev[0]).toBe(g)
    expect(r.ev[1]!.type).toBe('combat')
    expect(g).toMatchObject({
      enemies: 'g1',
      hero: B,
      rows: [
        { speaker: 'hero', text: 'Du schon wieder.' },
        { speaker: 'enemy', text: 'Immer.' },
      ],
    })
    s = fresh(r.s, B, 'g1')
    expect(dialogue(run(s, { type: 'attack', id: B, target: 'g1' }).ev)).toBeUndefined()
  })

  it('the second enemy uses the template: with Bram the special one, otherwise the general one (empty lines are dropped)', () => {
    const s = start()
    const bramDaneben: GameState = { ...s, units: { ...s.units, [B]: { ...s.units[B]!, x: 2, y: 1 } } }
    expect(dialogue(run(bramDaneben, { type: 'attack', id: B, target: 'g2' }).ev)!.rows).toEqual([{ speaker: 'enemy', text: 'Vorlage für Bram.' }])
    // Ysolde stands at [0,1] next to g2 at [1,1]
    expect(dialogue(run(s, { type: 'attack', id: Y, target: 'g2' }).ev)!.rows).toEqual([{ speaker: 'enemy', text: 'Das Drehbuch kennt dich.' }])
  })

  it('also when the enemy attacks; a new encounter starts over', () => {
    let s = start()
    s = { ...s, phase: 'enemy' }
    const r = run(s, { type: 'attack', id: 'g2', target: Y })
    expect(dialogue(r.ev)).toMatchObject({ enemies: 'g2', hero: Y })
    expect(r.s.dialoguesHeld).toEqual(['g2|ysolde'])
    s = run(run(r.s, { type: 'end_encounter' }).s, { type: 'start_encounter', encounter: 'gang', participants: ['bram', 'ysolde'] }).s
    expect(s.dialoguesHeld).toEqual([])
  })
})
