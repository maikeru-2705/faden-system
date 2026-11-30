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

export const KLASSENSTUFEN = ['grund', 'anfaenger', 'spezialist', 'fortgeschritten', 'meister', 'lore'] as const
export type Klassenstufe = (typeof KLASSENSTUFEN)[number]

/** Mindeststufe der Figur je Klassenstufe (02 §3). */
export const STUFE_AB: Record<Klassenstufe, number> = {
  grund: 1,
  anfaenger: 5,
  spezialist: 20,
  fortgeschritten: 35,
  meister: 45,
  lore: 1,
}

/** Richtwert der Klassenobergrenze je Klassenstufe (02 §5), HP jeweils ×2. */
export const OBERGRENZE: Record<Klassenstufe, number> = {
  grund: 20,
  anfaenger: 25,
  spezialist: 35,
  fortgeschritten: 45,
  meister: 55,
  lore: 99,
}

/** Benötigter Rang in der Hauptwaffe zum Freischalten (02 §3). */
export const RANG_ZUM_FREISCHALTEN: Partial<Record<Klassenstufe, (typeof RANKS)[number]>> = {
  anfaenger: 'D',
  spezialist: 'C',
  fortgeschritten: 'B',
  meister: 'A',
}

export const GelaendeSchema = z.object({
  id,
  name: z.string(),
  kategorie: z.enum(['boden', 'deckung', 'wasser', 'hindernis', 'lore']),
  /** Bewegungskosten je Bewegungsart; null = nicht betretbar. */
  kosten: z.object(
    Object.fromEntries(MOVEMENT_TYPES.map((m) => [m, z.number().int().positive().nullable()])) as Record<
      (typeof MOVEMENT_TYPES)[number],
      z.ZodNullable<z.ZodNumber>
    >,
  ),
  bonus: z.object({ ausweichen: z.number().int(), def: z.number().int(), res: z.number().int() }),
  heilungProzent: z.number().int().min(0).max(100).default(0),
  hinweis: z.string().optional(),
})
export type Gelaende = z.infer<typeof GelaendeSchema>

export const WaffeSchema = z.object({
  id,
  name: z.string(),
  art: weaponType,
  mt: z.number().int().min(0),
  hit: z.number().int().min(0),
  krit: z.number().int().min(0),
  wt: z.number().int().min(0),
  rw: z.tuple([z.number().int().min(1), z.number().int().min(1)]).refine(([a, b]) => a <= b, 'Reichweite min ≤ max'),
  hb: z.number().int().min(0),
  rang: rank,
  schadensart: z.enum(['physisch', 'magisch']),
  effektivGegen: z.array(z.string()).default([]),
  superEffektivGegen: z.array(z.string()).default([]),
  mindestschaden: z.number().int().optional(),
  nachsetzBonus: z.number().optional(),
  /** Nur für Gegner (natürliche Waffen), nicht im Handel. */
  natuerlich: z.boolean().default(false),
  beschreibung: z.string().optional(),
})
export type Waffe = z.infer<typeof WaffeSchema>

export const KlasseSchema = z.object({
  id,
  name: z.string(),
  stufe: z.enum(KLASSENSTUFEN),
  rolle: z.string(),
  bewegungsart: movementType,
  mov: z.number().int().min(0),
  waffen: z.object({ haupt: z.array(weaponType).min(1), neben: z.array(weaponType).default([]) }),
  /** Klassenmodifikatoren (flach, auf persönliche Werte). */
  modifikatoren: partialStats.default({}),
  bldBonus: z.number().int().default(0),
  /** Wachstumsmodifikatoren in %. */
  wachstum: partialStats.default({}),
  /** Abweichungen von der Richtwert-Obergrenze der Klassenstufe. */
  obergrenzen: partialStats.default({}),
  mindestbasis: partialStats.default({}),
  mentalbonus: z.record(z.enum(MENTAL_KEYS), z.number().int().min(0).max(3)).default({}),
  /** Aus welchen Klassen man hierher aufsteigt (eine genügt). Leer bei Grund- und Lore-Klassen. */
  von: z.array(id).default([]),
  tags: z.array(z.string()).default([]),
  spielbar: z.boolean().default(true),
  beschreibung: z.string(),
})
export type Klasse = z.infer<typeof KlasseSchema>

export const GegnerSchema = z.object({
  id,
  name: z.string(),
  familie: z.enum(['mensch', 'wunschlose', 'willenlose', 'stille_haende', 'geschriebene', 'traumfresser']),
  rolle: z.enum(['fussvolk', 'standard', 'elite', 'boss']),
  /** Persönliche Werte auf Stufe 1. */
  basis: fullStats,
  /** Wachstum in % je Stufe (ohne Würfel: Wert = Basis + ⌊(Stufe − 1) × Wachstum / 100⌋). */
  wachstum: fullStats,
  /** Klasse und Waffe je nach Stufe der Vorlage. */
  linie: z
    .array(z.object({ abStufe: z.number().int().min(1), klasse: id, waffe: id }))
    .min(1)
    .refine((l) => l.every((s, i) => i === 0 || s.abStufe > l[i - 1]!.abStufe), 'linie aufsteigend nach abStufe'),
  tags: z.array(z.string()).default([]),
  faehigkeiten: z.array(z.string()).default([]),
  /** Bezug zur alten 5e-Fassung im Vault. */
  alt5e: z.string().optional(),
  beschreibung: z.string(),
})
export type Gegner = z.infer<typeof GegnerSchema>
