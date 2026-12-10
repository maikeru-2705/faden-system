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
  /** Welcher Wert den Angriff trägt; Standard Str (physisch) bzw. Mag (magisch). */
  angriffswert: z.enum(['str', 'mag', 'dex', 'str_dex']).optional(),
  mindestschaden: z.number().int().optional(),
  nachsetzBonus: z.number().optional(),
  /** Nur für Gegner (natürliche Waffen), nicht im Handel. */
  natuerlich: z.boolean().default(false),
  /**
   * Zauber (E-121): nicht im Inventar, sondern über den Rang gelernt;
   * `hb` = Nutzungen je Begegnung (füllen sich nach jedem Kampf auf). Stab-Zauber heilen (Beistehmagie).
   */
  zauber: z.boolean().default(false),
  /** Vorbild des Zaubers, wie `herkunft` bei Fähigkeiten. */
  herkunft: z.string().optional(),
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
  /** Klassenfähigkeit (gilt, solange die Klasse aktiv ist). */
  faehigkeit: id.optional(),
  /** Meisterungsfähigkeit (nach Klassen-EP gelernt, bleibt nach Klassenwechsel). */
  meisterung: id.optional(),
  /** Vorbild-Klasse, deren Fähigkeiten übernommen sind (E-117). */
  vorbild: z.string().optional(),
  /** Kampftechnik, die man mit der Meisterung lernt (z. B. Astra). */
  meisterKunst: id.optional(),
  /** Zusätzliche Kampftechnik-Slots in dieser Klasse („Kampftechniken +1/+2/+3“). */
  kunstSlots: z.number().int().min(0).max(3).default(0),
  tags: z.array(z.string()).default([]),
  spielbar: z.boolean().default(true),
  beschreibung: z.string(),
})
export type Klasse = z.infer<typeof KlasseSchema>

/**
 * Kampfgespräch (E-133): Zeilen, die vor dem ersten Kampf eines Helden mit diesem Gegner erscheinen.
 * `mit`: Figur-ID für ein besonderes Gespräch mit genau diesem Helden; fehlt es, gilt es für alle.
 * `sprecher`: der Gegner oder der Held, der gerade mit ihm kämpft.
 */
export const GespraechSchema = z.object({
  mit: id.optional(),
  /** Leere Zeilen (noch im Entwurf) werden im Spiel übersprungen. */
  zeilen: z.array(z.object({ sprecher: z.enum(['gegner', 'held']), text: z.string() })).min(1),
})
export type Gespraech = z.infer<typeof GespraechSchema>

/**
 * Kategorie der SL (E-136): ordnet Figuren und Gegnervorlagen in der Figuren-Ansicht. Jede Figur bzw. Vorlage steht in genau einer.
 * Art „figur“ = einzelne Person mit fester Stufe und Inventar (Erbe, Begleiter, NSC); „vorlage“ = Gegnertyp, der mit der Stufe wächst und beliebig oft auftritt.
 */
export const KategorieSchema = z.object({
  id,
  name: z.string().min(1),
  art: z.enum(['figur', 'vorlage']),
  farbe: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Farbe als #rrggbb')
    .default('#8a8f98'),
  reihenfolge: z.number().int().default(0),
})
export type Kategorie = z.infer<typeof KategorieSchema>

export const GegnerSchema = z.object({
  id,
  name: z.string(),
  /** Kategorie der SL (E-136), Art „vorlage“. */
  kategorie: id,
  familie: z.enum(['mensch', 'wunschlose', 'willenlose', 'stille_haende', 'geschriebene', 'traumfresser', 'einzigartig']),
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
  /** Bosse handeln zweimal pro Gegnerphase (03 §8, ersetzt legendäre Aktionen). */
  aktionenProPhase: z.number().int().min(1).max(3).default(1),
  /**
   * Barriere (E-124): `kreise` Ringe zu je `punkte`. Die Einheit verliert
   * nie HP; Schaden trifft den äußeren Ring, ein leerer Ring zerbricht. `versiegelt`: anfangs wirkt kein Treffer, bis die SL sie öffnet.
   */
  barriere: z.object({ kreise: z.number().int().min(1), punkte: z.number().int().min(1), versiegelt: z.boolean().default(false) }).optional(),
  /** Steht überall zugleich (Omnis): jede Einheit kann sie von jedem Feld aus angreifen; sie kontert nie. */
  ueberall: z.boolean().optional(),
  /** IDs aus den Fähigkeiten (quelle 'gegner' oder 'lore'). */
  faehigkeiten: z.array(id).default([]),
  /** Kampfgespräche (E-133), gelten überall, wo die Vorlage kämpft; die Begegnung kann sie je Gegner ersetzen. */
  gespraeche: z.array(GespraechSchema).default([]),
  /** Bezug zur alten 5e-Fassung im Vault. */
  alt5e: z.string().optional(),
  beschreibung: z.string(),
})
export type Gegner = z.infer<typeof GegnerSchema>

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

