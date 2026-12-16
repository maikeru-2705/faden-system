/**
 * Loads and validates the game data: Zod schemas + reference check (pattern from ttrpg-aldgrove, src/content/).
 * Errors are collected and thrown together so that all of them show up at once.
 */
import { items as itemsData } from './data/items.ts'
import { abilities as abilitiesData } from './data/abilities.ts'
import { combatArts as combatArtsData } from './data/combatArts.ts'
import { terrain as terrainData } from './data/terrain.ts'
import { classes as classesData } from './data/classes.ts'
import { weapons as weaponsData } from './data/weapons.ts'
import {
  EncounterSchema,
  SceneSchema,
  CategorySchema,
  CREATION,
  MapSchema,
  AbilitySchema,
  CharacterSchema,
  ItemSchema,
  LEVEL_FROM,
  CombatArtSchema,
  EnemySchema,
  TerrainSchema,
  CLASS_TIERS,
  ClassSchema,
  SLOTS,
  artSlotsOf,
  WeaponSchema,
  CounterSchema,
  STATUSES,
  type Counter,
  type Encounter,
  type Scene,
  type Category,
  type Ability,
  type Character,
  type Item,
  type GameMap,
  type CombatArtDef,
  type Enemy,
  type Terrain,
  type CharClass,
  type WeaponDef,
  SkillSchema,
  OriginSchema,
  BackgroundSchema,
  type Skill,
  type Origin,
  type Background,
  type Effect,
} from './schemas.ts'
import type { z } from 'zod'
import { learnedAbilities } from './units.ts'
import { upgradeAbility, upgradeItem } from './migrations/counters.ts'
import { pluginTerms, withPlugins, type Plugin } from './plugins/index.ts'
import { resolveTerms, type Terms, type TermsChange } from './terms.ts'
import { coreSkills as skillsData, coreOrigins as originsData, coreBackgrounds as backgroundsData } from './data/creation.ts'
import { PROTECTABLE_STATUS_LABEL, WEAPON_TYPE_LABEL, rankTypeLabel } from './labels.de.ts'
import { RANKS, STAT_KEYS, type ExpCurve, type Rank } from '@faden/rules'

export interface Content {
  classes: ReadonlyMap<string, CharClass>
  weapons: ReadonlyMap<string, WeaponDef>
  /** Items that are not weapons (consumables, keys, lockpick). */
  items: ReadonlyMap<string, Item>
  terrain: ReadonlyMap<string, Terrain>
  enemies: ReadonlyMap<string, Enemy>
  abilities: ReadonlyMap<string, Ability>
  combatArts: ReadonlyMap<string, CombatArtDef>
  characters: ReadonlyMap<string, Character>
  maps: ReadonlyMap<string, GameMap>
  encounters: ReadonlyMap<string, Encounter>
  scenes: ReadonlyMap<string, Scene>
  /** GM categories for characters and enemy templates (E-136). */
  categories: ReadonlyMap<string, Category>
  /** Character creation: skills, origins, backgrounds (in this order on the creation page). */
  skills: ReadonlyMap<string, Skill>
  origins: ReadonlyMap<string, Origin>
  backgrounds: ReadonlyMap<string, Background>
  /** Counters on units (from the plugins, e.g. Faden's torpor). */
  counters: ReadonlyMap<string, Counter>
  /** The campaign's own plugins, switched on or not. */
  ownPlugins: readonly Plugin[]
  /** IDs of entries the switched-on plugins brought. */
  fromPlugins: ReadonlySet<string>
  /** Plugins switched on, on top of the core (`plugins/`); a check of changed content uses the same ones. */
  packs: readonly string[]
  /** The campaign's names (core defaults, then the packs', then the GM's own). */
  terms: Terms
  /** Only the GM's own names, as stored for the campaign. */
  ownTerms: TermsChange
  /** EXP per level (from the terms; 02 §7). */
  expCurve: ExpCurve
  /** Classes from the GM's content (changed built-in ones keep their ID). */
  ownClasses: ReadonlySet<string>
}

