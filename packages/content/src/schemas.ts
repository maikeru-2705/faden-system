/**
 * Zod schemas of the game data. The data is the source; the readable rulebook is generated from it (E-21).
 * Specifications: docs/specs/02 (classes), 03 (weapons, enemies), 01 §4 (terrain).
 */
import { z } from 'zod'
import { BUILT_IN_STATUSES, LETTER_RANKS, MENTAL_KEYS, MOVEMENT_TYPES, RANKS, STAT_KEYS, WEAPON_TYPES, type LetterRank } from '@faden/rules'
import { ID_MAX_LENGTH } from '@faden/shared'

// Image keys (figur_<id>, krit_figur_<id> …) allow the same length, so every entry can get a picture
const id = z
  .string()
  .regex(/^[a-z0-9_]+$/, 'IDs: nur a–z, 0–9, _')
  .max(ID_MAX_LENGTH, `IDs: höchstens ${ID_MAX_LENGTH} Zeichen`)
const statKey = z.enum(STAT_KEYS)
const partialStats = z.record(statKey, z.number().int())
const fullStats = z.object(Object.fromEntries(STAT_KEYS.map((k) => [k, z.number().int()])) as Record<(typeof STAT_KEYS)[number], z.ZodNumber>)
const weaponType = z.enum(WEAPON_TYPES)
const movementType = z.enum(MOVEMENT_TYPES)
/** Ranks content asks for are letters (E–S); plus steps are only reached, never required. */
const rank = z.enum(LETTER_RANKS)

export const CLASS_TIERS = ['base', 'beginner', 'specialist', 'advanced', 'master', 'lore'] as const
export type ClassTier = (typeof CLASS_TIERS)[number]

/** Minimum character level per class tier (02 §3). */
export const LEVEL_FROM: Record<ClassTier, number> = {
  base: 1,
  beginner: 5,
  specialist: 20,
  advanced: 35,
  master: 45,
  lore: 1,
}

/** Guide value of the class cap per class tier (02 §5), HP always ×2. */
export const CAP: Record<ClassTier, number> = {
  base: 20,
  beginner: 25,
  specialist: 35,
  advanced: 45,
  master: 55,
  lore: 99,
}

/** Rank required in the main weapon to unlock (02 §3). */
export const RANK_TO_UNLOCK: Partial<Record<ClassTier, LetterRank>> = {
  beginner: 'D',
  specialist: 'C',
  advanced: 'B',
  master: 'A',
}

// ── Character creation (02 §2): skills, origins, backgrounds; per campaign through rule packs ──

/** A skill for checks (01 §6); trained gives +SKILL_BONUS. */
export const SkillSchema = z.object({ id, name: z.string(), hint: z.string().default('') })
export type Skill = z.infer<typeof SkillSchema>

/** Origin: +1 on one aptitude and a skill. */
export const OriginSchema = z.object({ id, name: z.string(), aptitude: z.enum(MENTAL_KEYS), skill: id })
export type Origin = z.infer<typeof OriginSchema>

export const BackgroundSchema = z.object({ id, name: z.string(), skills: z.array(id), description: z.string().default('') })
export type Background = z.infer<typeof BackgroundSchema>

export const TerrainSchema = z.object({
  id,
  name: z.string(),
  category: z.enum(['ground', 'cover', 'water', 'obstacle', 'lore']),
  /** Movement cost per movement type; null = impassable. */
  cost: z.object(
    Object.fromEntries(MOVEMENT_TYPES.map((m) => [m, z.number().int().positive().nullable()])) as Record<
      (typeof MOVEMENT_TYPES)[number],
      z.ZodNullable<z.ZodNumber>
    >,
  ),
  bonus: z.object({ avoid: z.number().int(), def: z.number().int(), res: z.number().int() }),
  healingPercent: z.number().int().min(0).max(100).default(0),
  hint: z.string().optional(),
})
export type Terrain = z.infer<typeof TerrainSchema>

