import { describe, expect, it } from 'vitest'
import { forecast, reachableCells } from '@faden/rules'
import { companionsOn, companionLevels } from './data/begleiter.ts'
import { abilities } from './data/faehigkeiten.ts'
import { combatArts } from './data/kampfkuenste.ts'
import { terrain } from './data/gelaende.ts'
import { classes } from './data/klassen.ts'
import { weapons } from './data/waffen.ts'
import { encounterBudget, movementGrid } from './encounters.ts'
import { ContentError, loadContent } from './registry.ts'
import { coreWithCharacters, loadContentFiles, loadCoreContent } from './dateien.ts'
import { enemyUnit, characterUnit, characterAbilities, learnedAbilities, learnedArts, toArt, unitFromClass } from './units.ts'

// Erben, Begleiter, Gegnervorlagen und Kategorien liegen seit E-135 in inhalte/
type Entry = { id: string; wachstum: Record<string, number> } & Record<string, unknown>
const { figuren: heirs, gegner: enemy, kategorien: categories } = loadContentFiles() as unknown as { figuren: Entry[]; gegner: Entry[]; kategorien: unknown[] }

describe('Kerndaten', () => {
  const c = loadCoreContent()

  it('laden ohne Fehler', () => {
    expect(c.klassen.size).toBeGreaterThanOrEqual(45)
    expect(c.waffen.size).toBeGreaterThan(30)
    expect(c.gelaende.size).toBe(15)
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
    const forest = c.gelaende.get('wald')!
    expect(forest.kosten.beritten).toBeGreaterThan(forest.kosten.infanterie!)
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
    const soldier = enemyUnit(c, 'soldat', 22)
    const ritter = enemyUnit(c, 'ritter', 22)
    const archer = enemyUnit(c, 'bogenschuetze', 22)
    const flier = enemyUnit(c, 'flieger', 22)
    expect(forecast(soldier, ritter, 1).attacker.effectiveness).toBe(2)
    expect(forecast(archer, flier, 2).attacker.effectiveness).toBe(3)
  })
})

