/** A rule pack: rules data a campaign can switch on in addition to the shared core (classes, weapons, abilities …). */
import type { RawContent } from '../registry.ts'

/** Kinds of rules data a pack can add to or change in the core. */
export const PACK_KINDS = ['classes', 'weapons', 'items', 'terrain', 'abilities', 'combatArts'] as const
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
}