export const WeaponSchema = z.object({
  id,
  name: z.string(),
  kind: weaponType,
  mt: z.number().int().min(0),
  hit: z.number().int().min(0),
  crit: z.number().int().min(0),
  wt: z.number().int().min(0),
  range: z.tuple([z.number().int().min(1), z.number().int().min(1)]).refine(([a, b]) => a <= b, 'Reichweite min ≤ max'),
  uses: z.number().int().min(0),
  rank,
  damageType: z.enum(['physical', 'magical']),
  effectiveAgainst: z.array(z.string()).default([]),
  superEffectiveAgainst: z.array(z.string()).default([]),
  /** Which stat carries the attack; default Str (physical) or Mag (magical). */
  attackStat: z.enum(['str', 'mag', 'dex', 'str_dex']).optional(),
  minDamage: z.number().int().optional(),
  followUpBonus: z.number().optional(),
  /** Enemies only (natural weapons), not sold. */
  natural: z.boolean().default(false),
  /**
   * Spell (E-121): not in the inventory but learned through rank;
   * `hb` = uses per encounter (refilled after every fight). Staff spells heal (support magic).
   */
  spell: z.boolean().default(false),
  /** Model of the spell, like `herkunft` for abilities. */
  origin: z.string().optional(),
  description: z.string().optional(),
  /** What it costs in a shop (gold); without a price it cannot be bought or sold. */
  price: z.number().int().min(0).max(99999).optional(),
})
export type WeaponDef = z.infer<typeof WeaponSchema>

export const ClassSchema = z.object({
  id,
  name: z.string(),
  level: z.enum(CLASS_TIERS),
  role: z.string(),
  movementType,
  mov: z.number().int().min(0),
  weapons: z.object({ main: z.array(weaponType).min(1), beside: z.array(weaponType).default([]) }),
  /** Class modifiers (flat, on personal stats). */
  modifiers: partialStats.default({}),
  bldBonus: z.number().int().default(0),
  /** Wachstumsmodifikatoren in %. */
  growthRates: partialStats.default({}),
  /** Deviations from the guide cap of the class tier. */
  caps: partialStats.default({}),
  minBase: partialStats.default({}),
  mentalBonus: z.record(z.enum(MENTAL_KEYS), z.number().int().min(0).max(3)).default({}),
  /** Which classes lead up to this one (one is enough). Empty for base and lore classes. */
  from: z.array(id).default([]),
  /** Class abilities (02 §7): always on while the class is active, without a slot; a class can have several. */
  abilities: z.array(id).default([]),
  /** Mastery ability (learned via class EP, stays after a class change and can be equipped in any class). */
  mastery: id.optional(),
  /** Model class whose abilities are adopted (E-117). */
  archetype: z.string().optional(),
  /** Combat technique learned with the mastery (e.g. Astra). */
  masterArt: id.optional(),
  /** Extra combat technique slots in this class ("Kampftechniken +1/+2/+3"). */
  artSlots: z.number().int().min(0).max(3).default(0),
  tags: z.array(z.string()).default([]),
  playable: z.boolean().default(true),
  description: z.string(),
})
export type CharClass = z.infer<typeof ClassSchema>

/**
 * Battle dialogue (E-133): lines shown before a hero's first fight with this enemy.
 * `withValue`: character ID for a special dialogue with exactly this hero; if missing, it applies to everyone.
 * `speaker`: the enemy or the hero currently fighting it.
 */
export const DialogueSchema = z.object({
  withValue: id.optional(),
  /** Empty lines (still in draft) are skipped in play. */
  rows: z.array(z.object({ speaker: z.enum(['enemy', 'hero']), text: z.string() })).min(1),
})
export type Dialogue = z.infer<typeof DialogueSchema>

/**
 * GM category (E-136): organizes characters and enemy templates in the characters view. Each character or template is in exactly one.
 * Kind "figur" = a single person with fixed level and inventory (heir, companion, NPC); "vorlage" = enemy type that grows with the level and can appear any number of times.
 */
export const CategorySchema = z.object({
  id,
  name: z.string().min(1),
  kind: z.enum(['character', 'template']),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Farbe als #rrggbb')
    .default('#8a8f98'),
  order: z.number().int().default(0),
})
export type Category = z.infer<typeof CategorySchema>

