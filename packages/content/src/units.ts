/**
 * Turns data into combat units for the rules core.
 */
import { floor } from '@faden/shared'
import {
  mentalStats,
  passiveMental,
  passiveStats,
  RANKS,
  rankHitBonus,
  STAT_KEYS,
  type CombatArt,
  type CombatUnit,
  type MentalStats,
  type Rank,
  type WeaponType,
  type SkillEffect,
  type Stats,
  type Weapon,
} from '@faden/rules'
import type { Content } from './registry.ts'
import { CAP, LEVEL_FROM, type Effect, type Character, type Enemy, type CombatArtDef, type CharClass, type WeaponDef } from './schemas.ts'

/** Data format → rules core. Only the rules variant needs a real transformation. */
export function toEffect(e: Effect): SkillEffect {
  if (e.type !== 'rule') return e
  const b = e.condition ? { condition: e.condition } : {}
  if (e.rule === 'follow_up_threshold') return { type: 'rule', rule: 'follow_up_threshold', value: e.value ?? 4, ...b }
  if (e.rule === 'effectiveness_protection') return { type: 'rule', rule: 'effectiveness_protection', tags: e.tags ?? [], ...b }
  if (e.rule === 'crit_damage_plus') return { type: 'rule', rule: 'crit_damage_plus', value: e.value ?? 0, ...b }
  if (e.rule === 'damage_taken_percent') return { type: 'rule', rule: 'damage_taken_percent', value: e.value ?? 100, ...b }
  return { type: 'rule', rule: e.rule, ...b }
}

export const toArt = (k: CombatArtDef): CombatArt => ({
  id: k.id,
  name: k.name,
  weaponType: k.kind,
  uses: k.uses,
  mt: k.mt,
  hit: k.hit,
  crit: k.crit,
  rangePlus: k.rangePlus,
  effectiveAgainst: k.effectiveAgainst,
  brave: k.brave,
  noCounter: k.noCounter,
  halveDefense: k.halveDefense,
  healDamage: k.healDamage,
  ...(k.knockback ? { knockback: k.knockback } : {}),
  ...(k.bonus ? { bonus: k.bonus } : {}),
  ...(k.noFollowUp ? { noFollowUp: true } : {}),
  ...(k.strikes ? { strikes: k.strikes } : {}),
  ...(k.magical ? { magical: true } : {}),
  ...(k.minDamage ? { minDamage: k.minDamage } : {}),
  ...(k.proc ? { proc: k.proc } : {}),
})

export const toWeapon = (w: WeaponDef): Weapon => ({
  id: w.id,
  name: w.name,
  type: w.kind,
  mt: w.mt,
  hit: w.hit,
  crit: w.crit,
  wt: w.wt,
  range: w.range,
  damage: w.damageType,
  effectiveAgainst: w.effectiveAgainst,
  superEffectiveAgainst: w.superEffectiveAgainst,
  ...(w.attackStat !== undefined ? { attackStat: w.attackStat } : {}),
  ...(w.minDamage !== undefined ? { minDamage: w.minDamage } : {}),
  ...(w.followUpBonus !== undefined ? { followUpBonus: w.followUpBonus } : {}),
})

