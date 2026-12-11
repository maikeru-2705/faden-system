/**
 * Aus Daten werden Kampfeinheiten für den Regelkern.
 */
import { floor } from '@faden/shared'
import {
  mentalStats,
  passiveMental,
  passiveStats,
  RANKS,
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

/** Datenformat → Regelkern. Nur die Regel-Variante braucht eine echte Umformung. */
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

/** Klassenobergrenze eines Werts (Richtwert der Klassenstufe, HP ×2, plus Abweichung der Klasse). */
export function classCap(k: CharClass, stat: (typeof STAT_KEYS)[number]): number {
  const base = CAP[k.level] * (stat === 'hp' ? 2 : 1)
  return k.caps[stat] ?? base
}

/** Angezeigte Werte = persönlich + Klassenmodifikator, begrenzt auf die Klassenobergrenze (02 §1, §5). */
export function displayedStats(personal: Stats, k: CharClass): Stats {
  const out = { ...personal }
  for (const s of STAT_KEYS) out[s] = Math.min(personal[s] + (k.modifiers[s] ?? 0), classCap(k, s))
  return out
}

/** Bewegungs-Tags einer Klasse (für Effektivität). */
export const movementTags = (k: CharClass): string[] => [k.movementType, ...k.tags]

export interface UnitOptions {
  terrain?: CombatUnit['terrain']
  weapon?: string
  /** Fähigkeiten, die in diesem Kampf nicht gelten (z. B. „ich_vergebe_dir“, wenn man mit dem Herold spricht). */
  withoutAbilities?: readonly string[]
  /** Inventar im Spiel (für Talismane); ohne Angabe das der Figur. */
  inventory?: readonly string[]
}

/** Effekte zu Fähigkeits-IDs (unbekannte IDs werfen). */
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
  const ids = [...(k.ability ? [k.ability] : []), ...(opts.abilities ?? [])]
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

/** Gegnervorlage auf Stufe L: Basis + ⌊(L − 1) × Wachstum / 100⌋, Klasse und Waffe aus der Linie. */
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

/** Aktive Klasse einer Figur auf einer Stufe: die letzte Klasse des Pfads, deren Mindeststufe erreicht ist. */
function classAtLevel(c: Content, path: readonly string[], level: number): CharClass {
  const id = [...path].reverse().find((kid) => LEVEL_FROM[get(c.classes, kid, 'Klasse').level] <= level) ?? path[0]!
  return get(c.classes, id, 'Klasse')
}

/**
 * Persönliche Werte einer Figur auf ihrer Stufe (Erwartungswert, ohne Würfel):
 * Basis + Σ (persönliches Wachstum + Wachstum der jeweils aktiven Klasse) über alle Aufstiege.
 * Für vorgefertigte Figuren (Erben, NSCs); Spielerfiguren würfeln ihre Aufstiege.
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
/** Lore-Fähigkeiten gelten immer und belegen keinen Slot (E-118). */
const isLore = (c: Pick<Content, 'abilities'>, id: string) => c.abilities.get(id)?.source === 'lore'
type CharacterPart = Pick<Character, 'path' | 'ranks' | 'extraAbilities'> & Partial<Pick<Character, 'personal' | 'level'>>
const rankReached = (f: Pick<Character, 'ranks'>, kind: WeaponType, rankValue: Rank) => {
  const r = f.ranks[kind]
  return r !== undefined && RANKS.indexOf(r) >= RANKS.indexOf(rankValue)
}

/**
 * Gelernte Fähigkeiten einer Figur (E-111), ohne persönliche und Klassenfähigkeit:
 * Meisterungen der früheren Klassen, Waffenrang-Fähigkeiten (höchster Rang zuerst), Zusatz.
 */
export function learnedAbilities(c: Data, f: CharacterPart): string[] {
  const masteries = f.path.slice(0, -1).flatMap((kid) => c.classes.get(kid)?.mastery ?? [])
  const rankValue = [...c.abilities.values()]
    .filter((s) => s.weaponRank && rankReached(f, s.weaponRank.kind, s.weaponRank.rank))
    .sort((a, b) => RANKS.indexOf(b.weaponRank!.rank) - RANKS.indexOf(a.weaponRank!.rank))
    .map((s) => s.id)
  return [...new Set([...levelAbilities(c, f), ...f.extraAbilities.filter((id) => !isLore(c, id)), ...masteries, ...rankValue])]
}

/** Stufenfähigkeiten der persönlichen Linie (E-123): je Linie die höchste erreichte; neueste zuerst. */
export function levelAbilities(c: Data, f: Partial<Pick<Character, 'personal' | 'level'>>): string[] {
  if (!f.personal || f.level === undefined) return []
  const line = [...c.abilities.values()].filter((s) => s.level?.from === f.personal).sort((a, b) => b.level!.startAt - a.level!.startAt)
  const reached = line.find((s) => f.level! >= s.level!.startAt)
  return reached ? [reached.id] : []
}

/** Die ganze persönliche Linie: Grundfähigkeit und Stufenfähigkeiten aufsteigend (für Bogen und Erschaffung). */
export function personalLine(c: Data, personal: string): Array<{ id: string; startAt: number | null }> {
  const levels = [...c.abilities.values()].filter((s) => s.level?.from === personal).sort((a, b) => a.level!.startAt - b.level!.startAt)
  return [{ id: personal, startAt: null }, ...levels.map((s) => ({ id: s.id, startAt: s.level!.startAt }))]
}

/**
 * Gelernte Kampftechniken (E-111, E-117): nach Waffenrang (höchster zuerst), Klassentechniken nur in ihrer Klasse,
 * dazu die Techniken gemeisterter Klassen (`meisterKunst`; ohne Angabe: die früheren Klassen des Pfads).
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

/** Wirksame Fähigkeiten einer Figur: persönlich, Klassenfähigkeit und die ausgerüsteten (ohne Angabe: alle gelernten). */
export function characterAbilities(c: Content, characterId: string, inventory?: readonly string[]): string[] {
  const f = get(c.characters, characterId, 'Figur')
  const classId = get(c.classes, f.path.at(-1)!, 'Klasse').ability
  const lore = f.extraAbilities.filter((id) => isLore(c, id))
  return [
    ...new Set([
      f.personal,
      ...(classId ? [classId] : []),
      ...lore,
      ...talismanAbilities(c, inventory ?? f.inventory),
      ...(f.equipped ?? learnedAbilities(c, f)),
    ]),
  ]
}

/** Fähigkeiten der Talismane im Inventar (Brams Laterne): gelten, solange man sie trägt. */
export function talismanAbilities(c: Pick<Content, 'items'>, inventory: readonly string[]): string[] {
  return inventory.flatMap((id) => {
    const g = c.items.get(id)
    return g?.kind === 'talisman' && g.ability ? [g.ability] : []
  })
}

/**
 * Gelernte Zauber einer Figur (E-121): alle Zauber, deren Rang die Figur erreicht hat – in Waffenarten ihrer Klasse
 * oder mit Rang über E. Angriffsmagie zuerst, je Art nach Rang.
 */
export function spellsOf(c: Pick<Content, 'weapons' | 'classes'>, f: Pick<Character, 'ranks' | 'path'>): string[] {
  const k = c.classes.get(f.path.at(-1) ?? '')
  const kinds = new Set<WeaponType>([...(k?.weapons.main ?? []), ...(k?.weapons.beside ?? [])])
  return [...c.weapons.values()]
    .filter((w) => w.spell && !w.natural && rankReached(f, w.kind, w.rank) && (kinds.has(w.kind) || (f.ranks[w.kind] ?? 'E') !== 'E'))
    .sort((a, b) => Number(a.kind === 'staff') - Number(b.kind === 'staff') || a.kind.localeCompare(b.kind) || RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))
    .map((w) => w.id)
}