export const EnemySchema = z.object({
  id,
  name: z.string(),
  /** Short text on the map marker (up to 3 characters); without it, the first two letters of the ID. */
  abbreviation: z.string().min(1).max(3).optional(),
  /** GM category (E-136), kind "vorlage". */
  category: id,
  /** An id from the campaign's families (Terms.families). */
  family: z.string().min(1),
  role: z.enum(['footsoldier', 'standard', 'elite', 'boss']),
  /** Personal stats at level 1. */
  base: fullStats,
  /** Growth in % per level (no dice: value = base + ⌊(level − 1) × growth / 100⌋). */
  growthRates: fullStats,
  /** Class and weapon depending on the template's level. */
  line: z
    .array(z.object({ fromLevel: z.number().int().min(1), classId: id, weapon: id }))
    .min(1)
    .refine((l) => l.every((s, i) => i === 0 || s.fromLevel > l[i - 1]!.fromLevel), 'linie aufsteigend nach abStufe'),
  tags: z.array(z.string()).default([]),
  /** Bosses act twice per enemy phase (03 §8, replaces legendary actions). */
  actionsPerPhase: z.number().int().min(1).max(3).default(1),
  /**
   * Barrier (E-124): `kreise` rings of `punkte` each. The unit never
   * loses HP; damage hits the outer ring, an empty ring breaks. `versiegelt`: initially no hit has any effect until the GM opens it.
   */
  barrier: z.object({ circles: z.number().int().min(1), points: z.number().int().min(1), sealed: z.boolean().default(false) }).optional(),
  /** Is everywhere at once (Omnis): every unit can attack it from any cell; it never counters. */
  everywhere: z.boolean().optional(),
  /** IDs from the abilities (quelle 'gegner' or 'lore'). */
  abilities: z.array(id).default([]),
  /** Battle dialogues (E-133), apply wherever the template fights; the encounter can replace them per enemy. */
  dialogues: z.array(DialogueSchema).default([]),
  /** Reference to the old 5e version in the vault. */
  old5e: z.string().optional(),
  description: z.string(),
})
export type Enemy = z.infer<typeof EnemySchema>

// ── Abilities and combat arts (03 §5, §6) ─────────────────────────────────

const statsPartial = z.record(statKey, z.number().int())
const combatBonus = z
  .object({
    atk: z.number().int(),
    prot: z.number().int(),
    hit: z.number().int(),
    avoid: z.number().int(),
    crit: z.number().int(),
    critAvoid: z.number().int(),
    as: z.number().int(),
  })
  .partial()

export const ConditionSchema = z
  .object({
    initiated: z.boolean(),
    weaponType: z.array(weaponType),
    enemyWeaponType: z.array(weaponType),
    hpBelowPercent: z.number().int().min(1).max(100),
    hpFull: z.boolean(),
    hpFromPercent: z.number().int().min(1).max(100),
    distanceMin: z.number().int().min(1),
    targetTags: z.array(z.string()),
    movedMin: z.number().int().min(1),
    targetPredictable: z.boolean(),
    selfPredictable: z.boolean(),
    withArt: z.boolean(),
  })
  .partial()

export const PROC_EFFECTS = [
  'second_strike',
  'halve_damage',
  'halve_defense',
  'damage_plus_50',
  'guaranteed_crit',
  'heal_from_damage',
  'damage_plus_30',
  'survive',
] as const
export const RULES = [
  'guaranteed_follow_up',
  'follow_up_threshold',
  'no_enemy_counter',
  'against_resistance',
  'sturdy',
  'effectiveness_protection',
  'incorporeal',
  'immovable',
  'crit_damage_plus',
  'ignore_terrain',
  'damage_taken_percent',
] as const
/** Built-in statuses that hits and abilities can inflict (E-95); a campaign's counters can be inflicted by their ID too. */
export const STATUSES = BUILT_IN_STATUSES
/** A built-in status or a counter ID (checked against the campaign's counters when loading). */
const statusSchema = z.string().regex(/^[a-z][a-z0-9_]*$/)
/** Lowers a counter of the target (songs, phase effects, items). */
const counterMinusSchema = z.object({ counter: z.string().regex(/^[a-z][a-z0-9_]*$/), amount: z.number().int().min(1) })

/**
 * A counter on units (e.g. Faden's "Erstarrung"): rises through hits and effects up to `max`, and its levels
 * change what the unit can do. Reset at the end of every encounter.
 */
export const CounterSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string().min(1),
  /** Short description for the rulebook and tooltips. */
  description: z.string().default(''),
  max: z.number().int().min(1).max(20),
  /** One-shot fights without retreat: whoever runs out of time on the ground gets this counter's "out" level. */
  takesDowned: z.boolean().default(false),
  /** "Wachrütteln": a neighbouring ally can spend its action to lower the counter by this much (0 = not possible). */
  rouse: z.number().int().min(0).default(0),
  /** From level `at` on (the highest reached level wins per field; flags add up). */
  levels: z
    .array(
      z.object({
        at: z.number().int().min(1),
        /** Hit rate change. */
        hit: z.number().int().optional(),
        /** Tag the unit gets (for effectiveness and auras). */
        tag: z.string().optional(),
        moveHalved: z.boolean().optional(),
        noMove: z.boolean().optional(),
        noCounter: z.boolean().optional(),
        /** Can neither act nor be healed back up; counts as defeated for the victory check and the end of the fight. */
        out: z.boolean().optional(),
        /** What the level means: a few words for lists, a sentence for tooltips (German). */
        short: z.string().default(''),
        text: z.string().default(''),
      }),
    )
    .default([]),
})
export type Counter = z.infer<typeof CounterSchema>
const protectionSchema = z.object({ minus: z.number().int().min(0).optional(), immune: z.array(statusSchema).optional() })