export const BedingungSchema = z
  .object({
    initiiert: z.boolean(),
    waffenart: z.array(weaponType),
    gegnerWaffenart: z.array(weaponType),
    hpUnterProzent: z.number().int().min(1).max(100),
    hpVoll: z.boolean(),
    hpAbProzent: z.number().int().min(1).max(100),
    entfernungMin: z.number().int().min(1),
    zielTags: z.array(z.string()),
    bewegtMin: z.number().int().min(1),
    zielVorhersehbar: z.boolean(),
    selbstVorhersehbar: z.boolean(),
    mitKunst: z.boolean(),
  })
  .partial()

export const PROC_WIRKUNGEN = [
  'zweiter_schlag',
  'schaden_halbieren',
  'verteidigung_halbieren',
  'schaden_plus_50',
  'krit_garantiert',
  'heilen_schaden',
  'schaden_plus_30',
  'ueberleben',
] as const
export const REGELN = [
  'nachsetzen_garantiert',
  'nachsetz_schwelle',
  'kein_gegenangriff_gegner',
  'gegen_abwehr',
  'unverwuestlich',
  'effektivitaetsschutz',
  'koerperlos',
  'unverrueckbar',
  'krit_schaden_plus',
  'gelaende_ignorieren',
  'erlittener_schaden_prozent',
] as const
/** Zustände, die Treffer und Fähigkeiten auslösen können (E-95). */
export const ZUSTAENDE = ['erstarrung', 'festgesetzt', 'handlungsunfaehig', 'beschwert', 'zurueckstossen'] as const
const zustandSchema = z.enum(ZUSTAENDE)
const schutzSchema = z.object({ minus: z.number().int().min(0).optional(), immun: z.array(zustandSchema).optional() })

