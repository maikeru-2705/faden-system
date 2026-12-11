/**
 * Zod-Schemas der Spieldaten. Die Daten sind die Quelle; das lesbare Regelwerk wird daraus erzeugt (E-21).
 * Spezifikationen: docs/specs/02 (Klassen), 03 (Waffen, Gegner), 01 §4 (Gelände).
 */
import { z } from 'zod'
import { MENTAL_KEYS, MOVEMENT_TYPES, RANKS, STAT_KEYS, WEAPON_TYPES } from '@faden/rules'

const id = z.string().regex(/^[a-z0-9_]+$/, 'IDs: nur a–z, 0–9, _')
const statKey = z.enum(STAT_KEYS)
const partialStats = z.record(statKey, z.number().int())
const fullStats = z.object(Object.fromEntries(STAT_KEYS.map((k) => [k, z.number().int()])) as Record<(typeof STAT_KEYS)[number], z.ZodNumber>)
const weaponType = z.enum(WEAPON_TYPES)
const movementType = z.enum(MOVEMENT_TYPES)
const rank = z.enum(RANKS)

export const CLASS_TIERS = ['base', 'beginner', 'specialist', 'advanced', 'master', 'lore'] as const
export type ClassTier = (typeof CLASS_TIERS)[number]

/** Mindeststufe der Figur je Klassenstufe (02 §3). */
export const LEVEL_FROM: Record<ClassTier, number> = {
  base: 1,
  beginner: 5,
  specialist: 20,
  advanced: 35,
  master: 45,
  lore: 1,
}

/** Richtwert der Klassenobergrenze je Klassenstufe (02 §5), HP jeweils ×2. */
export const CAP: Record<ClassTier, number> = {
  base: 20,
  beginner: 25,
  specialist: 35,
  advanced: 45,
  master: 55,
  lore: 99,
}

/** Benötigter Rang in der Hauptwaffe zum Freischalten (02 §3). */
export const RANK_TO_UNLOCK: Partial<Record<ClassTier, (typeof RANKS)[number]>> = {
  beginner: 'D',
  specialist: 'C',
  advanced: 'B',
  master: 'A',
}

export const TerrainSchema = z.object({
  id,
  name: z.string(),
  category: z.enum(['ground', 'cover', 'water', 'obstacle', 'lore']),
  /** Bewegungskosten je Bewegungsart; null = nicht betretbar. */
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
  rank: rank,
  damageType: z.enum(['physical', 'magical']),
  effectiveAgainst: z.array(z.string()).default([]),
  superEffectiveAgainst: z.array(z.string()).default([]),
  /** Welcher Wert den Angriff trägt; Standard Str (physisch) bzw. Mag (magisch). */
  attackStat: z.enum(['str', 'mag', 'dex', 'str_dex']).optional(),
  minDamage: z.number().int().optional(),
  followUpBonus: z.number().optional(),
  /** Nur für Gegner (natürliche Waffen), nicht im Handel. */
  natural: z.boolean().default(false),
  /**
   * Zauber (E-121): nicht im Inventar, sondern über den Rang gelernt;
   * `hb` = Nutzungen je Begegnung (füllen sich nach jedem Kampf auf). Stab-Zauber heilen (Beistehmagie).
   */
  spell: z.boolean().default(false),
  /** Vorbild des Zaubers, wie `herkunft` bei Fähigkeiten. */
  origin: z.string().optional(),
  description: z.string().optional(),
})
export type WeaponDef = z.infer<typeof WeaponSchema>