const condition = ConditionSchema.optional()
const chanceSchema = z.union([z.object({ value: statKey, factor: z.number().positive() }), z.object({ fixed: z.number().int().min(0).max(100) })])
export const EffectSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('stats'), stats: statsPartial }),
    z.object({ type: z.literal('mental'), stats: z.record(z.enum(MENTAL_KEYS), z.number().int()) }),
    z.object({ type: z.literal('combat'), bonus: combatBonus, condition }),
    z.object({ type: z.literal('rule'), rule: z.enum(RULES), value: z.number().int().optional(), tags: z.array(z.string()).optional(), condition }),
    z.object({
      type: z.literal('trigger'),
      chance: z.union([z.object({ value: statKey, factor: z.number().positive() }), z.object({ fixed: z.number().int().min(0).max(100) })]),
      effect: z.enum(PROC_EFFECTS),
      condition,
    }),
    z.object({
      type: z.literal('healing'),
      plus: z.number().int(),
      selfPercent: z.number().int().min(1).max(100).optional(),
      chance: chanceSchema.optional(),
      free: z.boolean().optional(),
    }),
    z.object({ type: z.literal('song'), counterMinus: counterMinusSchema.optional(), strengthen: z.boolean().optional() }),
    z.object({ type: z.literal('range'), weaponType: z.array(weaponType).min(1), plus: z.number().int() }),
    z.object({ type: z.literal('check'), bonus: z.number().int(), against: z.string() }),
    z.object({
      type: z.literal('aura'),
      radius: z.number().int().min(1),
      target: z.enum(['allies', 'enemy']),
      bonus: combatBonus.default({}),
      targetTags: z.array(z.string()).optional(),
      mov: z.number().int().optional(),
      stats: statsPartial.optional(),
      protection: protectionSchema.optional(),
      self: z.boolean().optional(),
      chance: chanceSchema.optional(),
    }),
    z.object({
      type: z.literal('per_nearby'),
      radius: z.number().int().min(1),
      who: z.enum(['allies', 'enemy']),
      bonus: combatBonus.optional(),
      stats: statsPartial.optional(),
      max: z.number().int().min(1).optional(),
    }),
    z.object({ type: z.literal('per_victory'), stats: statsPartial, max: z.number().int().min(1) }),
    z.object({
      type: z.literal('on_hit'),
      status: statusSchema,
      levels: z.number().int().min(1).max(4).optional(),
      base: z.number().int().min(0).max(100),
      fixed: z.boolean().optional(),
      condition,
    }),
    z.object({ type: z.literal('status_protection'), minus: z.number().int().min(0).optional(), immune: z.array(statusSchema).optional() }),
    z.object({ type: z.literal('movement'), mov: z.number().int().optional(), remainingMove: z.number().int().optional(), klettern: z.boolean().optional() }),
    z.object({
      type: z.literal('phase'),
      healPercent: z.number().int().optional(),
      counterMinus: counterMinusSchema.optional(),
      radius: z.number().int().optional(),
      when: z.enum(['own', 'opposing']).optional(),
      status: z.object({ status: statusSchema, base: z.number().int().min(0).max(100), levels: z.number().int().min(1).optional() }).optional(),
      target: z.enum(['allies', 'enemy']).optional(),
      summon: z.object({ template: z.string(), count: z.number().int().min(1), countEven: z.number().int().min(1).optional() }).optional(),
    }),
    z.object({
      type: z.literal('gambit'),
      form: z.enum(['line', 'cone', 'circle', 'square']),
      size: z.number().int().min(1).max(8),
      around: z.enum(['self', 'target']).optional(),
      range: z.number().int().min(1).optional(),
      mt: z.number().int().optional(),
      hit: z.number().int(),
      damageType: z.enum(['physical', 'magical']),
      status: z.object({ status: statusSchema, base: z.number().int().min(0).max(100), levels: z.number().int().min(1).optional() }).optional(),
      targets: z.enum(['enemy', 'all']).optional(),
      /** Lingering area: raises `counter` with a chance each phase; `hit` changes the hit rate of whoever stands in it. */
      cloud: z
        .object({ rounds: z.number().int().min(1), base: z.number().int().min(0).max(100), counter: z.string(), hit: z.number().int().optional() })
        .optional(),
    }),
    z.object({ type: z.literal('after_combat'), healPercent: z.number().int().optional() }),
    z.object({
      type: z.literal('action'),
      action: z.string(),
      /** Generic actions "inflict" and "heal": range, status with base chance, HP, who may be healed. */
      range: z.tuple([z.number().int().min(0), z.number().int().min(0)]).optional(),
      status: z.object({ status: statusSchema, base: z.number().int().min(0).max(100), levels: z.number().int().min(1).optional() }).optional(),
      heal: z.number().int().min(1).optional(),
      onlyFamilies: z.array(z.string()).optional(),
      exceptTemplates: z.array(z.string()).optional(),
    }),
    z.object({ type: z.literal('exp'), percent: z.number().int() }),
  ])
  .superRefine((e, ctx) => {
    if (e.type !== 'rule') return
    if (e.rule === 'follow_up_threshold' && e.value === undefined) ctx.addIssue({ code: 'custom', message: 'nachsetz_schwelle braucht wert' })
    if (e.rule === 'effectiveness_protection' && !e.tags?.length) ctx.addIssue({ code: 'custom', message: 'effektivitaetsschutz braucht tags' })
    if (e.rule === 'damage_taken_percent' && e.value === undefined) ctx.addIssue({ code: 'custom', message: 'erlittener_schaden_prozent braucht wert' })
  })
