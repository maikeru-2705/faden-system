import { afterEach, describe, expect, it } from 'vitest'
import { kritAblaufZeiten, leseKampfszeneEinstellungen, setzeKampfszeneEinstellungen, setzeKampfszeneStandard } from './kampfszeneEinstellungen.ts'

afterEach(setzeKampfszeneStandard)

describe('persönliche Kampfszenen-Einstellungen', () => {
  it('speichert Angriffseffekte je Waffenart und Krit-Teile unabhängig', () => {
    setzeKampfszeneEinstellungen({
      angriffseffekte: { schwert: 'schnitt', bogen: 'aus' },
      kritTeile: { cutin: false },
    })

    expect(leseKampfszeneEinstellungen()).toMatchObject({
      angriffseffekte: { schwert: 'schnitt', bogen: 'aus', axt: 'waffenart' },
      kritTeile: { cutin: false, aufladen: true, einschlag: true },
    })
  })

  it('begrenzt tempos auf den unterstützten Bereich', () => {
    setzeKampfszeneEinstellungen({ angriffTempo: 0.1, kritTempo: 4 })

    expect(leseKampfszeneEinstellungen()).toMatchObject({ angriffTempo: 0.6, kritTempo: 1.6 })
  })

  it('startet den Krit-Move vor dem Treffer und taktet den Einschlag ans Ende', () => {
    expect(kritAblaufZeiten(1500, 1)).toEqual({ animationStart: 1500, treffer: 2420, naechsterSchlag: 2670 })
    expect(kritAblaufZeiten(1500, 0.5).treffer).toBeGreaterThan(kritAblaufZeiten(1500, 1).treffer)
  })
})