const get = <T>(map: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = map.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/** Class cap of a stat: guide value of the class tier (HP ×2) plus the class's deviation (`caps`, e.g. −5 or +3). */
export function classCap(k: CharClass, stat: (typeof STAT_KEYS)[number]): number {
  return CAP[k.level] * (stat === 'hp' ? 2 : 1) + (k.caps[stat] ?? 0)
}

/** Displayed stats = personal + class modifier, capped at the class cap (02 §1, §5). */
export function displayedStats(personal: Stats, k: CharClass): Stats {
  const out = { ...personal }
  for (const s of STAT_KEYS) out[s] = Math.min(personal[s] + (k.modifiers[s] ?? 0), classCap(k, s))
  return out
}

/** Movement tags of a class (for effectiveness). */
export const movementTags = (k: CharClass): string[] => [k.movementType, ...k.tags]

export interface UnitOptions {
  terrain?: CombatUnit['terrain']
  weapon?: string
  /** Abilities that do not apply in this fight (e.g. "ich_vergebe_dir" when talking to the herald). */
  withoutAbilities?: readonly string[]
  /** Inventory in play (for talismans); defaults to the character's. */
  inventory?: readonly string[]
}

/** Effects for ability IDs (unknown IDs throw). */
export function effectsFor(c: Content, ids: readonly string[]): SkillEffect[] {
  return ids.flatMap((id) => get(c.abilities, id, 'Fähigkeit').effects.map(toEffect))
}

export function unitFromClass(
  c: Content,
  name: string,
  classIdOf: string,
  personal: Stats,
  weaponId: string | null,
  opts: { extraTags?: string[]; terrain?: CombatUnit['terrain']; abilities?: readonly string[] } = {},
): CombatUnit {
  const k = get(c.classes, classIdOf, 'Klasse')
  const ids = [...k.abilities, ...(opts.abilities ?? [])]
  const effects = effectsFor(c, [...new Set(ids)])
  const stats = displayedStats(personal, k)
  for (const [s, v] of Object.entries(passiveStats(effects)) as [keyof Stats, number][]) stats[s] += v
  return {
    name,
    stats,
    maxHp: stats.hp,
    effects,
    bldBonus: k.bldBonus,
    weapon: weaponId ? toWeapon(get(c.weapons, weaponId, 'Waffe')) : null,
    movement: k.movementType,
    tags: [...movementTags(k), ...(opts.extraTags ?? [])],
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  }
}

/** Enemy template at level L: base + ⌊(L − 1) × growth / 100⌋, class and weapon from the line. */
export function enemyUnit(c: Content, enemyId: string, level: number, opts: UnitOptions = {}): CombatUnit {
  const g: Enemy = get(c.enemies, enemyId, 'Gegner')
  const step = [...g.line].reverse().find((s) => s.fromLevel <= level) ?? g.line[0]!
  const personal = { ...g.base }
  for (const s of STAT_KEYS) personal[s] = g.base[s] + floor(((level - 1) * g.growthRates[s]) / 100)
  return unitFromClass(c, `${g.name} Lv ${level}`, step.classId, personal, opts.weapon ?? step.weapon, {
    extraTags: g.tags,
    abilities: g.abilities.filter((f) => !opts.withoutAbilities?.includes(f)),
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  })
}

// ── Figuren ──────────────────────────────────────────────────────────────────

/** Active class of a character at a level: the last class of the path whose minimum level is reached. */
function classAtLevel(c: Content, path: readonly string[], level: number): CharClass {
  const id = [...path].reverse().find((kid) => LEVEL_FROM[get(c.classes, kid, 'Klasse').level] <= level) ?? path[0]!
  return get(c.classes, id, 'Klasse')
}

/**
 * Personal stats of a character at its level (expected value, no dice):
 * base + Σ (personal growth + growth of the respective active class) over all level-ups.
 * For premade characters (heirs, NPCs); player characters roll their level-ups.
 */
export function characterPersonalStats(c: Content, characterId: string): Stats {
  const f = get(c.characters, characterId, 'Figur')
  if (f.stats) return { ...f.stats }
  const sum = Object.fromEntries(STAT_KEYS.map((s) => [s, 0])) as Stats
  for (let lv = 2; lv <= f.level; lv++) {
    const k = classAtLevel(c, f.path, lv - 1)
    for (const s of STAT_KEYS) sum[s] += Math.max(0, f.growthRates[s] + (k.growthRates[s] ?? 0))
  }
  const out = { ...f.base }
  for (const s of STAT_KEYS) out[s] = Math.min(f.base[s] + floor(sum[s] / 100), classCap(classAtLevel(c, f.path, f.level), s))
  return out
}

type Data = Pick<Content, 'classes' | 'abilities' | 'combatArts'>
/** Lore abilities always apply and take no slot (E-118). */
const isLore = (c: Pick<Content, 'abilities'>, id: string) => c.abilities.get(id)?.source === 'lore'
type CharacterPart = Pick<Character, 'path' | 'ranks' | 'extraAbilities'> & Partial<Pick<Character, 'personal' | 'level'>>
const rankReached = (f: Pick<Character, 'ranks'>, kind: WeaponType, rankValue: Rank) => {
  const r = f.ranks[kind]
  return r !== undefined && RANKS.indexOf(r) >= RANKS.indexOf(rankValue)
}

/**
 * Learned abilities of a character (E-111), without personal and class abilities (those are always on):
 * masteries of the earlier classes, weapon rank abilities (highest rank first), extras.
 */
export function learnedAbilities(c: Data, f: CharacterPart): string[] {
  const masteries = f.path.slice(0, -1).flatMap((kid) => c.classes.get(kid)?.mastery ?? [])
  const rankValue = [...c.abilities.values()]
    .filter((s) => s.weaponRank && rankReached(f, s.weaponRank.kind, s.weaponRank.rank))
    .sort((a, b) => RANKS.indexOf(b.weaponRank!.rank) - RANKS.indexOf(a.weaponRank!.rank))
    .map((s) => s.id)
  return [...new Set([...levelAbilities(c, f), ...f.extraAbilities.filter((id) => !isLore(c, id)), ...masteries, ...rankValue])]
}

/** Level abilities of the personal line (E-123): the highest reached per line; newest first. */
export function levelAbilities(c: Data, f: Partial<Pick<Character, 'personal' | 'level'>>): string[] {
  if (!f.personal || f.level === undefined) return []
  const line = [...c.abilities.values()].filter((s) => s.level?.from === f.personal).sort((a, b) => b.level!.startAt - a.level!.startAt)
  const reached = line.find((s) => f.level! >= s.level!.startAt)
  return reached ? [reached.id] : []
}

/** The whole personal line: base ability and level abilities ascending (for the sheet and creation). */
export function personalLine(c: Data, personal: string): Array<{ id: string; startAt: number | null }> {
  const levels = [...c.abilities.values()].filter((s) => s.level?.from === personal).sort((a, b) => a.level!.startAt - b.level!.startAt)
  return [{ id: personal, startAt: null }, ...levels.map((s) => ({ id: s.id, startAt: s.level!.startAt }))]
}

/**
 * Learned combat techniques (E-111, E-117): by weapon rank (highest first), class techniques only in their class,
 * plus the techniques of mastered classes (`meisterKunst`; by default: the earlier classes of the path).
 */
export function learnedArts(c: Data, f: Pick<Character, 'path' | 'ranks'>, mastered: readonly string[] = f.path.slice(0, -1)): string[] {
  const active = f.path.at(-1)
  const rankValue = [...c.combatArts.values()]
    .filter((k) => !k.masteryOnly && rankReached(f, k.kind, k.rank) && (!k.classId || k.classId === active))
    .sort((a, b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank))
    .map((k) => k.id)
  const master = mastered.flatMap((kid) => c.classes.get(kid)?.masterArt ?? []).filter((id) => c.combatArts.has(id))
  return [...new Set([...master, ...rankValue])]
}

/** Effective abilities of a character: personal, the current class's (always on) and the equipped ones (by default: all learned). */
export function characterAbilities(c: Content, characterId: string, inventory?: readonly string[]): string[] {
  const f = get(c.characters, characterId, 'Figur')
  const ofClass = get(c.classes, f.path.at(-1)!, 'Klasse').abilities
  const lore = f.extraAbilities.filter((id) => isLore(c, id))
  return [...new Set([f.personal, ...ofClass, ...lore, ...talismanAbilities(c, inventory ?? f.inventory), ...(f.equipped ?? learnedAbilities(c, f))])]
}

/** Abilities of the talismans in the inventory (Bram's lantern): apply while carried. */
export function talismanAbilities(c: Pick<Content, 'items'>, inventory: readonly string[]): string[] {
  return inventory.flatMap((id) => {
    const g = c.items.get(id)
    return g?.kind === 'talisman' && g.ability ? [g.ability] : []
  })
}

/**
 * Learned spells of a character (E-121): all spells whose rank the character has reached – in weapon types of its class
 * or with rank above E. Attack magic first, per type by rank.
 */
export function spellsOf(c: Pick<Content, 'weapons' | 'classes'>, f: Pick<Character, 'ranks' | 'path'>): string[] {
  const k = c.classes.get(f.path.at(-1) ?? '')
  const kinds = new Set<WeaponType>([...(k?.weapons.main ?? []), ...(k?.weapons.beside ?? [])])
  return [...c.weapons.values()]
    .filter((w) => w.spell && !w.natural && rankReached(f, w.kind, w.rank) && (kinds.has(w.kind) || (f.ranks[w.kind] ?? 'E') !== 'E'))
    .sort((a, b) => Number(a.kind === 'staff') - Number(b.kind === 'staff') || a.kind.localeCompare(b.kind) || RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))
    .map((w) => w.id)
}