export type Effect = z.infer<typeof EffectSchema>

export const ABILITY_SOURCES = ['class', 'mastery', 'weapon_rank', 'personal', 'lore', 'enemy'] as const

export const AbilitySchema = z.object({
  id,
  name: z.string(),
  source: z.enum(ABILITY_SOURCES),
  /** Rule text for the rulebook. Must match the effects. */
  /** Model and name source (abbreviation, "eigen" for custom). */
  origin: z.string().optional(),
  description: z.string(),
  effects: z.array(EffectSchema).default([]),
  /** Only for quelle 'waffenrang'. */
  weaponRank: z.object({ kind: weaponType, rank }).optional(),
  /**
   * Level ability of a personal line (E-123): learned from level `ab` if the character has the
   * personal ability `von`; goes into the slots. A higher level of the same line replaces the lower one.
   */
  level: z.object({ from: id, startAt: z.number().int().min(2) }).optional(),
  /** Personal ability no longer selectable at creation (old version; existing characters keep it). */
  notSelectable: z.boolean().optional(),
  /** Limits for active abilities (E-97): X× per encounter, cooldown in rounds. */
  use: z.object({ perEncounter: z.number().int().min(1).optional(), cooldown: z.number().int().min(1).optional() }).optional(),
})
export type Ability = z.infer<typeof AbilitySchema>

export const CombatArtSchema = z.object({
  id,
  name: z.string(),
  kind: weaponType.refine((a) => !['staff', 'white_magic', 'black_magic'].includes(a), 'Stäbe und Magie haben keine Kampftechniken'),
  /** Learned on reaching this rank. */
  rank,
  /** Class art (E-113): only learned while the character has this class (and has reached the rank). */
  classId: id.optional(),
  uses: z.number().int().min(1),
  mt: z.number().int().default(0),
  hit: z.number().int().default(0),
  crit: z.number().int().default(0),
  rangePlus: z.number().int().min(0).default(0),
  effectiveAgainst: z.array(z.string()).default([]),
  brave: z.boolean().default(false),
  noCounter: z.boolean().default(false),
  halveDefense: z.boolean().default(false),
  healDamage: z.boolean().default(false),
  /** Board: target n cells away from the attacker if a strike hits and the cell is free. */
  knockback: z.number().int().min(0).default(0),
  /** Bonuses for the whole fight (e.g. "Ausw. +10 im Kampf"). */
  bonus: combatBonus.optional(),
  noFollowUp: z.boolean().default(false),
  /** Only learnable via a class's `meisterKunst`, not via weapon rank (e.g. Astra). */
  masteryOnly: z.boolean().default(false),
  /** Several strikes with `prozent` % damage each (Astra). */
  strikes: z.object({ count: z.number().int().min(1).max(5), percent: z.number().int().min(1).max(100) }).optional(),
  /** Magischer Angriff: Mag gegen Res. */
  magical: z.boolean().default(false),
  minDamage: z.number().int().min(1).optional(),
  /** Trigger: attack + atk with a chance of ⌊value / teiler⌋ %. */
  proc: z.object({ value: statKey, divisor: z.number().int().min(1), atk: z.number().int() }).optional(),
  /** Where name and values come from (abbreviation, "eigen" for custom). */
  origin: z.string().optional(),
  description: z.string(),
})
export type CombatArtDef = z.infer<typeof CombatArtSchema>

// ── Characters (premade player characters, e.g. the one-shot heirs) ────────