const bedingung = BedingungSchema.optional()
const chanceSchema = z.union([z.object({ wert: statKey, faktor: z.number().positive() }), z.object({ fest: z.number().int().min(0).max(100) })])
export const EffektSchema = z
  .discriminatedUnion('typ', [
    z.object({ typ: z.literal('werte'), werte: statsPartial }),
    z.object({ typ: z.literal('mental'), werte: z.record(z.enum(MENTAL_KEYS), z.number().int()) }),
    z.object({ typ: z.literal('kampf'), bonus: combatBonus, bedingung }),
    z.object({ typ: z.literal('regel'), regel: z.enum(REGELN), wert: z.number().int().optional(), tags: z.array(z.string()).optional(), bedingung }),
    z.object({
      typ: z.literal('ausloeser'),
      chance: z.union([z.object({ wert: statKey, faktor: z.number().positive() }), z.object({ fest: z.number().int().min(0).max(100) })]),
      wirkung: z.enum(PROC_WIRKUNGEN),
      bedingung,
    }),
    z.object({
      typ: z.literal('heilung'),
      plus: z.number().int(),
      selbstProzent: z.number().int().min(1).max(100).optional(),
      chance: chanceSchema.optional(),
      kostenlos: z.boolean().optional(),
    }),
    z.object({ typ: z.literal('lied'), erstarrungMinus: z.number().int().min(1).optional(), staerken: z.boolean().optional() }),
    z.object({ typ: z.literal('reichweite'), waffenart: z.array(weaponType).min(1), plus: z.number().int() }),
    z.object({ typ: z.literal('probe'), bonus: z.number().int(), gegen: z.string() }),
    z.object({
      typ: z.literal('aura'),
      radius: z.number().int().min(1),
      ziel: z.enum(['verbuendete', 'gegner']),
      bonus: combatBonus.default({}),
      zielTags: z.array(z.string()).optional(),
      mov: z.number().int().optional(),
      werte: statsPartial.optional(),
      schutz: schutzSchema.optional(),
      selbst: z.boolean().optional(),
      chance: chanceSchema.optional(),
    }),
    z.object({ typ: z.literal('pro_sieg'), werte: statsPartial, max: z.number().int().min(1) }),
    z.object({
      typ: z.literal('beim_treffer'),
      zustand: zustandSchema,
      stufen: z.number().int().min(1).max(4).optional(),
      basis: z.number().int().min(0).max(100),
      fest: z.boolean().optional(),
      bedingung,
    }),
    z.object({ typ: z.literal('zustandsschutz'), minus: z.number().int().min(0).optional(), immun: z.array(zustandSchema).optional() }),
    z.object({ typ: z.literal('bewegung'), mov: z.number().int().optional(), restbewegung: z.number().int().optional(), klettern: z.boolean().optional() }),
    z.object({
      typ: z.literal('phase'),
      heilenProzent: z.number().int().optional(),
      erstarrungMinus: z.number().int().optional(),
      radius: z.number().int().optional(),
      wann: z.enum(['eigene', 'gegnerische']).optional(),
      zustand: z.object({ zustand: zustandSchema, basis: z.number().int().min(0).max(100), stufen: z.number().int().min(1).optional() }).optional(),
      ziel: z.enum(['verbuendete', 'gegner']).optional(),
      beschwoeren: z.object({ vorlage: z.string(), anzahl: z.number().int().min(1), anzahlGerade: z.number().int().min(1).optional() }).optional(),
    }),
    z.object({
      typ: z.literal('gambit'),
      form: z.enum(['linie', 'kegel', 'kreis', 'quadrat']),
      groesse: z.number().int().min(1).max(8),
      um: z.enum(['selbst', 'ziel']).optional(),
      reichweite: z.number().int().min(1).optional(),
      mt: z.number().int().optional(),
      hit: z.number().int(),
      schadensart: z.enum(['physisch', 'magisch']),
      zustand: z.object({ zustand: zustandSchema, basis: z.number().int().min(0).max(100), stufen: z.number().int().min(1).optional() }).optional(),
      ziele: z.enum(['gegner', 'alle']).optional(),
      wolke: z.object({ runden: z.number().int().min(1), basis: z.number().int().min(0).max(100) }).optional(),
    }),
    z.object({ typ: z.literal('nach_kampf'), heilenProzent: z.number().int().optional() }),
    z.object({ typ: z.literal('aktion'), aktion: z.string() }),
    z.object({ typ: z.literal('ep'), prozent: z.number().int() }),
  ])
  .superRefine((e, ctx) => {
    if (e.typ !== 'regel') return
    if (e.regel === 'nachsetz_schwelle' && e.wert === undefined) ctx.addIssue({ code: 'custom', message: 'nachsetz_schwelle braucht wert' })
    if (e.regel === 'effektivitaetsschutz' && !e.tags?.length) ctx.addIssue({ code: 'custom', message: 'effektivitaetsschutz braucht tags' })
    if (e.regel === 'erlittener_schaden_prozent' && e.wert === undefined) ctx.addIssue({ code: 'custom', message: 'erlittener_schaden_prozent braucht wert' })
  })
export type Effekt = z.infer<typeof EffektSchema>

export const FAEHIGKEIT_QUELLEN = ['klasse', 'meisterung', 'waffenrang', 'persoenlich', 'lore', 'gegner'] as const

export const FaehigkeitSchema = z.object({
  id,
  name: z.string(),
  quelle: z.enum(FAEHIGKEIT_QUELLEN),
  /** Regeltext fürs Regelwerk. Muss zu den Effekten passen. */
  /** Vorbild und Namensquelle (Kürzel, „eigen“ für eigene). */
  herkunft: z.string().optional(),
  beschreibung: z.string(),
  effekte: z.array(EffektSchema).default([]),
  /** Nur für quelle 'waffenrang'. */
  waffenrang: z.object({ art: weaponType, rang: rank }).optional(),
  /**
   * Stufenfähigkeit einer persönlichen Linie (E-123): gelernt ab Stufe `ab`, wenn die Figur die
   * persönliche Fähigkeit `von` hat; kommt in die Slots. Eine höhere Stufe derselben Linie ersetzt die niedrigere.
   */
  stufe: z.object({ von: id, ab: z.number().int().min(2) }).optional(),
  /** Persönliche Fähigkeit nicht mehr bei der Erschaffung wählbar (alte Fassung; bestehende Figuren behalten sie). */
  nichtWaehlbar: z.boolean().optional(),
  /** Grenzen für aktive Fähigkeiten (E-97): X× pro Begegnung, Abklingzeit in Runden. */
  nutzung: z.object({ proBegegnung: z.number().int().min(1).optional(), abklingen: z.number().int().min(1).optional() }).optional(),
})
export type Faehigkeit = z.infer<typeof FaehigkeitSchema>