export const ClassSchema = z.object({
  id,
  name: z.string(),
  level: z.enum(CLASS_TIERS),
  role: z.string(),
  movementType: movementType,
  mov: z.number().int().min(0),
  weapons: z.object({ main: z.array(weaponType).min(1), beside: z.array(weaponType).default([]) }),
  /** Klassenmodifikatoren (flach, auf persönliche Werte). */
  modifiers: partialStats.default({}),
  bldBonus: z.number().int().default(0),
  /** Wachstumsmodifikatoren in %. */
  growthRates: partialStats.default({}),
  /** Abweichungen von der Richtwert-Obergrenze der Klassenstufe. */
  caps: partialStats.default({}),
  minBase: partialStats.default({}),
  mentalBonus: z.record(z.enum(MENTAL_KEYS), z.number().int().min(0).max(3)).default({}),
  /** Aus welchen Klassen man hierher aufsteigt (eine genügt). Leer bei Grund- und Lore-Klassen. */
  from: z.array(id).default([]),
  /** Klassenfähigkeit (gilt, solange die Klasse aktiv ist). */
  ability: id.optional(),
  /** Meisterungsfähigkeit (nach Klassen-EP gelernt, bleibt nach Klassenwechsel). */
  mastery: id.optional(),
  /** Vorbild-Klasse, deren Fähigkeiten übernommen sind (E-117). */
  archetype: z.string().optional(),
  /** Kampftechnik, die man mit der Meisterung lernt (z. B. Astra). */
  masterArt: id.optional(),
  /** Zusätzliche Kampftechnik-Slots in dieser Klasse („Kampftechniken +1/+2/+3“). */
  artSlots: z.number().int().min(0).max(3).default(0),
  tags: z.array(z.string()).default([]),
  playable: z.boolean().default(true),
  description: z.string(),
})
export type CharClass = z.infer<typeof ClassSchema>

/**
 * Kampfgespräch (E-133): Zeilen, die vor dem ersten Kampf eines Helden mit diesem Gegner erscheinen.
 * `mit`: Figur-ID für ein besonderes Gespräch mit genau diesem Helden; fehlt es, gilt es für alle.
 * `sprecher`: der Gegner oder der Held, der gerade mit ihm kämpft.
 */
export const DialogueSchema = z.object({
  withValue: id.optional(),
  /** Leere Zeilen (noch im Entwurf) werden im Spiel übersprungen. */
  rows: z.array(z.object({ speaker: z.enum(['enemy', 'hero']), text: z.string() })).min(1),
})
export type Dialogue = z.infer<typeof DialogueSchema>

/**
 * Kategorie der SL (E-136): ordnet Figuren und Gegnervorlagen in der Figuren-Ansicht. Jede Figur bzw. Vorlage steht in genau einer.
 * Art „figur“ = einzelne Person mit fester Stufe und Inventar (Erbe, Begleiter, NSC); „vorlage“ = Gegnertyp, der mit der Stufe wächst und beliebig oft auftritt.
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
  /** Kategorie der SL (E-136), Art „vorlage“. */
  category: id,
  family: z.enum(['human', 'wishless', 'willless', 'silent_hands', 'written', 'dream_eater', 'unique']),
  role: z.enum(['footsoldier', 'standard', 'elite', 'boss']),
  /** Persönliche Werte auf Stufe 1. */
  base: fullStats,
  /** Wachstum in % je Stufe (ohne Würfel: Wert = Basis + ⌊(Stufe − 1) × Wachstum / 100⌋). */
  growthRates: fullStats,
  /** Klasse und Waffe je nach Stufe der Vorlage. */
  line: z
    .array(z.object({ fromLevel: z.number().int().min(1), classId: id, weapon: id }))
    .min(1)
    .refine((l) => l.every((s, i) => i === 0 || s.fromLevel > l[i - 1]!.fromLevel), 'linie aufsteigend nach abStufe'),
  tags: z.array(z.string()).default([]),
  /** Bosse handeln zweimal pro Gegnerphase (03 §8, ersetzt legendäre Aktionen). */
  actionsPerPhase: z.number().int().min(1).max(3).default(1),
  /**
   * Barriere (E-124): `kreise` Ringe zu je `punkte`. Die Einheit verliert
   * nie HP; Schaden trifft den äußeren Ring, ein leerer Ring zerbricht. `versiegelt`: anfangs wirkt kein Treffer, bis die SL sie öffnet.
   */
  barrier: z.object({ circles: z.number().int().min(1), points: z.number().int().min(1), sealed: z.boolean().default(false) }).optional(),
  /** Steht überall zugleich (Omnis): jede Einheit kann sie von jedem Feld aus angreifen; sie kontert nie. */
  everywhere: z.boolean().optional(),
  /** IDs aus den Fähigkeiten (quelle 'gegner' oder 'lore'). */
  abilities: z.array(id).default([]),
  /** Kampfgespräche (E-133), gelten überall, wo die Vorlage kämpft; die Begegnung kann sie je Gegner ersetzen. */
  dialogues: z.array(DialogueSchema).default([]),
  /** Bezug zur alten 5e-Fassung im Vault. */
  old5e: z.string().optional(),
  description: z.string(),
})
export type Enemy = z.infer<typeof EnemySchema>

