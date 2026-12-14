/** Plugins a campaign can switch on: the built-in ones and the GM's own; the core stays the same for every campaign. */
import type { RawContent } from '../registry.ts'
import type { TermsChange } from '../terms.ts'
import { fadenPlugin } from './faden/index.ts'
import { PLUGIN_KINDS, type Plugin } from './types.ts'

export {
  PLUGIN_KINDS,
  OWN_PLUGIN_PREFIX,
  PLUGIN_SCRIPT_MAX,
  PLUGIN_SLOTS,
  PluginSchema,
  parsePlugin,
  type PluginKind,
  type PluginPatch,
  type Plugin,
  type PluginSlot,
} from './types.ts'

export const BUILT_IN_PLUGINS: ReadonlyMap<string, Plugin> = new Map([[fadenPlugin.id, fadenPlugin]])

/** Built-in plugins plus the campaign's own (an own one never replaces a built-in one). */
export function availablePlugins(own: readonly Plugin[] = []): ReadonlyMap<string, Plugin> {
  if (!own.length) return BUILT_IN_PLUGINS
  const out = new Map(BUILT_IN_PLUGINS)
  for (const p of own) if (!out.has(p.id)) out.set(p.id, p)
  return out
}

/** Unknown plugin ids (e.g. from a newer version or a deleted own plugin) are left out. */
export const knownPlugins = (ids: readonly string[], own: readonly Plugin[] = []): string[] => {
  const available = availablePlugins(own)
  return ids.filter((id, i) => available.has(id) && ids.indexOf(id) === i)
}

/** The names the plugins bring, in plugin order (later ones win). */
export const pluginTerms = (ids: readonly string[], own: readonly Plugin[] = []): TermsChange[] => {
  const available = availablePlugins(own)
  return knownPlugins(ids, own).map((id) => available.get(id)!.terms ?? {})
}

/** Core data plus the given plugins: their entries are added, their patches change core entries. */
export function withPlugins(core: RawContent, ids: readonly string[], own: readonly Plugin[] = core.ownPlugins ?? []): RawContent {
  const available = availablePlugins(own)
  const out: RawContent = { ...core, packs: knownPlugins([...(core.packs ?? []), ...ids], own), ...(own.length ? { ownPlugins: own } : {}) }
  const fromPlugins: string[] = []
  for (const id of knownPlugins(ids, own)) {
    const plugin = available.get(id)!
    for (const kind of PLUGIN_KINDS) {
      const added = plugin.content[kind] ?? []
      const patches = new Map((plugin.patches?.[kind] ?? []).map((p) => [p.id, p]))
      const removed = new Set(plugin.remove?.[kind] ?? [])
      const base = ((out[kind] ?? []) as Array<{ id?: string }>).filter((e) => e.id === undefined || !removed.has(e.id))
      out[kind] = [...base.map((e) => (e.id !== undefined && patches.has(e.id) ? { ...e, ...patches.get(e.id) } : e)), ...added]
      for (const e of added as Array<{ id?: unknown }>) if (typeof e.id === 'string') fromPlugins.push(e.id)
    }
  }
  if (fromPlugins.length) out.fromPlugins = [...(core.fromPlugins ?? []), ...fromPlugins]
  return out
}
