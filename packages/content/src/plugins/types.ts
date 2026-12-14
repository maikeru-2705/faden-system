/**
 * A plugin: rules data a campaign can switch on in addition to the shared core (classes, abilities, counters …),
 * its names, and optionally code: \`rules\` runs sandboxed on the server, \`ui\` in a sandboxed frame in the browser.
 * Built-in plugins ship with the platform (Faden); a GM can write own ones for a campaign (IDs start with "eigen_").
 */
import { z } from 'zod'
import type { RawContent } from '../registry.ts'
import type { TermsChange } from '../terms.ts'

/** Kinds of rules data a plugin can add to or change in the core. */
export const PLUGIN_KINDS = ['classes', 'weapons', 'items', 'terrain', 'abilities', 'combatArts', 'skills', 'origins', 'backgrounds', 'counters'] as const
export type PluginKind = (typeof PLUGIN_KINDS)[number]

/** Changes to core entries: fields given here replace the core's (the entry keeps its id). */
export type PluginPatch = Partial<Record<PluginKind, Array<{ id: string } & Record<string, unknown>>>>

export interface Plugin {
  id: string
  /** Shown to the GM (German). */
  name: string
  /** Version text of the plugin (free form, e.g. "1.2"). */
  version: string
  description: string
  /** New entries; an id the core already has is an error. */
  content: Partial<Pick<RawContent, PluginKind>>
  patches?: PluginPatch
  /** The plugin's names (weapon kinds, mental values, what premade characters are called …). */
  terms?: TermsChange
  /** Core entries the plugin takes away (e.g. its own origins instead of the core's). */
  remove?: Partial<Record<PluginKind, string[]>>
  /** Rule script (JavaScript), run sandboxed on the server when commands execute. */
  rules?: string
  /** Interface (HTML with script), shown in a sandboxed frame in the browser. */
  ui?: string
  /** Where the interface shows: a tab beside the map for everyone ('game') or only for the GM ('gm'). Default: game. */
  slots?: PluginSlot[]
}

export const PLUGIN_SLOTS = ['game', 'gm'] as const
export type PluginSlot = (typeof PLUGIN_SLOTS)[number]

/** Own plugins start with this, so they never clash with built-in ones. */
export const OWN_PLUGIN_PREFIX = 'eigen_'
/** Upper limit for each script of a plugin. */
export const PLUGIN_SCRIPT_MAX = 200_000

const kindRecord = <T extends z.ZodTypeAny>(item: T) => z.object(Object.fromEntries(PLUGIN_KINDS.map((k) => [k, item.optional()]))).strict()

/** A GM's own plugin as stored and exchanged; its content is checked later together with the campaign's data. */
export const PluginSchema = z.object({
  id: z.string().regex(/^eigen_[a-z0-9_]{1,60}$/, 'Eigene Plugins heißen „eigen_…“ (Kleinbuchstaben, Ziffern, _).'),
  name: z.string().trim().min(1).max(80),
  version: z.string().trim().max(20).default('1'),
  description: z.string().max(2000).default(''),
  content: kindRecord(z.array(z.record(z.unknown()))).default({}),
  patches: kindRecord(z.array(z.object({ id: z.string() }).passthrough())).optional(),
  remove: kindRecord(z.array(z.string())).optional(),
  terms: z.record(z.unknown()).optional(),
  rules: z.string().max(PLUGIN_SCRIPT_MAX).optional(),
  ui: z.string().max(PLUGIN_SCRIPT_MAX).optional(),
  slots: z.array(z.enum(PLUGIN_SLOTS)).max(PLUGIN_SLOTS.length).optional(),
})

/** Reads an own plugin; null with the problems if it is not one. */
export function parsePlugin(value: unknown): { plugin: Plugin; problems: [] } | { plugin: null; problems: string[] } {
  const r = PluginSchema.safeParse(value)
  if (r.success) return { plugin: r.data as Plugin, problems: [] }
  return { plugin: null, problems: r.error.issues.map((i) => `${i.path.join('.') || 'Plugin'}: ${i.message}`) }
}
