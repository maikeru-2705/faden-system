/**
 * Lio and Jorin – the companions of the campaign (E-05, 04 §8, E-129).
 * Source: vault `NPCs/Lio.md`, `NPCs/Jorin Hald.md`. Stats, class paths and level plan are original.
 *
 * Companions have the party's level and count half in the budget (08 §5).
 * The characters themselves (arc 1, level 3) have lived in `inhalte/figuren/` since E-135; `begleiterStufen` are
 * the stages at the arc boundaries and in the finale. What changes per stage is in the entry;
 * base, growth, aptitudes and personal line stay the same.
 */
import type { z } from 'zod'
import type { CharacterSchema } from '../../schemas.ts'

type In = z.input<typeof CharacterSchema>

/** One stage in the level plan: what changes compared to the base entry. */
export type CompanionState = Pick<In, 'level' | 'path' | 'ranks' | 'inventory' | 'combatArts'> &
  Partial<Pick<In, 'weapon' | 'equipped'>> & {
    /** Heading on the sheet, e.g. "Arc 2 (Beginn)". */
    when: string
  }

export const companionLevels: Record<string, CompanionState[]> = {
  lio: [
    { when: 'Arc 1 (Beginn)', level: 3, path: ['novize'], ranks: { staff: 'E', white_magic: 'E' }, inventory: ['heiltrank'], weapon: 'funke', combatArts: [] },
    {
      when: 'Arc 1 (Mitte)',
      level: 10,
      path: ['novize', 'pfleger'],
      ranks: { staff: 'D', white_magic: 'E' },
      inventory: ['heiltrank'],
      weapon: 'funke',
      combatArts: [],
    },
    {
      when: 'Arc 2 (Beginn)',
      level: 20,
      path: ['novize', 'pfleger', 'heiler'],
      ranks: { staff: 'C', white_magic: 'D' },
      inventory: ['heiltrank'],
      weapon: 'lichtstrahl',
      combatArts: [],
      equipped: ['weite_heilung', 'magiegrundlagen', 'kampfgrundlagen', 'rang_stab_c', 'rang_wunschmagie_d'],
    },
    {
      when: 'Arc 3 (Beginn)',
      level: 35,
      path: ['novize', 'pfleger', 'heiler', 'lichttraeger'],
      ranks: { staff: 'B', white_magic: 'C' },
      inventory: ['heiltrank'],
      weapon: 'lichtstrahl',
      combatArts: [],
      equipped: ['weite_heilung_plus', 'froemmigkeit', 'magiegrundlagen', 'rang_stab_b', 'rang_wunschmagie_c'],
    },
    {
      when: 'Finale',
      level: 45,
      path: ['novize', 'pfleger', 'heiler', 'lichttraeger'],
      ranks: { staff: 'A', white_magic: 'C' },
      inventory: ['heiltrank'],
      weapon: 'lichtstrahl',
      combatArts: [],
      equipped: ['weite_heilung_plus', 'froemmigkeit', 'magiegrundlagen', 'rang_stab_a', 'rang_stab_b'],
    },
  ],
  jorin: [
    {
      when: 'Arc 1 (Session 1–2)',
      level: 3,
      path: ['rekrut'],
      ranks: { lance: 'D', sword: 'E' },
      inventory: ['eisenlanze', 'wurfspeer'],
      combatArts: ['sturmlanze'],
    },
    {
      when: 'Arc 2 (Beginn)',
      level: 20,
      path: ['rekrut', 'speertraeger', 'waechter'],
      ranks: { lance: 'C', sword: 'D' },
      inventory: ['stahllanze', 'killerlanze', 'wurfspeer', 'heiltrank'],
      combatArts: ['sturmlanze', 'fliessende_lanze', 'schneller_stoss'],
      equipped: ['wuetender_konter', 'verteidigungsgrundlagen', 'kampfgrundlagen', 'rang_lanze_c', 'rang_lanze_d'],
    },
    {
      when: 'Arc 3 (Beginn)',
      level: 35,
      path: ['rekrut', 'speertraeger', 'waechter', 'bastion'],
      ranks: { lance: 'B', sword: 'B' },
      inventory: ['jorins_grossschwert', 'silberlanze', 'wurfspeer', 'heiltrank'],
      combatArts: ['vorhutspeer', 'schneller_stoss', 'fliessende_lanze', 'wendige_klinge'],
      equipped: ['wuetender_konter_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_b', 'rang_schwert_b'],
    },
    {
      when: 'Finale',
      level: 45,
      path: ['rekrut', 'speertraeger', 'waechter', 'bastion'],
      ranks: { lance: 'A', sword: 'B' },
      inventory: ['jorins_grossschwert', 'meisterlanze', 'wurfspeer', 'heiltrank'],
      combatArts: ['schutzsturm', 'vorhutspeer', 'schneller_stoss', 'wendige_klinge'],
      equipped: ['wuetender_konter_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_a', 'rang_lanze_b'],
    },
  ],
}

/** A companion (from inhalte/figuren) at a stage of the level plan (for sheets, tests and the GM). */
export function companionsOn(base: In, gameState: CompanionState): In {
  const { when: _when, ...rest } = gameState
  return { ...base, ...rest }
}
