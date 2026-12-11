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
export type CompanionState = Pick<In, 'stufe' | 'pfad' | 'raenge' | 'inventar' | 'kampfkuenste'> & Partial<Pick<In, 'waffe' | 'ausgeruestet'>> & {
  /** Überschrift im Bogen, z. B. „Arc 2 (Beginn)“. */
  wann: string
}

export const companionLevels: Record<string, CompanionState[]> = {
  lio: [
    { wann: 'Arc 1 (Beginn)', stufe: 3, pfad: ['novize'], raenge: { stab: 'E', wunschmagie: 'E' }, inventar: ['heiltrank'], waffe: 'funke', kampfkuenste: [] },
    { wann: 'Arc 1 (Mitte)', stufe: 10, pfad: ['novize', 'pfleger'], raenge: { stab: 'D', wunschmagie: 'E' }, inventar: ['heiltrank'], waffe: 'funke', kampfkuenste: [] },
    { wann: 'Arc 2 (Beginn)', stufe: 20, pfad: ['novize', 'pfleger', 'heiler'], raenge: { stab: 'C', wunschmagie: 'D' }, inventar: ['heiltrank'], waffe: 'lichtstrahl', kampfkuenste: [], ausgeruestet: ['weite_heilung', 'magiegrundlagen', 'kampfgrundlagen', 'rang_stab_c', 'rang_wunschmagie_d'] },
    { wann: 'Arc 3 (Beginn)', stufe: 35, pfad: ['novize', 'pfleger', 'heiler', 'lichttraeger'], raenge: { stab: 'B', wunschmagie: 'C' }, inventar: ['heiltrank'], waffe: 'lichtstrahl', kampfkuenste: [], ausgeruestet: ['weite_heilung_plus', 'froemmigkeit', 'magiegrundlagen', 'rang_stab_b', 'rang_wunschmagie_c'] },
    { wann: 'Finale', stufe: 45, pfad: ['novize', 'pfleger', 'heiler', 'lichttraeger'], raenge: { stab: 'A', wunschmagie: 'C' }, inventar: ['heiltrank'], waffe: 'lichtstrahl', kampfkuenste: [], ausgeruestet: ['weite_heilung_plus', 'froemmigkeit', 'magiegrundlagen', 'rang_stab_a', 'rang_stab_b'] },
  ],
  jorin: [
    { wann: 'Arc 1 (Session 1–2)', stufe: 3, pfad: ['rekrut'], raenge: { lanze: 'D', schwert: 'E' }, inventar: ['eisenlanze', 'wurfspeer'], kampfkuenste: ['sturmlanze'] },
    {
      wann: 'Arc 2 (Beginn)', stufe: 20, pfad: ['rekrut', 'speertraeger', 'waechter'], raenge: { lanze: 'C', schwert: 'D' },
      inventar: ['stahllanze', 'killerlanze', 'wurfspeer', 'heiltrank'], kampfkuenste: ['sturmlanze', 'fliessende_lanze', 'schneller_stoss'], ausgeruestet: ['wuetender_konter', 'verteidigungsgrundlagen', 'kampfgrundlagen', 'rang_lanze_c', 'rang_lanze_d'],
    },
    {
      wann: 'Arc 3 (Beginn)', stufe: 35, pfad: ['rekrut', 'speertraeger', 'waechter', 'bastion'], raenge: { lanze: 'B', schwert: 'B' },
      inventar: ['jorins_grossschwert', 'silberlanze', 'wurfspeer', 'heiltrank'], kampfkuenste: ['vorhutspeer', 'schneller_stoss', 'fliessende_lanze', 'wendige_klinge'], ausgeruestet: ['wuetender_konter_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_b', 'rang_schwert_b'],
    },
    {
      wann: 'Finale', stufe: 45, pfad: ['rekrut', 'speertraeger', 'waechter', 'bastion'], raenge: { lanze: 'A', schwert: 'B' },
      inventar: ['jorins_grossschwert', 'meisterlanze', 'wurfspeer', 'heiltrank'], kampfkuenste: ['schutzsturm', 'vorhutspeer', 'schneller_stoss', 'wendige_klinge'], ausgeruestet: ['wuetender_konter_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_a', 'rang_lanze_b'],
    },
  ],
}

/** Ein Begleiter (aus inhalte/figuren) auf einem Stand des Stufenplans (für Bögen, Tests und die SL). */
export function companionsOn(base: In, gameState: CompanionState): In {
  const { wann: _when, ...rest } = gameState
  return { ...base, ...rest }
}
