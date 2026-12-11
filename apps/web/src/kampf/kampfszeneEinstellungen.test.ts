import { afterEach, describe, expect, it } from 'vitest'
import { critTimings, readCombatSceneSettings, setCombatSceneSettings, resetCombatSceneSettings } from './kampfszeneEinstellungen.ts'

afterEach(resetCombatSceneSettings)

describe('persönliche Kampfszenen-Einstellungen', () => {
  it('speichert Angriffseffekte je Waffenart und Krit-Teile unabhängig', () => {
    setCombatSceneSettings({
      angriffseffekte: { schwert: 'schnitt', bogen: 'aus' },
      kritTeile: { cutin: false },
    })

    expect(readCombatSceneSettings()).toMatchObject({
      angriffseffekte: { schwert: 'schnitt', bogen: 'aus', axt: 'waffenart' },
      kritTeile: { cutin: false, aufladen: true, einschlag: true },
    })
  })

  it('begrenzt tempos auf den unterstützten Bereich', () => {
    setCombatSceneSettings({ angriffTempo: 0.1, kritTempo: 4 })

    expect(readCombatSceneSettings()).toMatchObject({ angriffTempo: 0.6, kritTempo: 1.6 })
  })

  it('startet den Krit-Move vor dem Treffer und taktet den Einschlag ans Ende', () => {
    expect(critTimings(1500, 1)).toEqual({ animationStart: 1500, treffer: 1800, naechsterSchlag: 2650 })
    expect(critTimings(1500, 0.5).treffer).toBeGreaterThan(critTimings(1500, 1).treffer)
  })
})