export const KampfkunstSchema = z.object({
  id,
  name: z.string(),
  art: weaponType.refine((a) => !['stab', 'wunschmagie', 'willensmagie'].includes(a), 'Stäbe und Magie haben keine Kampftechniken'),
  /** Wird beim Erreichen dieses Rangs gelernt. */
  rang: rank,
  /** Klassenkunst (E-113): nur gelernt, solange die Figur diese Klasse hat (und den Rang erreicht). */
  klasse: id.optional(),
  hb: z.number().int().min(1),
  mt: z.number().int().default(0),
  hit: z.number().int().default(0),
  krit: z.number().int().default(0),
  rwPlus: z.number().int().min(0).default(0),
  effektivGegen: z.array(z.string()).default([]),
  mutig: z.boolean().default(false),
  keinGegenangriff: z.boolean().default(false),
  verteidigungHalbieren: z.boolean().default(false),
  heilenSchaden: z.boolean().default(false),
  /** Spielfeld: Ziel n Felder vom Angreifer weg, wenn ein Schlag trifft und das Feld frei ist. */
  zurueckstossen: z.number().int().min(0).default(0),
  /** Boni für den ganzen Kampf (z. B. „Ausw. +10 im Kampf“). */
  bonus: combatBonus.optional(),
  keinNachsetzen: z.boolean().default(false),
  /** Nur über `meisterKunst` einer Klasse lernbar, nicht über den Waffenrang (z. B. Astra). */
  nurMeisterung: z.boolean().default(false),
  /** Mehrere Schläge mit je `prozent` % Schaden (Astra). */
  schlaege: z.object({ anzahl: z.number().int().min(1).max(5), prozent: z.number().int().min(1).max(100) }).optional(),
  /** Magischer Angriff: Mag gegen Res. */
  magisch: z.boolean().default(false),
  minSchaden: z.number().int().min(1).optional(),
  /** Auslöser: Angriff + atk mit Chance ⌊Wert / teiler⌋ %. */
  proc: z.object({ wert: statKey, teiler: z.number().int().min(1), atk: z.number().int() }).optional(),
  /** Woher Name und Werte stammen (Kürzel, „eigen“ für eigene). */
  herkunft: z.string().optional(),
  beschreibung: z.string(),
})
export type Kampfkunst = z.infer<typeof KampfkunstSchema>

// ── Figuren (vorgefertigte Spielerfiguren, z. B. die One-Shot-Erben) ────────

/** Regeln der Figurenerschaffung (02 §2, E-51). */
export const ERSCHAFFUNG = {
  grundlinie: { hp: 18, sonst: 4 },
  punkte: 12,
  maxProWert: 4,
  hpPunktWert: 2,
  wachstumSumme: 350,
  wachstumMin: 5,
  wachstumMax: 90,
  anlagenSumme: 16,
  anlageMin: 2,
  anlageMax: 8,
} as const

/** Fähigkeiten-Slots (02 §8, E-111): frei belegbare Fähigkeiten und Kampfkünste. */
export const SLOTS = { faehigkeiten: 5, kuenste: 3 } as const
/** Kampftechnik-Slots in einer Klasse: 3 + Klassenbonus. */
export const kunstSlotsVon = (k: Pick<Klasse, 'kunstSlots'> | undefined): number => SLOTS.kuenste + (k?.kunstSlots ?? 0)

