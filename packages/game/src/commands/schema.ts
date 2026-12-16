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
import { BASE_CLASSES } from '@faden/content'
import type { Creation } from '../characters/rules.ts'
import { type Command } from './types.ts'

const id = z.string().min(1).max(120)
const ids = z.array(id).max(200)
const text = (max: number) => z.string().max(max)
const kindEnum = z.enum(['event', 'quest', 'place', 'person'])
const questEnum = z.enum(['open', 'done', 'failed'])
const int = z.number().int().min(-1_000_000).max(1_000_000)
/** Map coordinates: maps are far smaller than this, the bound only keeps nonsense out. */
const coord = z.number().int().min(0).max(999)
const difficulty = z.custom<Difficulty>((v) => typeof v === 'string' && Object.hasOwn(DIFFICULTY, v), 'Unbekannte Schwierigkeit.')
const side = z.enum(['player', 'enemy'])

const tuple = <T extends string>(values: readonly T[]) => values as unknown as [T, ...T[]]
const record = <K extends string>(keys: readonly K[], value: z.ZodTypeAny) =>
  z.object(Object.fromEntries(keys.map((k) => [k, value])) as Record<K, typeof value>).strict()

const oneOf = <T>(values: readonly T[], what: string) => z.custom<T>((v) => values.includes(v as T), `Unbekannte ${what}.`)

const creation: z.ZodType<Creation> = z.object({
  name: text(80),
  description: text(2000),
  // Checked against the campaign's origins and backgrounds when the command runs (checkCreation)
  origin: id,
  background: id,
  baseClass: oneOf(BASE_CLASSES, 'Grundklasse'),
  points: record(STAT_KEYS, int),
  growthRates: record(STAT_KEYS, int),
  aptitudes: record(MENTAL_KEYS, int),
  personal: id.nullable(),
  personalText: text(2000).optional(),
  talents: z.array(z.enum(tuple(WEAPON_TYPES))).max(8),
}) as z.ZodType<Creation>

const downed = z.union([
  z.object({ kind: z.literal('countdown'), remaining: int, carried: z.boolean() }),
  z.object({ kind: z.literal('death_checks'), successes: int, failures: int, carried: z.boolean() }),
])
const status = z.object({
  kind: z.enum(['rooted', 'incapacitated', 'burdened', 'marked', 'empowered']),
  until: z.object({ round: int, phase: side }).optional(),
  source: text(200).optional(),
})
const unitPatch = z
  .object({
    x: coord,
    y: coord,
    hp: int,
    counters: z.record(id, int),
    active: z.boolean(),
    hasActed: z.boolean(),
    hasMoved: z.boolean(),
    downed: downed.nullable(),
    status: z.enum(['ready', 'fallen', 'retreated', 'awaiting_deployment']),
    weapon: id,
    statuses: z.array(status).max(50),
  })
  .partial()
  .strict()

const c = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ type: z.literal(type), ...shape })
const unitAt = { id, x: coord, y: coord }