// ── Fähigkeiten und Kampfkünste (03 §5, §6) ─────────────────────────────────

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
/** Zustände, die Treffer und Fähigkeiten auslösen können (E-95). */
export const STATUSES = ['torpor', 'rooted', 'incapacitated', 'burdened', 'knockback'] as const
const statusSchema = z.enum(STATUSES)
const protectionSchema = z.object({ minus: z.number().int().min(0).optional(), immune: z.array(statusSchema).optional() })

const condition = ConditionSchema.optional()
const chanceSchema = z.union([z.object({ value: statKey, factor: z.number().positive() }), z.object({ fixed: z.number().int().min(0).max(100) })])
export const EffectSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('stats'), stats: statsPartial }),
    z.object({ type: z.literal('mental'), stats: z.record(z.enum(MENTAL_KEYS), z.number().int()) }),
    z.object({ type: z.literal('combat'), bonus: combatBonus, condition: condition }),
    z.object({ type: z.literal('rule'), rule: z.enum(RULES), value: z.number().int().optional(), tags: z.array(z.string()).optional(), condition: condition }),
    z.object({
      type: z.literal('trigger'),
      chance: z.union([z.object({ value: statKey, factor: z.number().positive() }), z.object({ fixed: z.number().int().min(0).max(100) })]),
      effect: z.enum(PROC_EFFECTS),
      condition: condition,
    }),
    z.object({
      type: z.literal('healing'),
      plus: z.number().int(),
      selfPercent: z.number().int().min(1).max(100).optional(),
      chance: chanceSchema.optional(),
      free: z.boolean().optional(),
    }),
    z.object({ type: z.literal('song'), torporMinus: z.number().int().min(1).optional(), strengthen: z.boolean().optional() }),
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
    z.object({ type: z.literal('per_victory'), stats: statsPartial, max: z.number().int().min(1) }),
    z.object({
      type: z.literal('on_hit'),
      status: statusSchema,
      levels: z.number().int().min(1).max(4).optional(),
      base: z.number().int().min(0).max(100),
      fixed: z.boolean().optional(),
      condition: condition,
    }),
    z.object({ type: z.literal('status_protection'), minus: z.number().int().min(0).optional(), immune: z.array(statusSchema).optional() }),
    z.object({ type: z.literal('movement'), mov: z.number().int().optional(), remainingMove: z.number().int().optional(), klettern: z.boolean().optional() }),
    z.object({
      type: z.literal('phase'),
      healPercent: z.number().int().optional(),
      torporMinus: z.number().int().optional(),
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
      cloud: z.object({ rounds: z.number().int().min(1), base: z.number().int().min(0).max(100) }).optional(),
    }),
    z.object({ type: z.literal('after_combat'), healPercent: z.number().int().optional() }),
    z.object({ type: z.literal('action'), action: z.string() }),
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
  /** Regeltext fürs Regelwerk. Muss zu den Effekten passen. */
  /** Vorbild und Namensquelle (Kürzel, „eigen“ für eigene). */
  origin: z.string().optional(),
  description: z.string(),
  effects: z.array(EffectSchema).default([]),
  /** Nur für quelle 'waffenrang'. */
  weaponRank: z.object({ kind: weaponType, rank: rank }).optional(),
  /**
   * Stufenfähigkeit einer persönlichen Linie (E-123): gelernt ab Stufe `ab`, wenn die Figur die
   * persönliche Fähigkeit `von` hat; kommt in die Slots. Eine höhere Stufe derselben Linie ersetzt die niedrigere.
   */
  level: z.object({ from: id, startAt: z.number().int().min(2) }).optional(),
  /** Persönliche Fähigkeit nicht mehr bei der Erschaffung wählbar (alte Fassung; bestehende Figuren behalten sie). */
  notSelectable: z.boolean().optional(),
  /** Grenzen für aktive Fähigkeiten (E-97): X× pro Begegnung, Abklingzeit in Runden. */
  use: z.object({ perEncounter: z.number().int().min(1).optional(), cooldown: z.number().int().min(1).optional() }).optional(),
})
export type Ability = z.infer<typeof AbilitySchema>

