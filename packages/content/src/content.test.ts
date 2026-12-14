import { describe, expect, it } from 'vitest'
import { MOVEMENT_TYPES, forecast, hitRate, reachableCells } from '@faden/rules'
import { companionsOn, companionLevels } from './plugins/faden/companions.ts'
import { abilities } from './data/abilities.ts'
import { combatArts } from './data/combatArts.ts'
import { terrain } from './data/terrain.ts'
import { classes } from './data/classes.ts'
import { weapons } from './data/weapons.ts'
import { encounterBudget, movementGrid } from './encounters.ts'
import { ContentError, loadContent } from './registry.ts'
import { coreWithCharacters, loadContentFiles, loadCoreContent } from './contentFiles.ts'
import { enemyUnit, characterUnit, characterAbilities, learnedAbilities, learnedArts, toArt, unitFromClass } from './units.ts'

// Heirs, companions, enemy templates and categories have lived in inhalte/ since E-135
type Entry = { id: string; growthRates: Record<string, number> } & Record<string, unknown>
const { characters: heirs, enemies: enemy, categories } = loadContentFiles() as unknown as { characters: Entry[]; enemies: Entry[]; categories: unknown[] }

describe('Core data', () => {
  const c = loadCoreContent()

  it('load without errors', () => {
    expect(c.classes.size).toBeGreaterThanOrEqual(45)
    expect(c.weapons.size).toBeGreaterThan(30)
    expect(c.terrain.size).toBe(15)
    expect(c.enemies.size).toBeGreaterThan(15)
  })

  it('playable classes have the movement of their movement type (01 §4.1)', () => {
    for (const k of [...c.classes.values()].filter((k) => k.playable)) {
      if (k.movementType === 'cavalry' || k.movementType === 'flier') expect(k.mov).toBeGreaterThanOrEqual(7)
      if (k.movementType === 'armored') expect(k.mov).toBeLessThanOrEqual(5)
    }
  })

  it('Terrain: fliers cost 1 everywhere except walls, riders are slower in forest', () => {
    for (const g of c.terrain.values()) {
      if (g.id !== 'mauer') expect(g.cost.flier).toBe(1)
    }
    const forest = c.terrain.get('wald')!
    expect(forest.cost.cavalry).toBeGreaterThan(forest.cost.infantry!)
  })

  it('Enemy templates change class and weapon with the level', () => {
    const s1 = enemyUnit(c, 'soldat', 1)
    const s25 = enemyUnit(c, 'soldat', 25)
    expect(s1.movement).toBe('infantry')
    expect(s25.movement).toBe('armored')
    expect(s25.weapon?.id).toBe('stahllanze')
    expect(s25.stats.def).toBeGreaterThan(s1.stats.def)
  })

  it('Lances are effective against riders, bows super-effective against fliers', () => {
    const soldier = enemyUnit(c, 'soldat', 22)
    const ritter = enemyUnit(c, 'ritter', 22)
    const archer = enemyUnit(c, 'bogenschuetze', 22)
    const flier = enemyUnit(c, 'flieger', 22)
    expect(forecast(soldier, ritter, 1).attacker.effectiveness).toBe(2)
    expect(forecast(archer, flier, 2).attacker.effectiveness).toBe(3)
  })
})