/** Alle Waffen einer Figur: Inventar und gelernte Zauber (ohne Doppelte). */
export function characterWeapons(
  c: Pick<Content, 'weapons' | 'classes'>,
  f: Pick<Character, 'ranks' | 'path' | 'inventory'>,
  inventory: readonly string[] = f.inventory,
): string[] {
  return [...new Set([...inventory.filter((id) => c.weapons.has(id)), ...spellsOf(c, f)])]
}

/** Standardwaffe: erste Angriffswaffe im Inventar, sonst der stärkste Angriffszauber, sonst irgendeine Waffe. */
export function defaultWeapon(
  c: Pick<Content, 'weapons' | 'classes'>,
  f: Pick<Character, 'ranks' | 'path' | 'inventory' | 'weapon'>,
  inventory: readonly string[] = f.inventory,
): string | null {
  const all = characterWeapons(c, f, inventory)
  if (f.weapon && all.includes(f.weapon)) return f.weapon
  const attack = all.filter((id) => c.weapons.get(id)?.kind !== 'staff')
  return attack.find((id) => inventory.includes(id)) ?? attack.at(-1) ?? all[0] ?? null
}

/** Kampfeinheit einer Figur; ohne Angabe ist die Standardwaffe ausgerüstet (erste Waffe im Inventar, sonst ein Zauber). */
export function characterUnit(c: Content, characterId: string, opts: UnitOptions = {}): CombatUnit {
  const f = get(c.characters, characterId, 'Figur')
  const weapon = opts.weapon ?? defaultWeapon(c, f, opts.inventory ?? f.inventory)
  return unitFromClass(c, f.name, f.path.at(-1)!, characterPersonalStats(c, characterId), weapon, {
    abilities: characterAbilities(c, characterId, opts.inventory).filter((f) => !opts.withoutAbilities?.includes(f)),
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  })
}

/** Mentale Werte einer Figur (01 §1.3) inkl. Klassen-Mentalbonus und `mental`-Effekten der Fähigkeiten. */
export function characterMental(c: Content, characterId: string): MentalStats {
  const f = get(c.characters, characterId, 'Figur')
  const k = get(c.classes, f.path.at(-1)!, 'Klasse')
  const u = characterUnit(c, characterId)
  const bonus = { knowledge: 0, wisdom: 0, will: 0, wish: 0, ...k.mentalBonus }
  const m = mentalStats(f.aptitudes, bonus, u.stats)
  for (const [key, v] of Object.entries(passiveMental(u.effects ?? [])) as [keyof MentalStats, number][]) m[key] += v
  return m
}
