/**
 * Lio und Jorin – die Begleiter der Kampagne (E-05, 04 §8, E-129).
 * Quelle: Vault `NPCs/Lio.md`, `NPCs/Jorin Hald.md`. Werte, Klassenwege und Stufenplan sind eigen.
 *
 * Begleiter haben die Stufe der Gruppe und zählen im Budget halb (08 §5).
 * `begleiter` sind die Figuren zu Beginn der Kampagne (Arc 1, Stufe 3); `begleiterStufen` sind
 * die Stände an den Arc-Grenzen und im Finale. Was sich je Stand ändert, steht im Eintrag;
 * Basis, Wachstum, Anlagen und persönliche Linie bleiben gleich.
 */
import type { z } from 'zod'
import type { FigurSchema } from '../schemas.ts'

type In = z.input<typeof FigurSchema>
type S = In['basis']
const st = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number): S => ({
  hp, str, mag, spd, dex, def, res, lck, cha,
})

/** Ein Stand im Stufenplan: was sich gegenüber dem Grundeintrag ändert. */
export type BegleiterStand = Pick<In, 'stufe' | 'pfad' | 'raenge' | 'inventar' | 'kampfkuenste'> & Partial<Pick<In, 'waffe' | 'ausgeruestet'>> & {
  /** Überschrift im Bogen, z. B. „Arc 2 (Beginn)“. */
  wann: string
}

export const begleiter: In[] = [
  {
    id: 'lio',
    name: 'Lio Maren',
    titel: 'Die Steinerne Träumerin',
    beschreibung: 'Novizin der Gilde aus dem Fundamentviertel. Wunsch, mit verstecktem Willen. Weckt und repariert, statt zu kämpfen.',
    pfad: ['novize'],
    stufe: 3,
    begleiter: true,
    // +12: Mag 3, Spd 2, Dex 1, Res 3, Cha 3
    basis: st(18, 4, 7, 6, 5, 4, 7, 4, 7),
    wachstum: st(55, 20, 50, 40, 35, 15, 50, 35, 50),
    anlagen: { wissen: 3, weisheit: 3, wille: 3, wunsch: 7 },
    persoenlich: 'heilwissen',
    zusatzFaehigkeiten: ['halt_der_ersten'],
    raenge: { stab: 'E', wunschmagie: 'E' },
    inventar: ['heiltrank'],
    waffe: 'funke',
    kampfkuenste: [],
    steckbrief: {
      alter: '19 Jahre',
      herkunft: 'Fundamentviertel, Vireth',
      familie: 'Mutter Asha Maren (Wunschlose)',
      mag: ['Dinge, die bleiben', 'reparieren, während andere reden', 'das Wiegenlied ihrer Großmutter'],
      magNicht: ['wie die Gilde über die Steinernen spricht', '„tragische Erschöpfung“'],
      zitat: 'Jeder in diesem Dom träumt von Türmen. Ich will wissen, warum sie dann immer einstürzen.',
      wichtig: [
        { name: 'Steinmetzhammer', text: 'Hängt immer am Gürtel. Werkzeug, keine Waffe.' },
        { name: 'Kopftuch in Gildenblau', text: 'Nimmt sie nie ab.' },
      ],
    },
  },
  {
    id: 'jorin',
    name: 'Jorin Hald',
    titel: 'Der Unbrechbare',
    beschreibung: 'Geprüfter des Ordens aus Korth. Wille, mit verstecktem Wunsch. Deckt die Schwachen und schlägt nur zu, wenn jemand an ihm vorbei will.',
    pfad: ['rekrut'],
    stufe: 3,
    begleiter: true,
    // +12: HP 2 (= +4), Str 3, Def 4, Res 1, Cha 2
    basis: st(22, 7, 4, 4, 4, 8, 5, 4, 6),
    wachstum: st(85, 45, 5, 25, 35, 60, 30, 30, 35),
    anlagen: { wissen: 2, weisheit: 4, wille: 7, wunsch: 3 },
    persoenlich: 'meisterkonter',
    zusatzFaehigkeiten: ['halt_der_ersten'],
    raenge: { lanze: 'D', schwert: 'E' },
    inventar: ['eisenlanze', 'wurfspeer'],
    kampfkuenste: ['sturmlanze'],
    steckbrief: {
      alter: '20 Jahre',
      herkunft: 'Untere Ebenen von Korth',
      familie: 'Vater Arn († Grauhall), Mutter Ilse und Schwester Ama (verschwunden)',
      mag: ['Holz schnitzen, meistens Spatzen', 'Wache halten, damit es kein anderer tun muss'],
      magNicht: ['lügen (kann er nicht)', 'Befehle ohne Grund'],
      zitat: 'Die Vorschrift sagt, ich soll ihn beschlagnahmen. Sie sagt nichts darüber, was danach passiert.',
      wichtig: [{ name: 'Holzspatzen', text: 'Schnitzt sie heimlich und verschenkt sie an Kinder.' }],
    },
  },
]

export const begleiterStufen: Record<string, BegleiterStand[]> = {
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

/** Ein Begleiter auf einem Stand des Stufenplans (für Bögen, Tests und die SL). */
export function begleiterAuf(id: string, stand: BegleiterStand): In {
  const basis = begleiter.find((b) => b.id === id)
  if (!basis) throw new Error(`Unbekannter Begleiter ${id}`)
  const { wann: _wann, ...rest } = stand
  return { ...basis, ...rest }
}