/** Rules of character creation (02 §2, E-51). */
export const CREATION = {
  baseline: { hp: 18, other: 4 },
  points: 12,
  maxPerStat: 4,
  hpPointValue: 2,
  growthSum: 350,
  growthMin: 5,
  growthMax: 90,
  aptitudeSum: 16,
  aptitudeMin: 2,
  aptitudeMax: 8,
} as const

/** Ability slots (02 §8, E-111): freely assignable abilities and combat arts. */
export const SLOTS = { abilities: 5, arts: 3 } as const
/** Kampftechnik-Slots in einer Klasse: 3 + Klassenbonus. */
export const artSlotsOf = (k: Pick<CharClass, 'artSlots'> | undefined): number => SLOTS.arts + (k?.artSlots ?? 0)

/** Profile of a character: basic data, history with points in time, preferences, important items (status screen page 4/5). */
export const ProfileSchema = z.object({
  age: z.string().optional(),
  birthday: z.string().optional(),
  size: z.string().optional(),
  origin: z.string().optional(),
  family: z.string().optional(),
  quote: z.string().optional(),
  /** Wichtige Stationen, z. B. { wann: 'vor 5 Jahren', text: '…' }. */
  story: z.array(z.object({ when: z.string(), text: z.string() })).default([]),
  mag: z.array(z.string()).default([]),
  notMag: z.array(z.string()).default([]),
  interests: z.array(z.string()).default([]),
  /** Important items (keepsakes, story), no game stats. */
  important: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
})
export type Profile = z.infer<typeof ProfileSchema>

export const CharacterSchema = z.object({
  id,
  name: z.string(),
  /** GM category (E-136), kind "figur". */
  category: id,
  title: z.string(),
  description: z.string(),
  /** Classes in the order the character went through them. The last one is active. */
  path: z.array(id).min(1),
  level: z.number().int().min(1).max(99),
  /** Personal stats at level 1. */
  base: fullStats,
  /** Personal growth in %. */
  growthRates: fullStats,
  aptitudes: z.object(Object.fromEntries(MENTAL_KEYS.map((k) => [k, z.number().int()])) as Record<(typeof MENTAL_KEYS)[number], z.ZodNumber>),
  personal: id,
  /** Further abilities (lore …). Masteries and weapon rank abilities are derived from path and ranks. */
  extraAbilities: z.array(id).default([]),
  ranks: z.record(weaponType, z.enum(RANKS)),
  /** Weapons and items; the first weapon is equipped (unless `waffe` says otherwise). */
  inventory: z.array(id).min(1).max(5),
  /** Weapon equipped at the start of the encounter, also a spell (E-121). */
  weapon: id.optional(),
  /** Equipped combat techniques (3 + class bonus, E-111, E-117). */
  combatArts: z.array(id).max(6).default([]),
  /**
   * Equipped abilities (at most 5, E-111) from the learned ones (masteries, weapon rank, extras).
   * If the field is missing, all learned ones apply. Personal and class ability always apply.
   */
  equipped: z.array(id).max(5).optional(),
  beastForm: z.string().optional(),
  /** Companion (Lio, Jorin; E-05, 04 §8): only fights along if the GM adds them to the encounter (E-129). */
  companion: z.boolean().optional(),
  /** Profile for the status screen (pages "Steckbrief" and "Wichtiges"); everything optional, editable in the workshop. */
  profile: ProfileSchema.optional(),
  /**
   * Actual personal stats (player characters who roll their level-ups, E-70).
   * If the field is missing, the expected value from base, growth and level applies (heirs, NPCs).
   */
  stats: fullStats.optional(),
})
export type Character = z.infer<typeof CharacterSchema>

// ── Karten (07, E-24, E-31) ─────────────────────────────────────────────────

/** A cell as [x, y], 0-based, x to the right, y downwards. */
const tile = z.tuple([z.number().int().min(0), z.number().int().min(0)])