export interface RawContent {
  classes: unknown[]
  weapons: unknown[]
  items?: unknown[]
  terrain: unknown[]
  enemies: unknown[]
  abilities: unknown[]
  combatArts: unknown[]
  characters?: unknown[]
  maps?: unknown[]
  encounters?: unknown[]
  scenes?: unknown[]
  categories?: unknown[]
  skills?: unknown[]
  origins?: unknown[]
  backgrounds?: unknown[]
  counters?: unknown[]
  /** The campaign's own plugins (whether switched on or not; `packs` says which are). */
  ownPlugins?: readonly Plugin[]
  /** IDs of entries the plugins brought (not the GM's own content, even with an "eigen_" ID). */
  fromPlugins?: readonly string[]
  /** Plugins the data was built with (`coreData(packs)`). */
  packs?: readonly string[]
  /** The GM's own names for this campaign. */
  terms?: TermsChange
  /** Classes that come from the GM's content (changed built-in ones or new ones). */
  ownClassIds?: readonly string[]
}

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Spieldaten fehlerhaft:\n- ${problems.join('\n- ')}`)
  }
}

const TIER_ORDER = Object.fromEntries(CLASS_TIERS.map((s, i) => [s, i])) as Record<CharClass['level'], number>

function parseAll<T extends { id: string }>(kind: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, rows: unknown[], problems: string[]): Map<string, T> {
  const out = new Map<string, T>()
  rows.forEach((row, i) => {
    const r = schema.safeParse(row)
    if (!r.success) {
      const label = (row as { id?: string })?.id ?? `#${i}`
      for (const issue of r.error.issues) problems.push(`${kind} ${label}: ${issue.path.join('.')} – ${issue.message}`)
      return
    }
    if (out.has(r.data.id)) problems.push(`${kind} ${r.data.id}: doppelte ID`)
    out.set(r.data.id, r.data)
  })
  return out
}

