import { afterEach, describe, expect, it } from 'vitest'
import { critTimings, readCombatSceneSettings, setCombatSceneSettings, resetCombatSceneSettings } from './kampfszeneEinstellungen.ts'

afterEach(resetCombatSceneSettings)

describe('personal combat scene settings', () => {
  it('stores attack effects per weapon type and crit parts independently', () => {
    setCombatSceneSettings({
      attackEffects: { sword: 'slash', bow: 'off' },
      critParts: { cutin: false },
    })

    expect(readCombatSceneSettings()).toMatchObject({
      attackEffects: { sword: 'slash', bow: 'off', axe: 'weapon' },
      critParts: { cutin: false, charge: true, impact: true },
    })
  })

  it('clamps tempos to the supported range', () => {
    setCombatSceneSettings({ attackSpeed: 0.1, critSpeed: 4 })

    expect(readCombatSceneSettings()).toMatchObject({ attackSpeed: 0.6, critSpeed: 1.6 })
  })

  it('starts the crit move before the hit and times the impact at the end', () => {
    expect(critTimings(1500, 1)).toEqual({ animationStart: 1500, hits: 1800, nextStrike: 2650 })
    expect(critTimings(1500, 0.5).hits).toBeGreaterThan(critTimings(1500, 1).hits)
  })
})
