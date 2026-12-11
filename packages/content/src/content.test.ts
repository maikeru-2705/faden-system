import { describe, expect, it } from 'vitest'
import { MOVEMENT_TYPES, forecast, reachableCells } from '@faden/rules'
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
type Entry = { id: string; growthRates: Record<string, number> } & Record<string, unknown>
const {
  characters: heirs,
  enemies: enemy,
  categories: categories,
} = loadContentFiles() as unknown as { characters: Entry[]; enemies: Entry[]; categories: unknown[] }

describe('Kerndaten', () => {
  const c = loadCoreContent()

  it('laden ohne Fehler', () => {
    expect(c.classes.size).toBeGreaterThanOrEqual(45)
    expect(c.weapons.size).toBeGreaterThan(30)
    expect(c.terrain.size).toBe(15)
    expect(c.enemies.size).toBeGreaterThan(15)
  })

  it('spielbare Klassen haben die Bewegung ihrer Bewegungsart (01 §4.1)', () => {
    for (const k of [...c.classes.values()].filter((k) => k.playable)) {
      if (k.movementType === 'cavalry' || k.movementType === 'flier') expect(k.mov).toBeGreaterThanOrEqual(7)
      if (k.movementType === 'armored') expect(k.mov).toBeLessThanOrEqual(5)
    }
  })

  it('Gelände: Flieger überall 1 außer Mauer, Reiter im Wald langsamer', () => {
    for (const g of c.terrain.values()) {
      if (g.id !== 'mauer') expect(g.cost.flier).toBe(1)
    }
    const forest = c.terrain.get('wald')!
    expect(forest.cost.cavalry).toBeGreaterThan(forest.cost.infantry!)
  })

  it('Gegnervorlagen wechseln Klasse und Waffe mit der Stufe', () => {
    const s1 = enemyUnit(c, 'soldat', 1)
    const s25 = enemyUnit(c, 'soldat', 25)
    expect(s1.movement).toBe('infantry')
    expect(s25.movement).toBe('armored')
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
    for (const k of [...c.classes.values()].filter((k) => k.playable)) {
      expect(k.archetype, k.id).toBeDefined()
      expect(k.mastery ?? k.masterArt, k.id).toBeDefined()
      if (k.ability) expect(c.abilities.get(k.ability), k.id).toBeDefined()
      if (k.level === 'beginner' && k.ability) expect(['lied'], k.id).toContain(k.ability)
    }
    expect(c.classes.get('klingenheilige')).toMatchObject({ masterArt: 'astra', artSlots: 3 })
    expect(c.classes.get('unbeugsamer')?.archetype).toContain('Schlossritter')
  })

  it('Kampftechniken (E-117): nur physische Waffen, jede mit Herkunft; je Waffe D bis A vorhanden', () => {
    for (const k of c.combatArts.values()) {
      expect(['sword', 'lance', 'axe', 'bow', 'fist'], k.id).toContain(k.kind)
      expect(k.origin, k.id).toMatch(/FW/)
    }
    for (const kind of ['sword', 'lance', 'axe', 'bow', 'fist']) {
      const ranks = new Set([...c.combatArts.values()].filter((k) => k.kind === kind && !k.masteryOnly).map((k) => k.rank))
      expect([...ranks].sort(), kind).toEqual(['A', 'B', 'C', 'D', 'S'])
    }
    expect(c.combatArts.get('zornesschlag')).toMatchObject({ rank: 'D', uses: 2, mt: 4, hit: 10 })
    expect(c.combatArts.get('astra')).toMatchObject({ strikes: { count: 5, percent: 50 }, noFollowUp: true, masteryOnly: true })
  })

  it('Waffenrang-Fähigkeiten folgen der Linie (Treffer +3 … Treffer/Ausweichen +10, Angriff +3)', () => {
    expect(c.abilities.get('rang_schwert_d')?.effects).toEqual([{ type: 'combat', bonus: { hit: 3 }, condition: { weaponType: ['sword'] } }])
    expect(c.abilities.get('rang_axt_s')?.effects).toEqual([{ type: 'combat', bonus: { hit: 10, avoid: 10, atk: 3 }, condition: { weaponType: ['axe'] } }])
  })

  it('je Waffenart eine Waffenrang-Fähigkeit auf D, C, B, A, S', () => {
    for (const kind of ['sword', 'lance', 'axe', 'bow', 'fist', 'wish_magic', 'will_magic', 'staff'] as const) {
      const ranks = [...c.abilities.values()]
        .filter((s) => s.weaponRank?.kind === kind)
        .map((s) => s.weaponRank!.rank)
        .sort()
      expect(ranks, kind).toEqual(['A', 'B', 'C', 'D', 'S'])
    }
  })

  it('Gelerntes (E-111, E-117): Techniken nach Rang, Astra nur über die Meisterung; Erben haben gültige Slots', () => {
    const chr = { path: ['rekrut', 'speertraeger', 'reiter'], ranks: { lance: 'C' as const }, extraAbilities: [] }
    expect(learnedArts(c, chr)).toEqual(expect.arrayContaining(['sturmlanze', 'fliessende_lanze', 'windspeer', 'schneller_stoss']))
    expect(learnedArts(c, chr)).not.toContain('vorhutspeer')
    expect(learnedAbilities(c, chr)).toEqual(expect.arrayContaining(['kampfgrundlagen', 'verteidigungsgrundlagen', 'rang_lanze_c', 'rang_lanze_d']))
    const master = {
      path: ['rekrut', 'klingenlaeufer', 'klingentaenzer', 'schwertmeister', 'klingenheilige'],
      ranks: { sword: 'S' as const },
      extraAbilities: [],
    }
    expect(learnedArts(c, master)).not.toContain('astra')
    expect(learnedArts(c, master, [...master.path])).toContain('astra')
    for (const id of ['ysolde', 'bram', 'nima', 'tavi']) {
      const f = c.characters.get(id)!
      expect(f.equipped!.length, id).toBeLessThanOrEqual(5)
      expect(characterAbilities(c, id), id).toEqual(expect.arrayContaining([f.personal, ...f.equipped!]))
    }
  })

  it('ausgerüstete Fähigkeit, die nicht gelernt ist, ist ein Datenfehler', () => {
    const raw = coreWithCharacters()
    const characters = (raw.characters as Array<Record<string, unknown>>).map((f) => (f.id === 'bram' ? { ...f, equipped: ['crescendo'] } : f))
    expect(() => loadContent({ ...raw, characters: characters })).toThrow(/crescendo ist nicht gelernt/)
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
    const fc = forecast(soldier, enemyUnit(c, 'soeldner', 10), 1, { kind: toArt(c.combatArts.get('sturmlanze')!) })
    expect(fc.kind).toEqual({ id: 'sturmlanze', uses: 2 })
    expect(fc.attacker.hit).toBe(Math.min(100, without.attacker.hit + 10))
  })
})