/** Steckbrief einer Figur: Grunddaten, Geschichte mit Zeitpunkten, Vorlieben, wichtige Gegenstände (Statusbild Seite 4/5). */
export const SteckbriefSchema = z.object({
  alter: z.string().optional(),
  geburtstag: z.string().optional(),
  groesse: z.string().optional(),
  herkunft: z.string().optional(),
  familie: z.string().optional(),
  zitat: z.string().optional(),
  /** Wichtige Stationen, z. B. { wann: 'vor 5 Jahren', text: '…' }. */
  geschichte: z.array(z.object({ wann: z.string(), text: z.string() })).default([]),
  mag: z.array(z.string()).default([]),
  magNicht: z.array(z.string()).default([]),
  interessen: z.array(z.string()).default([]),
  /** Wichtige Gegenstände (Erinnerungsstücke, Story), keine Spielwerte. */
  wichtig: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
})
export type Steckbrief = z.infer<typeof SteckbriefSchema>

export const FigurSchema = z.object({
  id,
  name: z.string(),
  /** Kategorie der SL (E-136), Art „figur“. */
  kategorie: id,
  titel: z.string(),
  beschreibung: z.string(),
  /** Klassen in der Reihenfolge, in der die Figur sie durchlaufen hat. Die letzte ist aktiv. */
  pfad: z.array(id).min(1),
  stufe: z.number().int().min(1).max(99),
  /** Persönliche Werte auf Stufe 1. */
  basis: fullStats,
  /** Persönliches Wachstum in %. */
  wachstum: fullStats,
  anlagen: z.object(Object.fromEntries(MENTAL_KEYS.map((k) => [k, z.number().int()])) as Record<(typeof MENTAL_KEYS)[number], z.ZodNumber>),
  persoenlich: id,
  /** Weitere Fähigkeiten (Lore …). Meisterungen und Waffenrang-Fähigkeiten werden aus Pfad und Rängen abgeleitet. */
  zusatzFaehigkeiten: z.array(id).default([]),
  raenge: z.record(weaponType, rank),
  /** Waffen und Gegenstände; die erste Waffe ist ausgerüstet (außer `waffe` sagt etwas anderes). */
  inventar: z.array(id).min(1).max(5),
  /** Ausgerüstete Waffe zu Beginn der Begegnung, auch ein Zauber (E-121). */
  waffe: id.optional(),
  /** Ausgerüstete Kampftechniken (3 + Klassenbonus, E-111, E-117). */
  kampfkuenste: z.array(id).max(6).default([]),
  /**
   * Ausgerüstete Fähigkeiten (höchstens 5, E-111) aus den gelernten (Meisterungen, Waffenrang, Zusatz).
   * Fehlt das Feld, gelten alle gelernten. Persönliche und Klassenfähigkeit gelten immer.
   */
  ausgeruestet: z.array(id).max(5).optional(),
  tierform: z.string().optional(),
  /** Begleiter (Lio, Jorin; E-05, 04 §8): kämpft nur mit, wenn die SL ihn zur Begegnung hinzunimmt (E-129). */
  begleiter: z.boolean().optional(),
  /** Steckbrief für das Statusbild (Seite „Steckbrief“ und „Wichtiges“); alles optional, in der Werkstatt pflegbar. */
  steckbrief: SteckbriefSchema.optional(),
  /**
   * Tatsächliche persönliche Werte (Spielerfiguren, die ihre Aufstiege würfeln, E-70).
   * Fehlt das Feld, gilt der Erwartungswert aus Basis, Wachstum und Stufe (Erben, NSCs).
   */
  werte: fullStats.optional(),
})
export type Figur = z.infer<typeof FigurSchema>

// ── Karten (07, E-24, E-31) ─────────────────────────────────────────────────

/** Ein Feld als [x, y], 0-basiert, x nach rechts, y nach unten. */
const feld = z.tuple([z.number().int().min(0), z.number().int().min(0)])