export function loadContent(raw: RawContent): Content {
  const problems: string[] = []
  const classes = parseAll('Klasse', ClassSchema, raw.classes, problems)
  const weapons = parseAll('Waffe', WeaponSchema, raw.weapons, problems)
  const items = parseAll('Gegenstand', ItemSchema, (raw.items ?? []).map(upgradeItem), problems)
  for (const id of items.keys()) if (weapons.has(id)) problems.push(`Gegenstand ${id}: ID ist schon eine Waffe`)
  const terrain = parseAll('Gelände', TerrainSchema, raw.terrain, problems)
  const enemy = parseAll('Gegner', EnemySchema, raw.enemies, problems)
  const abilities = parseAll('Fähigkeit', AbilitySchema, raw.abilities.map(upgradeAbility), problems)
  const combatArts = parseAll('Kampfkunst', CombatArtSchema, raw.combatArts, problems)
  const characters = parseAll('Figur', CharacterSchema, raw.characters ?? [], problems)
  const maps = parseAll('Karte', MapSchema, raw.maps ?? [], problems)
  const encounters = parseAll('Begegnung', EncounterSchema, raw.encounters ?? [], problems)
  const scenes = parseAll('Szene', SceneSchema, raw.scenes ?? [], problems)
  const categories = parseAll('Kategorie', CategorySchema, raw.categories ?? [], problems)
  const skills = parseAll('Fertigkeit', SkillSchema, raw.skills ?? [], problems)
  const origins = parseAll('Herkunft', OriginSchema, raw.origins ?? [], problems)
  const backgrounds = parseAll('Hintergrund', BackgroundSchema, raw.backgrounds ?? [], problems)
  const counters = parseAll('Zähler', CounterSchema, raw.counters ?? [], problems)
  for (const z of counters.values()) {
    if ((STATUSES as readonly string[]).includes(z.id)) problems.push(`Zähler ${z.id}: ID ist schon ein eingebauter Zustand`)
    for (const l of z.levels) if (l.at > z.max) problems.push(`Zähler ${z.id}: Stufe ${l.at} liegt über dem Höchstwert ${z.max}`)
  }
  // Statuses and counter effects must name a built-in status or a counter of the campaign
  const isStatus = (s: string) => (STATUSES as readonly string[]).includes(s) || counters.has(s)
  const checkEffects = (who: string, effects: readonly Effect[]) => {
    for (const fx of effects) {
      const named: string[] = []
      if (fx.type === 'on_hit') named.push(fx.status)
      if ((fx.type === 'phase' || fx.type === 'gambit' || fx.type === 'action') && fx.status) named.push(fx.status.status)
      if (fx.type === 'gambit' && fx.cloud && !counters.has(fx.cloud.counter)) problems.push(`${who}: Zähler ${fx.cloud.counter} gibt es nicht`)
      if (fx.type === 'status_protection') named.push(...(fx.immune ?? []))
      if (fx.type === 'aura') named.push(...(fx.protection?.immune ?? []))
      for (const s of named) if (!isStatus(s)) problems.push(`${who}: Zustand oder Zähler ${s} gibt es nicht`)
      if ((fx.type === 'song' || fx.type === 'phase') && fx.counterMinus && !counters.has(fx.counterMinus.counter))
        problems.push(`${who}: Zähler ${fx.counterMinus.counter} gibt es nicht`)
    }
  }
  for (const a of abilities.values()) checkEffects(`Fähigkeit ${a.id}`, a.effects)
  for (const g of items.values())
    if (g.effect.counterMinus && !counters.has(g.effect.counterMinus.counter))
      problems.push(`Gegenstand ${g.id}: Zähler ${g.effect.counterMinus.counter} gibt es nicht`)
  for (const o of origins.values()) if (!skills.has(o.skill)) problems.push(`Herkunft ${o.id}: Fertigkeit ${o.skill} gibt es nicht`)
  for (const b of backgrounds.values()) for (const s of b.skills) if (!skills.has(s)) problems.push(`Hintergrund ${b.id}: Fertigkeit ${s} gibt es nicht`)
  // Categories (E-136): must exist and match the kind
  const checkCategory = (who: string, k: string, kind: 'character' | 'template') => {
    const cat = categories.get(k)
    if (!cat) problems.push(`${who}: Kategorie ${k} gibt es nicht`)
    else if (cat.kind !== kind) problems.push(`${who}: Kategorie ${cat.name} ist für ${cat.kind === 'character' ? 'Figuren' : 'Gegnervorlagen'}`)
  }
  for (const g of enemy.values()) checkCategory(`Gegner ${g.id}`, g.category, 'template')
  // Summons (E-135): the summoned template must exist
  for (const g of enemy.values())
    for (const fid of g.abilities)
      for (const fx of abilities.get(fid)?.effects ?? [])
        if (fx.type === 'phase' && fx.summon && !enemy.has(fx.summon.template))
          problems.push(`Gegner ${g.id}: ${fid} ruft ${fx.summon.template}, diese Vorlage gibt es nicht`)
  for (const f of characters.values()) checkCategory(`Figur ${f.id}`, f.category, 'character')

  // Class abilities
  for (const k of classes.values()) {
    for (const [tile, fid] of [...k.abilities.map((a) => ['Klassenfähigkeit', a] as const), ['Meisterung', k.mastery] as const]) {
      if (fid && !abilities.has(fid)) problems.push(`Klasse ${k.id}: unbekannte ${tile} ${fid}`)
    }
    // Beginners have no class ability; every playable class has a mastery or a mastery technique
    if (k.playable && !k.mastery && !k.masterArt) problems.push(`Klasse ${k.id}: spielbare Klasse ohne Meisterung`)
    if (k.masterArt && !combatArts.has(k.masterArt)) problems.push(`Klasse ${k.id}: unbekannte Meisterungs-Technik ${k.masterArt}`)
  }
  for (const g of items.values()) if (g.ability && !abilities.has(g.ability)) problems.push(`Gegenstand ${g.id}: unbekannte Fähigkeit ${g.ability}`)
  // Combat techniques: at least one per rank D/C/B/A for each physical weapon type (E-47, E-117); class techniques with a known class (E-113)
  for (const kind of ['sword', 'lance', 'axe', 'bow', 'fist'] as const) {
    for (const rankValue of ['D', 'C', 'B', 'A'] as const) {
      if (![...combatArts.values()].some((k) => k.kind === kind && k.rank === rankValue && !k.classId && !k.masteryOnly))
        problems.push(`Kampftechnik: keine für ${WEAPON_TYPE_LABEL[kind]} Rang ${rankValue}`)
    }
  }
  for (const k of combatArts.values()) {
    if (!k.classId) continue
    const kl = classes.get(k.classId)
    if (!kl) problems.push(`Kampftechnik ${k.id}: unbekannte Klasse ${k.classId}`)
    else if (![...kl.weapons.main, ...kl.weapons.beside].includes(k.kind)) problems.push(`Kampftechnik ${k.id}: ${kl.name} führt keine Waffe der Art ${k.kind}`)
  }
  for (const s of abilities.values()) {
    if (s.source === 'weapon_rank' && !s.weaponRank) problems.push(`Fähigkeit ${s.id}: Waffenrang-Fähigkeit ohne Art und Rang`)
    if (s.level) {
      const from = abilities.get(s.level.from)
      if (s.source !== 'personal') problems.push(`Fähigkeit ${s.id}: Stufenfähigkeiten gehören zu einer persönlichen Linie (quelle persoenlich)`)
      if (!from || from.source !== 'personal' || from.level) problems.push(`Fähigkeit ${s.id}: ${s.level.from} ist keine persönliche Grundfähigkeit`)
    }
  }

  // Klassenbaum
  for (const k of classes.values()) {
    if (k.playable && k.level !== 'base' && k.level !== 'lore' && k.from.length === 0) {
      problems.push(`Klasse ${k.id}: spielbare Klasse ohne Vorgänger (von)`)
    }
    for (const v of k.from) {
      const prev = classes.get(v)
      if (!prev) problems.push(`Klasse ${k.id}: unbekannter Vorgänger ${v}`)
      else if (TIER_ORDER[prev.level] >= TIER_ORDER[k.level]) {
        problems.push(`Klasse ${k.id}: Vorgänger ${v} ist nicht niedriger (${prev.level} → ${k.level})`)
      }
    }
  }
  // Reachability from the base classes
  const reached = new Set([...classes.values()].filter((k) => k.level === 'base').map((k) => k.id))
  let grew = true
  while (grew) {
    grew = false
    for (const k of classes.values()) {
      if (!reached.has(k.id) && k.from.some((v) => reached.has(v))) {
        reached.add(k.id)
        grew = true
      }
    }
  }
  for (const k of classes.values()) {
    if (k.playable && !reached.has(k.id)) problems.push(`Klasse ${k.id}: von den Grundklassen aus nicht erreichbar`)
  }

  // Gegnervorlagen
  for (const g of enemy.values()) {
    for (const step of g.line) {
      const k = classes.get(step.classId)
      const w = weapons.get(step.weapon)
      if (!k) problems.push(`Gegner ${g.id}: unbekannte Klasse ${step.classId}`)
      if (!w) problems.push(`Gegner ${g.id}: unbekannte Waffe ${step.weapon}`)
      if (k && w && ![...k.weapons.main, ...k.weapons.beside].includes(w.kind)) {
        problems.push(`Gegner ${g.id}: Klasse ${k.id} kann ${w.name} (${WEAPON_TYPE_LABEL[w.kind]}) nicht führen`)
      }
    }
    for (const fid of g.abilities) {
      if (!abilities.has(fid)) problems.push(`Gegner ${g.id}: unbekannte Fähigkeit ${fid}`)
    }
  }

  // Figuren
  const rankOk = (have: Rank | undefined, need: Rank) => have !== undefined && RANKS.indexOf(have) >= RANKS.indexOf(need)
  for (const f of characters.values()) {
    const p = (msg: string) => problems.push(`Figur ${f.id}: ${msg}`)
    f.path.forEach((kid, i) => {
      const k = classes.get(kid)
      if (!k) return p(`unbekannte Klasse ${kid}`)
      if (i === 0 && k.level !== 'base') p(`Pfad beginnt nicht mit einer Grundklasse (${kid})`)
      if (i > 0 && !k.from.includes(f.path[i - 1]!)) p(`${kid} folgt nicht auf ${f.path[i - 1]}`)
    })
    const active = classes.get(f.path.at(-1)!)
    if (active && f.level < LEVEL_FROM[active.level]) p(`Stufe ${f.level} zu niedrig für ${active.name}`)
    // Erschaffung (02 §2)
    const E = CREATION
    let points = 0
    for (const s of STAT_KEYS) {
      const reason = s === 'hp' ? E.baseline.hp : E.baseline.other
      const extra = f.base[s] - reason
      const pts = s === 'hp' ? extra / E.hpPointValue : extra
      if (pts < 0 || pts > E.maxPerStat || !Number.isInteger(pts)) p(`Basis ${s} = ${f.base[s]} verletzt die Erschaffungsregeln`)
      points += pts
      if (f.growthRates[s] < E.growthMin || f.growthRates[s] > E.growthMax) p(`Wachstum ${s} = ${f.growthRates[s]} % außerhalb ${E.growthMin}–${E.growthMax}`)
    }
    if (points !== E.points) p(`${points} statt ${E.points} Erschaffungspunkte verteilt`)
    const wSum = STAT_KEYS.reduce((sum, s) => sum + f.growthRates[s], 0)
    if (wSum !== E.growthSum) p(`Wachstum ${wSum} % statt ${E.growthSum} %`)
    const aptitudes = Object.values(f.aptitudes)
    if (aptitudes.reduce((a, b) => a + b, 0) !== E.aptitudeSum) p(`Anlagen ergeben nicht ${E.aptitudeSum}`)
    if (aptitudes.some((a) => a < E.aptitudeMin || a > E.aptitudeMax)) p(`Anlagen außerhalb ${E.aptitudeMin}–${E.aptitudeMax}`)
    // Abilities, weapons, arts
    for (const fid of [f.personal, ...f.extraAbilities]) if (!abilities.has(fid)) p(`unbekannte Fähigkeit ${fid}`)
    for (const wid of f.inventory) {
      if (items.has(wid)) continue
      const w = weapons.get(wid)
      if (!w) {
        p(`unbekannte Waffe oder unbekannter Gegenstand ${wid}`)
        continue
      }
      if (active && ![...active.weapons.main, ...active.weapons.beside].includes(w.kind)) p(`${active.name} kann ${w.name} nicht führen`)
      if (!rankOk(f.ranks[w.kind], w.rank)) p(`${w.name} braucht Rang ${w.rank} in ${WEAPON_TYPE_LABEL[w.kind]}`)
    }
    for (const kid of f.combatArts) {
      const k = combatArts.get(kid)
      if (!k) {
        p(`unbekannte Kampftechnik ${kid}`)
        continue
      }
      if (!rankOk(f.ranks[k.kind], k.rank)) p(`${k.name} braucht Rang ${k.rank} in ${WEAPON_TYPE_LABEL[k.kind]}`)
      if (k.classId && k.classId !== f.path.at(-1)) p(`${k.name} ist eine Technik der Klasse ${k.classId}`)
      if (k.masteryOnly && !f.path.slice(0, -1).some((kl) => classes.get(kl)?.masterArt === kid)) p(`${k.name} lernt man nur mit einer Meisterung`)
    }
    if (f.combatArts.length > artSlotsOf(active)) p(`mehr als ${artSlotsOf(active)} Kampftechniken ausgerüstet`)
    if (f.equipped) {
      const learned = new Set(learnedAbilities({ classes, abilities, combatArts }, f))
      for (const fid of f.equipped) if (!learned.has(fid)) p(`ausgerüstete Fähigkeit ${fid} ist nicht gelernt`)
      if (new Set(f.equipped).size !== f.equipped.length) p('eine Fähigkeit ist doppelt ausgerüstet')
    } else if (learnedAbilities({ classes, abilities, combatArts }, f).length > SLOTS.abilities) {
      p(`mehr als ${SLOTS.abilities} gelernte Fähigkeiten – \`ausgeruestet\` angeben`)
    }
    if (active) {
      const main = active.weapons.main[0]!
      const need = ({ beginner: 'D', specialist: 'C', advanced: 'B', master: 'A' } as Record<string, Rank>)[active.level]
      const kinds = active.level === 'beginner' ? [...active.weapons.main, ...active.weapons.beside] : [main]
      if (need && !kinds.some((a) => rankOk(f.ranks[a], need))) p(`${active.name} braucht Rang ${need} in ${kinds.map(rankTypeLabel).join(' oder ')}`)
    }
  }

  // Maps: legend refers to known terrain
  for (const k of maps.values()) {
    for (const [ch, gid] of Object.entries(k.legend)) if (!terrain.has(gid)) problems.push(`Karte ${k.id}: Zeichen „${ch}“ → unbekanntes Gelände ${gid}`)
    for (const o of k.objects)
      if (o.content && !items.has(o.content) && !weapons.has(o.content)) problems.push(`Karte ${k.id}: ${o.name} enthält Unbekanntes (${o.content})`)
  }
  // Battle dialogues (E-133): at most one per hero, and at most one general one
  const duplicate = (where: string, gs: ReadonlyArray<{ withValue?: string | undefined }> | undefined) => {
    const key = (gs ?? []).map((g) => g.withValue ?? '')
    const d = key.find((x, i) => key.indexOf(x) !== i)
    if (d !== undefined) problems.push(`${where}: zwei Kampfgespräche ${d ? `mit ${d}` : 'für alle'}`)
  }
  for (const g of enemy.values()) duplicate(`Gegner ${g.id}`, g.dialogues)
  for (const b of encounters.values()) b.enemies.forEach((g, i) => duplicate(`Begegnung ${b.id}, Gegner ${i + 1}`, g.dialogues))
  // Encounters: map, zones, enemies on passable, free cells
  for (const b of encounters.values()) {
    const p = (msg: string) => problems.push(`Begegnung ${b.id}: ${msg}`)
    const k = maps.get(b.map)
    if (!k) {
      p(`unbekannte Karte ${b.map}`)
      continue
    }
    const zones = new Set(k.zones.map((z) => z.id))
    for (const z of b.startZones) if (!zones.has(z)) p(`Startzone ${z} gibt es auf ${k.id} nicht`)
    const occupied = new Set<string>()
    const checkTile = (template: string, [x, y]: [number, number]) => {
      const g = enemy.get(template)
      if (!g) return p(`unbekannte Gegnervorlage ${template}`)
      const line = k.rows[y]
      const ch = line?.[x]
      if (ch === undefined) return p(`${template} auf [${x}, ${y}] liegt außerhalb der Karte`)
      const ter = terrain.get(k.legend[ch]!)
      const kind = classes.get(g.line[0]!.classId)?.movementType ?? 'infantry'
      if (ter && ter.cost[kind] === null) p(`${template} steht auf [${x}, ${y}] (${ter.name}), das für ${kind} nicht betretbar ist`)
      const key = `${x},${y}`
      if (occupied.has(key)) p(`zwei Einheiten auf [${x}, ${y}]`)
      occupied.add(key)
    }
    for (const e of b.enemies) checkTile(e.template, e.tile)
    for (const v of b.reinforcement) {
      if (v.zone && !zones.has(v.zone)) p(`Verstärkung: unbekannte Zone ${v.zone}`)
      if (!v.zone && v.tiles.length === 0) p(`Verstärkung in Runde ${v.round} ohne Felder oder Zone`)
      for (const f of v.tiles) checkTile(v.template, f)
      if (!enemy.has(v.template)) p(`unbekannte Gegnervorlage ${v.template}`)
    }
    for (const s of b.victory) {
      if (s.kind === 'reach_tile' && !zones.has(s.zone)) p(`Siegbedingung: unbekannte Zone ${s.zone}`)
      if (s.kind === 'defeat_target' && ![...b.enemies, ...b.reinforcement].some((g) => g.template === s.template)) {
        p(`Siegbedingung: ${s.template} kommt in dieser Begegnung nicht vor`)
      }
    }
  }

  const terms = resolveTerms(...pluginTerms(raw.packs ?? [], raw.ownPlugins), raw.terms)
  for (const g of enemy.values()) if (!(g.family in terms.families)) problems.push(`Gegner ${g.id}: Familie ${g.family} gibt es nicht`)
  if (problems.length > 0) throw new ContentError(problems)
  for (const [id, name] of Object.entries(terms.classes)) {
    const k = classes.get(id)
    if (k) classes.set(id, { ...k, name })
  }
  return {
    classes,
    weapons,
    items,
    terrain,
    enemies: enemy,
    abilities,
    combatArts,
    characters,
    maps,
    encounters,
    scenes,
    categories,
    skills,
    origins,
    backgrounds,
    counters,
    ownPlugins: raw.ownPlugins ?? [],
    fromPlugins: new Set(raw.fromPlugins ?? []),
    packs: raw.packs ?? [],
    terms,
    ownTerms: raw.terms ?? {},
    expCurve: terms.expCurve,
    ownClasses: new Set(raw.ownClassIds ?? []),
  }
}

