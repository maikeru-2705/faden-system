/** Rule packs a campaign can switch on; the core stays the same for every campaign. */
import type { RawContent } from '../registry.ts'
import type { TermsChange } from '../terms.ts'
import { fadenPack } from './faden/index.ts'
import { PACK_KINDS, type RulePack } from './types.ts'

export { PACK_KINDS, type PackKind, type PackPatch, type RulePack } from './types.ts'

export const RULE_PACKS: ReadonlyMap<string, RulePack> = new Map([[fadenPack.id, fadenPack]])

/** Unknown pack ids (e.g. from a newer version) are left out. */
export const knownPacks = (ids: readonly string[]): string[] => ids.filter((id, i) => RULE_PACKS.has(id) && ids.indexOf(id) === i)

/** The names the packs bring, in pack order (later ones win). */
export const packTerms = (packIds: readonly string[]): TermsChange[] => knownPacks(packIds).map((id) => RULE_PACKS.get(id)!.terms ?? {})

/** Core data plus the given packs: their entries are added, their patches change core entries. */
export function withPacks(core: RawContent, packIds: readonly string[]): RawContent {
  const out: RawContent = { ...core, packs: knownPacks([...(core.packs ?? []), ...packIds]) }
  for (const id of knownPacks(packIds)) {
    const pack = RULE_PACKS.get(id)!
    for (const kind of PACK_KINDS) {
      const added = pack.content[kind] ?? []
      const patches = new Map((pack.patches?.[kind] ?? []).map((p) => [p.id, p]))
      const removed = new Set(pack.remove?.[kind] ?? [])
      const base = ((out[kind] ?? []) as Array<{ id?: string }>).filter((e) => e.id === undefined || !removed.has(e.id))
      out[kind] = [...base.map((e) => (e.id !== undefined && patches.has(e.id) ? { ...e, ...patches.get(e.id) } : e)), ...added]
    }
  }
  return out
}