export const KarteSchema = z
  .object({
    id,
    name: z.string(),
    /**
     * Kampfkarte (nur Begegnungen) oder Erkundungskarte (E-132): Auf einer Erkundungskarte bewegt sich die Gruppe frei,
     * die SL deckt Bereiche auf, und ein Kampf beginnt dort, wo alle gerade stehen.
     */
    art: z.enum(['kampf', 'erkundung']).default('kampf'),
    /** Maßstab: Meter pro Feld (Standard 3, E-31). */
    feldMeter: z.union([z.literal(3), z.literal(1.5)]).default(3),
    /** Bezug zur alten SVG-Karte im Vault (Vorlage). */
    vorlage: z.string().optional(),
    /** Wie die Werkstatt das Vorlagebild unterlegt (E-67): Versatz und Breite in Feldern, Deckkraft 0–1. */
    vorlageAusrichtung: z.object({ x: z.number(), y: z.number(), breite: z.number().positive(), deckkraft: z.number().min(0).max(1) }).optional(),
    /** Gemaltes Kartenbild (E-105): liegt als Bild „karte_<id>“ vor; `gelaende` = Sichtbarkeit der Geländefarben darüber (0–1). */
    bild: z.object({ gelaende: z.number().min(0).max(1).default(0.25) }).optional(),
    /** Zeichen → Gelände-ID. */
    legende: z.record(z.string().length(1), id),
    /** Kachelzeilen, alle gleich lang. */
    zeilen: z.array(z.string()).min(1),
    objekte: z
      .array(
        z.object({
          name: z.string(),
          feld,
          art: z.enum(['tuer', 'truhe', 'hebel', 'treppe', 'luke', 'markierung', 'gegenstand', 'linie']),
          hinweis: z.string().optional(),
          /** Tür: geschlossen blockiert das Feld, bis jemand sie öffnet (Interagieren). */
          geschlossen: z.boolean().optional(),
          /** Tür/Truhe: braucht Schlüssel, Dietrich oder „Schlösser öffnen“. */
          verschlossen: z.boolean().optional(),
          /** Truhe: Gegenstand oder Waffe darin. */
          inhalt: id.optional(),
        }),
      )
      .default([]),
    zonen: z
      .array(
        z.object({
          id,
          name: z.string(),
          /** bereich (E-132): auf Erkundungskarten verdeckt, bis die SL ihn aufdeckt. */
          art: z.enum(['start', 'verstaerkung', 'ausloeser', 'stille', 'kristallwolke', 'riss', 'ziel', 'notiz', 'bereich']),
          felder: z.array(feld).min(1),
          hinweis: z.string().optional(),
        }),
      )
      .default([]),
    beschreibung: z.string(),
  })
  .superRefine((k, ctx) => {
    const breite = k.zeilen[0]!.length
    k.zeilen.forEach((z, y) => {
      if (z.length !== breite) ctx.addIssue({ code: 'custom', message: `Zeile ${y} hat ${z.length} statt ${breite} Zeichen` })
      for (const ch of z) if (!(ch in k.legende)) ctx.addIssue({ code: 'custom', message: `Zeichen „${ch}“ in Zeile ${y} fehlt in der Legende` })
    })
    const inside = ([x, y]: [number, number]) => x < breite && y < k.zeilen.length
    for (const o of k.objekte) if (!inside(o.feld)) ctx.addIssue({ code: 'custom', message: `Objekt ${o.name} liegt außerhalb` })
    for (const zn of k.zonen) for (const f of zn.felder) if (!inside(f)) ctx.addIssue({ code: 'custom', message: `Zone ${zn.id}: Feld ${f} liegt außerhalb` })
  })
export type Karte = z.infer<typeof KarteSchema>

