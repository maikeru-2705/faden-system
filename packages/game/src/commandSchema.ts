/**
 * Runtime validation of commands from clients. The TypeScript type `Befehl` only describes what a
 * well-behaved client sends; anything arriving over the wire is checked against this schema first,
 * so a malformed command (e.g. coordinates as text) is rejected instead of being stored in the log.
 *
 * The schema covers shape and plausible bounds. Game rules (is the move legal, does the unit exist)
 * stay in the command handlers.
 */
import { z } from 'zod'
import { DIFFICULTY, MENTAL_KEYS, MOVEMENT_RANK_TYPES, STAT_KEYS, WEAPON_TYPES, type Difficulty } from '@faden/rules'
import { GRUNDKLASSEN, HERKUENFTE, HINTERGRUENDE } from '@faden/content'
import type { Befehl } from './befehle.ts'
import type { Erschaffung } from './figuren.ts'

const id = z.string().min(1).max(120)
const ids = z.array(id).max(200)
const text = (max: number) => z.string().max(max)
const int = z.number().int().min(-1_000_000).max(1_000_000)
/** Map coordinates: maps are far smaller than this, the bound only keeps nonsense out. */
const coord = z.number().int().min(0).max(999)
const difficulty = z.custom<Difficulty>((v) => typeof v === 'string' && Object.hasOwn(DIFFICULTY, v), 'Unbekannte Schwierigkeit.')
const side = z.enum(['spieler', 'gegner'])

const tuple = <T extends string>(values: readonly T[]) => values as unknown as [T, ...T[]]
const record = <K extends string>(keys: readonly K[], value: z.ZodTypeAny) =>
  z.object(Object.fromEntries(keys.map((k) => [k, value])) as Record<K, typeof value>).strict()

const oneOf = <T>(values: readonly T[], what: string) => z.custom<T>((v) => values.includes(v as T), `Unbekannte ${what}.`)

const erschaffung: z.ZodType<Erschaffung> = z.object({
  name: text(80),
  beschreibung: text(2000),
  herkunft: oneOf(
    HERKUENFTE.map((h) => h.id),
    'Herkunft',
  ),
  hintergrund: oneOf(
    HINTERGRUENDE.map((h) => h.id),
    'Hintergrund',
  ),
  grundklasse: oneOf(GRUNDKLASSEN, 'Grundklasse'),
  punkte: record(STAT_KEYS, int),
  wachstum: record(STAT_KEYS, int),
  anlagen: record(MENTAL_KEYS, int),
  persoenlich: id.nullable(),
  persoenlichText: text(2000).optional(),
  talente: z.array(z.enum(tuple(WEAPON_TYPES))).max(8),
}) as z.ZodType<Erschaffung>

const downed = z.union([
  z.object({ kind: z.literal('countdown'), remaining: int, carried: z.boolean() }),
  z.object({ kind: z.literal('todesproben'), successes: int, failures: int, carried: z.boolean() }),
])
const zustand = z.object({
  art: z.enum(['festgesetzt', 'handlungsunfaehig', 'beschwert', 'markiert', 'gestaerkt']),
  bis: z.object({ runde: int, phase: side }).optional(),
  quelle: text(200).optional(),
})
const unitPatch = z
  .object({
    x: coord,
    y: coord,
    hp: int,
    erstarrung: int,
    aktiv: z.boolean(),
    hatGehandelt: z.boolean(),
    hatBewegt: z.boolean(),
    amBoden: downed.nullable(),
    status: z.enum(['kampfbereit', 'gefallen', 'zurueckgezogen', 'wartet_auf_einsatz']),
    waffe: id,
    zustaende: z.array(zustand).max(50),
  })
  .partial()
  .strict()

const c = <T extends string, S extends z.ZodRawShape>(typ: T, shape: S) => z.object({ typ: z.literal(typ), ...shape })
const unitAt = { id, x: coord, y: coord }