/** All weapons of a character: inventory and learned spells (without duplicates). */
export function characterWeapons(
  c: Pick<Content, 'weapons' | 'classes'>,
  f: Pick<Character, 'ranks' | 'path' | 'inventory'>,
  inventory: readonly string[] = f.inventory,
): string[] {
  return [...new Set([...inventory.filter((id) => c.weapons.has(id)), ...spellsOf(c, f)])]
}

/** Default weapon: first attack weapon in the inventory, else the strongest attack spell, else any weapon. */
export function defaultWeapon(
  c: Pick<Content, 'weapons' | 'classes'>,
  f: Pick<Character, 'ranks' | 'path' | 'inventory' | 'weapon'>,
  inventory: readonly string[] = f.inventory,
): string | null {
  const all = characterWeapons(c, f, inventory)
  if (f.weapon && all.includes(f.weapon)) return f.weapon
  const attack = all.filter((id) => c.weapons.get(id)?.kind !== 'staff')
  // Strongest spell = highest might; on a tie the higher rank (later in the sorted spell list) wins
  const strongest = attack.reduce<string | null>(
    (best, id) => (best === null || (c.weapons.get(id)?.mt ?? 0) >= (c.weapons.get(best)?.mt ?? 0) ? id : best),
    null,
  )
  return attack.find((id) => inventory.includes(id)) ?? strongest ?? all[0] ?? null
}