describe('Referenzprüfung', () => {
  it('meldet unbekannte Vorgänger, Waffen und falsche Waffenarten', () => {
    const broken = {
      classes: [...classes, { ...classes[2]!, id: 'kaputt', from: ['does_not_exist'] }],
      weapons: weapons,
      terrain: terrain,
      abilities: abilities,
      combatArts: combatArts,
      categories: categories,
      enemies: [...enemy, { ...enemy[0]!, id: 'falsch', line: [{ fromLevel: 1, classId: 'rekrut', weapon: 'funke' }] }],
    }
    try {
      loadContent(broken)
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError)
      const p = (e as ContentError).problems.join('\n')
      expect(p).toContain('unbekannter Vorgänger does_not_exist')
      expect(p).toContain('kann Funke (Wunschmagie) nicht führen')
    }
  })

  it('every tag an ability, technique or weapon looks for is a tag some unit can have', () => {
    // Tags are plain strings; a typo or a missed rename makes an effect silently never apply
    const files = loadContentFiles()
    const unitTags = new Set<string>([
      ...MOVEMENT_TYPES,
      'torpid', // added in play to units with torpor (game/einheiten.ts)
      ...classes.flatMap((k) => k.tags ?? []),
      ...[...files.enemies, ...files.characters].flatMap((x) => (x as { tags?: string[] }).tags ?? []),
    ])
    const wanted = new Map<string, string>()
    const scan = (x: unknown, where: string) => {
      if (Array.isArray(x)) x.forEach((y) => scan(y, where))
      else if (x && typeof x === 'object')
        for (const [k, v] of Object.entries(x)) {
          if (['targetTags', 'effectiveAgainst', 'superEffectiveAgainst', 'enemyTags'].includes(k) && Array.isArray(v))
            for (const t of v) wanted.set(String(t), where)
          else scan(v, where)
        }
    }
    for (const x of [...abilities, ...combatArts, ...weapons]) scan(x, x.id)
    expect([...wanted].filter(([t]) => !unitTags.has(t))).toEqual([])
  })
})

describe('Erben (One-Shot, E-52)', () => {
  const c = loadCoreContent()

  it('alle vier laden und halten die Erschaffungsregeln ein', () => {
    expect([...c.characters.keys()].sort()).toEqual(['bram', 'jorin', 'lio', 'nima', 'tavi', 'ysolde'])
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
    const broken = { ...heirs[0]!, id: 'kaputt', growthRates: { ...heirs[0]!.growthRates, cha: 95 } }
    expect(() =>
      loadContent({
        classes: classes,
        weapons: weapons,
        terrain: terrain,
        enemies: enemy,
        abilities: abilities,
        combatArts: combatArts,
        categories: categories,
        characters: [broken],
      }),
    ).toThrow(/Wachstum/)
  })
})

