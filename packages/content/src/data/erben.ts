/**
 * Die vier Erben – vorgefertigte Figuren des One-Shots „Die letzte Seite“ (Phase 3, E-52).
 * Quelle: Vault `One-Shot/Erben/*.md`. Gemeinsam mit dem Autor entworfen (2026-11-30).
 *
 * Stufe 38, fortgeschrittene Klasse. Werte auf Stufe 38 ergeben sich aus Basis + Wachstum
 * entlang des Klassenpfads (Erwartungswert), siehe `figurEinheit` in units.ts.
 */
import type { z } from 'zod'
import type { FigurSchema } from '../schemas.ts'

type In = z.input<typeof FigurSchema>
type S = In['basis']
const st = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number): S => ({
  hp, str, mag, spd, dex, def, res, lck, cha,
})

export const erben: In[] = [
  {
    id: 'ysolde',
    name: 'Ysolde Hald',
    titel: 'Die Stimme',
    beschreibung: 'Die Älteste. Wunsch. Trägt die anderen und Lios Laute mit der gerissenen Saite.',
    pfad: ['novize', 'saenger', 'stimme', 'erste_stimme'],
    stufe: 38,
    // +12: Mag 2, Spd 2, Dex 2, Res 2, Cha 4
    basis: st(18, 4, 6, 6, 6, 4, 6, 4, 8),
    wachstum: st(60, 5, 50, 40, 40, 15, 40, 35, 65),
    anlagen: { wissen: 4, weisheit: 3, wille: 2, wunsch: 7 },
    persoenlich: 'mutiger_beistand',
    raenge: { wunschmagie: 'B', schwert: 'C' },
    inventar: ['morgenlicht', 'lichtstrahl', 'dolchpaar'],
    kampfkuenste: ['zornesschlag', 'nebelschlitzer', 'tiefer_fall'],
    ausgeruestet: ['lied_des_mutes', 'magiegrundlagen', 'kampfgrundlagen', 'rang_wunschmagie_b', 'rang_schwert_c'],
    tierform: 'Spatz',
  },
  {
    id: 'bram',
    name: 'Bram Hald',
    titel: 'Der Schild',
    beschreibung: 'Der Zweite. Wille. Jorins Rüstung, Jorins Schwert, die Laterne mit der letzten Glut von Korth.',
    pfad: ['rekrut', 'speertraeger', 'waechter', 'bastion'],
    stufe: 38,
    // +12: HP 2 (= +4), Str 4, Def 4, Cha 2
    basis: st(22, 8, 4, 4, 4, 8, 4, 4, 6),
    wachstum: st(90, 60, 5, 20, 40, 60, 25, 25, 25),
    anlagen: { wissen: 2, weisheit: 3, wille: 8, wunsch: 3 },
    persoenlich: 'unerschuetterlich',
    raenge: { schwert: 'B', lanze: 'B', axt: 'D' },
    inventar: ['jorins_grossschwert', 'silberlanze', 'wurfspeer', 'laterne'],
    kampfkuenste: ['vorhutspeer', 'flammenhieb', 'ruestungsriss', 'sturmlanze', 'wendige_klinge'],
    ausgeruestet: ['grosser_konter', 'verteidigungsgrundlagen', 'kampfgrundlagen', 'rang_lanze_b', 'rang_schwert_b'],
    tierform: 'Eichhörnchen',
  },
  {
    id: 'nima',
    name: 'Nima Hald',
    titel: 'Die Klinge',
    beschreibung: 'Die Dritte. Wunsch und Wille, beides misstrauisch. Klingen aus Gedanken; das Band des Herolds im Haar.',
    pfad: ['rekrut', 'klingenlaeufer', 'spaeher', 'schattenklinge'],
    stufe: 38,
    // +12: HP 1 (= +2), Mag 1, Spd 4, Dex 4, Lck 2
    basis: st(20, 4, 5, 8, 8, 4, 4, 6, 4),
    wachstum: st(60, 30, 35, 65, 60, 20, 20, 45, 15),
    anlagen: { wissen: 4, weisheit: 5, wille: 5, wunsch: 2 },
    persoenlich: 'rasanter_angriff',
    zusatzFaehigkeiten: ['unberechenbar'],
    raenge: { schwert: 'B', wunschmagie: 'C' },
    inventar: ['seelenklinge', 'dolchpaar', 'lichtstrahl'],
    kampfkuenste: ['flammenhieb', 'hexklinge', 'himmelsspalter', 'tiefer_fall', 'zornesschlag'],
    ausgeruestet: ['kampfgrundlagen', 'angriffsgrundlagen', 'im_schatten', 'rang_schwert_b', 'rang_wunschmagie_c'],
    tierform: 'Maus',
  },
  {
    id: 'tavi',
    name: 'Tavi Hald',
    titel: 'Der Sternenleser',
    beschreibung: 'Der Jüngste. Weiß nicht, ob er Wunsch oder Wille ist. Kennt jeden Stern; will einmal etwas sehen, das niemand vorhergesagt hat.',
    pfad: ['novize', 'wunschlehrling', 'sternendeuter', 'sternenleser'],
    stufe: 38,
    // +12: HP 1 (= +2), Mag 4, Spd 1, Res 3, Lck 3
    basis: st(20, 4, 8, 5, 4, 4, 7, 7, 4),
    wachstum: st(65, 5, 60, 35, 35, 20, 45, 55, 30),
    anlagen: { wissen: 4, weisheit: 7, wille: 2, wunsch: 3 },
    persoenlich: 'glueck_des_abenteurers',
    raenge: { wunschmagie: 'B', stab: 'B' },
    inventar: ['morgenlicht', 'genesungsstab', 'fernheilstab'],
    kampfkuenste: [],
    ausgeruestet: ['magiegrundlagen', 'bindung_dex', 'kampfgrundlagen', 'rang_wunschmagie_b', 'rang_stab_b'],
    tierform: 'Streunerkatze',
  },
]