describe('Fähigkeiten und Kampfkünste', () => {
  const c = loadCoreContent()

  it('jede spielbare Klasse hat ein Vorbild und eine Meisterung; Anfänger haben keine Klassenfähigkeit außer Lied/Tiergestalt (E-117)', () => {
    for (const k of [...c.klassen.values()].filter((k) => k.spielbar)) {
      expect(k.vorbild, k.id).toBeDefined()
      expect(k.meisterung ?? k.meisterKunst, k.id).toBeDefined()
      if (k.faehigkeit) expect(c.faehigkeiten.get(k.faehigkeit), k.id).toBeDefined()
      if (k.stufe === 'anfaenger' && k.faehigkeit) expect(['lied'], k.id).toContain(k.faehigkeit)
    }
    expect(c.klassen.get('klingenheilige')).toMatchObject({ meisterKunst: 'astra', kunstSlots: 3 })
    expect(c.klassen.get('unbeugsamer')?.vorbild).toContain('Schlossritter')
  })

  it('Kampftechniken (E-117): nur physische Waffen, jede mit Herkunft; je Waffe D bis A vorhanden', () => {
    for (const k of c.kampfkuenste.values()) {
      expect(['schwert', 'lanze', 'axt', 'bogen', 'faust'], k.id).toContain(k.art)
      expect(k.herkunft, k.id).toMatch(/FW/)
    }
    for (const kind of ['schwert', 'lanze', 'axt', 'bogen', 'faust']) {
      const ranks = new Set([...c.kampfkuenste.values()].filter((k) => k.art === kind && !k.nurMeisterung).map((k) => k.rang))
      expect([...ranks].sort(), kind).toEqual(['A', 'B', 'C', 'D', 'S'])
    }
    expect(c.kampfkuenste.get('zornesschlag')).toMatchObject({ rang: 'D', hb: 2, mt: 4, hit: 10 })
    expect(c.kampfkuenste.get('astra')).toMatchObject({ schlaege: { anzahl: 5, prozent: 50 }, keinNachsetzen: true, nurMeisterung: true })
  })

  it('Waffenrang-Fähigkeiten folgen der Linie (Treffer +3 … Treffer/Ausweichen +10, Angriff +3)', () => {
    expect(c.faehigkeiten.get('rang_schwert_d')?.effekte).toEqual([{ typ: 'kampf', bonus: { hit: 3 }, bedingung: { waffenart: ['schwert'] } }])
    expect(c.faehigkeiten.get('rang_axt_s')?.effekte).toEqual([{ typ: 'kampf', bonus: { hit: 10, avoid: 10, atk: 3 }, bedingung: { waffenart: ['axt'] } }])
  })

  it('je Waffenart eine Waffenrang-Fähigkeit auf D, C, B, A, S', () => {
    for (const kind of ['schwert', 'lanze', 'axt', 'bogen', 'faust', 'wunschmagie', 'willensmagie', 'stab'] as const) {
      const ranks = [...c.faehigkeiten.values()]
        .filter((s) => s.waffenrang?.art === kind)
        .map((s) => s.waffenrang!.rang)
        .sort()
      expect(ranks, kind).toEqual(['A', 'B', 'C', 'D', 'S'])
    }
  })

  it('Gelerntes (E-111, E-117): Techniken nach Rang, Astra nur über die Meisterung; Erben haben gültige Slots', () => {
    const chr = { pfad: ['rekrut', 'speertraeger', 'reiter'], raenge: { lanze: 'C' as const }, zusatzFaehigkeiten: [] }
    expect(learnedArts(c, chr)).toEqual(expect.arrayContaining(['sturmlanze', 'fliessende_lanze', 'windspeer', 'schneller_stoss']))
    expect(learnedArts(c, chr)).not.toContain('vorhutspeer')
    expect(learnedAbilities(c, chr)).toEqual(expect.arrayContaining(['kampfgrundlagen', 'verteidigungsgrundlagen', 'rang_lanze_c', 'rang_lanze_d']))
    const master = {
      pfad: ['rekrut', 'klingenlaeufer', 'klingentaenzer', 'schwertmeister', 'klingenheilige'],
      raenge: { schwert: 'S' as const },
      zusatzFaehigkeiten: [],
    }
    expect(learnedArts(c, master)).not.toContain('astra')
    expect(learnedArts(c, master, [...master.pfad])).toContain('astra')
    for (const id of ['ysolde', 'bram', 'nima', 'tavi']) {
      const f = c.figuren.get(id)!
      expect(f.ausgeruestet!.length, id).toBeLessThanOrEqual(5)
      expect(characterAbilities(c, id), id).toEqual(expect.arrayContaining([f.persoenlich, ...f.ausgeruestet!]))
    }
  })

  it('ausgerüstete Fähigkeit, die nicht gelernt ist, ist ein Datenfehler', () => {
    const raw = coreWithCharacters()
    const characters = (raw.figuren as Array<Record<string, unknown>>).map((f) => (f.id === 'bram' ? { ...f, ausgeruestet: ['crescendo'] } : f))
    expect(() => loadContent({ ...raw, figuren: characters })).toThrow(/crescendo ist nicht gelernt/)
  })

  it('Klassenfähigkeit wirkt: Klingentänzer-Söldner hat mit Schwert Krit +3', () => {
    const s = enemyUnit(c, 'soeldner', 25)
    const without = { ...s, effects: [] }
    const target = enemyUnit(c, 'soldat', 25)
    expect(forecast(s, target, 1).attacker.crit).toBe(forecast(without, target, 1).attacker.crit + 3)
  })

  it('„Das Drehbuch kennt dich“ wirkt gegen vorhersehbare Helden', () => {
    const g = enemyUnit(c, 'geschriebener_soldat', 10)
    const hero = unitFromClass(c, 'Held', 'klingenlaeufer', enemyUnit(c, 'soeldner', 10).stats, 'eisenschwert')
    const normal = forecast(g, hero, 1).attacker.hit
    expect(forecast(g, { ...hero, predictable: true }, 1).attacker.hit).toBe(Math.min(100, normal + 30))
  })

  it('Kampftechnik aus Daten: Sturmlanze kostet 2 Haltbarkeit und gibt Treffer +10 nur dem ersten Schlag', () => {
    const soldier = enemyUnit(c, 'soldat', 10)
    const without = forecast(soldier, enemyUnit(c, 'soeldner', 10), 1)
    const fc = forecast(soldier, enemyUnit(c, 'soeldner', 10), 1, { art: toArt(c.kampfkuenste.get('sturmlanze')!) })
    expect(fc.art).toEqual({ id: 'sturmlanze', hb: 2 })
    expect(fc.attacker.hit).toBe(Math.min(100, without.attacker.hit + 10))
  })
})