const commands = [
  c('start_encounter', {
    encounter: id,
    startZone: id.optional(),
    participants: ids.optional(),
    deployment: z.boolean().optional(),
    starts: side.optional(),
  }),
  c('deploy', unitAt),
  c('begin_combat', {}),
  c('close_target_announcement', {}),
  c('open_barrier', { id }),
  c('break_circle', { id, reason: text(500).optional() }),
  c('announce', { id, ability: id, option: id }),
  c('execute_announced', { announcement: id }),
  c('discard_announcement', { announcement: id }),
  c('image_crop', {
    key: id,
    crop: z
      .object({ x: z.number().finite(), y: z.number().finite(), w: z.number().finite(), h: z.number().finite(), form: z.enum(['circle', 'square']) })
      .nullable(),
  }),
  c('request_check', { character: id, value: id, difficulty, skill: id.optional(), bonus: int.optional(), note: text(500).optional() }),
  c('cancel_check', { id }),
  c('request_group_check', {
    characters: z.array(id).min(2).max(8),
    value: id,
    difficulty,
    skill: id.optional(),
    bonus: int.optional(),
    note: text(500).optional(),
  }),
  c('help_check', { request: id, helper: id, remove: z.boolean().optional() }),
  c('opposed_check', { character: id, value: id, against: id, againstValue: id, note: text(500).optional() }),
  c('roll_dice', { sides: z.number().int().min(2).max(100), count: z.number().int().min(1).max(10) }),
  c('end_encounter', {}),
  c('encounter_outcome', { kind: z.enum(['victory', 'defeat']).nullable(), reason: text(500).optional() }),
  c('make_camp', {}),
  c('break_camp', {}),
  c('open_conversation', { title: text(120), backdrop: id.optional(), participants: z.array(id).min(1).max(6), script: z.boolean().optional() }),
  c('chapters_set', {
    chapters: z
      .array(
        z.object({
          id,
          title: text(120),
          summary: text(2000),
          done: z.boolean(),
          items: z
            .array(z.object({ id, kind: z.enum(['scene', 'encounter', 'conversation', 'note']), ref: id.optional(), label: text(160), done: z.boolean() }))
            .max(60),
        }),
      )
      .max(40),
  }),
  c('chapter_finish', { id }),
  c('chronicle_add', { kind: kindEnum, title: text(120), text: text(4000), when: text(60), hidden: z.boolean().optional(), quest: questEnum.optional() }),
  c('chronicle_edit', {
    id,
    patch: z.object({ kind: kindEnum, title: text(120), text: text(4000), when: text(60), hidden: z.boolean(), quest: questEnum }).partial(),
  }),
  c('chronicle_remove', { id }),
  c('chronicle_publish', { draft: id, title: text(120).optional(), text: text(4000).optional(), when: text(60).optional(), hidden: z.boolean().optional() }),
  c('chronicle_discard', { draft: id }),
  c('grant_gold', { character: id.nullable(), amount: z.number().int().min(-99999).max(99999) }),
  c('add_loot', { items: z.array(id).min(1).max(20) }),
  c('claim_loot', { index: z.number().int().min(0).max(99), character: id }),
  c('open_shop', {
    name: text(80),
    stock: z
      .array(z.object({ item: id, count: z.number().int().min(1).max(99).nullable().optional() }))
      .min(1)
      .max(40),
  }),
  c('close_shop', {}),
  c('buy', { character: id, item: id }),
  c('sell', { character: id, index: z.number().int().min(0).max(20) }),
  c('award_bond', { pair: z.tuple([id, id]), points: z.number().int().min(-50).max(50) }),
  c('script_next', {}),
  c('script_choose', { option: z.number().int().min(0).max(3) }),
  c('script_leave', {}),
  c('say', { character: id.nullable(), text: text(2000) }),
  c('conversation_settings', { playersMaySpeak: z.boolean() }),
  c('close_conversation', {}),
  c('show_scene', { scene: id, on: ids.optional() }),
  c('end_scene', {}),
  c('assign', { character: id, player: id.nullable(), playerName: text(80).optional() }),
  c('move', unitAt),
  c('undo_turn', { id }),
  c('switch_weapon', { id, weapon: id }),
  c('attack', { id, target: id, weapon: id.optional(), art: id.optional() }),
  c('heal', { id, target: id, staff: id }),
  c('rouse', { id, target: id }),
  c('wait', { id }),
  c('end_phase', {}),
  c('gm_unit', { id, patch: unitPatch }),
  c('check', {
    who: id,
    character: id.optional(),
    value: id,
    number: int,
    difficulty,
    skill: int.optional(),
    helper: int.optional(),
    bonus: int.optional(),
    note: text(500).optional(),
    request: id.optional(),
  }),
  c('chat', { text: text(4000), gmOnly: z.boolean().optional(), on: ids.optional(), toNames: z.array(text(80)).max(200).optional() }),
  c('enemy_turn', { id: id.optional() }),
  // Characters
  c('submit_character', { character: id.optional(), creation }),
  c('return_character', { character: id, comment: text(2000) }),
  c('release_character', { character: id, personal: id.optional() }),
  c('delete_character', { character: id }),
  c('grant_exp', { characters: ids, amount: int, reason: text(500).optional() }),
  c('training', { character: id, kind: z.enum(tuple([...WEAPON_TYPES, ...MOVEMENT_RANK_TYPES])), amount: int }),
  c('change_class', { character: id, classId: id }),
  c('unlock_story', { character: id, classId: id }),
  c('inventory', { character: id, action: z.enum(['equip', 'unequip', 'take']), index: int }),
  c('give_item', { character: id.nullable(), item: id }),
  c('remove_item', { character: id.nullable(), index: int }),
  c('equip_abilities', { character: id, abilities: ids, arts: ids }),
  c('grant_ability', { character: id, kind: z.enum(['ability', 'art']), id, revoke: z.boolean().optional() }),
  // Actions
  c('use_item', { id, item: id, target: id.optional() }),
  c('swap', { id, withValue: id, give: int.optional(), take: int.optional() }),
  c('rescue', { id, target: id }),
  c('drop', unitAt),
  c('interact', unitAt),
  c('use_ability', { id, ability: id, target: id.optional(), used: z.boolean().optional() }),
  c('plugin_action', { id, plugin: id, action: id, target: id.optional(), x: coord.optional(), y: coord.optional() }),
  c('unit_item', { id, item: id }),
  c('support', { id, target: id, kind: z.enum(['shove', 'reposition', 'swap_places', 'pull_back']) }),
  // Exploration
  c('start_exploration', { map: id, startZone: id.optional(), participants: ids.optional() }),
  c('explore_move', unitAt),
  c('reveal_area', { area: id, revealed: z.boolean() }),
  c('lock_exploration', { on: z.boolean() }),
  c('remove_marker', { id }),
  c('combat_here', { encounter: id.optional(), starts: side }),
  c('end_exploration', {}),
] as const