export const MapSchema = z
  .object({
    id,
    name: z.string(),
    /**
     * Combat map (encounters only) or exploration map (E-132): on an exploration map the party moves freely,
     * the GM reveals areas, and a fight starts wherever everyone is standing.
     */
    kind: z.enum(['combat', 'exploration']).default('combat'),
    /** Scale: meters per cell (default 3, E-31). */
    tileMeters: z.union([z.literal(3), z.literal(1.5)]).default(3),
    /** Reference to the old SVG map in the vault (template). */
    template: z.string().optional(),
    /** How the workshop underlays the template image (E-67): offset and width in cells, opacity 0–1. */
    templateAlignment: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), opacity: z.number().min(0).max(1) }).optional(),
    /** Painted map image (E-105): exists as image "karte_<id>"; `gelaende` = visibility of the terrain colors above it (0–1). */
    image: z.object({ terrain: z.number().min(0).max(1).default(0.25) }).optional(),
    /** Character → terrain ID. */
    legend: z.record(z.string().length(1), id),
    /** Tile rows, all the same length. */
    rows: z.array(z.string()).min(1),
    objects: z
      .array(
        z.object({
          name: z.string(),
          tile,
          kind: z.enum(['door', 'chest', 'lever', 'stairs', 'hatch', 'marking', 'item', 'line']),
          hint: z.string().optional(),
          /** Door: when closed it blocks the cell until someone opens it (interact). */
          closed: z.boolean().optional(),
          /** Door/chest: needs a key, lockpick or "Schlösser öffnen". */
          locked: z.boolean().optional(),
          /** Chest: item or weapon inside. */
          content: id.optional(),
        }),
      )
      .default([]),
    zones: z
      .array(
        z.object({
          id,
          name: z.string(),
          /** area (E-132): hidden on exploration maps until the GM reveals it. */
          kind: z.enum(['start', 'reinforcement', 'trigger', 'silence', 'crystal_cloud', 'rift', 'target', 'note', 'area']),
          tiles: z.array(tile).min(1),
          hint: z.string().optional(),
        }),
      )
      .default([]),
    description: z.string(),
  })
  .superRefine((k, ctx) => {
    const width = k.rows[0]!.length
    k.rows.forEach((z, y) => {
      if (z.length !== width) ctx.addIssue({ code: 'custom', message: `Zeile ${y} hat ${z.length} statt ${width} Zeichen` })
      for (const ch of z) if (!(ch in k.legend)) ctx.addIssue({ code: 'custom', message: `Zeichen „${ch}“ in Zeile ${y} fehlt in der Legende` })
    })
    const inside = ([x, y]: [number, number]) => x < width && y < k.rows.length
    for (const o of k.objects) if (!inside(o.tile)) ctx.addIssue({ code: 'custom', message: `Objekt ${o.name} liegt außerhalb` })
    for (const zn of k.zones) for (const f of zn.tiles) if (!inside(f)) ctx.addIssue({ code: 'custom', message: `Zone ${zn.id}: Feld ${f} liegt außerhalb` })
  })
export type GameMap = z.infer<typeof MapSchema>

/** Shared legend of all maps (07 §1). Individual maps may add to it. */
export const DEFAULT_LEGEND: Record<string, string> = {
  '.': 'ebene',
  ',': 'beet',
  ':': 'truemmer',
  s: 'sand',
  W: 'wald',
  S: 'saeule',
  F: 'festung',
  T: 'treppe',
  '-': 'haengesteg',
  '~': 'abgrund',
  '#': 'mauer',
  x: 'stillstaub',
  r: 'riss_rand',
  w: 'flachwasser',
}

// ── Begegnungen (06 M4, 08 §5) ──────────────────────────────────────────────

/** Items that are not weapons (03 §7, E-85). */
export const ItemSchema = z.object({
  id,
  name: z.string(),
  kind: z.enum(['consumable', 'key_item', 'lockpick', 'talisman']),
  /** Number of uses until the item is used up. */
  charges: z.number().int().min(1),
  effect: z.object({ heal: z.union([z.number().int().min(1), z.literal('voll')]).optional(), counterMinus: counterMinusSchema.optional() }).default({}),
  /** Key: for doors, chests or both. */
  key: z.enum(['door', 'chest', 'all']).optional(),
  /** Talisman: ability that applies while it is in the inventory (Bram's lantern). */
  ability: id.optional(),
  /** What it costs in a shop (gold); without a price it cannot be bought or sold. */
  price: z.number().int().min(0).max(99999).optional(),
  description: z.string(),
})
export type Item = z.infer<typeof ItemSchema>

/** Siegbedingungen (E-84). */
export const VictorySchema = z.discriminatedUnion('kind', [
  /** All enemies defeated (those in torpor count). */
  z.object({ kind: z.literal('defeat_all') }),
  /** All enemies of this template defeated (e.g. the boss). */
  z.object({ kind: z.literal('defeat_target'), template: id }),
  /** One or all characters of the player side stand in the zone; optionally until the end of a round. */
  z.object({
    kind: z.literal('reach_tile'),
    zone: id,
    who: z.enum(['one', 'all']).default('one'),
    untilRound: z.number().int().min(1).optional(),
    /** Only counts once the barrier of this enemy template is fully broken (E-124: the seam opens). */
    afterBarrier: id.optional(),
  }),
  /** Hold out until the end of this round. */
  z.object({ kind: z.literal('survive'), rounds: z.number().int().min(1) }),
])
export type Victory = z.infer<typeof VictorySchema>

