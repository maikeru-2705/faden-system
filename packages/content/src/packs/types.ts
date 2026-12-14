/** A rule pack: rules data a campaign can switch on in addition to the shared core (classes, weapons, abilities …). */
import type { RawContent } from '../registry.ts'
import type { TermsChange } from '../terms.ts'

/** Kinds of rules data a pack can add to or change in the core. */
export const PACK_KINDS = ['classes', 'weapons', 'items', 'terrain', 'abilities', 'combatArts', 'skills', 'origins', 'backgrounds', 'counters'] as const
export type PackKind = (typeof PACK_KINDS)[number]

/** Changes to core entries: fields given here replace the core's (the entry keeps its id). */
export type PackPatch = Partial<Record<PackKind, Array<{ id: string } & Record<string, unknown>>>>

export interface RulePack {
  id: string
  /** Shown to the GM (German). */
  name: string
  description: string
  /** New entries; an id the core already has is an error. */
  content: Partial<Pick<RawContent, PackKind>>
  patches?: PackPatch
  /** The pack's names (weapon kinds, mental values, what premade characters are called …). */
  terms?: TermsChange
  /** Core entries the pack takes away (e.g. its own origins instead of the core's). */
  remove?: Partial<Record<PackKind, string[]>>
}
