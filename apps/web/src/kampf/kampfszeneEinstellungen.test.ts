import { afterEach, describe, expect, it } from 'vitest'
import { critTimings, readCombatSceneSettings, setCombatSceneSettings, resetCombatSceneSettings } from './kampfszeneEinstellungen.ts'

afterEach(resetCombatSceneSettings)

describe('persönliche Kampfszenen-Einstellungen', () => {
  it('speichert Angriffseffekte je Waffenart und Krit-Teile unabhängig', () => {
    setCombatSceneSettings({
      attackEffects: { sword: 'slash', bow: 'off' },
      critParts: { cutin: false },
    })

    expect(readCombatSceneSettings()).toMatchObject({
      attackEffects: { sword: 'slash', bow: 'off', axe: 'weapon' },
      critParts: { cutin: false, charge: true, impact: true },
    })
  })

  it('begrenzt tempos auf den unterstützten Bereich', () => {
    setCombatSceneSettings({ attackSpeed: 0.1, critSpeed: 4 })

    expect(readCombatSceneSettings()).toMatchObject({ attackSpeed: 0.6, critSpeed: 1.6 })
  })

  it('startet den Krit-Move vor dem Treffer und taktet den Einschlag ans Ende', () => {
    expect(critTimings(1500, 1)).toEqual({ animationStart: 1500, hits: 1800, nextStrike: 2650 })
    expect(critTimings(1500, 0.5).hits).toBeGreaterThan(critTimings(1500, 1).hits)
  })
})
