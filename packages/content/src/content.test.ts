import { describe, expect, it } from 'vitest'
import { forecast } from '@faden/rules'
import { gegner } from './data/gegner.ts'
import { gelaende } from './data/gelaende.ts'
import { klassen } from './data/klassen.ts'
import { waffen } from './data/waffen.ts'
import { ContentError, loadContent, loadCoreContent } from './registry.ts'
import { enemyUnit } from './units.ts'

describe('Kerndaten', () => {
  const c = loadCoreContent()

  it('laden ohne Fehler', () => {
    expect(c.klassen.size).toBeGreaterThanOrEqual(45)
    expect(c.waffen.size).toBeGreaterThan(30)
    expect(c.gelaende.size).toBe(13)
    expect(c.gegner.size).toBeGreaterThan(15)
  })

  it('spielbare Klassen haben die Bewegung ihrer Bewegungsart (01 §4.1)', () => {
    for (const k of [...c.klassen.values()].filter((k) => k.spielbar)) {
      if (k.bewegungsart === 'beritten' || k.bewegungsart === 'flieger') expect(k.mov).toBeGreaterThanOrEqual(7)
      if (k.bewegungsart === 'gepanzert') expect(k.mov).toBeLessThanOrEqual(5)
    }
  })

  it('Gelände: Flieger überall 1 außer Mauer, Reiter im Wald langsamer', () => {
    for (const g of c.gelaende.values()) {
      if (g.id !== 'mauer') expect(g.kosten.flieger).toBe(1)
    }
    const wald = c.gelaende.get('wald')!
    expect(wald.kosten.beritten).toBeGreaterThan(wald.kosten.infanterie!)
  })

  it('Gegnervorlagen wechseln Klasse und Waffe mit der Stufe', () => {
    const s1 = enemyUnit(c, 'soldat', 1)
    const s25 = enemyUnit(c, 'soldat', 25)
    expect(s1.movement).toBe('infanterie')
    expect(s25.movement).toBe('gepanzert')
    expect(s25.weapon?.id).toBe('stahllanze')
    expect(s25.stats.def).toBeGreaterThan(s1.stats.def)
  })

  it('Lanzen sind effektiv gegen Reiter, Bögen super-effektiv gegen Flieger', () => {
    const soldat = enemyUnit(c, 'soldat', 22)
    const ritter = enemyUnit(c, 'ritter', 22)
    const schuetze = enemyUnit(c, 'bogenschuetze', 22)
    const flieger = enemyUnit(c, 'flieger', 22)
    expect(forecast(soldat, ritter, 1).attacker.effectiveness).toBe(2)
    expect(forecast(schuetze, flieger, 2).attacker.effectiveness).toBe(3)
  })
})

describe('Referenzprüfung', () => {
  it('meldet unbekannte Vorgänger, Waffen und falsche Waffenarten', () => {
    const kaputt = {
      klassen: [...klassen, { ...klassen[2]!, id: 'kaputt', von: ['gibt_es_nicht'] }],
      waffen,
      gelaende,
      gegner: [...gegner, { ...gegner[0]!, id: 'falsch', linie: [{ abStufe: 1, klasse: 'rekrut', waffe: 'funke' }] }],
    }
    try {
      loadContent(kaputt)
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError)
      const p = (e as ContentError).problems.join('\n')
      expect(p).toContain('unbekannter Vorgänger gibt_es_nicht')
      expect(p).toContain('kann Funke (wunschmagie) nicht führen')
    }
  })
})