describe('Karten und Begegnungen (One-Shot)', () => {
  const c = loadCoreContent()
  const heirLevels = [38, 38, 38, 38]

  it('laden die vier One-Shot-Karten und -Begegnungen (eigene Werkstatt-Inhalte dürfen dazukommen)', () => {
    expect([...c.maps.keys()]).toEqual(expect.arrayContaining(['kammer_unterbruecke', 'mittelbogen_oneshot', 'momentinseln', 'traeumergaerten']))
    expect([...c.encounters.keys()].filter((id) => id.startsWith('oneshot_'))).toHaveLength(4)
  })

  it('Budgets liegen im Ziel (08 §5): Akt 1 mittel, Akt 2 Boss', () => {
    const a1 = encounterBudget(c, 'oneshot_akt1_geschriebene', heirLevels).ratio
    const a2 = encounterBudget(c, 'oneshot_akt2_herold', heirLevels).ratio
    const a2b = encounterBudget(c, 'oneshot_akt2_unterbruecke', heirLevels).ratio
    expect(a1).toBeGreaterThan(1.1)
    expect(a1).toBeLessThan(1.45)
    expect(a2).toBeGreaterThan(1.8)
    expect(a2).toBeLessThan(2.1)
    expect(a2b).toBeCloseTo(a2, 1)
  })

  it('Träumergärten: Infanterie (Mov 5) braucht ~5 Runden quer über die Karte, Erstkontakt nach ~3 (07 §5)', () => {
    const grid = movementGrid(c, 'traeumergaerten')
    const cost = reachableCells(grid, { x: 0, y: 9 }, 99, 'infantry')
    expect(cost.get('10,0')).toBeGreaterThan(20) // Turmtor
    expect(cost.get('10,0')).toBeLessThanOrEqual(30)
    expect(cost.get('10,4')).toBeLessThanOrEqual(16) // Treppenfuß (Vollstrecker)
  })

  it('Kammer: Hängestege tragen keine Reiter, Infanterie kommt von B nach C', () => {
    const grid = movementGrid(c, 'kammer_unterbruecke')
    expect(reachableCells(grid, { x: 13, y: 2 }, 20, 'infantry').has('12,10')).toBe(true)
    expect(reachableCells(grid, { x: 13, y: 2 }, 20, 'cavalry').has('12,10')).toBe(false)
  })

  it('Momentinseln: zu Fuß kommt niemand von Insel 2 zu Insel 5 (nur springen), Flieger schon', () => {
    const grid = movementGrid(c, 'momentinseln')
    expect(reachableCells(grid, { x: 6, y: 11 }, 30, 'infantry').has('9,1')).toBe(false)
    expect(reachableCells(grid, { x: 6, y: 11 }, 30, 'flier').has('9,1')).toBe(true)
  })

  it('meldet Gegner auf unbetretbaren Feldern', () => {
    const { maps: maps, encounters: encounters } = loadContentFiles()
    const broken = { ...(encounters[0] as object), id: 'kaputt', enemies: [{ template: 'geschriebener_soldat', level: 35, tile: [0, 0] as [number, number] }] }
    expect(() =>
      loadContent({
        classes: classes,
        weapons: weapons,
        terrain: terrain,
        enemies: enemy,
        abilities: abilities,
        combatArts: combatArts,
        categories: categories,
        maps: maps,
        encounters: [broken],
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
    mkdirSync(join(dir, 'maps'))
    writeFileSync(join(dir, 'maps', 'a.json'), '{"id":"b"}')
    expect(() => load(dir)).toThrow(/passt nicht/)
  })
})

describe('Begleiter Lio und Jorin (E-129)', () => {
  const raw = coreWithCharacters()
  for (const [id, states] of Object.entries(companionLevels)) {
    for (const gameState of states) {
      it(`${id} auf Stufe ${gameState.level} (${gameState.when}) ist regelgerecht`, () => {
        const characters = (raw.characters as Array<{ id: string }>).map((f) => (f.id === id ? companionsOn(f as never, gameState) : f))
        const c = loadContent({ ...raw, characters: characters })
        expect(c.characters.get(id)!.level).toBe(gameState.level)
        expect(c.characters.get(id)!.companion).toBe(true)
        expect(characterAbilities(c, id)).toContain('halt_der_ersten')
      })
    }
  }
})