describe('Referenzprüfung', () => {
  it('meldet unbekannte Vorgänger, Waffen und falsche Waffenarten', () => {
    const broken = {
      klassen: [...classes, { ...classes[2]!, id: 'kaputt', von: ['gibt_es_nicht'] }],
      waffen: weapons,
      gelaende: terrain,
      faehigkeiten: abilities,
      kampfkuenste: combatArts,
      kategorien: categories,
      gegner: [...enemy, { ...enemy[0]!, id: 'falsch', linie: [{ abStufe: 1, klasse: 'rekrut', waffe: 'funke' }] }],
    }
    try {
      loadContent(broken)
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
    expect([...c.figuren.keys()].sort()).toEqual(['bram', 'jorin', 'lio', 'nima', 'tavi', 'ysolde'])
  })

  it('Werte auf Stufe 38 entsprechen dem mit dem Autor abgestimmten Stand', () => {
    const s = (id: string) => characterUnit(c, id).stats
    expect(s('ysolde')).toMatchObject({ hp: 49, cha: 45 })
    expect(s('bram')).toMatchObject({ hp: 68, def: 42 }) // E-123: Wächterpflicht statt Unerschütterlich (kein Def +5); Verteidigungsgrundlagen Def +1
    expect(s('nima')).toMatchObject({ str: 21, spd: 36, dex: 42 }) // E-126: Scharfschützin statt Schattenklinge
    expect(s('tavi')).toMatchObject({ hp: 51, mag: 40, res: 32, lck: 35 }) // E-120: wieder Sternenleser; Magiegrundlagen; E-123: Gnadenlicht statt Glück des Abenteurers (kein Lck +3)
  })

  it('Meisterungen der früheren Klassen und Waffenrang-Fähigkeiten sind dabei', () => {
    const f = characterAbilities(c, 'bram')
    expect(f).toEqual(
      expect.arrayContaining(['waechterpflicht', 'vergeltungsschlag_plus', 'abwehrhaltung_5', 'laterne_der_ewigen_flamme', 'grosser_konter', 'rang_lanze_b']),
    )
    expect(f).not.toContain('gezielter_konter') // Bastion-Meisterung noch nicht gelernt
    // Die Laterne wirkt als Talisman nur, solange Bram sie trägt
    expect(characterAbilities(c, 'bram', ['silberlanze'])).not.toContain('laterne_der_ewigen_flamme')
    // Lore gilt immer, ohne Slot
    expect(characterAbilities(c, 'nima')).toContain('unberechenbar')
  })

  it('Bram führt Jorins Großschwert als Bastion', () => {
    expect(characterUnit(c, 'bram').weapon?.id).toBe('jorins_grossschwert')
  })

  it('„Unberechenbar“ hebt „Das Drehbuch kennt dich“ gegen Nima fast auf', () => {
    const g = enemyUnit(c, 'geschriebener_soldat', 38)
    const nima = characterUnit(c, 'nima')
    const normal = forecast(g, nima, 1).attacker.hit
    expect(forecast(g, { ...nima, predictable: true }, 1).attacker.hit).toBe(normal + 10)
  })

  it('meldet Verstöße gegen die Erschaffungsregeln', () => {
    const broken = { ...heirs[0]!, id: 'kaputt', wachstum: { ...heirs[0]!.wachstum, cha: 95 } }
    expect(() =>
      loadContent({
        klassen: classes,
        waffen: weapons,
        gelaende: terrain,
        gegner: enemy,
        faehigkeiten: abilities,
        kampfkuenste: combatArts,
        kategorien: categories,
        figuren: [broken],
      }),
    ).toThrow(/Wachstum/)
  })
})

describe('Karten und Begegnungen (One-Shot)', () => {
  const c = loadCoreContent()
  const heirLevels = [38, 38, 38, 38]

  it('laden die vier One-Shot-Karten und -Begegnungen (eigene Werkstatt-Inhalte dürfen dazukommen)', () => {
    expect([...c.karten.keys()]).toEqual(expect.arrayContaining(['kammer_unterbruecke', 'mittelbogen_oneshot', 'momentinseln', 'traeumergaerten']))
    expect([...c.begegnungen.keys()].filter((id) => id.startsWith('oneshot_'))).toHaveLength(4)
  })

  it('Budgets liegen im Ziel (08 §5): Akt 1 mittel, Akt 2 Boss', () => {
    const a1 = encounterBudget(c, 'oneshot_akt1_geschriebene', heirLevels).verhaeltnis
    const a2 = encounterBudget(c, 'oneshot_akt2_herold', heirLevels).verhaeltnis
    const a2b = encounterBudget(c, 'oneshot_akt2_unterbruecke', heirLevels).verhaeltnis
    expect(a1).toBeGreaterThan(1.1)
    expect(a1).toBeLessThan(1.45)
    expect(a2).toBeGreaterThan(1.8)
    expect(a2).toBeLessThan(2.1)
    expect(a2b).toBeCloseTo(a2, 1)
  })

  it('Träumergärten: Infanterie (Mov 5) braucht ~5 Runden quer über die Karte, Erstkontakt nach ~3 (07 §5)', () => {
    const grid = movementGrid(c, 'traeumergaerten')
    const cost = reachableCells(grid, { x: 0, y: 9 }, 99, 'infanterie')
    expect(cost.get('10,0')).toBeGreaterThan(20) // Turmtor
    expect(cost.get('10,0')).toBeLessThanOrEqual(30)
    expect(cost.get('10,4')).toBeLessThanOrEqual(16) // Treppenfuß (Vollstrecker)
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
    const { karten: maps, begegnungen: encounters } = loadContentFiles()
    const broken = { ...(encounters[0] as object), id: 'kaputt', gegner: [{ vorlage: 'geschriebener_soldat', stufe: 35, feld: [0, 0] as [number, number] }] }
    expect(() =>
      loadContent({
        klassen: classes,
        waffen: weapons,
        gelaende: terrain,
        gegner: enemy,
        faehigkeiten: abilities,
        kampfkuenste: combatArts,
        kategorien: categories,
        karten: maps,
        begegnungen: [broken],
      }),
    ).toThrow(/nicht betretbar/)
  })
})

describe('Inhalte im alten Ordnerformat (E-66, Umzug E-141)', () => {
  const newDir = async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    return mkdtempSync(join(tmpdir(), 'faden-inhalte-'))
  }

  it('meldet eine Datei, deren ID nicht zum Dateinamen passt', async () => {
    const { loadContentFiles: load } = await import('./dateien.ts')
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = await newDir()
    mkdirSync(join(dir, 'karten'))
    writeFileSync(join(dir, 'karten', 'a.json'), '{"id":"b"}')
    expect(() => load(dir)).toThrow(/passt nicht/)
  })
})

describe('Begleiter Lio und Jorin (E-129)', () => {
  const raw = coreWithCharacters()
  for (const [id, states] of Object.entries(companionLevels)) {
    for (const gameState of states) {
      it(`${id} auf Stufe ${gameState.stufe} (${gameState.wann}) ist regelgerecht`, () => {
        const characters = (raw.figuren as Array<{ id: string }>).map((f) => (f.id === id ? companionsOn(f as never, gameState) : f))
        const c = loadContent({ ...raw, figuren: characters })
        expect(c.figuren.get(id)!.stufe).toBe(gameState.stufe)
        expect(c.figuren.get(id)!.begleiter).toBe(true)
        expect(characterAbilities(c, id)).toContain('halt_der_ersten')
      })
    }
  }
})