describe('Abilities and combat arts', () => {
  const c = loadCoreContent()

  it('every playable class has a model and a mastery; beginners have no class ability except song/beast form (E-117)', () => {
    for (const k of [...c.classes.values()].filter((k) => k.playable)) {
      expect(k.archetype, k.id).toBeDefined()
      expect(k.mastery ?? k.masterArt, k.id).toBeDefined()
      for (const a of k.abilities) expect(c.abilities.get(a), k.id).toBeDefined()
      if (k.level === 'beginner') for (const a of k.abilities) expect(['lied'], k.id).toContain(a)
    }
    expect(c.classes.get('klingenheilige')).toMatchObject({ masterArt: 'astra', artSlots: 3 })
    expect(c.classes.get('unbeugsamer')?.archetype).toContain('Schlossritter')
  })

  it('Combat techniques (E-117): physical weapons only, each with an origin; D to A present for each weapon', () => {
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

  it('Weapon rank abilities follow the line (hit +3 … hit/evade +10, attack +3)', () => {
    expect(c.abilities.get('rang_schwert_d')?.effects).toEqual([{ type: 'combat', bonus: { hit: 3 }, condition: { weaponType: ['sword'] } }])
    expect(c.abilities.get('rang_axt_s')?.effects).toEqual([{ type: 'combat', bonus: { hit: 10, avoid: 10, atk: 3 }, condition: { weaponType: ['axe'] } }])
  })

  it('one weapon rank ability per weapon type at D, C, B, A, S', () => {
    for (const kind of ['sword', 'lance', 'axe', 'bow', 'fist', 'white_magic', 'black_magic', 'staff'] as const) {
      const ranks = [...c.abilities.values()]
        .filter((s) => s.weaponRank?.kind === kind)
        .map((s) => s.weaponRank!.rank)
        .sort()
      expect(ranks, kind).toEqual(['A', 'B', 'C', 'D', 'S'])
    }
  })

  it('Learned abilities (E-111, E-117): techniques by rank, Astra only through mastery; heirs have valid slots', () => {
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

  it('an equipped ability that is not learned is a data error', () => {
    const raw = coreWithCharacters()
    const characters = (raw.characters as Array<Record<string, unknown>>).map((f) => (f.id === 'bram' ? { ...f, equipped: ['crescendo'] } : f))
    expect(() => loadContent({ ...raw, characters })).toThrow(/crescendo ist nicht gelernt/)
  })

  it('class ability takes effect: Klingentänzer mercenary has crit +3 with a sword', () => {
    const s = enemyUnit(c, 'soeldner', 25)
    const without = { ...s, effects: [] }
    const target = enemyUnit(c, 'soldat', 25)
    expect(forecast(s, target, 1).attacker.crit).toBe(forecast(without, target, 1).attacker.crit + 3)
  })

  it('"Das Drehbuch kennt dich" works against predictable heroes', () => {
    const g = enemyUnit(c, 'geschriebener_soldat', 10)
    const hero = unitFromClass(c, 'Held', 'klingenlaeufer', enemyUnit(c, 'soeldner', 10).stats, 'eisenschwert')
    const normal = forecast(g, hero, 1).attacker.hit
    expect(forecast(g, { ...hero, predictable: true }, 1).attacker.hit).toBe(Math.min(100, normal + 30))
  })

  it('Combat technique from data: Sturmlanze costs 2 durability and gives hit +10 on the first strike only', () => {
    const soldier = enemyUnit(c, 'soldat', 10)
    const without = forecast(soldier, enemyUnit(c, 'soeldner', 10), 1)
    const fc = forecast(soldier, enemyUnit(c, 'soeldner', 10), 1, { kind: toArt(c.combatArts.get('sturmlanze')!) })
    expect(fc.kind).toEqual({ id: 'sturmlanze', uses: 2 })
    expect(fc.attacker.hit).toBe(Math.min(100, without.attacker.hit + 10))
  })
})

describe('Reference check', () => {
  it('reports unknown predecessors, weapons and wrong weapon types', () => {
    const broken = {
      classes: [...classes, { ...classes[2]!, id: 'kaputt', from: ['does_not_exist'] }],
      weapons,
      terrain,
      abilities,
      combatArts,
      categories,
      enemies: [...enemy, { ...enemy[0]!, id: 'falsch', line: [{ fromLevel: 1, classId: 'rekrut', weapon: 'funke' }] }],
    }
    try {
      loadContent(broken)
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError)
      const p = (e as ContentError).problems.join('\n')
      expect(p).toContain('unbekannter Vorgänger does_not_exist')
      expect(p).toContain('kann Funke (Weiße Magie) nicht führen')
    }
  })

  it('every tag an ability, technique or weapon looks for is a tag some unit can have', () => {
    // Tags are plain strings; a typo or a missed rename makes an effect silently never apply
    const files = loadContentFiles()
    const unitTags = new Set<string>([
      ...MOVEMENT_TYPES,
      'torpid', // added in play to units with torpor (game/units.ts)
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

describe('Class abilities and plus ranks (02 §6, §7)', () => {
  const c = loadCoreContent()
  it('a class can have several abilities; all are on while in the class, without a slot', () => {
    const bram = c.characters.get('bram')!
    const cls = c.classes.get(bram.path.at(-1)!)!
    const two = { ...c, classes: new Map(c.classes).set(cls.id, { ...cls, abilities: [...cls.abilities, 'lied'] }) }
    const all = characterAbilities(two, 'bram')
    for (const a of [...cls.abilities, 'lied']) expect(all).toContain(a)
    expect(learnedAbilities(two, bram)).not.toContain('lied')
  })

  it('plus ranks give +1 hit per plus step with that weapon kind', () => {
    const bram = c.characters.get('bram')!
    const kind = characterUnit(c, 'bram').weapon!.type
    const at = (r: string) => {
      const x = { ...c, characters: new Map(c.characters).set('bram', { ...bram, ranks: { ...bram.ranks, [kind]: r } }) }
      return hitRate(characterUnit(x, 'bram'))
    }
    expect(at('B+') - at('B')).toBe(1)
    expect(at('A+') - at('A')).toBe(1)
  })
})

describe('Heirs (one-shot, E-52)', () => {
  const c = loadCoreContent()

  it('all four load and follow the creation rules', () => {
    expect([...c.characters.keys()].sort()).toEqual(['bram', 'jorin', 'lio', 'nima', 'tavi', 'ysolde'])
  })

  it('Stats at level 38 match the state agreed with the author', () => {
    const s = (id: string) => characterUnit(c, id).stats
    expect(s('ysolde')).toMatchObject({ hp: 49, cha: 45 })
    expect(s('bram')).toMatchObject({ hp: 68, def: 42 }) // E-123: Wächterpflicht instead of Unerschütterlich (no Def +5); defense basics Def +1
    expect(s('nima')).toMatchObject({ str: 21, spd: 36, dex: 42 }) // E-126: Scharfschützin instead of Schattenklinge
    expect(s('tavi')).toMatchObject({ hp: 51, mag: 40, res: 32, lck: 35 }) // E-120: Sternenleser again; magic basics; E-123: Gnadenlicht instead of Glück des Abenteurers (no Lck +3)
  })

  it('masteries of the earlier classes and weapon rank abilities are included', () => {
    const f = characterAbilities(c, 'bram')
    expect(f).toEqual(
      expect.arrayContaining(['waechterpflicht', 'vergeltungsschlag_plus', 'abwehrhaltung_5', 'laterne_der_ewigen_flamme', 'grosser_konter', 'rang_lanze_b']),
    )
    expect(f).not.toContain('gezielter_konter') // Bastion mastery not learned yet
    // The lantern only works as a talisman while Bram carries it
    expect(characterAbilities(c, 'bram', ['silberlanze'])).not.toContain('laterne_der_ewigen_flamme')
    // Lore always applies, without a slot
    expect(characterAbilities(c, 'nima')).toContain('unberechenbar')
  })

  it("Bram wields Jorin's greatsword as Bastion", () => {
    expect(characterUnit(c, 'bram').weapon?.id).toBe('jorins_grossschwert')
  })

  it('"Unberechenbar" almost cancels "Das Drehbuch kennt dich" against Nima', () => {
    const g = enemyUnit(c, 'geschriebener_soldat', 38)
    const nima = characterUnit(c, 'nima')
    const normal = forecast(g, nima, 1).attacker.hit
    expect(forecast(g, { ...nima, predictable: true }, 1).attacker.hit).toBe(normal + 10)
  })

  it('reports violations of the creation rules', () => {
    const broken = { ...heirs[0]!, id: 'kaputt', growthRates: { ...heirs[0]!.growthRates, cha: 95 } }
    expect(() =>
      loadContent({
        classes,
        weapons,
        terrain,
        enemies: enemy,
        abilities,
        combatArts,
        categories,
        characters: [broken],
      }),
    ).toThrow(/Wachstum/)
  })
})

describe('Maps and encounters (one-shot)', () => {
  const c = loadCoreContent()
  const heirLevels = [38, 38, 38, 38]

  it('load the four one-shot maps and encounters (own workshop content may be added)', () => {
    expect([...c.maps.keys()]).toEqual(expect.arrayContaining(['kammer_unterbruecke', 'mittelbogen_oneshot', 'momentinseln', 'traeumergaerten']))
    expect([...c.encounters.keys()].filter((id) => id.startsWith('oneshot_'))).toHaveLength(4)
  })

  it('Budgets are on target (08 §5): act 1 medium, act 2 boss', () => {
    const a1 = encounterBudget(c, 'oneshot_akt1_geschriebene', heirLevels).ratio
    const a2 = encounterBudget(c, 'oneshot_akt2_herold', heirLevels).ratio
    const a2b = encounterBudget(c, 'oneshot_akt2_unterbruecke', heirLevels).ratio
    expect(a1).toBeGreaterThan(1.1)
    expect(a1).toBeLessThan(1.45)
    expect(a2).toBeGreaterThan(1.8)
    expect(a2).toBeLessThan(2.1)
    expect(a2b).toBeCloseTo(a2, 1)
  })

  it('Träumergärten: infantry (Mov 5) needs ~5 rounds across the map, first contact after ~3 (07 §5)', () => {
    const grid = movementGrid(c, 'traeumergaerten')
    const cost = reachableCells(grid, { x: 0, y: 9 }, 99, 'infantry')
    expect(cost.get('10,0')).toBeGreaterThan(20) // tower gate
    expect(cost.get('10,0')).toBeLessThanOrEqual(30)
    expect(cost.get('10,4')).toBeLessThanOrEqual(16) // foot of the stairs (Vollstrecker)
  })

  it('Kammer: hanging walkways do not carry riders, infantry gets from B to C', () => {
    const grid = movementGrid(c, 'kammer_unterbruecke')
    expect(reachableCells(grid, { x: 13, y: 2 }, 20, 'infantry').has('12,10')).toBe(true)
    expect(reachableCells(grid, { x: 13, y: 2 }, 20, 'cavalry').has('12,10')).toBe(false)
  })

  it('Momentinseln: nobody gets from island 2 to island 5 on foot (jumping only), fliers can', () => {
    const grid = movementGrid(c, 'momentinseln')
    expect(reachableCells(grid, { x: 6, y: 11 }, 30, 'infantry').has('9,1')).toBe(false)
    expect(reachableCells(grid, { x: 6, y: 11 }, 30, 'flier').has('9,1')).toBe(true)
  })

  it('reports enemies on impassable cells', () => {
    const { maps, encounters } = loadContentFiles()
    const broken = { ...(encounters[0] as object), id: 'kaputt', enemies: [{ template: 'geschriebener_soldat', level: 35, tile: [0, 0] as [number, number] }] }
    expect(() =>
      loadContent({
        classes,
        weapons,
        terrain,
        enemies: enemy,
        abilities,
        combatArts,
        categories,
        maps,
        encounters: [broken],
      }),
    ).toThrow(/nicht betretbar/)
  })
})

describe('Content in the old folder format (E-66, move E-141)', () => {
  const newDir = async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    return mkdtempSync(join(tmpdir(), 'faden-inhalte-'))
  }

  it('reports a file whose ID does not match the file name', async () => {
    const { loadContentFiles: load } = await import('./contentFiles.ts')
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = await newDir()
    mkdirSync(join(dir, 'maps'))
    writeFileSync(join(dir, 'maps', 'a.json'), '{"id":"b"}')
    expect(() => load(dir)).toThrow(/passt nicht/)
  })
})

describe('Companions Lio and Jorin (E-129)', () => {
  const raw = coreWithCharacters()
  for (const [id, states] of Object.entries(companionLevels)) {
    for (const gameState of states) {
      it(`${id} auf Stufe ${gameState.level} (${gameState.when}) ist regelgerecht`, () => {
        const characters = (raw.characters as Array<{ id: string }>).map((f) => (f.id === id ? companionsOn(f as never, gameState) : f))
        const c = loadContent({ ...raw, characters })
        expect(c.characters.get(id)!.level).toBe(gameState.level)
        expect(c.characters.get(id)!.companion).toBe(true)
        expect(characterAbilities(c, id)).toContain('halt_der_ersten')
      })
    }
  }
})