export const BEHAVIORS = ['attack', 'hold', 'guard_area', 'ignore'] as const

/**
 * A step in a scripted conversation. Without `next` a step is followed by the one below it; 'end' ends the script.
 * Lines are spoken by a character (null = narrator), a choice is answered by the player of the addressed character,
 * a check is rolled by the addressed character and jumps on success or failure.
 */
const stepId = z.string().min(1).max(40)
const next = stepId.optional()
export const ScriptStepSchema = z.discriminatedUnion('type', [
  z.object({ id: stepId, type: z.literal('line'), who: z.string().nullable(), text: z.string().max(1000), next }),
  z.object({
    id: stepId,
    type: z.literal('choice'),
    who: z.string(),
    options: z
      .array(z.object({ text: z.string().min(1).max(300), next }))
      .min(1)
      .max(4),
  }),
  z.object({
    id: stepId,
    type: z.literal('check'),
    who: z.string(),
    value: z.string(),
    difficulty: z.enum(['easy', 'normal', 'hard', 'very_hard', 'heroic']),
    onSuccess: next,
    onFailure: next,
  }),
])
export type ScriptStep = z.infer<typeof ScriptStepSchema>

/** Scene or handout (E-102): title, text, optionally image "szene_<id>" and music track. */
export const SceneSchema = z.object({
  id,
  title: z.string().min(1),
  /** What the players read. Paragraphs separated by blank lines. */
  text: z.string().default(''),
  /** Music track (ID from the music list) that starts when shown. */
  music: z.string().optional(),
  /** GM only. */
  note: z.string().optional(),
  /** Support talk: the scene's script is the talk between these two characters at this bond rank. */
  support: z.object({ a: z.string(), b: z.string(), rank: z.enum(['C', 'B', 'A']) }).optional(),
  /** Script for a conversation that uses this scene as its backdrop. */
  script: z.array(ScriptStepSchema).max(80).optional(),
})
export type Scene = z.infer<typeof SceneSchema>

export const EncounterSchema = z.object({
  id,
  name: z.string(),
  /** Where in the adventure, e.g. "One-Shot, Akt 1, Szene 2". */
  place: z.string(),
  map: id,
  /** Ziel-Schwierigkeit nach 08 §5. */
  difficulty: z.enum(['easy', 'medium', 'hard', 'boss', 'special']),
  /** Zone(s) of the map where the heroes start (pick one). */
  startZones: z.array(id).min(1),
  /** Paid out when the encounter is won: gold for every character, loot into the pool. */
  reward: z.object({ gold: z.number().int().min(0).max(99999).default(0), loot: z.array(id).max(10).default([]) }).optional(),
  enemies: z
    .array(
      z.object({
        template: id,
        level: z.number().int().min(1),
        tile,
        name: z.string().optional(),
        behavior: z.enum(BEHAVIORS).default('attack'),
        note: z.string().optional(),
        /** Battle dialogues only in this encounter (E-133); replace the template's ones with the same `withValue`. */
        dialogues: z.array(DialogueSchema).optional(),
      }),
    )
    .default([]),
  reinforcement: z
    .array(
      z.object({
        round: z.number().int().min(1),
        template: id,
        level: z.number().int().min(1),
        count: z.number().int().min(1).default(1),
        tiles: z.array(tile).default([]),
        zone: id.optional(),
        condition: z.string().optional(),
      }),
    )
    .default([]),
  /** Victory condition as text for the GM (may contain spoilers). */
  victoryCondition: z.string(),
  /**
   * Objective visible to all and checked automatically (E-84). One fulfilled condition is enough ("or").
   * Empty = only the text above, the GM announces the objective.
   */
  victory: z.array(VictorySchema).default([{ kind: 'defeat_all' }]),
  /** Defeat conditions for the objective announcement at the start of the fight (E-125). Empty = "Alle eure Figuren fallen." */
  defeat: z.array(z.string()).default([]),
  /**
   * Music of the encounter (E-125): a fixed track (loops) or a whole list.
   * Starts by itself once the objective announcement at the start of the fight is closed.
   */
  music: z.object({ title: z.string().optional(), list: z.string().optional() }).optional(),
  /** Special rules of this encounter (text for the GM). */
  rules: z.array(z.string()).default([]),
  /** Bezug zur alten 5e-Fassung. */
  old5e: z.string().optional(),
})
export type Encounter = z.infer<typeof EncounterSchema>