/** Prefix of custom abilities and combat techniques from the workshop (E-114). */
export const OWN_PREFIX = 'eigen_'

/**
 * Core data plus content from the workshop (E-66, E-114, E-135): maps, encounters, scenes, characters, enemy templates and
 * categories come entirely from the files; custom abilities and combat techniques are added to the built-in ones.
 */
export function withOwnContent(
  core: RawContent,
  content: {
    classes?: unknown[]
    maps?: unknown[]
    encounters?: unknown[]
    scenes?: unknown[]
    abilities?: unknown[]
    combatArts?: unknown[]
    weapons?: unknown[]
    items?: unknown[]
    characters?: unknown[]
    enemies?: unknown[]
    categories?: unknown[]
  },
): RawContent {
  // The GM's classes replace built-in ones with the same ID and add new ones
  const ownClasses = (content.classes ?? []) as Array<{ id?: unknown }>
  const ownIds = new Set(ownClasses.map((k) => String(k.id)))
  return {
    ...core,
    classes: [...(core.classes as Array<{ id?: unknown }>).filter((k) => !ownIds.has(String(k.id))), ...ownClasses],
    ownClassIds: [...ownIds],
    maps: content.maps ?? [],
    encounters: content.encounters ?? [],
    scenes: content.scenes ?? [],
    categories: content.categories ?? [],
    abilities: [...core.abilities, ...(content.abilities ?? [])],
    combatArts: [...core.combatArts, ...(content.combatArts ?? [])],
    weapons: [...core.weapons, ...(content.weapons ?? [])],
    items: [...(core.items ?? []), ...(content.items ?? [])],
    characters: content.characters ?? [],
    enemies: content.enemies ?? [],
  }
}

