/**
 * Player characters (milestone 2b, E-69 to E-74): check creation, provide released characters as
 * content, progress (XP, rank XP, class XP) and level-ups.
 * Everything pure – rolls come in via `rng` and end up as an event in the log.
 */
import type { Rng } from '@faden/shared'
import { levelUp, MENTAL_KEYS, RANKS, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type Rank, type Stats, type WeaponType } from '@faden/rules'
import {
  classCap,
  CREATION,
  learnedAbilities,
  learnedArts,
  SLOTS,
  artSlotsOf,
  BASE_CLASSES,
  MASTERY_NEED,
  RANK_EXP,
  START_WEAPON,
  LEVEL_FROM,
  type Content,
  type Character,
  type CharClass,
  MENTAL_LABEL,
  rankTypeLabel,
} from '@faden/content'

export type Aptitudes = Record<(typeof MENTAL_KEYS)[number], number>

/** What the player chooses at creation (02 §2). */
export interface Creation {
  name: string
  description: string
  /** Id of an origin of the campaign (`content.origins`). */
  origin: string
  /** Id of a background of the campaign (`content.backgrounds`). */
  background: string
  baseClass: (typeof BASE_CLASSES)[number]
  /** Distributed points per value (0–4; one HP point = +2 HP). */
  points: Stats
  /** Personal growth in % (sum 350, each 5–90). */
  growthRates: Stats
  /** Aptitudes without origin bonus (sum 16, each 2–8). */
  aptitudes: Aptitudes
  /** Personal ability from the list, or null with free text. */
  personal: string | null
  personalText?: string
  /** Two weapon types with talent. */
  talents: WeaponType[]
}

export type CharacterStatus = 'submitted' | 'returned' | 'released'

export interface CharacterState {
  id: string
  /** Player ID of the owner (null = the GM's character). */
  owner: string | null
  ownerName: string
  status: CharacterStatus
  /** Note from the GM on returning. */
  comment?: string
  creation: Creation
  // ── from release on ──
  level: number
  exp: number
  /** Personal values (rolled). */
  stats: Stats
  classId: string
  rankExp: Partial<Record<WeaponType | MovementRankType, number>>
  classExp: Record<string, number>
  /** Items; the first weapon is equipped. */
  inventory: string[]
  /** Remaining charges of the items (healing potion, lockpick …). */
  charges?: Record<string, number>
  /** Gold the character carries. Missing: 0. */
  gold?: number
  /** Master classes the GM has released via a story condition (02 §3). */
  storyUnlocked: string[]
  /** State since the last camp (E-100). Missing: everything full. */
  chapter?: ChapterState
  /** Occupied slots (E-111). Missing: automatically from the learned ones (highest rank first). */
  equipped?: Slots
  /** Granted by the GM (story, lore, own abilities) or withdrawn (E-111). */
  granted?: Slots
  revoked?: Slots
}

/** What is stored about a character's abilities (E-111); for heirs the only thing (E-115). */
export type SlotChoice = Pick<CharacterState, 'equipped' | 'granted' | 'revoked'>

/** Abilities and combat arts, e.g. equipped or learned. */
export interface Slots {
  abilities: string[]
  arts: string[]
}

/** What remains between the encounters of a chapter (E-33, E-100). */
export interface ChapterState {
  hp: number
  durability: Record<string, number>
  wounds: number
}

/** Max HP with wounds: −20 % per wound, rounded down (01 §5.3). */
export const maxHpWithWoundsOf = (max: number, wounds: number) => Math.max(1, Math.floor(max * (1 - 0.2 * wounds)))

/** From this many wounds a character cannot be deployed until camp. */
export const WOUND_LIMIT = 2

// ── Creation ──────────────────────────────────────────────────────────

