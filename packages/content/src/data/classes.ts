/**
 * Classes – docs/specs/02-klassen-und-progression.md §4 (working names, O-02).
 *
 * Guide values of the class modifiers (sum without HP): base 0 · beginner ≈ 4 · specialist ≈ 12 ·
 * advanced ≈ 20 · master ≈ 28. The HP modifier grows along (≈ 2 / 5 / 8 / 12).
 * Mov: Infanterie 5, Gepanzert 4 (Meister 5), Beritten/Flieger 7 (ab Fortgeschritten 8).
 */
import type { z } from 'zod'
import type { ClassSchema } from '../schemas.ts'
import { CLASS_ABILITIES } from './abilities.ts'

type In = z.input<typeof ClassSchema>

const base: In[] = [
  // ── Grund (Lv 1) ──────────────────────────────────────────────────────────
  {
    id: 'rekrut', name: 'Rekrut', level: 'base', role: 'Waffen-Grundausbildung', movementType: 'infantry', mov: 5,
    weapons: { main: ['sword', 'lance', 'axe', 'bow'], beside: ['fist'] },
    growthRates: { hp: 10, str: 5, def: 5 },
    description: 'Wer zum ersten Mal eine Waffe trägt. Führt zu allen Waffenlinien.',
  },
  {
    id: 'novize', name: 'Novize', level: 'base', role: 'Magie-Grundausbildung', movementType: 'infantry', mov: 5,
    weapons: { main: ['white_magic', 'black_magic', 'staff'] },
    growthRates: { mag: 10, res: 5, hp: -5 },
    mentalBonus: { knowledge: 1 },
    description: 'Erste Schritte in Wunsch- oder Willensmagie oder in der Heilkunst.',
  },

  // ── Beginners (Lv 5, rank D) ───────────────────────────────────────────────
  { id: 'klingenlaeufer', name: 'Klingenläufer', level: 'beginner', role: 'Schnelle Klinge', movementType: 'infantry', mov: 5, weapons: { main: ['sword'] }, modifiers: { hp: 1, spd: 2, dex: 1, lck: 1 }, growthRates: { spd: 10, dex: 5 }, from: ['rekrut'], description: 'Leicht gerüstet, schnell, setzt oft nach.' },
  { id: 'speertraeger', name: 'Speerträger', level: 'beginner', role: 'Front', movementType: 'infantry', mov: 5, weapons: { main: ['lance'] }, modifiers: { hp: 2, str: 1, def: 2, dex: 1 }, growthRates: { hp: 5, def: 5 }, from: ['rekrut'], description: 'Hält die Linie; Grundlage für Wächter, Reiter und Flieger.' },
  { id: 'axtkaempfer', name: 'Axtkämpfer', level: 'beginner', role: 'Wucht', movementType: 'infantry', mov: 5, weapons: { main: ['axe'] }, modifiers: { hp: 3, str: 3, def: 1, spd: -1, dex: 1 }, growthRates: { hp: 10, str: 10, spd: -5 }, from: ['rekrut'], description: 'Viel HP, harte Treffer, trifft unsicher.' },
  { id: 'jaeger', name: 'Jäger', level: 'beginner', role: 'Fernkampf', movementType: 'infantry', mov: 5, weapons: { main: ['bow'] }, modifiers: { hp: 1, dex: 3, spd: 1 }, growthRates: { dex: 10 }, from: ['rekrut'], description: 'Schießt aus der zweiten Reihe; Gefahr für Flieger.' },
  { id: 'faustkaempfer', name: 'Faustkämpfer', level: 'beginner', role: 'Nahkampf ohne Waffe', movementType: 'infantry', mov: 5, weapons: { main: ['fist'] }, modifiers: { hp: 2, str: 1, spd: 2, dex: 1 }, growthRates: { hp: 5, str: 5, spd: 5, def: -5 }, from: ['rekrut'], description: 'Kaum Gewicht, viele Treffer, hohe Krit.' },
  { id: 'wunschlehrling', name: 'Wunschlehrling', level: 'beginner', role: 'Magie (Wunsch)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'] }, modifiers: { mag: 2, res: 1, lck: 1 }, growthRates: { mag: 5, lck: 5 }, mentalBonus: { knowledge: 1, wish: 1 }, from: ['novize'], description: 'Formt Licht aus dem, was sein könnte. Stark gegen Geschriebene.' },
  { id: 'willenslehrling', name: 'Willenslehrling', level: 'beginner', role: 'Magie (Wille)', movementType: 'infantry', mov: 5, weapons: { main: ['black_magic'] }, modifiers: { mag: 2, def: 1, res: 1 }, growthRates: { mag: 5, def: 5 }, mentalBonus: { knowledge: 1, will: 1 }, from: ['novize'], description: 'Zündet die Flamme des Entschlusses. Stark gegen die Leere.' },
  { id: 'pfleger', name: 'Pfleger', level: 'beginner', role: 'Heilung', movementType: 'infantry', mov: 5, weapons: { main: ['staff'] }, modifiers: { mag: 1, res: 2, cha: 1 }, growthRates: { res: 5, cha: 5 }, mentalBonus: { wisdom: 1 }, from: ['novize'], description: 'Heilt mit Stäben; Grundlage der Heilerlinie.' },
  { id: 'saenger', name: 'Sänger', level: 'beginner', role: 'Unterstützung (Tänzer-Archetyp)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['sword'] }, modifiers: { cha: 3, spd: 1, lck: 1 }, growthRates: { cha: 15, spd: 5 }, mentalBonus: { wish: 2 }, from: ['novize', 'rekrut'], tags: ['song'], description: 'Erste Form des Lieds: eine Einheit handelt noch einmal.' },

  // ── Spezialist (Lv 20, Rang C) ────────────────────────────────────────────
  { id: 'klingentaenzer', name: 'Klingentänzer', level: 'specialist', role: 'Schnelle Klinge', movementType: 'infantry', mov: 5, weapons: { main: ['sword'] }, modifiers: { hp: 4, str: 2, spd: 4, dex: 4, lck: 2 }, growthRates: { spd: 10, dex: 10 }, from: ['klingenlaeufer'], description: 'Ausweichen und Nachsetzen in Perfektion.' },
  { id: 'spaeher', name: 'Späher', level: 'specialist', role: 'Aufklärung', movementType: 'infantry', mov: 6, weapons: { main: ['sword'], beside: ['bow'] }, modifiers: { hp: 3, str: 1, spd: 3, dex: 4, lck: 3 }, growthRates: { dex: 10, lck: 10 }, mentalBonus: { wisdom: 2 }, from: ['klingenlaeufer', 'jaeger'], description: 'Schnell, aufmerksam, öffnet Truhen und Türen.' },
  { id: 'waechter', name: 'Wächter', level: 'specialist', role: 'Panzer', movementType: 'armored', mov: 4, weapons: { main: ['lance'], beside: ['axe'] }, modifiers: { hp: 6, str: 3, def: 6, res: -1, spd: -2, dex: 2 }, bldBonus: 2, growthRates: { hp: 10, def: 10, spd: -5 }, from: ['speertraeger', 'axtkaempfer'], description: 'Unbeweglich, unüberwindbar. Schwach gegen Hammer und Panzerbrecher.' },
  { id: 'reiter', name: 'Reiter', level: 'specialist', role: 'Beritten', movementType: 'cavalry', mov: 7, weapons: { main: ['lance'], beside: ['sword'] }, modifiers: { hp: 4, str: 3, spd: 3, dex: 2, def: 3 }, growthRates: { hp: 5, str: 5, spd: 5 }, from: ['speertraeger', 'klingenlaeufer'], description: 'Schnell auf offenem Feld, langsam im Wald. Schwach gegen Lanzen.' },
  { id: 'sturmbrecher', name: 'Sturmbrecher', level: 'specialist', role: 'Wucht', movementType: 'infantry', mov: 5, weapons: { main: ['axe'] }, modifiers: { hp: 8, str: 6, def: 2, dex: 2, spd: 1 }, growthRates: { hp: 15, str: 10 }, from: ['axtkaempfer'], description: 'Bricht Linien auf.' },
  { id: 'schuetze', name: 'Schütze', level: 'specialist', role: 'Fernkampf', movementType: 'infantry', mov: 5, weapons: { main: ['bow'] }, modifiers: { hp: 3, str: 3, dex: 5, spd: 2, lck: 1 }, growthRates: { dex: 10, str: 5 }, from: ['jaeger'], description: 'Verlässlicher Fernkampf.' },
  { id: 'moench', name: 'Mönch', level: 'specialist', role: 'Nahkampf ohne Waffe', movementType: 'infantry', mov: 5, weapons: { main: ['fist'], beside: ['black_magic'] }, modifiers: { hp: 4, str: 3, spd: 4, def: 2, res: 2, dex: 1 }, growthRates: { spd: 10, str: 5 }, mentalBonus: { will: 2 }, from: ['faustkaempfer'], description: 'Körper und Wille als Waffe.' },
  { id: 'schwingenreiter', name: 'Schwingenreiter', level: 'specialist', role: 'Flieger', movementType: 'flier', mov: 7, weapons: { main: ['lance'], beside: ['sword'] }, modifiers: { hp: 3, spd: 5, dex: 3, res: 4, def: -1, str: 1 }, growthRates: { spd: 10, res: 10, def: -5 }, from: ['speertraeger', 'klingenlaeufer'], description: 'Ignoriert Gelände. Bögen sind tödlich.' },
  { id: 'wunschweber', name: 'Wunschweber', level: 'specialist', role: 'Magie (Wunsch)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'] }, modifiers: { hp: 5, mag: 6, dex: 1, def: 1, res: 3, lck: 2 }, growthRates: { mag: 10, lck: 5 }, mentalBonus: { knowledge: 2, wish: 1 }, from: ['wunschlehrling'], description: 'Webt Licht zu Strahlen.' },
  { id: 'flammenrufer', name: 'Flammenrufer', level: 'specialist', role: 'Magie (Wille)', movementType: 'infantry', mov: 5, weapons: { main: ['black_magic'] }, modifiers: { hp: 6, mag: 6, dex: 1, def: 4, res: 2 }, growthRates: { mag: 10, def: 5 }, mentalBonus: { knowledge: 1, will: 2 }, from: ['willenslehrling'], description: 'Ruft die Flamme Durnmarks.' },
  { id: 'heiler', name: 'Heiler', level: 'specialist', role: 'Heilung', movementType: 'infantry', mov: 5, weapons: { main: ['staff'], beside: ['white_magic'] }, modifiers: { hp: 5, mag: 4, def: 1, res: 5, lck: 1, cha: 2 }, growthRates: { mag: 5, res: 10 }, mentalBonus: { wisdom: 2 }, from: ['pfleger'], description: 'Heilt stärker, kann sich wehren.' },
  { id: 'stimme', name: 'Stimme', level: 'specialist', role: 'Unterstützung (Tänzer-Archetyp)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['sword'] }, modifiers: { hp: 6, mag: 1, spd: 3, def: 1, lck: 2, cha: 6 }, growthRates: { cha: 15, spd: 5, lck: 5 }, mentalBonus: { wish: 3 }, from: ['saenger'], tags: ['song'], description: 'Das Lied gibt einer Einheit einen zweiten Zug.' },
  { id: 'sternendeuter', name: 'Sternendeuter', level: 'specialist', role: 'Magie + Heilung', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['staff'] }, modifiers: { hp: 5, mag: 5, def: 1, res: 3, lck: 4 }, growthRates: { mag: 5, res: 5, lck: 10 }, mentalBonus: { wisdom: 2, knowledge: 1 }, from: ['wunschlehrling', 'pfleger'], description: 'Liest in den Sternen, was kommen könnte.' },

  // ── Fortgeschritten (Lv 35, Rang B) ───────────────────────────────────────
  { id: 'schwertmeister', name: 'Schwertmeister', level: 'advanced', role: 'Schnelle Klinge', movementType: 'infantry', mov: 6, weapons: { main: ['sword'] }, modifiers: { hp: 7, str: 4, spd: 7, dex: 6, lck: 3 }, growthRates: { spd: 15, dex: 10 }, from: ['klingentaenzer'], description: 'Wer ihn treffen will, braucht Glück.' },
  { id: 'schattenklinge', name: 'Schattenklinge', level: 'advanced', role: 'Schattenklinge', movementType: 'infantry', mov: 6, weapons: { main: ['sword'], beside: ['white_magic'] }, modifiers: { hp: 5, str: 3, mag: 3, spd: 7, dex: 6, lck: 3 }, growthRates: { spd: 15, lck: 10 }, mentalBonus: { wisdom: 2 }, from: ['spaeher', 'klingentaenzer'], description: 'Klingen aus Gedanken; trifft, wo keiner hinsieht.' },
  { id: 'bastion', name: 'Bastion', level: 'advanced', role: 'Panzer', movementType: 'armored', mov: 4, weapons: { main: ['lance'], beside: ['axe', 'sword'] }, modifiers: { hp: 10, str: 5, def: 9, res: 2, spd: -3, dex: 3 }, bldBonus: 3, growthRates: { hp: 15, def: 10, spd: -5 }, from: ['waechter'], description: 'Ein Tor, das geht.' },
  { id: 'eidritter', name: 'Eidritter', level: 'advanced', role: 'Beritten', movementType: 'cavalry', mov: 8, weapons: { main: ['lance'], beside: ['sword', 'staff'] }, modifiers: { hp: 8, str: 5, spd: 4, dex: 3, def: 5, res: 3 }, growthRates: { hp: 10, def: 10, res: 5 }, mentalBonus: { will: 2 }, from: ['reiter', 'waechter'], description: 'Schwört, zu schützen – und hält es. Kann leicht heilen.' },
  { id: 'kriegsherr', name: 'Kriegsherr', level: 'advanced', role: 'Wucht', movementType: 'infantry', mov: 5, weapons: { main: ['axe'], beside: ['lance'] }, modifiers: { hp: 12, str: 9, dex: 3, def: 4, spd: 2, lck: 1 }, growthRates: { hp: 15, str: 15 }, from: ['sturmbrecher'], description: 'Jeder Schlag ein Ende.' },
  { id: 'scharfschuetze', name: 'Scharfschütze', level: 'advanced', role: 'Fernkampf', movementType: 'infantry', mov: 5, weapons: { main: ['bow'] }, modifiers: { hp: 5, str: 5, dex: 8, spd: 3, lck: 2, def: 1 }, growthRates: { dex: 15, str: 5 }, from: ['schuetze'], description: 'Trifft auch auf drei Felder.' },
  { id: 'grossmeister', name: 'Großmeister', level: 'advanced', role: 'Nahkampf ohne Waffe', movementType: 'infantry', mov: 5, weapons: { main: ['fist'], beside: ['black_magic'] }, modifiers: { hp: 7, str: 6, spd: 7, def: 3, res: 3, lck: 1 }, growthRates: { spd: 10, str: 10 }, mentalBonus: { will: 3 }, from: ['moench'], description: 'Ein Schlag, der Willen bricht.' },
  { id: 'greifenreiter', name: 'Greifenreiter', level: 'advanced', role: 'Flieger', movementType: 'flier', mov: 8, weapons: { main: ['axe'], beside: ['lance'] }, modifiers: { hp: 7, str: 6, spd: 5, dex: 3, def: 4, res: 2 }, growthRates: { hp: 10, str: 10 }, from: ['schwingenreiter', 'sturmbrecher'], description: 'Schwerer Flieger mit Axt.' },
  { id: 'wunschwirker', name: 'Wunschwirker', level: 'advanced', role: 'Magie (Wunsch)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['staff'] }, modifiers: { hp: 8, mag: 9, dex: 2, def: 2, res: 6, lck: 3 }, growthRates: { mag: 15, res: 5 }, mentalBonus: { knowledge: 3, wish: 2 }, from: ['wunschweber'], description: 'Macht Mögliches wirklich.' },
  { id: 'willensschmied', name: 'Willensschmied', level: 'advanced', role: 'Magie (Wille) + Nahkampf', movementType: 'infantry', mov: 5, weapons: { main: ['black_magic'], beside: ['axe'] }, modifiers: { hp: 10, str: 4, mag: 8, def: 7, res: 3 }, growthRates: { mag: 10, def: 10 }, mentalBonus: { will: 3 }, from: ['flammenrufer'], description: 'Schmiedet Flamme und Stahl.' },
  { id: 'lichttraeger', name: 'Lichtträger', level: 'advanced', role: 'Heilung', movementType: 'infantry', mov: 5, weapons: { main: ['staff'], beside: ['white_magic'] }, modifiers: { hp: 8, mag: 7, def: 2, res: 8, lck: 2, cha: 3 }, growthRates: { mag: 10, res: 15 }, mentalBonus: { wisdom: 3 }, from: ['heiler'], description: 'Heilt auf Entfernung.' },
  { id: 'erste_stimme', name: 'Erste Stimme', level: 'advanced', role: 'Unterstützung (Tänzer-Archetyp)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['sword'] }, modifiers: { hp: 9, mag: 3, spd: 5, def: 2, lck: 3, cha: 9 }, growthRates: { cha: 20, spd: 5 }, mentalBonus: { wish: 3, wisdom: 1 }, from: ['stimme'], tags: ['song'], description: 'Ihr Lied erinnert die Welt an ihre Ersten. (Ysolde)' },
  { id: 'sternenleser', name: 'Sternenleser', level: 'advanced', role: 'Magie + Heilung', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['staff'] }, modifiers: { hp: 8, mag: 7, dex: 1, def: 2, res: 5, lck: 6 }, growthRates: { mag: 10, lck: 10 }, mentalBonus: { wisdom: 3, knowledge: 1 }, from: ['sternendeuter'], description: 'Sieht Todespunkte kommen.' },

  // ── Meister (Lv 45, Rang A + Story-Bedingung) ─────────────────────────────
  { id: 'klingenheilige', name: 'Klingenheilige', level: 'master', role: 'Schnelle Klinge', movementType: 'infantry', mov: 6, weapons: { main: ['sword'] }, modifiers: { hp: 11, str: 6, spd: 10, dex: 8, lck: 4 }, growthRates: { spd: 15, dex: 15 }, from: ['schwertmeister'], description: 'Meisterstufe der Klinge.' },
  { id: 'ungesehene', name: 'Ungesehene', level: 'master', role: 'Schattenklinge', movementType: 'infantry', mov: 6, weapons: { main: ['sword'], beside: ['white_magic'] }, modifiers: { hp: 9, str: 5, mag: 4, spd: 10, dex: 8, lck: 5 }, growthRates: { spd: 15, lck: 15 }, mentalBonus: { wisdom: 3 }, from: ['schattenklinge'], description: 'Kein Drehbuch sieht sie kommen.' },
  { id: 'unbeugsamer', name: 'Unbeugsamer', level: 'master', role: 'Panzer', movementType: 'armored', mov: 5, weapons: { main: ['lance'], beside: ['axe', 'sword'] }, modifiers: { hp: 14, str: 7, def: 12, res: 4, spd: -2, dex: 4 }, bldBonus: 4, growthRates: { hp: 20, def: 10 }, mentalBonus: { will: 3 }, from: ['bastion'], description: 'Bricht nicht.' },
  { id: 'erster_ritter', name: 'Erster Ritter', level: 'master', role: 'Beritten', movementType: 'cavalry', mov: 8, weapons: { main: ['lance'], beside: ['sword', 'staff'] }, modifiers: { hp: 12, str: 7, spd: 5, dex: 4, def: 8, res: 5 }, growthRates: { hp: 15, def: 10, res: 10 }, mentalBonus: { will: 3 }, from: ['eidritter'], description: 'Der Schild der neuen Ersten.' },
  { id: 'sternenschuetze', name: 'Sternenschütze', level: 'master', role: 'Fernkampf', movementType: 'infantry', mov: 5, weapons: { main: ['bow'], beside: ['white_magic'] }, modifiers: { hp: 8, str: 7, dex: 11, spd: 5, lck: 3, mag: 2 }, growthRates: { dex: 15, str: 10 }, from: ['scharfschuetze'], description: 'Pfeile aus Licht.' },
  { id: 'himmelswacht', name: 'Himmelswacht', level: 'master', role: 'Flieger', movementType: 'flier', mov: 8, weapons: { main: ['lance'], beside: ['axe'] }, modifiers: { hp: 10, str: 7, spd: 8, dex: 4, def: 5, res: 5 }, growthRates: { spd: 10, str: 10, res: 5 }, from: ['greifenreiter'], description: 'Wacht über den Riss.' },
  { id: 'weltenweber', name: 'Weltenweber', level: 'master', role: 'Magie (Wunsch)', movementType: 'infantry', mov: 5, weapons: { main: ['white_magic'], beside: ['staff'] }, modifiers: { hp: 11, mag: 12, dex: 3, def: 2, res: 8, lck: 5 }, growthRates: { mag: 15, res: 10 }, mentalBonus: { knowledge: 3, wish: 3 }, from: ['wunschwirker', 'sternenleser'], description: 'Webt an der Geschichte selbst.' },
  { id: 'flammenherz', name: 'Flammenherz', level: 'master', role: 'Magie (Wille) + Nahkampf', movementType: 'infantry', mov: 5, weapons: { main: ['black_magic'], beside: ['axe'] }, modifiers: { hp: 14, str: 5, mag: 11, def: 9, res: 4 }, growthRates: { mag: 15, def: 10 }, mentalBonus: { will: 3 }, from: ['willensschmied'], description: 'Das Herz der Ewigen Flamme.' },

  // ── Lore classes (not playable) ─────────────────────────────────────────
  { id: 'lore_wunschlos', name: 'Wunschloser', level: 'lore', role: 'Lore-Gegner', movementType: 'infantry', mov: 4, weapons: { main: ['fist', 'black_magic'] }, tags: ['hollow'], playable: false, description: 'Menschen, denen die Wunschräuber die Wünsche genommen haben.' },
  { id: 'lore_willenlos', name: 'Willenloser', level: 'lore', role: 'Lore-Gegner', movementType: 'infantry', mov: 5, weapons: { main: ['lance', 'axe', 'sword'] }, tags: ['broken'], playable: false, description: 'Menschen, deren Wille gebrochen wurde; gehorchen dem Befehlshaber.' },
  { id: 'lore_willenlos_gepanzert', name: 'Eiserner Willenloser', level: 'lore', role: 'Lore-Gegner', movementType: 'armored', mov: 4, weapons: { main: ['lance', 'axe'] }, bldBonus: 2, tags: ['broken'], playable: false, description: 'In Rüstung gegossener Gehorsam.' },
  { id: 'lore_stille_hand', name: 'Stille Hand', level: 'lore', role: 'Lore-Gegner', movementType: 'infantry', mov: 6, weapons: { main: ['sword', 'black_magic'] }, tags: ['silence'], playable: false, description: 'Agenten des Kults; zünden Kristallwolken.' },
  { id: 'lore_geschrieben', name: 'Geschriebener', level: 'lore', role: 'Lore-Gegner', movementType: 'infantry', mov: 5, weapons: { main: ['sword', 'lance', 'axe'] }, tags: ['written'], playable: false, description: 'Marionetten mit einer Rolle aus Omnis’ Drehbuch.' },
  { id: 'lore_geschrieben_gepanzert', name: 'Gepanzerter Geschriebener', level: 'lore', role: 'Lore-Gegner', movementType: 'armored', mov: 4, weapons: { main: ['lance', 'sword', 'axe'] }, bldBonus: 2, tags: ['written'], playable: false, description: 'Die Wächter der Gewissheit.' },
  { id: 'lore_traumfresser', name: 'Traumfresser', level: 'lore', role: 'Lore-Gegner', movementType: 'flier', mov: 6, weapons: { main: ['black_magic'] }, tags: ['hollow'], playable: false, description: 'Schatten, die Träume fressen und Erstarrung bringen.' },
  { id: 'lore_herold', name: 'Herold', level: 'lore', role: 'Lore-Gegner', movementType: 'infantry', mov: 5, weapons: { main: ['black_magic'] }, playable: false, description: 'Der Herold der Stille. Trägt keine Waffe. Er braucht keine.' },
  { id: 'lore_omnis', name: 'Die Herkunft', level: 'lore', role: 'Lore-Gegner', movementType: 'flier', mov: 0, weapons: { main: ['black_magic'] }, playable: false, description: 'Omnis im Herzen des Risses. Steht an der Naht und überall zugleich (E-124).' },
  { id: 'lore_tier', name: 'Tier', level: 'lore', role: 'Tiergestalt', movementType: 'beast', mov: 5, weapons: { main: ['fist'] }, playable: false, description: 'Tiergestalt der Erben (04 §7). Werte je Tier folgen in Phase 3.' },
]

/** Classes with model, class ability, mastery and combat technique slots (assignment in abilities.ts, E-117). */
export const classes: In[] = base.map((k) => {
  const f = CLASS_ABILITIES[k.id]
  if (!f) return k
  return {
    ...k,
    archetype: f.wpn,
    ...(f.ability ? { ability: f.ability } : {}),
    ...(f.mastery ? { mastery: f.mastery } : {}),
    ...(f.masterArt ? { masterArt: f.masterArt } : {}),
    ...(f.artSlots ? { artSlots: f.artSlots } : {}),
  }
})