const commands = [
  c('begegnung_starten', {
    begegnung: id,
    startzone: id.optional(),
    teilnehmer: ids.optional(),
    aufstellung: z.boolean().optional(),
    beginnt: side.optional(),
  }),
  c('aufstellen', unitAt),
  c('kampf_beginnen', {}),
  c('ziel_ansage_schliessen', {}),
  c('barriere_oeffnen', { id }),
  c('kreis_brechen', { id, grund: text(500).optional() }),
  c('ankuendigen', { id, faehigkeit: id, option: id }),
  c('angekuendigtes_ausfuehren', { ankuendigung: id }),
  c('ankuendigung_verwerfen', { ankuendigung: id }),
  c('bild_ausschnitt', {
    schluessel: id,
    ausschnitt: z
      .object({ x: z.number().finite(), y: z.number().finite(), w: z.number().finite(), h: z.number().finite(), form: z.enum(['kreis', 'quadrat']) })
      .nullable(),
  }),
  c('probe_anfordern', { figur: id, wert: id, schwierigkeit: difficulty, fertigkeit: id.optional(), bonus: int.optional(), notiz: text(500).optional() }),
  c('probe_abbrechen', { id }),
  c('begegnung_beenden', {}),
  c('begegnung_ausgang', { art: z.enum(['sieg', 'niederlage']).nullable(), grund: text(500).optional() }),
  c('lager_aufschlagen', {}),
  c('szene_zeigen', { szene: id, an: ids.optional() }),
  c('szene_beenden', {}),
  c('zuteilen', { figur: id, spieler: id.nullable(), spielerName: text(80).optional() }),
  c('bewegen', unitAt),
  c('zug_zuruecknehmen', { id }),
  c('waffe_wechseln', { id, waffe: id }),
  c('angreifen', { id, ziel: id, waffe: id.optional(), kunst: id.optional() }),
  c('heilen', { id, ziel: id, stab: id }),
  c('wachruetteln', { id, ziel: id }),
  c('warten', { id }),
  c('phase_beenden', {}),
  c('sl_einheit', { id, patch: unitPatch }),
  c('probe', {
    wer: id,
    wert: id,
    zahl: int,
    schwierigkeit: difficulty,
    fertigkeit: int.optional(),
    helfer: int.optional(),
    bonus: int.optional(),
    notiz: text(500).optional(),
    anfrage: id.optional(),
  }),
  c('chat', { text: text(4000), nurSl: z.boolean().optional(), an: ids.optional(), anNamen: z.array(text(80)).max(200).optional() }),
  c('gegner_zug', { id: id.optional() }),
  // Characters
  c('figur_einreichen', { figur: id.optional(), erschaffung }),
  c('figur_zurueckgeben', { figur: id, kommentar: text(2000) }),
  c('figur_freigeben', { figur: id, persoenlich: id.optional() }),
  c('figur_loeschen', { figur: id }),
  c('ep_vergeben', { figuren: ids, menge: int, grund: text(500).optional() }),
  c('training', { figur: id, art: z.enum(tuple([...WEAPON_TYPES, ...MOVEMENT_RANK_TYPES])), menge: int }),
  c('klasse_wechseln', { figur: id, klasse: id }),
  c('story_freigeben', { figur: id, klasse: id }),
  c('inventar', { figur: id, aktion: z.enum(['ausruesten', 'ablegen', 'nehmen']), index: int }),
  c('gegenstand_geben', { figur: id.nullable(), gegenstand: id }),
  c('gegenstand_entfernen', { figur: id.nullable(), index: int }),
  c('faehigkeiten_ausruesten', { figur: id, faehigkeiten: ids, kuenste: ids }),
  c('faehigkeit_verleihen', { figur: id, art: z.enum(['faehigkeit', 'kunst']), id, entziehen: z.boolean().optional() }),
  // Actions
  c('gegenstand_benutzen', { id, gegenstand: id, ziel: id.optional() }),
  c('tauschen', { id, mit: id, gib: int.optional(), nimm: int.optional() }),
  c('retten', { id, ziel: id }),
  c('absetzen', unitAt),
  c('interagieren', unitAt),
  c('faehigkeit_einsetzen', { id, faehigkeit: id, ziel: id.optional(), verbraucht: z.boolean().optional() }),
  c('einheit_gegenstand', { id, gegenstand: id }),
  c('unterstuetzen', { id, ziel: id, art: z.enum(['stossen', 'umstellen', 'platztausch', 'zurueckziehen']) }),
  // Exploration
  c('erkundung_starten', { karte: id, startzone: id.optional(), teilnehmer: ids.optional() }),
  c('erkunden_ziehen', unitAt),
  c('bereich_aufdecken', { bereich: id, aufgedeckt: z.boolean() }),
  c('erkundung_sperren', { an: z.boolean() }),
  c('marke_entfernen', { id }),
  c('kampf_hier', { begegnung: id.optional(), beginnt: side }),
  c('erkundung_beenden', {}),
] as const

/** `marke_setzen` has two shapes (enemy from a template, or a character), so it is not part of the discriminated union. */
const markerFromTemplate = c('marke_setzen', { vorlage: id, stufe: int, x: coord, y: coord, name: text(80).optional() })
const markerFromCharacter = c('marke_setzen', { figur: id, x: coord, y: coord })

const byType = new Map<string, z.ZodTypeAny>(commands.map((s) => [s.shape.typ.value, s]))
byType.set('marke_setzen', z.union([markerFromTemplate, markerFromCharacter]))

export const COMMAND_TYPES: ReadonlySet<string> = new Set(byType.keys())

export type ParsedCommand = { ok: true; befehl: Befehl } | { ok: false; fehler: string }

/** Checks an untrusted command. Unknown fields are dropped; unknown types and wrong shapes are rejected. */
export function parseCommand(raw: unknown): ParsedCommand {
  const typ = typeof raw === 'object' && raw !== null ? (raw as { typ?: unknown }).typ : undefined
  const schema = typeof typ === 'string' ? byType.get(typ) : undefined
  if (!schema) return { ok: false, fehler: 'Unbekannter Befehl.' }
  const r = schema.safeParse(raw)
  if (r.success) return { ok: true, befehl: r.data as Befehl }
  const first = r.error.issues[0]
  const where = first?.path.length ? ` (${first.path.join('.')})` : ''
  return { ok: false, fehler: `Ungültiger Befehl „${typ}“${where}.` }
}

// Compile-time drift check: every schema produces a valid Befehl, and every Befehl type has a schema.
type Parsed = z.infer<(typeof commands)[number]> | z.infer<typeof markerFromTemplate> | z.infer<typeof markerFromCharacter>
type AssertAssignable<_A extends B, B> = true
export type _ParsedIsCommand = AssertAssignable<Parsed, Befehl>
export type _EveryCommandHasSchema = AssertAssignable<Befehl['typ'], Parsed['typ']>
