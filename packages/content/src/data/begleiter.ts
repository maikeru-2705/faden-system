/**
 * Lio und Jorin – die Begleiter der Kampagne (E-05, 04 §8, E-129).
 * Quelle: Vault `NPCs/Lio.md`, `NPCs/Jorin Hald.md`. Werte, Klassenwege und Stufenplan sind eigen.
 *
 * Begleiter haben die Stufe der Gruppe und zählen im Budget halb (08 §5).
 * Die Figuren selbst (Arc 1, Stufe 3) liegen seit E-135 in `inhalte/figuren/`; `begleiterStufen` sind
 * die Stände an den Arc-Grenzen und im Finale. Was sich je Stand ändert, steht im Eintrag;
 * Basis, Wachstum, Anlagen und persönliche Linie bleiben gleich.
 */
import type { z } from 'zod'
import type { CharacterSchema } from '../schemas.ts'

type In = z.input<typeof CharacterSchema>

/** Ein Stand im Stufenplan: was sich gegenüber dem Grundeintrag ändert. */
export type CompanionState = Pick<In, 'level' | 'path' | 'ranks' | 'inventory' | 'combatArts'> & Partial<Pick<In, 'weapon' | 'equipped'>> & {
  /** Überschrift im Bogen, z. B. „Arc 2 (Beginn)“. */
  when: string
}

export const companionLevels: Record<string, CompanionState[]> = {
  lio: [
    { when: 'Arc 1 (Beginn)', level: 3, path: ['novize'], ranks: { staff: 'E', wish_magic: 'E' }, inventory: ['heiltrank'], weapon: 'funke', combatArts: [] },
    { when: 'Arc 1 (Mitte)', level: 10, path: ['novize', 'pfleger'], ranks: { staff: 'D', wish_magic: 'E' }, inventory: ['heiltrank'], weapon: 'funke', combatArts: [] },
    { when: 'Arc 2 (Beginn)', level: 20, path: ['novize', 'pfleger', 'heiler'], ranks: { staff: 'C', wish_magic: 'D' }, inventory: ['heiltrank'], weapon: 'lichtstrahl', combatArts: [], equipped: ['weite_heilung', 'magiegrundlagen', 'kampfgrundlagen', 'rang_stab_c', 'rang_wunschmagie_d'] },
    { when: 'Arc 3 (Beginn)', level: 35, path: ['novize', 'pfleger', 'heiler', 'lichttraeger'], ranks: { staff: 'B', wish_magic: 'C' }, inventory: ['heiltrank'], weapon: 'lichtstrahl', combatArts: [], equipped: ['weite_heilung_plus', 'froemmigkeit', 'magiegrundlagen', 'rang_stab_b', 'rang_wunschmagie_c'] },
    { when: 'Finale', level: 45, path: ['novize', 'pfleger', 'heiler', 'lichttraeger'], ranks: { staff: 'A', wish_magic: 'C' }, inventory: ['heiltrank'], weapon: 'lichtstrahl', combatArts: [], equipped: ['weite_heilung_plus', 'froemmigkeit', 'magiegrundlagen', 'rang_stab_a', 'rang_stab_b'] },
  ],
  jorin: [
    { when: 'Arc 1 (Session 1–2)', level: 3, path: ['rekrut'], ranks: { lance: 'D', sword: 'E' }, inventory: ['eisenlanze', 'wurfspeer'], combatArts: ['sturmlanze'] },
    {
      when: 'Arc 2 (Beginn)', level: 20, path: ['rekrut', 'speertraeger', 'waechter'], ranks: { lance: 'C', sword: 'D' },
      inventory: ['stahllanze', 'killerlanze', 'wurfspeer', 'heiltrank'], combatArts: ['sturmlanze', 'fliessende_lanze', 'schneller_stoss'], equipped: ['wuetender_konter', 'verteidigungsgrundlagen', 'kampfgrundlagen', 'rang_lanze_c', 'rang_lanze_d'],
    },
    {
      when: 'Arc 3 (Beginn)', level: 35, path: ['rekrut', 'speertraeger', 'waechter', 'bastion'], ranks: { lance: 'B', sword: 'B' },
      inventory: ['jorins_grossschwert', 'silberlanze', 'wurfspeer', 'heiltrank'], combatArts: ['vorhutspeer', 'schneller_stoss', 'fliessende_lanze', 'wendige_klinge'], equipped: ['wuetender_konter_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_b', 'rang_schwert_b'],
    },
    {
      when: 'Finale', level: 45, path: ['rekrut', 'speertraeger', 'waechter', 'bastion'], ranks: { lance: 'A', sword: 'B' },
      inventory: ['jorins_grossschwert', 'meisterlanze', 'wurfspeer', 'heiltrank'], combatArts: ['schutzsturm', 'vorhutspeer', 'schneller_stoss', 'wendige_klinge'], equipped: ['wuetender_konter_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_a', 'rang_lanze_b'],
    },
  ],
}

/** Ein Begleiter (aus inhalte/figuren) auf einem Stand des Stufenplans (für Bögen, Tests und die SL). */
export function companionsOn(base: In, gameState: CompanionState): In {
  const { when: _when, ...rest } = gameState
  return { ...base, ...rest }
}