/** Name of a status or counter an effect names ("Festgesetzt", "Erstarrung" …). */
export const statusLabel = (c: Pick<Content, 'counters'>, s: string): string =>
  (PROTECTABLE_STATUS_LABEL as Record<string, string>)[s] ?? c.counters.get(s)?.name ?? s

/** Statuses an effect can name: the built-in ones and the campaign's counters. */
export const statusIds = (c: Pick<Content, 'counters'>): string[] => [...STATUSES, ...c.counters.keys()]

/** Only the custom (workshop) entries of a list; `fromPlugins`: IDs the plugins brought (not the GM's own). */
export const own = <T extends { id: string }>(m: ReadonlyMap<string, T>, fromPlugins: ReadonlySet<string> = new Set()): T[] =>
  [...m.values()].filter((x) => x.id.startsWith(OWN_PREFIX) && !fromPlugins.has(x.id))

/**
 * The bundled rules data: classes, weapons, items, terrain, abilities, combat techniques.
 * Maps, encounters, scenes, characters, enemy templates and categories live as files in `inhalte/` (E-66, E-135).
 * `packs`: plugins the campaign switched on (`plugins/`); `own`: the campaign's own plugins.
 * Browser-safe; in Node, `loadCoreContent` from `@faden/content/contentFiles` loads everything together.
 */
export function coreData(packs: readonly string[] = [], own: readonly Plugin[] = []): RawContent {
  return withPlugins(
    {
      classes: classesData,
      weapons: weaponsData,
      items: itemsData,
      terrain: terrainData,
      enemies: [],
      abilities: abilitiesData,
      combatArts: combatArtsData,
      characters: [],
      skills: skillsData,
      origins: originsData,
      backgrounds: backgroundsData,
    },
    packs,
    own,
  )
}
