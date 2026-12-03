import { describe, expect, it } from 'vitest'
import { forecast, reachableCells } from '@faden/rules'
import { erben } from './data/erben.ts'
import { faehigkeiten } from './data/faehigkeiten.ts'
import { gegner } from './data/gegner.ts'
import { kampfkuenste } from './data/kampfkuenste.ts'
import { gelaende } from './data/gelaende.ts'
import { klassen } from './data/klassen.ts'
import { waffen } from './data/waffen.ts'
import { begegnungsBudget, movementGrid } from './encounters.ts'
import { ContentError, kernDaten, loadContent } from './registry.ts'
import { ladeInhalte, loadCoreContent } from './dateien.ts'
import { enemyUnit, figurEinheit, figurFaehigkeiten, gelernteFaehigkeiten, gelernteKuenste, toArt, unitFromClass } from './units.ts'

describe('Kerndaten', () => {
  const c = loadCoreContent()

  it('laden ohne Fehler', () => {
    expect(c.klassen.size).toBeGreaterThanOrEqual(45)
    expect(c.waffen.size).toBeGreaterThan(30)
    expect(c.gelaende.size).toBe(14)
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

describe('Fähigkeiten und Kampfkünste', () => {
  const c = loadCoreContent()

  it('jede spielbare Klasse hat Klassenfähigkeit und Meisterung', () => {
    for (const k of [...c.klassen.values()].filter((k) => k.spielbar)) {
      expect(c.faehigkeiten.get(k.faehigkeit!), k.id).toBeDefined()
      expect(c.faehigkeiten.get(k.meisterung!), k.id).toBeDefined()
    }
  })

  it('je Waffenart (ohne Stab) Waffenkünste auf D, C, C, B, A, A, S; Klassenkünste passen zur Klasse (E-113)', () => {
    for (const art of ['schwert', 'lanze', 'axt', 'bogen', 'faust', 'wunschmagie', 'willensmagie']) {
      const raenge = [...c.kampfkuenste.values()].filter((k) => k.art === art && !k.klasse).map((k) => k.rang).sort()
      expect(raenge, art).toEqual(['A', 'A', 'B', 'C', 'C', 'D', 'S'])
    }
    const klassenkuenste = [...c.kampfkuenste.values()].filter((k) => k.klasse)
    expect(klassenkuenste.length).toBeGreaterThanOrEqual(8)
    for (const k of klassenkuenste) {
      const kl = c.klassen.get(k.klasse!)!
      expect([...kl.waffen.haupt, ...kl.waffen.neben], k.id).toContain(k.art)
    }
  })

  it('je Waffenart eine Waffenrang-Fähigkeit auf D, C, B, A, S', () => {
    for (const art of ['schwert', 'lanze', 'axt', 'bogen', 'faust', 'wunschmagie', 'willensmagie', 'stab'] as const) {
      const raenge = [...c.faehigkeiten.values()].filter((s) => s.waffenrang?.art === art).map((s) => s.waffenrang!.rang).sort()
      expect(raenge, art).toEqual(['A', 'B', 'C', 'D', 'S'])
    }
  })

  it('Gelerntes (E-111): Klassenkunst nur in ihrer Klasse; Erben haben gültige Slots', () => {
    const fig = { pfad: ['rekrut', 'speertraeger', 'reiter'], raenge: { lanze: 'C' as const }, zusatzFaehigkeiten: [] }
    expect(gelernteKuenste(c, fig)).toContain('sturmritt')
    expect(gelernteKuenste(c, { ...fig, pfad: ['rekrut', 'speertraeger', 'waechter'] })).not.toContain('sturmritt')
    expect(gelernteKuenste(c, { ...fig, pfad: ['rekrut', 'speertraeger', 'waechter'] })).toContain('schildstoss')
    expect(gelernteFaehigkeiten(c, fig)).toEqual(expect.arrayContaining(['zaehigkeit', 'lanzenfokus', 'rang_lanze_c', 'rang_lanze_d']))
    for (const id of ['ysolde', 'bram', 'nima', 'tavi']) {
      const f = c.figuren.get(id)!
      expect(f.ausgeruestet!.length, id).toBeLessThanOrEqual(5)
      expect(figurFaehigkeiten(c, id), id).toEqual(expect.arrayContaining([f.persoenlich, ...f.ausgeruestet!]))
    }
  })

  it('ausgerüstete Fähigkeit, die nicht gelernt ist, ist ein Datenfehler', () => {
    const raw = kernDaten()
    const figuren = (raw.figuren as Array<Record<string, unknown>>).map((f) => (f.id === 'bram' ? { ...f, ausgeruestet: ['zorn'] } : f))
    expect(() => loadContent({ ...raw, figuren })).toThrow(/zorn ist nicht gelernt/)
  })

  it('Klassenfähigkeit wirkt: Klingentänzer-Söldner weicht mit Schwert besser aus', () => {
    const s = enemyUnit(c, 'soeldner', 25)
    const ohne = { ...s, effects: [] }
    const ziel = enemyUnit(c, 'soldat', 25)
    expect(forecast(ziel, s, 1).attacker.hit).toBe(forecast(ziel, ohne, 1).attacker.hit - 10)
  })

  it('„Das Drehbuch kennt dich“ wirkt gegen vorhersehbare Helden', () => {
    const g = enemyUnit(c, 'geschriebener_soldat', 10)
    const held = unitFromClass(c, 'Held', 'klingenlaeufer', enemyUnit(c, 'soeldner', 10).stats, 'eisenschwert')
    const normal = forecast(g, held, 1).attacker.hit
    expect(forecast(g, { ...held, predictable: true }, 1).attacker.hit).toBe(Math.min(100, normal + 30))
  })

  it('Kampfkunst aus Daten: Schildbrecher verhindert den Gegenangriff', () => {
    const soldat = enemyUnit(c, 'soldat', 10)
    const fc = forecast(soldat, enemyUnit(c, 'soeldner', 10), 1, { art: toArt(c.kampfkuenste.get('schildbrecher')!) })
    expect(fc.defender).toBeNull()
    expect(fc.art).toEqual({ id: 'schildbrecher', hb: 3 })
  })
})

describe('Referenzprüfung', () => {
  it('meldet unbekannte Vorgänger, Waffen und falsche Waffenarten', () => {
    const kaputt = {
      klassen: [...klassen, { ...klassen[2]!, id: 'kaputt', von: ['gibt_es_nicht'] }],
      waffen,
      gelaende,
      faehigkeiten,
      kampfkuenste,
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

describe('Erben (One-Shot, E-52)', () => {
  const c = loadCoreContent()

  it('alle vier laden und halten die Erschaffungsregeln ein', () => {
    expect([...c.figuren.keys()]).toEqual(['ysolde', 'bram', 'nima', 'tavi'])
  })

  it('Werte auf Stufe 38 entsprechen dem mit dem Autor abgestimmten Stand', () => {
    const s = (id: string) => figurEinheit(c, id).stats
    expect(s('ysolde')).toMatchObject({ hp: 49, cha: 45 })
    expect(s('bram')).toMatchObject({ hp: 71, def: 41 })
    expect(s('nima')).toMatchObject({ spd: 41, dex: 38 })
    expect(s('tavi')).toMatchObject({ mag: 39, lck: 35 })
  })

  it('Meisterungen der früheren Klassen und Waffenrang-Fähigkeiten sind dabei', () => {
    const f = figurFaehigkeiten(c, 'bram')
    expect(f).toEqual(expect.arrayContaining(['laterne_der_ewigen_flamme', 'zaehigkeit', 'lanzenfokus', 'standhalten', 'rang_lanze_c', 'rang_schwert_c']))
    expect(f).not.toContain('grosser_schild') // Bastion-Meisterung noch nicht gelernt
  })

  it('Bram führt Jorins Großschwert als Bastion', () => {
    expect(figurEinheit(c, 'bram').weapon?.id).toBe('jorins_grossschwert')
  })

  it('„Unberechenbar“ hebt „Das Drehbuch kennt dich“ gegen Nima fast auf', () => {
    const g = enemyUnit(c, 'geschriebener_soldat', 38)
    const nima = figurEinheit(c, 'nima')
    const normal = forecast(g, nima, 1).attacker.hit
    expect(forecast(g, { ...nima, predictable: true }, 1).attacker.hit).toBe(normal + 10)
  })

  it('meldet Verstöße gegen die Erschaffungsregeln', () => {
    const kaputt = { ...erben[0]!, id: 'kaputt', wachstum: { ...erben[0]!.wachstum, cha: 95 } }
    expect(() => loadContent({ klassen, waffen, gelaende, gegner, faehigkeiten, kampfkuenste, figuren: [kaputt] })).toThrow(/Wachstum/)
  })
})

describe('Karten und Begegnungen (One-Shot)', () => {
  const c = loadCoreContent()
  const erbenStufen = [38, 38, 38, 38]

  it('laden die vier One-Shot-Karten und -Begegnungen (eigene Werkstatt-Inhalte dürfen dazukommen)', () => {
    expect([...c.karten.keys()]).toEqual(expect.arrayContaining(['kammer_unterbruecke', 'mittelbogen_oneshot', 'momentinseln', 'traeumergaerten']))
    expect([...c.begegnungen.keys()].filter((id) => id.startsWith('oneshot_'))).toHaveLength(4)
  })

  it('Budgets liegen im Ziel (08 §5): Akt 1 mittel, Akt 2 Boss', () => {
    const a1 = begegnungsBudget(c, 'oneshot_akt1_geschriebene', erbenStufen).verhaeltnis
    const a2 = begegnungsBudget(c, 'oneshot_akt2_herold', erbenStufen).verhaeltnis
    const a2b = begegnungsBudget(c, 'oneshot_akt2_unterbruecke', erbenStufen).verhaeltnis
    expect(a1).toBeGreaterThan(1.1)
    expect(a1).toBeLessThan(1.45)
    expect(a2).toBeGreaterThan(1.8)
    expect(a2).toBeLessThan(2.1)
    expect(a2b).toBeCloseTo(a2, 1)
  })

  it('Träumergärten: Infanterie (Mov 5) braucht ~5 Runden quer über die Karte, Erstkontakt nach ~3 (07 §5)', () => {
    const grid = movementGrid(c, 'traeumergaerten')
    const kosten = reachableCells(grid, { x: 0, y: 9 }, 99, 'infanterie')
    expect(kosten.get('10,0')).toBeGreaterThan(20) // Turmtor
    expect(kosten.get('10,0')).toBeLessThanOrEqual(30)
    expect(kosten.get('10,4')).toBeLessThanOrEqual(16) // Treppenfuß (Vollstrecker)
  })

  it('Kammer: Hängestege tragen keine Reiter, Infanterie kommt von B nach C', () => {
    const grid = movementGrid(c, 'kammer_unterbruecke')
    expect(reachableCells(grid, { x: 13, y: 2 }, 20, 'infanterie').has('12,10')).toBe(true)
    expect(reachableCells(grid, { x: 13, y: 2 }, 20, 'beritten').has('12,10')).toBe(false)
  })

  it('Momentinseln: zu Fuß kommt niemand von Insel 2 zu Insel 5 (nur springen), Flieger schon', () => {
    const grid = movementGrid(c, 'momentinseln')
    expect(reachableCells(grid, { x: 6, y: 11 }, 30, 'infanterie').has('9,1')).toBe(false)
    expect(reachableCells(grid, { x: 6, y: 11 }, 30, 'flieger').has('9,1')).toBe(true)
  })

  it('meldet Gegner auf unbetretbaren Feldern', () => {
    const { karten, begegnungen } = ladeInhalte()
    const kaputt = { ...(begegnungen[0] as object), id: 'kaputt', gegner: [{ vorlage: 'geschriebener_soldat', stufe: 35, feld: [0, 0] as [number, number] }] }
    expect(() => loadContent({ klassen, waffen, gelaende, gegner, faehigkeiten, kampfkuenste, karten, begegnungen: [kaputt] })).toThrow(/nicht betretbar/)
  })
})

describe('Inhalte als Dateien (E-66)', () => {
  const neuerOrdner = async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    return mkdtempSync(join(tmpdir(), 'faden-inhalte-'))
  }

  it('schreiben → lesen ergibt dasselbe; Koordinaten und Kartenzeilen bleiben einzeilig', async () => {
    const { inhaltSchreiben, ladeInhalte: lade } = await import('./dateien.ts')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const ordner = await neuerOrdner()
    const karte = (ladeInhalte().karten as Array<{ id: string }>).find((k) => k.id === 'traeumergaerten')!
    inhaltSchreiben(ordner, 'karten', karte.id, karte)
    expect(lade(ordner).karten).toEqual([karte])
    const text = readFileSync(join(ordner, 'karten', 'traeumergaerten.json'), 'utf8')
    expect(text).toContain('"~~~~~~~~~FFF~~~~~~~~~",')
    expect(text).toContain('[10, 0]')
  })

  it('lehnt IDs mit Pfadzeichen ab und löscht nur vorhandene Dateien', async () => {
    const { inhaltSchreiben, inhaltLoeschen } = await import('./dateien.ts')
    const ordner = await neuerOrdner()
    expect(() => inhaltSchreiben(ordner, 'karten', '../boese', {})).toThrow(/Ungültige ID/)
    expect(() => inhaltSchreiben(ordner, 'karten', 'Gross', {})).toThrow(/Ungültige ID/)
    expect(inhaltLoeschen(ordner, 'karten', 'gibtsnicht')).toBe(false)
    inhaltSchreiben(ordner, 'karten', 'weg', { id: 'weg' })
    expect(inhaltLoeschen(ordner, 'karten', 'weg')).toBe(true)
  })

  it('meldet eine Datei, deren ID nicht zum Dateinamen passt', async () => {
    const { ladeInhalte: lade } = await import('./dateien.ts')
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const ordner = await neuerOrdner()
    mkdirSync(join(ordner, 'karten'))
    writeFileSync(join(ordner, 'karten', 'a.json'), '{"id":"b"}')
    expect(() => lade(ordner)).toThrow(/passt nicht/)
  })
})
