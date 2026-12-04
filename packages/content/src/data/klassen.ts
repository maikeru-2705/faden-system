/**
 * Klassen – docs/specs/02-klassen-und-progression.md §4 (Arbeitsnamen, O-02).
 *
 * Richtwerte der Klassenmodifikatoren (Summe ohne HP): Grund 0 · Anfänger ≈ 4 · Spezialist ≈ 12 ·
 * Fortgeschritten ≈ 20 · Meister ≈ 28. HP-Modifikator wächst mit (≈ 2 / 5 / 8 / 12).
 * Mov: Infanterie 5, Gepanzert 4 (Meister 5), Beritten/Flieger 7 (ab Fortgeschritten 8).
 */
import type { z } from 'zod'
import type { KlasseSchema } from '../schemas.ts'
import { KLASSEN_FAEHIGKEITEN } from './faehigkeiten.ts'

type In = z.input<typeof KlasseSchema>

const basis: In[] = [
  // ── Grund (Lv 1) ──────────────────────────────────────────────────────────
  {
    id: 'rekrut', name: 'Rekrut', stufe: 'grund', rolle: 'Waffen-Grundausbildung', bewegungsart: 'infanterie', mov: 5,
    waffen: { haupt: ['schwert', 'lanze', 'axt', 'bogen'], neben: ['faust'] },
    wachstum: { hp: 10, str: 5, def: 5 },
    beschreibung: 'Wer zum ersten Mal eine Waffe trägt. Führt zu allen Waffenlinien.',
  },
  {
    id: 'novize', name: 'Novize', stufe: 'grund', rolle: 'Magie-Grundausbildung', bewegungsart: 'infanterie', mov: 5,
    waffen: { haupt: ['wunschmagie', 'willensmagie', 'stab'] },
    wachstum: { mag: 10, res: 5, hp: -5 },
    mentalbonus: { wissen: 1 },
    beschreibung: 'Erste Schritte in Wunsch- oder Willensmagie oder in der Heilkunst.',
  },

  // ── Anfänger (Lv 5, Rang D) ───────────────────────────────────────────────
  { id: 'klingenlaeufer', name: 'Klingenläufer', stufe: 'anfaenger', rolle: 'Schnelle Klinge', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['schwert'] }, modifikatoren: { hp: 1, spd: 2, dex: 1, lck: 1 }, wachstum: { spd: 10, dex: 5 }, von: ['rekrut'], beschreibung: 'Leicht gerüstet, schnell, setzt oft nach.' },
  { id: 'speertraeger', name: 'Speerträger', stufe: 'anfaenger', rolle: 'Front', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['lanze'] }, modifikatoren: { hp: 2, str: 1, def: 2, dex: 1 }, wachstum: { hp: 5, def: 5 }, von: ['rekrut'], beschreibung: 'Hält die Linie; Grundlage für Wächter, Reiter und Flieger.' },
  { id: 'axtkaempfer', name: 'Axtkämpfer', stufe: 'anfaenger', rolle: 'Wucht', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['axt'] }, modifikatoren: { hp: 3, str: 3, def: 1, spd: -1, dex: 1 }, wachstum: { hp: 10, str: 10, spd: -5 }, von: ['rekrut'], beschreibung: 'Viel HP, harte Treffer, trifft unsicher.' },
  { id: 'jaeger', name: 'Jäger', stufe: 'anfaenger', rolle: 'Fernkampf', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['bogen'] }, modifikatoren: { hp: 1, dex: 3, spd: 1 }, wachstum: { dex: 10 }, von: ['rekrut'], beschreibung: 'Schießt aus der zweiten Reihe; Gefahr für Flieger.' },
  { id: 'faustkaempfer', name: 'Faustkämpfer', stufe: 'anfaenger', rolle: 'Nahkampf ohne Waffe', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['faust'] }, modifikatoren: { hp: 2, str: 1, spd: 2, dex: 1 }, wachstum: { hp: 5, str: 5, spd: 5, def: -5 }, von: ['rekrut'], beschreibung: 'Kaum Gewicht, viele Treffer, hohe Krit.' },
  { id: 'wunschlehrling', name: 'Wunschlehrling', stufe: 'anfaenger', rolle: 'Magie (Wunsch)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'] }, modifikatoren: { mag: 2, res: 1, lck: 1 }, wachstum: { mag: 5, lck: 5 }, mentalbonus: { wissen: 1, wunsch: 1 }, von: ['novize'], beschreibung: 'Formt Licht aus dem, was sein könnte. Stark gegen Geschriebene.' },
  { id: 'willenslehrling', name: 'Willenslehrling', stufe: 'anfaenger', rolle: 'Magie (Wille)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['willensmagie'] }, modifikatoren: { mag: 2, def: 1, res: 1 }, wachstum: { mag: 5, def: 5 }, mentalbonus: { wissen: 1, wille: 1 }, von: ['novize'], beschreibung: 'Zündet die Flamme des Entschlusses. Stark gegen die Leere.' },
  { id: 'pfleger', name: 'Pfleger', stufe: 'anfaenger', rolle: 'Heilung', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['stab'] }, modifikatoren: { mag: 1, res: 2, cha: 1 }, wachstum: { res: 5, cha: 5 }, mentalbonus: { weisheit: 1 }, von: ['novize'], beschreibung: 'Heilt mit Stäben; Grundlage der Heilerlinie.' },
  { id: 'saenger', name: 'Sänger', stufe: 'anfaenger', rolle: 'Unterstützung (Tänzer-Archetyp)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['schwert'] }, modifikatoren: { cha: 3, spd: 1, lck: 1 }, wachstum: { cha: 15, spd: 5 }, mentalbonus: { wunsch: 2 }, von: ['novize', 'rekrut'], tags: ['lied'], beschreibung: 'Erste Form des Lieds: eine Einheit handelt noch einmal.' },

  // ── Spezialist (Lv 20, Rang C) ────────────────────────────────────────────
  { id: 'klingentaenzer', name: 'Klingentänzer', stufe: 'spezialist', rolle: 'Schnelle Klinge', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['schwert'] }, modifikatoren: { hp: 4, str: 2, spd: 4, dex: 4, lck: 2 }, wachstum: { spd: 10, dex: 10 }, von: ['klingenlaeufer'], beschreibung: 'Ausweichen und Nachsetzen in Perfektion.' },
  { id: 'spaeher', name: 'Späher', stufe: 'spezialist', rolle: 'Aufklärung', bewegungsart: 'infanterie', mov: 6, waffen: { haupt: ['schwert'], neben: ['bogen'] }, modifikatoren: { hp: 3, str: 1, spd: 3, dex: 4, lck: 3 }, wachstum: { dex: 10, lck: 10 }, mentalbonus: { weisheit: 2 }, von: ['klingenlaeufer', 'jaeger'], beschreibung: 'Schnell, aufmerksam, öffnet Truhen und Türen.' },
  { id: 'waechter', name: 'Wächter', stufe: 'spezialist', rolle: 'Panzer', bewegungsart: 'gepanzert', mov: 4, waffen: { haupt: ['lanze'], neben: ['axt'] }, modifikatoren: { hp: 6, str: 3, def: 6, res: -1, spd: -2, dex: 2 }, bldBonus: 2, wachstum: { hp: 10, def: 10, spd: -5 }, von: ['speertraeger', 'axtkaempfer'], beschreibung: 'Unbeweglich, unüberwindbar. Schwach gegen Hammer und Panzerbrecher.' },
  { id: 'reiter', name: 'Reiter', stufe: 'spezialist', rolle: 'Beritten', bewegungsart: 'beritten', mov: 7, waffen: { haupt: ['lanze'], neben: ['schwert'] }, modifikatoren: { hp: 4, str: 3, spd: 3, dex: 2, def: 3 }, wachstum: { hp: 5, str: 5, spd: 5 }, von: ['speertraeger', 'klingenlaeufer'], beschreibung: 'Schnell auf offenem Feld, langsam im Wald. Schwach gegen Lanzen.' },
  { id: 'sturmbrecher', name: 'Sturmbrecher', stufe: 'spezialist', rolle: 'Wucht', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['axt'] }, modifikatoren: { hp: 8, str: 6, def: 2, dex: 2, spd: 1 }, wachstum: { hp: 15, str: 10 }, von: ['axtkaempfer'], beschreibung: 'Bricht Linien auf.' },
  { id: 'schuetze', name: 'Schütze', stufe: 'spezialist', rolle: 'Fernkampf', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['bogen'] }, modifikatoren: { hp: 3, str: 3, dex: 5, spd: 2, lck: 1 }, wachstum: { dex: 10, str: 5 }, von: ['jaeger'], beschreibung: 'Verlässlicher Fernkampf.' },
  { id: 'moench', name: 'Mönch', stufe: 'spezialist', rolle: 'Nahkampf ohne Waffe', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['faust'], neben: ['willensmagie'] }, modifikatoren: { hp: 4, str: 3, spd: 4, def: 2, res: 2, dex: 1 }, wachstum: { spd: 10, str: 5 }, mentalbonus: { wille: 2 }, von: ['faustkaempfer'], beschreibung: 'Körper und Wille als Waffe.' },
  { id: 'schwingenreiter', name: 'Schwingenreiter', stufe: 'spezialist', rolle: 'Flieger', bewegungsart: 'flieger', mov: 7, waffen: { haupt: ['lanze'], neben: ['schwert'] }, modifikatoren: { hp: 3, spd: 5, dex: 3, res: 4, def: -1, str: 1 }, wachstum: { spd: 10, res: 10, def: -5 }, von: ['speertraeger', 'klingenlaeufer'], beschreibung: 'Ignoriert Gelände. Bögen sind tödlich.' },
  { id: 'wunschweber', name: 'Wunschweber', stufe: 'spezialist', rolle: 'Magie (Wunsch)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'] }, modifikatoren: { hp: 5, mag: 6, dex: 1, def: 1, res: 3, lck: 2 }, wachstum: { mag: 10, lck: 5 }, mentalbonus: { wissen: 2, wunsch: 1 }, von: ['wunschlehrling'], beschreibung: 'Webt Licht zu Strahlen.' },
  { id: 'flammenrufer', name: 'Flammenrufer', stufe: 'spezialist', rolle: 'Magie (Wille)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['willensmagie'] }, modifikatoren: { hp: 6, mag: 6, dex: 1, def: 4, res: 2 }, wachstum: { mag: 10, def: 5 }, mentalbonus: { wissen: 1, wille: 2 }, von: ['willenslehrling'], beschreibung: 'Ruft die Flamme Durnmarks.' },
  { id: 'heiler', name: 'Heiler', stufe: 'spezialist', rolle: 'Heilung', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['stab'], neben: ['wunschmagie'] }, modifikatoren: { hp: 5, mag: 4, def: 1, res: 5, lck: 1, cha: 2 }, wachstum: { mag: 5, res: 10 }, mentalbonus: { weisheit: 2 }, von: ['pfleger'], beschreibung: 'Heilt stärker, kann sich wehren.' },
  { id: 'stimme', name: 'Stimme', stufe: 'spezialist', rolle: 'Unterstützung (Tänzer-Archetyp)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['schwert'] }, modifikatoren: { hp: 6, mag: 1, spd: 3, def: 1, lck: 2, cha: 6 }, wachstum: { cha: 15, spd: 5, lck: 5 }, mentalbonus: { wunsch: 3 }, von: ['saenger'], tags: ['lied'], beschreibung: 'Das Lied gibt einer Einheit einen zweiten Zug.' },
  { id: 'sternendeuter', name: 'Sternendeuter', stufe: 'spezialist', rolle: 'Magie + Heilung', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['stab'] }, modifikatoren: { hp: 5, mag: 5, def: 1, res: 3, lck: 4 }, wachstum: { mag: 5, res: 5, lck: 10 }, mentalbonus: { weisheit: 2, wissen: 1 }, von: ['wunschlehrling', 'pfleger'], beschreibung: 'Liest in den Sternen, was kommen könnte.' },

  // ── Fortgeschritten (Lv 35, Rang B) ───────────────────────────────────────
  { id: 'schwertmeister', name: 'Schwertmeister', stufe: 'fortgeschritten', rolle: 'Schnelle Klinge', bewegungsart: 'infanterie', mov: 6, waffen: { haupt: ['schwert'] }, modifikatoren: { hp: 7, str: 4, spd: 7, dex: 6, lck: 3 }, wachstum: { spd: 15, dex: 10 }, von: ['klingentaenzer'], beschreibung: 'Wer ihn treffen will, braucht Glück.' },
  { id: 'schattenklinge', name: 'Schattenklinge', stufe: 'fortgeschritten', rolle: 'Schattenklinge', bewegungsart: 'infanterie', mov: 6, waffen: { haupt: ['schwert'], neben: ['wunschmagie'] }, modifikatoren: { hp: 5, str: 3, mag: 3, spd: 7, dex: 6, lck: 3 }, wachstum: { spd: 15, lck: 10 }, mentalbonus: { weisheit: 2 }, von: ['spaeher', 'klingentaenzer'], beschreibung: 'Klingen aus Gedanken; trifft, wo keiner hinsieht.' },
  { id: 'bastion', name: 'Bastion', stufe: 'fortgeschritten', rolle: 'Panzer', bewegungsart: 'gepanzert', mov: 4, waffen: { haupt: ['lanze'], neben: ['axt', 'schwert'] }, modifikatoren: { hp: 10, str: 5, def: 9, res: 2, spd: -3, dex: 3 }, bldBonus: 3, wachstum: { hp: 15, def: 10, spd: -5 }, von: ['waechter'], beschreibung: 'Ein Tor, das geht.' },
  { id: 'eidritter', name: 'Eidritter', stufe: 'fortgeschritten', rolle: 'Beritten', bewegungsart: 'beritten', mov: 8, waffen: { haupt: ['lanze'], neben: ['schwert', 'stab'] }, modifikatoren: { hp: 8, str: 5, spd: 4, dex: 3, def: 5, res: 3 }, wachstum: { hp: 10, def: 10, res: 5 }, mentalbonus: { wille: 2 }, von: ['reiter', 'waechter'], beschreibung: 'Schwört, zu schützen – und hält es. Kann leicht heilen.' },
  { id: 'kriegsherr', name: 'Kriegsherr', stufe: 'fortgeschritten', rolle: 'Wucht', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['axt'], neben: ['lanze'] }, modifikatoren: { hp: 12, str: 9, dex: 3, def: 4, spd: 2, lck: 1 }, wachstum: { hp: 15, str: 15 }, von: ['sturmbrecher'], beschreibung: 'Jeder Schlag ein Ende.' },
  { id: 'scharfschuetze', name: 'Scharfschütze', stufe: 'fortgeschritten', rolle: 'Fernkampf', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['bogen'] }, modifikatoren: { hp: 5, str: 5, dex: 8, spd: 3, lck: 2, def: 1 }, wachstum: { dex: 15, str: 5 }, von: ['schuetze'], beschreibung: 'Trifft auch auf drei Felder.' },
  { id: 'grossmeister', name: 'Großmeister', stufe: 'fortgeschritten', rolle: 'Nahkampf ohne Waffe', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['faust'], neben: ['willensmagie'] }, modifikatoren: { hp: 7, str: 6, spd: 7, def: 3, res: 3, lck: 1 }, wachstum: { spd: 10, str: 10 }, mentalbonus: { wille: 3 }, von: ['moench'], beschreibung: 'Ein Schlag, der Willen bricht.' },
  { id: 'greifenreiter', name: 'Greifenreiter', stufe: 'fortgeschritten', rolle: 'Flieger', bewegungsart: 'flieger', mov: 8, waffen: { haupt: ['axt'], neben: ['lanze'] }, modifikatoren: { hp: 7, str: 6, spd: 5, dex: 3, def: 4, res: 2 }, wachstum: { hp: 10, str: 10 }, von: ['schwingenreiter', 'sturmbrecher'], beschreibung: 'Schwerer Flieger mit Axt.' },
  { id: 'wunschwirker', name: 'Wunschwirker', stufe: 'fortgeschritten', rolle: 'Magie (Wunsch)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['stab'] }, modifikatoren: { hp: 8, mag: 9, dex: 2, def: 2, res: 6, lck: 3 }, wachstum: { mag: 15, res: 5 }, mentalbonus: { wissen: 3, wunsch: 2 }, von: ['wunschweber'], beschreibung: 'Macht Mögliches wirklich.' },
  { id: 'willensschmied', name: 'Willensschmied', stufe: 'fortgeschritten', rolle: 'Magie (Wille) + Nahkampf', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['willensmagie'], neben: ['axt'] }, modifikatoren: { hp: 10, str: 4, mag: 8, def: 7, res: 3 }, wachstum: { mag: 10, def: 10 }, mentalbonus: { wille: 3 }, von: ['flammenrufer'], beschreibung: 'Schmiedet Flamme und Stahl.' },
  { id: 'lichttraeger', name: 'Lichtträger', stufe: 'fortgeschritten', rolle: 'Heilung', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['stab'], neben: ['wunschmagie'] }, modifikatoren: { hp: 8, mag: 7, def: 2, res: 8, lck: 2, cha: 3 }, wachstum: { mag: 10, res: 15 }, mentalbonus: { weisheit: 3 }, von: ['heiler'], beschreibung: 'Heilt auf Entfernung.' },
  { id: 'erste_stimme', name: 'Erste Stimme', stufe: 'fortgeschritten', rolle: 'Unterstützung (Tänzer-Archetyp)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['schwert'] }, modifikatoren: { hp: 9, mag: 3, spd: 5, def: 2, lck: 3, cha: 9 }, wachstum: { cha: 20, spd: 5 }, mentalbonus: { wunsch: 3, weisheit: 1 }, von: ['stimme'], tags: ['lied'], beschreibung: 'Ihr Lied erinnert die Welt an ihre Ersten. (Ysolde)' },
  { id: 'sternenleser', name: 'Sternenleser', stufe: 'fortgeschritten', rolle: 'Magie + Heilung', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['stab'] }, modifikatoren: { hp: 8, mag: 7, dex: 1, def: 2, res: 5, lck: 6 }, wachstum: { mag: 10, lck: 10 }, mentalbonus: { weisheit: 3, wissen: 1 }, von: ['sternendeuter'], beschreibung: 'Sieht Todespunkte kommen.' },

  // ── Meister (Lv 45, Rang A + Story-Bedingung) ─────────────────────────────
  { id: 'klingenheilige', name: 'Klingenheilige', stufe: 'meister', rolle: 'Schnelle Klinge', bewegungsart: 'infanterie', mov: 6, waffen: { haupt: ['schwert'] }, modifikatoren: { hp: 11, str: 6, spd: 10, dex: 8, lck: 4 }, wachstum: { spd: 15, dex: 15 }, von: ['schwertmeister'], beschreibung: 'Meisterstufe der Klinge.' },
  { id: 'ungesehene', name: 'Ungesehene', stufe: 'meister', rolle: 'Schattenklinge', bewegungsart: 'infanterie', mov: 6, waffen: { haupt: ['schwert'], neben: ['wunschmagie'] }, modifikatoren: { hp: 9, str: 5, mag: 4, spd: 10, dex: 8, lck: 5 }, wachstum: { spd: 15, lck: 15 }, mentalbonus: { weisheit: 3 }, von: ['schattenklinge'], beschreibung: 'Kein Drehbuch sieht sie kommen.' },
  { id: 'unbeugsamer', name: 'Unbeugsamer', stufe: 'meister', rolle: 'Panzer', bewegungsart: 'gepanzert', mov: 5, waffen: { haupt: ['lanze'], neben: ['axt', 'schwert'] }, modifikatoren: { hp: 14, str: 7, def: 12, res: 4, spd: -2, dex: 4 }, bldBonus: 4, wachstum: { hp: 20, def: 10 }, mentalbonus: { wille: 3 }, von: ['bastion'], beschreibung: 'Bricht nicht.' },
  { id: 'erster_ritter', name: 'Erster Ritter', stufe: 'meister', rolle: 'Beritten', bewegungsart: 'beritten', mov: 8, waffen: { haupt: ['lanze'], neben: ['schwert', 'stab'] }, modifikatoren: { hp: 12, str: 7, spd: 5, dex: 4, def: 8, res: 5 }, wachstum: { hp: 15, def: 10, res: 10 }, mentalbonus: { wille: 3 }, von: ['eidritter'], beschreibung: 'Der Schild der neuen Ersten.' },
  { id: 'sternenschuetze', name: 'Sternenschütze', stufe: 'meister', rolle: 'Fernkampf', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['bogen'], neben: ['wunschmagie'] }, modifikatoren: { hp: 8, str: 7, dex: 11, spd: 5, lck: 3, mag: 2 }, wachstum: { dex: 15, str: 10 }, von: ['scharfschuetze'], beschreibung: 'Pfeile aus Licht.' },
  { id: 'himmelswacht', name: 'Himmelswacht', stufe: 'meister', rolle: 'Flieger', bewegungsart: 'flieger', mov: 8, waffen: { haupt: ['lanze'], neben: ['axt'] }, modifikatoren: { hp: 10, str: 7, spd: 8, dex: 4, def: 5, res: 5 }, wachstum: { spd: 10, str: 10, res: 5 }, von: ['greifenreiter'], beschreibung: 'Wacht über den Riss.' },
  { id: 'weltenweber', name: 'Weltenweber', stufe: 'meister', rolle: 'Magie (Wunsch)', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['wunschmagie'], neben: ['stab'] }, modifikatoren: { hp: 11, mag: 12, dex: 3, def: 2, res: 8, lck: 5 }, wachstum: { mag: 15, res: 10 }, mentalbonus: { wissen: 3, wunsch: 3 }, von: ['wunschwirker', 'sternenleser'], beschreibung: 'Webt an der Geschichte selbst.' },
  { id: 'flammenherz', name: 'Flammenherz', stufe: 'meister', rolle: 'Magie (Wille) + Nahkampf', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['willensmagie'], neben: ['axt'] }, modifikatoren: { hp: 14, str: 5, mag: 11, def: 9, res: 4 }, wachstum: { mag: 15, def: 10 }, mentalbonus: { wille: 3 }, von: ['willensschmied'], beschreibung: 'Das Herz der Ewigen Flamme.' },

  // ── Lore-Klassen (nicht spielbar) ─────────────────────────────────────────
  { id: 'lore_wunschlos', name: 'Wunschloser', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'infanterie', mov: 4, waffen: { haupt: ['faust', 'willensmagie'] }, tags: ['leer'], spielbar: false, beschreibung: 'Menschen, denen die Wunschräuber die Wünsche genommen haben.' },
  { id: 'lore_willenlos', name: 'Willenloser', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['lanze', 'axt', 'schwert'] }, tags: ['gebrochen'], spielbar: false, beschreibung: 'Menschen, deren Wille gebrochen wurde; gehorchen dem Befehlshaber.' },
  { id: 'lore_willenlos_gepanzert', name: 'Eiserner Willenloser', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'gepanzert', mov: 4, waffen: { haupt: ['lanze', 'axt'] }, bldBonus: 2, tags: ['gebrochen'], spielbar: false, beschreibung: 'In Rüstung gegossener Gehorsam.' },
  { id: 'lore_stille_hand', name: 'Stille Hand', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'infanterie', mov: 6, waffen: { haupt: ['schwert', 'willensmagie'] }, tags: ['stille'], spielbar: false, beschreibung: 'Agenten des Kults; zünden Kristallwolken.' },
  { id: 'lore_geschrieben', name: 'Geschriebener', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['schwert', 'lanze', 'axt'] }, tags: ['geschrieben'], spielbar: false, beschreibung: 'Marionetten mit einer Rolle aus Omnis’ Drehbuch.' },
  { id: 'lore_geschrieben_gepanzert', name: 'Gepanzerter Geschriebener', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'gepanzert', mov: 4, waffen: { haupt: ['lanze', 'schwert', 'axt'] }, bldBonus: 2, tags: ['geschrieben'], spielbar: false, beschreibung: 'Die Wächter der Gewissheit.' },
  { id: 'lore_traumfresser', name: 'Traumfresser', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'flieger', mov: 6, waffen: { haupt: ['willensmagie'] }, tags: ['leer'], spielbar: false, beschreibung: 'Schatten, die Träume fressen und Erstarrung bringen.' },
  { id: 'lore_herold', name: 'Herold', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'infanterie', mov: 5, waffen: { haupt: ['willensmagie'] }, spielbar: false, beschreibung: 'Der Herold der Stille. Trägt keine Waffe. Er braucht keine.' },
  { id: 'lore_omnis', name: 'Die Herkunft', stufe: 'lore', rolle: 'Lore-Gegner', bewegungsart: 'flieger', mov: 0, waffen: { haupt: ['willensmagie'] }, spielbar: false, beschreibung: 'Omnis im Herzen des Risses. Steht an der Naht und überall zugleich (E-124).' },
  { id: 'lore_tier', name: 'Tier', stufe: 'lore', rolle: 'Tiergestalt', bewegungsart: 'tier', mov: 5, waffen: { haupt: ['faust'] }, spielbar: false, beschreibung: 'Tiergestalt der Erben (04 §7). Werte je Tier folgen in Phase 3.' },
]

/** Klassen mit FW-Vorbild, Klassenfähigkeit, Meisterung und Kampftechnik-Slots (Zuordnung in faehigkeiten.ts, E-117). */
export const klassen: In[] = basis.map((k) => {
  const f = KLASSEN_FAEHIGKEITEN[k.id]
  if (!f) return k
  return {
    ...k,
    vorbild: f.fw,
    ...(f.faehigkeit ? { faehigkeit: f.faehigkeit } : {}),
    ...(f.meisterung ? { meisterung: f.meisterung } : {}),
    ...(f.meisterKunst ? { meisterKunst: f.meisterKunst } : {}),
    ...(f.kunstSlots ? { kunstSlots: f.kunstSlots } : {}),
  }
})
