import { describe, expect, it } from 'vitest'
import type { Crop, UnitState, GameState } from '@faden/game'
import { readFileSync } from 'node:fs'
import { CRIT_ANIMATION_SELECTOR, sceneOff } from './CombatScene.tsx'
import { enterCampaign } from '../../lib/api.ts'

// Image URLs carry the open campaign
enterCampaign('kampagne', 'Kampagne')

const unit = (id: string, side: 'player' | 'enemy'): UnitState =>
  ({
    id,
    name: id,
    abbreviation: id.slice(0, 2),
    side,
    hp: 20,
    maxHp: 30,
    weapon: 'eisenschwert',
    source: side === 'player' ? { kind: 'character', id } : { kind: 'enemy', template: id },
  }) as unknown as UnitState

const gameState = (phase: 'player' | 'enemy') => ({ phase, units: { hero: unit('hero', 'player'), foe: unit('foe', 'enemy') } }) as unknown as GameState
const combat = (attacker: string, defender: string) =>
  ({
    type: 'combat',
    attacker,
    defender,
    weapon: 'eisenschwert',
    strikes: [{ by: 'attacker', hit: true, crit: false, damage: 5, targetHpAfter: 20, followUp: false, procs: [] }],
  }) as never

describe('combat scene: sides (E-91)', () => {
  it('player phase: allies on the left, their strike comes from the left', () => {
    const s = sceneOff(combat('hero', 'foe'), 1, gameState('player'), {})!
    expect(s.left.side).toBe('player')
    expect(s.right.side).toBe('enemy')
    expect(s.strikes[0]!.from).toBe('left')
  })
  it('enemy phase: enemies on the left', () => {
    const s = sceneOff(combat('foe', 'hero'), 1, gameState('enemy'), {})!
    expect(s.left.side).toBe('enemy')
    expect(s.strikes[0]!.from).toBe('left')
  })
})

describe('combat scene: images', () => {
  const face = { x: 0.3, y: 0.05, w: 0.4, h: 0.2, form: 'circle' as const }
  const critFace = { x: 0.25, y: 0.1, w: 0.3, h: 0.15, form: 'square' as const }
  const withCrops = (crops: Record<string, Crop>) => ({ ...gameState('player'), crops }) as unknown as GameState

  it('the token shows the face from the combat dialogue', () => {
    const s = sceneOff(combat('hero', 'foe'), 1, withCrops({ gespraech_figur_hero: face }), { figur_hero: 1 })!
    expect(s.left.face).toMatchObject({ url: '/api/c/kampagne/images/figur_hero?v=1&size=medium', crop: face })
    expect(s.right.face).toBeNull()
  })

  it('the crit bar uses the own crit image with its crop, otherwise the portrait', () => {
    const both = sceneOff(combat('hero', 'foe'), 1, withCrops({ krit_figur_hero: critFace }), { figur_hero: 1, krit_figur_hero: 2 })!
    expect(both.left.crit).toMatchObject({ url: '/api/c/kampagne/images/krit_figur_hero?v=2', crop: critFace })
    const portraitOnly = sceneOff(combat('hero', 'foe'), 1, withCrops({}), { figur_hero: 1 })!
    expect(portraitOnly.left.crit).toMatchObject({ url: '/api/c/kampagne/images/figur_hero?v=1', crop: null })
    expect(portraitOnly.right.crit).toBeNull()
  })
})

describe('combat scene: crit speed', () => {
  it('every class that gets the crit speed exists in the stylesheet', () => {
    const css = readFileSync(new URL('./combatScene.css', import.meta.url), 'utf8')
    const classes = CRIT_ANIMATION_SELECTOR.match(/\.[a-z-]+/g)!
    const missing = classes.filter((c) => !new RegExp(`\\${c}(?![a-z-])`).test(css))
    expect(missing).toEqual([])
  })
})