/** Gemeinsame Legende aller Karten (07 §1). Einzelne Karten dürfen ergänzen. */
export const STANDARD_LEGENDE: Record<string, string> = {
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
export const GegenstandSchema = z.object({
  id,
  name: z.string(),
  art: z.enum(['verbrauch', 'schluessel', 'dietrich', 'talisman']),
  /** Anzahl Anwendungen, bis der Gegenstand verbraucht ist. */
  ladungen: z.number().int().min(1),
  wirkung: z.object({ heilen: z.union([z.number().int().min(1), z.literal('voll')]).optional(), erstarrung: z.number().int().min(1).optional() }).default({}),
  /** Schlüssel: für Türen, Truhen oder beides. */
  schluessel: z.enum(['tuer', 'truhe', 'alle']).optional(),
  /** Talisman: Fähigkeit, die gilt, solange er im Inventar ist (Brams Laterne). */
  faehigkeit: id.optional(),
  beschreibung: z.string(),
})
export type Gegenstand = z.infer<typeof GegenstandSchema>

/** Siegbedingungen (E-84). */
export const SiegSchema = z.discriminatedUnion('art', [
  /** Alle Gegner besiegt (erstarrte zählen mit). */
  z.object({ art: z.literal('alle_besiegen') }),
  /** Alle Gegner dieser Vorlage besiegt (z. B. der Boss). */
  z.object({ art: z.literal('besiegen'), vorlage: id }),
  /** Eine bzw. alle Figuren der Spielerseite stehen in der Zone; optional bis zum Ende einer Runde. */
  z.object({
    art: z.literal('feld_erreichen'),
    zone: id,
    wer: z.enum(['einer', 'alle']).default('einer'),
    bisRunde: z.number().int().min(1).optional(),
    /** Zählt erst, wenn die Barriere dieser Gegnervorlage ganz gebrochen ist (E-124: die Naht öffnet sich). */
    nachBarriere: id.optional(),
  }),
  /** Bis zum Ende dieser Runde durchhalten. */
  z.object({ art: z.literal('ueberleben'), runden: z.number().int().min(1) }),
])
export type Sieg = z.infer<typeof SiegSchema>

export const VERHALTEN = ['angreifen', 'halten', 'bereich_bewachen', 'ignoriert'] as const

/** Szene oder Handout (E-102): Titel, Text, optional Bild „szene_<id>“ und Musiktitel. */
export const SzeneSchema = z.object({
  id,
  titel: z.string().min(1),
  /** Was die Spieler lesen. Absätze durch Leerzeilen. */
  text: z.string().default(''),
  /** Musiktitel (ID aus der Musikliste), der beim Zeigen startet. */
  musik: z.string().optional(),
  /** Nur für die SL. */
  notiz: z.string().optional(),
})
export type Szene = z.infer<typeof SzeneSchema>

export const BegegnungSchema = z.object({
  id,
  name: z.string(),
  /** Wo im Abenteuer, z. B. „One-Shot, Akt 1, Szene 2“. */
  ort: z.string(),
  karte: id,
  /** Ziel-Schwierigkeit nach 08 §5. */
  schwierigkeit: z.enum(['leicht', 'mittel', 'schwer', 'boss', 'besonders']),
  /** Zone(n) der Karte, in denen die Helden starten (eine davon wählen). */
  startzonen: z.array(id).min(1),
  gegner: z
    .array(
      z.object({
        vorlage: id,
        stufe: z.number().int().min(1),
        feld,
        name: z.string().optional(),
        verhalten: z.enum(VERHALTEN).default('angreifen'),
        notiz: z.string().optional(),
        /** Kampfgespräche nur in dieser Begegnung (E-133); ersetzen die der Vorlage mit gleichem `mit`. */
        gespraeche: z.array(GespraechSchema).optional(),
      }),
    )
    .default([]),
  verstaerkung: z
    .array(
      z.object({
        runde: z.number().int().min(1),
        vorlage: id,
        stufe: z.number().int().min(1),
        anzahl: z.number().int().min(1).default(1),
        felder: z.array(feld).default([]),
        zone: id.optional(),
        bedingung: z.string().optional(),
      }),
    )
    .default([]),
  /** Siegbedingung als Text für die SL (darf Spoiler enthalten). */
  siegbedingung: z.string(),
  /**
   * Ziel für alle sichtbar und automatisch geprüft (E-84). Eine erfüllte Bedingung genügt („oder“).
   * Leer = nur der Text oben, die SL sagt das Ziel an.
   */
  sieg: z.array(SiegSchema).default([{ art: 'alle_besiegen' }]),
  /** Niederlage-Bedingungen für die Zielansage zu Kampfbeginn (E-125). Leer = „Alle eure Figuren fallen.“ */
  niederlage: z.array(z.string()).default([]),
  /**
   * Musik der Begegnung (E-125): ein fester Titel (läuft in Schleife) oder eine ganze Liste.
   * Startet von selbst, sobald die Zielansage zu Kampfbeginn geschlossen ist.
   */
  musik: z.object({ titel: z.string().optional(), liste: z.string().optional() }).optional(),
  /** Sonderregeln dieser Begegnung (Text für die SL). */
  regeln: z.array(z.string()).default([]),
  /** Bezug zur alten 5e-Fassung. */
  alt5e: z.string().optional(),
})
export type Begegnung = z.infer<typeof BegegnungSchema>