/** `marke_setzen` has two shapes (enemy from a template, or a character), so it is not part of the discriminated union. */
const markerFromTemplate = c('place_marker', { template: id, level: int, x: coord, y: coord, name: text(80).optional() })
const markerFromCharacter = c('place_marker', { character: id, x: coord, y: coord })

const byType = new Map<string, z.ZodTypeAny>(commands.map((s) => [s.shape.type.value, s]))
byType.set('place_marker', z.union([markerFromTemplate, markerFromCharacter]))

export const COMMAND_TYPES: ReadonlySet<string> = new Set(byType.keys())

export type ParsedCommand = { ok: true; command: Command } | { ok: false; error: string }

/** Checks an untrusted command. Unknown fields are dropped; unknown types and wrong shapes are rejected. */
export function parseCommand(raw: unknown): ParsedCommand {
  const type = typeof raw === 'object' && raw !== null ? (raw as { type?: unknown }).type : undefined
  const schema = typeof type === 'string' ? byType.get(type) : undefined
  if (!schema) return { ok: false, error: 'Unbekannter Befehl.' }
  const r = schema.safeParse(raw)
  if (r.success) return { ok: true, command: r.data as Command }
  const first = r.error.issues[0]
  const where = first?.path.length ? ` (${first.path.join('.')})` : ''
  return { ok: false, error: `Ungültiger Befehl „${type}“${where}.` }
}

// Compile-time drift check: every schema produces a valid Befehl, and every Befehl type has a schema.
type Parsed = z.infer<(typeof commands)[number]> | z.infer<typeof markerFromTemplate> | z.infer<typeof markerFromCharacter>
type AssertAssignable<_A extends B, B> = true
export type _ParsedIsCommand = AssertAssignable<Parsed, Command>
export type _EveryCommandHasSchema = AssertAssignable<Command['type'], Parsed['type']>