/** Combat unit of a character; by default the default weapon is equipped (first weapon in the inventory, else a spell). */
export function characterUnit(c: Content, characterId: string, opts: UnitOptions = {}): CombatUnit {
  const f = get(c.characters, characterId, 'Figur')
  const weapon = opts.weapon ?? defaultWeapon(c, f, opts.inventory ?? f.inventory)
  const u = unitFromClass(c, f.name, f.path.at(-1)!, characterPersonalStats(c, characterId), weapon, {
    abilities: characterAbilities(c, characterId, opts.inventory).filter((f) => !opts.withoutAbilities?.includes(f)),
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  })
  // Plus ranks (02 §6): small hit bonus with that weapon kind
  const rankHit = Object.fromEntries(
    (Object.entries(f.ranks) as Array<[WeaponType, Rank]>).map(([kind, r]) => [kind, rankHitBonus(r)] as const).filter(([, n]) => n > 0),
  )
  return Object.keys(rankHit).length ? { ...u, rankHit } : u
}

/** Mental stats of a character (01 §1.3) incl. class mental bonus and `mental` effects of abilities. */
export function characterMental(c: Content, characterId: string): MentalStats {
  const f = get(c.characters, characterId, 'Figur')
  const k = get(c.classes, f.path.at(-1)!, 'Klasse')
  const u = characterUnit(c, characterId)
  const bonus = { knowledge: 0, wisdom: 0, will: 0, wish: 0, ...k.mentalBonus }
  const m = mentalStats(f.aptitudes, bonus, u.stats)
  for (const [key, v] of Object.entries(passiveMental(u.effects ?? [])) as [keyof MentalStats, number][]) m[key] += v
  return m
}