export const CombatArtSchema = z.object({
  id,
  name: z.string(),
  kind: weaponType.refine((a) => !['staff', 'wish_magic', 'will_magic'].includes(a), 'Stäbe und Magie haben keine Kampftechniken'),
  /** Wird beim Erreichen dieses Rangs gelernt. */
  rank: rank,
  /** Klassenkunst (E-113): nur gelernt, solange die Figur diese Klasse hat (und den Rang erreicht). */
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
  /** Spielfeld: Ziel n Felder vom Angreifer weg, wenn ein Schlag trifft und das Feld frei ist. */
  knockback: z.number().int().min(0).default(0),
  /** Boni für den ganzen Kampf (z. B. „Ausw. +10 im Kampf“). */
  bonus: combatBonus.optional(),
  noFollowUp: z.boolean().default(false),
  /** Nur über `meisterKunst` einer Klasse lernbar, nicht über den Waffenrang (z. B. Astra). */
  masteryOnly: z.boolean().default(false),
  /** Mehrere Schläge mit je `prozent` % Schaden (Astra). */
  strikes: z.object({ count: z.number().int().min(1).max(5), percent: z.number().int().min(1).max(100) }).optional(),
  /** Magischer Angriff: Mag gegen Res. */
  magical: z.boolean().default(false),
  minDamage: z.number().int().min(1).optional(),
  /** Auslöser: Angriff + atk mit Chance ⌊Wert / teiler⌋ %. */
  proc: z.object({ value: statKey, divisor: z.number().int().min(1), atk: z.number().int() }).optional(),
  /** Woher Name und Werte stammen (Kürzel, „eigen“ für eigene). */
  origin: z.string().optional(),
  description: z.string(),
})
export type CombatArtDef = z.infer<typeof CombatArtSchema>

// ── Figuren (vorgefertigte Spielerfiguren, z. B. die One-Shot-Erben) ────────

/** Regeln der Figurenerschaffung (02 §2, E-51). */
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

/** Fähigkeiten-Slots (02 §8, E-111): frei belegbare Fähigkeiten und Kampfkünste. */
export const SLOTS = { abilities: 5, arts: 3 } as const
/** Kampftechnik-Slots in einer Klasse: 3 + Klassenbonus. */
export const artSlotsOf = (k: Pick<CharClass, 'artSlots'> | undefined): number => SLOTS.arts + (k?.artSlots ?? 0)

/** Steckbrief einer Figur: Grunddaten, Geschichte mit Zeitpunkten, Vorlieben, wichtige Gegenstände (Statusbild Seite 4/5). */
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
  /** Wichtige Gegenstände (Erinnerungsstücke, Story), keine Spielwerte. */
  important: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
})
export type Profile = z.infer<typeof ProfileSchema>

export const CharacterSchema = z.object({
  id,
  name: z.string(),
  /** Kategorie der SL (E-136), Art „figur“. */
  category: id,
  title: z.string(),
  description: z.string(),
  /** Klassen in der Reihenfolge, in der die Figur sie durchlaufen hat. Die letzte ist aktiv. */
  path: z.array(id).min(1),
  level: z.number().int().min(1).max(99),
  /** Persönliche Werte auf Stufe 1. */
  base: fullStats,
  /** Persönliches Wachstum in %. */
  growthRates: fullStats,
  aptitudes: z.object(Object.fromEntries(MENTAL_KEYS.map((k) => [k, z.number().int()])) as Record<(typeof MENTAL_KEYS)[number], z.ZodNumber>),
  personal: id,
  /** Weitere Fähigkeiten (Lore …). Meisterungen und Waffenrang-Fähigkeiten werden aus Pfad und Rängen abgeleitet. */
  extraAbilities: z.array(id).default([]),
  ranks: z.record(weaponType, rank),
  /** Waffen und Gegenstände; die erste Waffe ist ausgerüstet (außer `waffe` sagt etwas anderes). */
  inventory: z.array(id).min(1).max(5),
  /** Ausgerüstete Waffe zu Beginn der Begegnung, auch ein Zauber (E-121). */
  weapon: id.optional(),
  /** Ausgerüstete Kampftechniken (3 + Klassenbonus, E-111, E-117). */
  combatArts: z.array(id).max(6).default([]),
  /**
   * Ausgerüstete Fähigkeiten (höchstens 5, E-111) aus den gelernten (Meisterungen, Waffenrang, Zusatz).
   * Fehlt das Feld, gelten alle gelernten. Persönliche und Klassenfähigkeit gelten immer.
   */
  equipped: z.array(id).max(5).optional(),
  beastForm: z.string().optional(),
  /** Begleiter (Lio, Jorin; E-05, 04 §8): kämpft nur mit, wenn die SL ihn zur Begegnung hinzunimmt (E-129). */
  companion: z.boolean().optional(),
  /** Steckbrief für das Statusbild (Seite „Steckbrief“ und „Wichtiges“); alles optional, in der Werkstatt pflegbar. */
  profile: ProfileSchema.optional(),
  /**
   * Tatsächliche persönliche Werte (Spielerfiguren, die ihre Aufstiege würfeln, E-70).
   * Fehlt das Feld, gilt der Erwartungswert aus Basis, Wachstum und Stufe (Erben, NSCs).
   */
  stats: fullStats.optional(),
})
export type Character = z.infer<typeof CharacterSchema>