/** A fresh creation: the campaign's first origin and background are preselected. */
export const emptyCreation = (c: Pick<Content, 'origins' | 'backgrounds'>): Creation => ({
  name: '',
  description: '',
  origin: c.origins.keys().next().value ?? '',
  background: c.backgrounds.keys().next().value ?? '',
  baseClass: 'rekrut',
  points: { hp: 0, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
  growthRates: { hp: 50, str: 40, mag: 30, spd: 45, dex: 45, def: 35, res: 35, lck: 35, cha: 35 },
  aptitudes: { knowledge: 4, wisdom: 4, will: 4, wish: 4 },
  personal: null,
  talents: [],
})

/** Personal values at level 1 from the baseline and the distributed points. */
export function startValues(e: Creation): Stats {
  const g = CREATION.baseline
  const out = {} as Stats
  for (const k of STAT_KEYS) out[k] = (k === 'hp' ? g.hp : g.other) + (e.points[k] ?? 0) * (k === 'hp' ? CREATION.hpPointValue : 1)
  return out
}

/** Aptitudes with origin bonus (+1 on the origin's aptitude). */
export function aptitudesWithOrigin(c: Content, e: Creation): Aptitudes {
  const h = c.origins.get(e.origin)
  const a = { ...e.aptitudes }
  if (h) a[h.aptitude] += 1
  return a
}

/** Skills from origin and background (without duplicates). */
export function skillsOf(c: Content, e: Creation): string[] {
  const h = c.origins.get(e.origin)
  const hg = c.backgrounds.get(e.background)
  return [...new Set([...(h ? [h.skill] : []), ...(hg?.skills ?? [])])]
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** All limits from 02 §2. Empty list = fine. */
export function checkCreation(c: Content, e: Creation): string[] {
  const p: string[] = []
  const E = CREATION
  if (!e.name?.trim()) p.push('Die Figur braucht einen Namen.')
  if ((e.name ?? '').length > 60) p.push('Der Name ist zu lang (höchstens 60 Zeichen).')
  if (!c.origins.has(e.origin)) p.push('Unbekannte Herkunft.')
  if (!c.backgrounds.has(e.background)) p.push('Unbekannter Hintergrund.')
  if (!BASE_CLASSES.includes(e.baseClass)) p.push('Grundklasse muss Rekrut oder Novize sein.')
  for (const k of STAT_KEYS) {
    const v = e.points?.[k]
    if (!Number.isInteger(v) || v < 0 || v > E.maxPerStat) p.push(`Punkte in ${k.toUpperCase()}: 0 bis ${E.maxPerStat}.`)
  }
  if (e.points && sum(e.points) !== E.points) p.push(`Genau ${E.points} Punkte verteilen (jetzt ${sum(e.points)}).`)
  for (const k of STAT_KEYS) {
    const v = e.growthRates?.[k]
    if (!Number.isInteger(v) || v < E.growthMin || v > E.growthMax) p.push(`Wachstum ${k.toUpperCase()}: ${E.growthMin}–${E.growthMax} %.`)
  }
  if (e.growthRates && sum(e.growthRates) !== E.growthSum) p.push(`Wachstum muss zusammen ${E.growthSum} % ergeben (jetzt ${sum(e.growthRates)} %).`)
  for (const k of MENTAL_KEYS) {
    const v = e.aptitudes?.[k]
    if (!Number.isInteger(v) || v < E.aptitudeMin || v > E.aptitudeMax) p.push(`Anlage ${MENTAL_LABEL[k]}: ${E.aptitudeMin}–${E.aptitudeMax}.`)
  }
  if (e.aptitudes && sum(e.aptitudes) !== E.aptitudeSum) p.push(`Genau ${E.aptitudeSum} Anlagen-Punkte verteilen (jetzt ${sum(e.aptitudes)}).`)
  if (e.personal !== null) {
    const f = c.abilities.get(e.personal)
    if (!f || f.source !== 'personal') p.push('Unbekannte persönliche Fähigkeit.')
  } else if (!e.personalText?.trim()) p.push('Persönliche Fähigkeit wählen oder beschreiben.')
  const talents = new Set(e.talents ?? [])
  if (talents.size !== 2 || [...talents].some((t) => !WEAPON_TYPES.includes(t))) p.push('Genau zwei verschiedene Waffenarten als Talent wählen.')
  const k = c.classes.get(e.baseClass)
  if (k && !startWeaponOf(k, e)) p.push(`Kein Talent passt zu den Waffen der Grundklasse ${k.name} (${[...k.weapons.main, ...k.weapons.beside].join(', ')}).`)
  return p
}

/** Starting weapon: first talent weapon type that the base class wields. */
export function startWeaponOf(k: CharClass, e: Pick<Creation, 'talents'>): string | undefined {
  const kinds = [...k.weapons.main, ...k.weapons.beside]
  const kind = e.talents.find((t) => kinds.includes(t))
  return kind ? START_WEAPON[kind] : undefined
}

/** State of a character at release. */
export function startProgress(
  c: Content,
  e: Creation,
): Pick<CharacterState, 'level' | 'exp' | 'stats' | 'classId' | 'rankExp' | 'classExp' | 'inventory' | 'storyUnlocked'> {
  const k = c.classes.get(e.baseClass)!
  return {
    level: 1,
    exp: 0,
    stats: startValues(e),
    classId: k.id,
    rankExp: {},
    classExp: {},
    inventory: [startWeaponOf(k, e) ?? 'eisenschwert'],
    storyUnlocked: [],
  }
}

// ── Ranks, masteries, classes ─────────────────────────────────────────

export function rankOf(ep: number): Rank {
  let r: Rank = 'E'
  for (const x of RANKS) if (ep >= RANK_EXP[x]) r = x
  return r
}

export function ranksOf(f: Pick<CharacterState, 'rankExp'>): Partial<Record<WeaponType, Rank>> {
  const out: Partial<Record<WeaponType, Rank>> = {}
  for (const kind of WEAPON_TYPES) out[kind] = rankOf(f.rankExp[kind] ?? 0)
  return out
}

/** Learned mastery abilities (remain after the class change, 02 §7). */
export function masteriesOf(c: Content, f: Pick<CharacterState, 'classExp'>): string[] {
  return masteredClasses(c, f).flatMap((kid) => c.classes.get(kid)?.mastery ?? [])
}

/** Classes whose class XP suffice for the mastery (02 §3). */
export function masteredClasses(c: Content, f: Pick<CharacterState, 'classExp'>): string[] {
  return Object.entries(f.classExp)
    .filter(([kid, ep]) => {
      const k = c.classes.get(kid)
      return !!k && ep >= MASTERY_NEED[k.level]
    })
    .map(([kid]) => kid)
}

const RANK_FOR_LEVEL: Partial<Record<CharClass['level'], Rank>> = { beginner: 'D', specialist: 'C', advanced: 'B', master: 'A' }

/** Is the class unlocked for the character? (02 §3) Returns the reason if not. */
export function classUnlocked(c: Content, f: CharacterState, classIdOf: string): { free: boolean; reason?: string } {
  const k = c.classes.get(classIdOf)
  if (!k) return { free: false, reason: 'Unbekannte Klasse.' }
  if (k.level === 'lore') return { free: false, reason: 'Lore-Klassen gibt es nur für Gegner.' }
  if (f.level < LEVEL_FROM[k.level]) return { free: false, reason: `ab Stufe ${LEVEL_FROM[k.level]}` }
  const needs = RANK_FOR_LEVEL[k.level]
  if (needs) {
    const ranks = ranksOf(f)
    const kinds = k.level === 'beginner' ? [...k.weapons.main, ...k.weapons.beside] : [k.weapons.main[0]!]
    if (!kinds.some((a) => RANKS.indexOf(ranks[a] ?? 'E') >= RANKS.indexOf(needs)))
      return { free: false, reason: `braucht Rang ${needs} in ${kinds.map(rankTypeLabel).join(' oder ')}` }
  }
  if (k.level === 'master' && !f.storyUnlocked.includes(k.id)) return { free: false, reason: 'braucht die Story-Bedingung der SL' }
  return { free: true }
}

/** Class floor: personal values below the class's minimum base are raised (02 §3). */
export function withClassFloor(stats: Stats, k: CharClass): Stats {
  const out = { ...stats }
  for (const s of STAT_KEYS) {
    const min = k.minBase[s]
    if (min !== undefined && out[s] < min) out[s] = min
  }
  return out
}

// ── As content for combat and sheet ───────────────────────────────────

/** Fixed group of the player characters in the characters view (not a GM category, E-136). */
export const PLAYER_CHARACTERS = 'spielerfiguren'

/** Player character as `Figur` without slots (basis for what is learned). */
function characterWithoutSlots(c: Content, f: CharacterState): Character {
  const e = f.creation
  const hg = c.backgrounds.get(e.background)
  return {
    id: f.id,
    name: e.name,
    category: PLAYER_CHARACTERS,
    title: hg?.name ?? '',
    description: e.description,
    path: [f.classId],
    level: f.level,
    base: startValues(e),
    growthRates: e.growthRates,
    aptitudes: aptitudesWithOrigin(c, e),
    personal: e.personal ?? 'eigene',
    extraAbilities: [...(f.granted?.abilities ?? []).filter((id) => c.abilities.has(id)), ...masteriesOf(c, f)],
    ranks: ranksOf(f),
    inventory: f.inventory.length ? f.inventory : ['eisenschwert'],
    combatArts: [],
    stats: f.stats,
  }
}

/**
 * What the character has learned (E-111): masteries, weapon rank abilities, weapon and class arts,
 * granted – without withdrawn, without personal and class ability (those always apply).
 */
export function characterLearned(c: Content, f: CharacterState): Slots {
  const chr = characterWithoutSlots(c, f)
  const always = new Set([chr.personal, ...(c.classes.get(f.classId)?.abilities ?? [])])
  const awayA = new Set(f.revoked?.abilities ?? [])
  const awayC = new Set(f.revoked?.arts ?? [])
  return {
    abilities: learnedAbilities(c, chr).filter((id) => !awayA.has(id) && !always.has(id)),
    arts: [...new Set([...(f.granted?.arts ?? []).filter((id) => c.combatArts.has(id)), ...learnedArts(c, chr, masteredClasses(c, f))])].filter(
      (id) => !awayC.has(id),
    ),
  }
}

/** Occupied slots: the chosen ones as far as still learned; without a choice the first learned (E-111). */
export function equippedOf(c: Content, f: CharacterState, learned: Slots = characterLearned(c, f)): Slots {
  const maxK = artSlotsOf(c.classes.get(f.classId))
  if (!f.equipped) return { abilities: learned.abilities.slice(0, SLOTS.abilities), arts: learned.arts.slice(0, maxK) }
  return {
    abilities: f.equipped.abilities.filter((id) => learned.abilities.includes(id)).slice(0, SLOTS.abilities),
    arts: f.equipped.arts.filter((id) => learned.arts.includes(id)).slice(0, maxK),
  }
}

// ── Heirs (E-115): fixed characters from the data, slots and granted things in the game state ─────

/** Is the ID an heir or a prefabricated character of the data (not a player character)? */
export const isHeir = (c: Content, gameState: { characters: Record<string, unknown> }, id: string): boolean => c.characters.has(id) && !gameState.characters[id]

/** Learned things of an heir: from path and ranks of the data, plus granted, without withdrawn. */
export function heirLearned(c: Content, base: Character, w: SlotChoice = {}): Slots {
  const always = new Set([base.personal, ...(c.classes.get(base.path.at(-1)!)?.abilities ?? [])])
  const awayA = new Set(w.revoked?.abilities ?? [])
  const awayC = new Set(w.revoked?.arts ?? [])
  const plusA = (w.granted?.abilities ?? []).filter((id) => c.abilities.has(id) && c.abilities.get(id)!.source !== 'lore')
  const plusC = (w.granted?.arts ?? []).filter((id) => c.combatArts.has(id))
  return {
    abilities: [...new Set([...learnedAbilities(c, base), ...plusA])].filter((id) => !awayA.has(id) && !always.has(id)),
    arts: [...new Set([...learnedArts(c, base), ...base.combatArts, ...plusC])].filter((id) => !awayC.has(id)),
  }
}

/** Occupied slots of an heir: the chosen ones, otherwise those from the data (as far as still learned). */
export function heirEquipped(c: Content, base: Character, w: SlotChoice = {}, learned: Slots = heirLearned(c, base, w)): Slots {
  const choice = w.equipped ?? { abilities: base.equipped ?? learned.abilities, arts: base.combatArts }
  return {
    abilities: choice.abilities.filter((id) => learned.abilities.includes(id)).slice(0, SLOTS.abilities),
    arts: choice.arts.filter((id) => learned.arts.includes(id)).slice(0, artSlotsOf(c.classes.get(base.path.at(-1)!))),
  }
}

/** Heir with the slots from the game state; granted counts as an addition. */
export function asHeir(c: Content, base: Character, w: SlotChoice): Character {
  const s = heirEquipped(c, base, w)
  return { ...base, equipped: s.abilities, combatArts: s.arts }
}

/** Learned things of a player or heir character (for commands and sheet). */
export function learnedOf(
  c: Content,
  gameState: { characters: Record<string, CharacterState>; heirSlots?: Record<string, SlotChoice> },
  id: string,
): Slots | null {
  const f = gameState.characters[id]
  if (f) return characterLearned(c, f)
  const base = c.characters.get(id)
  return base ? heirLearned(c, base, gameState.heirSlots?.[id]) : null
}

/** Released player character as `Figur` of the game data (for combat values, sheet, encounters). */
export function asCharacter(c: Content, f: CharacterState): Character {
  const slots = equippedOf(c, f)
  return { ...characterWithoutSlots(c, f), equipped: slots.abilities, combatArts: slots.arts }
}

const cache = new WeakMap<Content, WeakMap<object, WeakMap<object, Content>>>()
const NO_HEIR_SLOTS = {}
/**
 * Game data plus released player characters and the heirs' slots (E-115). Cached
 * per character and heir object, which only change when a character event comes.
 */
export function withCharacters(c: Content, characters: Record<string, CharacterState>, heirSlots: Record<string, SlotChoice> = NO_HEIR_SLOTS): Content {
  let proC = cache.get(c)
  if (!proC) cache.set(c, (proC = new WeakMap()))
  let proA = proC.get(characters)
  if (!proA) proC.set(characters, (proA = new WeakMap()))
  const hit = proA.get(heirSlots)
  if (hit) return hit
  const map = new Map(c.characters)
  for (const [id, w] of Object.entries(heirSlots)) {
    const base = c.characters.get(id)
    if (base && !characters[id]) map.set(id, asHeir(c, base, w))
  }
  for (const f of Object.values(characters)) if (f.status === 'released') map.set(f.id, asCharacter(c, f))
  const isNew = { ...c, characters: map }
  proA.set(heirSlots, isNew)
  return isNew
}

// ── Level-up ─────────────────────────────────────────────────────────

/** Effective growth: personal + class (02 §5). */
export function growthOf(c: Content, f: CharacterState): Stats {
  const k = c.classes.get(f.classId)!
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = Math.max(0, f.creation.growthRates[s] + (k.growthRates[s] ?? 0))
  return out
}

/** Highest personal value = class cap − class modifier. */
export function maxPersonalOf(k: CharClass): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = classCap(k, s) - (k.modifiers[s] ?? 0)
  return out
}

export function rollLevelUp(c: Content, f: CharacterState, rng: Rng): { gains: Stats; attempts: number } {
  const k = c.classes.get(f.classId)!
  const r = levelUp({ growth: growthOf(c, f), personal: f.stats, maxPersonal: maxPersonalOf(k) }, rng)
  return { gains: r.gains, attempts: r.attempts }
}

/** XP bonus from abilities (effect `ep`, e.g. "Lernbegierig" +20 %): personal and equipped. */
export function expFactor(c: Content, f: CharacterState): number {
  const ids = [f.creation.personal ?? 'eigene', ...equippedOf(c, f).abilities]
  let percent = 0
  for (const id of ids) for (const e of c.abilities.get(id)?.effects ?? []) if (e.type === 'exp') percent += e.percent
  return 1 + percent / 100
}