// ── Karten (07, E-24, E-31) ─────────────────────────────────────────────────

/** Ein Feld als [x, y], 0-basiert, x nach rechts, y nach unten. */
const tile = z.tuple([z.number().int().min(0), z.number().int().min(0)])

export const MapSchema = z
  .object({
    id,
    name: z.string(),
    /**
     * Kampfkarte (nur Begegnungen) oder Erkundungskarte (E-132): Auf einer Erkundungskarte bewegt sich die Gruppe frei,
     * die SL deckt Bereiche auf, und ein Kampf beginnt dort, wo alle gerade stehen.
     */
    kind: z.enum(['combat', 'exploration']).default('combat'),
    /** Maßstab: Meter pro Feld (Standard 3, E-31). */
    tileMeters: z.union([z.literal(3), z.literal(1.5)]).default(3),
    /** Bezug zur alten SVG-Karte im Vault (Vorlage). */
    template: z.string().optional(),
    /** Wie die Werkstatt das Vorlagebild unterlegt (E-67): Versatz und Breite in Feldern, Deckkraft 0–1. */
    templateAlignment: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), opacity: z.number().min(0).max(1) }).optional(),
    /** Gemaltes Kartenbild (E-105): liegt als Bild „karte_<id>“ vor; `gelaende` = Sichtbarkeit der Geländefarben darüber (0–1). */
    image: z.object({ terrain: z.number().min(0).max(1).default(0.25) }).optional(),
    /** Zeichen → Gelände-ID. */
    legend: z.record(z.string().length(1), id),
    /** Kachelzeilen, alle gleich lang. */
    rows: z.array(z.string()).min(1),
    objects: z
      .array(
        z.object({
          name: z.string(),
          tile: tile,
          kind: z.enum(['door', 'chest', 'lever', 'stairs', 'hatch', 'marking', 'item', 'line']),
          hint: z.string().optional(),
          /** Tür: geschlossen blockiert das Feld, bis jemand sie öffnet (Interagieren). */
          closed: z.boolean().optional(),
          /** Tür/Truhe: braucht Schlüssel, Dietrich oder „Schlösser öffnen“. */
          locked: z.boolean().optional(),
          /** Truhe: Gegenstand oder Waffe darin. */
          content: id.optional(),
        }),
      )
      .default([]),
    zones: z
      .array(
        z.object({
          id,
          name: z.string(),
          /** bereich (E-132): auf Erkundungskarten verdeckt, bis die SL ihn aufdeckt. */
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

/** Gemeinsame Legende aller Karten (07 §1). Einzelne Karten dürfen ergänzen. */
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

/** Gegenstände ohne Waffe (03 §7, E-85). */
export const ItemSchema = z.object({
  id,
  name: z.string(),
  kind: z.enum(['consumable', 'key_item', 'lockpick', 'talisman']),
  /** Anzahl Anwendungen, bis der Gegenstand verbraucht ist. */
  charges: z.number().int().min(1),
  effect: z.object({ heal: z.union([z.number().int().min(1), z.literal('voll')]).optional(), torpor: z.number().int().min(1).optional() }).default({}),
  /** Schlüssel: für Türen, Truhen oder beides. */
  key: z.enum(['door', 'chest', 'all']).optional(),
  /** Talisman: Fähigkeit, die gilt, solange er im Inventar ist (Brams Laterne). */
  ability: id.optional(),
  description: z.string(),
})
export type Item = z.infer<typeof ItemSchema>

/** Siegbedingungen (E-84). */
export const VictorySchema = z.discriminatedUnion('kind', [
  /** Alle Gegner besiegt (erstarrte zählen mit). */
  z.object({ kind: z.literal('defeat_all') }),
  /** Alle Gegner dieser Vorlage besiegt (z. B. der Boss). */
  z.object({ kind: z.literal('defeat_target'), template: id }),
  /** Eine bzw. alle Figuren der Spielerseite stehen in der Zone; optional bis zum Ende einer Runde. */
  z.object({
    kind: z.literal('reach_tile'),
    zone: id,
    who: z.enum(['one', 'all']).default('one'),
    untilRound: z.number().int().min(1).optional(),
    /** Zählt erst, wenn die Barriere dieser Gegnervorlage ganz gebrochen ist (E-124: die Naht öffnet sich). */
    afterBarrier: id.optional(),
  }),
  /** Bis zum Ende dieser Runde durchhalten. */
  z.object({ kind: z.literal('survive'), rounds: z.number().int().min(1) }),
])
export type Victory = z.infer<typeof VictorySchema>

export const BEHAVIORS = ['attack', 'hold', 'guard_area', 'ignore'] as const

/** Szene oder Handout (E-102): Titel, Text, optional Bild „szene_<id>“ und Musiktitel. */
export const SceneSchema = z.object({
  id,
  title: z.string().min(1),
  /** Was die Spieler lesen. Absätze durch Leerzeilen. */
  text: z.string().default(''),
  /** Musiktitel (ID aus der Musikliste), der beim Zeigen startet. */
  music: z.string().optional(),
  /** Nur für die SL. */
  note: z.string().optional(),
})
export type Scene = z.infer<typeof SceneSchema>

export const EncounterSchema = z.object({
  id,
  name: z.string(),
  /** Wo im Abenteuer, z. B. „One-Shot, Akt 1, Szene 2“. */
  place: z.string(),
  map: id,
  /** Ziel-Schwierigkeit nach 08 §5. */
  difficulty: z.enum(['easy', 'medium', 'hard', 'boss', 'special']),
  /** Zone(n) der Karte, in denen die Helden starten (eine davon wählen). */
  startZones: z.array(id).min(1),
  enemies: z
    .array(
      z.object({
        template: id,
        level: z.number().int().min(1),
        tile: tile,
        name: z.string().optional(),
        behavior: z.enum(BEHAVIORS).default('attack'),
        note: z.string().optional(),
        /** Kampfgespräche nur in dieser Begegnung (E-133); ersetzen die der Vorlage mit gleichem `mit`. */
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
  /** Siegbedingung als Text für die SL (darf Spoiler enthalten). */
  victoryCondition: z.string(),
  /**
   * Ziel für alle sichtbar und automatisch geprüft (E-84). Eine erfüllte Bedingung genügt („oder“).
   * Leer = nur der Text oben, die SL sagt das Ziel an.
   */
  victory: z.array(VictorySchema).default([{ kind: 'defeat_all' }]),
  /** Niederlage-Bedingungen für die Zielansage zu Kampfbeginn (E-125). Leer = „Alle eure Figuren fallen.“ */
  defeat: z.array(z.string()).default([]),
  /**
   * Musik der Begegnung (E-125): ein fester Titel (läuft in Schleife) oder eine ganze Liste.
   * Startet von selbst, sobald die Zielansage zu Kampfbeginn geschlossen ist.
   */
  music: z.object({ title: z.string().optional(), list: z.string().optional() }).optional(),
  /** Sonderregeln dieser Begegnung (Text für die SL). */
  rules: z.array(z.string()).default([]),
  /** Bezug zur alten 5e-Fassung. */
  old5e: z.string().optional(),
})
export type Encounter = z.infer<typeof EncounterSchema>
