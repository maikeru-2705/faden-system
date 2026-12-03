/**
 * Kampftechniken – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5 (E-117).
 * Werte 1:1 aus Fire Emblem: Fortune's Weave (FW); Namen: offizielle deutsche FW-Fassung, sonst die deutsche
 * Three-Houses-Fassung (3H), sonst eigene Übersetzung („übersetzt“). `herkunft` hält die Quelle fest.
 * Gelernt beim Erreichen des Waffenrangs, nach FW-Stufe: Grund (Hb 2) auf D, Effektiv/Krit auf C,
 * Auslöser und magische auf B, schwere (Mt +12) auf A und S. Astra lernt man nur mit der Meisterung der Klingenheiligen.
 * FW-Regeln: Der Bonus einer Technik gilt nur für den ersten Schlag; Nachsetzen ist erlaubt (normaler Schlag),
 * außer bei „kein Nachsetzen“. Stäbe und Magie haben keine Kampftechniken.
 */
import type { z } from 'zod'
import type { KampfkunstSchema } from '../schemas.ts'

type In = z.input<typeof KampfkunstSchema>

const FW3H = (en: string) => `FW (${en}), Name 3H`
const FWT = (en: string) => `FW (${en}), Name übersetzt`

export const kampfkuenste: In[] = [
  // ── Schwert ─────────────────────────────────────────────────────────────────
  { id: 'zornesschlag', name: 'Zornesschlag', art: 'schwert', rang: 'D', hb: 2, mt: 4, hit: 10, herkunft: FW3H('Wrath Strike'), beschreibung: 'Grundtechnik: sicherer Treffer.' },
  { id: 'nebelschlitzer', name: 'Nebelschlitzer', art: 'schwert', rang: 'D', hb: 2, mt: 3, bonus: { avoid: 10 }, herkunft: FW3H('Haze Slice'), beschreibung: 'Ausweichen +10 im Kampf.' },
  { id: 'tiefer_fall', name: 'Tiefer Fall', art: 'schwert', rang: 'C', hb: 3, mt: 3, effektivGegen: ['flieger'], herkunft: FW3H('Grounder'), beschreibung: 'Effektiv gegen Flieger.' },
  { id: 'ruestungsriss', name: 'Rüstungsriss', art: 'schwert', rang: 'C', hb: 3, mt: 3, effektivGegen: ['gepanzert'], herkunft: FWT('Rend Armor'), beschreibung: 'Effektiv gegen Gepanzerte.' },
  { id: 'tigerhieb', name: 'Tigerhieb', art: 'schwert', rang: 'C', hb: 3, mt: 3, effektivGegen: ['beritten'], herkunft: FWT('Tiger Slash'), beschreibung: 'Effektiv gegen Berittene.' },
  { id: 'flammenhieb', name: 'Flammenhieb', art: 'schwert', rang: 'B', hb: 5, mt: 7, proc: { wert: 'str', teiler: 2, atk: 5 }, herkunft: FWT('Blaze Blow'), beschreibung: 'Auslöser (Chance Str/2 %): Angriff +5.' },
  { id: 'wendige_klinge', name: 'Wendige Klinge', art: 'schwert', rang: 'B', hb: 2, minSchaden: 10, herkunft: FW3H('Finesse Blade'), beschreibung: 'Verursacht mindestens 10 Schaden.' },
  { id: 'hexklinge', name: 'Hexklinge', art: 'schwert', rang: 'B', hb: 5, mt: 7, magisch: true, herkunft: FW3H('Hexblade'), beschreibung: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'himmelsspalter', name: 'Himmelsspalter', art: 'schwert', rang: 'B', hb: 5, mt: 1, bonus: { as: 5 }, herkunft: FWT('Skysplit'), beschreibung: 'AT +5 im Kampf.' },
  { id: 'rasender_hieb', name: 'Rasender Hieb', art: 'schwert', rang: 'A', hb: 8, mt: 12, hit: 10, herkunft: FWT('Furious Strike'), beschreibung: 'Schwere Technik: viel Macht.' },
  { id: 'zwillingsklingen', name: 'Zwillingsklingen', art: 'schwert', rang: 'S', hb: 10, schlaege: { anzahl: 2, prozent: 80 }, herkunft: FWT('Twin Blades'), beschreibung: 'Zwei Schläge mit je 80 % Schaden.' },
  { id: 'astra', name: 'Astra', art: 'schwert', rang: 'S', hb: 5, schlaege: { anzahl: 5, prozent: 50 }, keinNachsetzen: true, nurMeisterung: true, herkunft: 'FW (Astra), Name 3H; Hb eigen (FW ohne Angabe)', beschreibung: 'Fünf Schläge mit je 50 % Schaden. Kein Nachsetzen. Gelernt mit der Meisterung der Klingenheiligen.' },

  // ── Lanze ───────────────────────────────────────────────────────────────────
  { id: 'sturmlanze', name: 'Sturmlanze', art: 'lanze', rang: 'D', hb: 2, mt: 4, hit: 10, herkunft: FW3H('Tempest Spear'), beschreibung: 'Grundtechnik: sicherer Treffer.' },
  { id: 'fliessende_lanze', name: 'Fließende Lanze', art: 'lanze', rang: 'D', hb: 2, mt: 3, bonus: { avoid: 10 }, herkunft: FWT('Flowing Spear'), beschreibung: 'Ausweichen +10 im Kampf.' },
  { id: 'windspeer', name: 'Windspeer', art: 'lanze', rang: 'C', hb: 2, mt: 4, krit: 5, herkunft: FWT('Gale Spear'), beschreibung: 'Grundtechnik: höhere Krit.' },
  { id: 'schneller_stoss', name: 'Schneller Stoß', art: 'lanze', rang: 'C', hb: 2, bonus: { as: 3 }, herkunft: FWT('Quick Thrust'), beschreibung: 'AT +3 im Kampf.' },
  { id: 'vorhutspeer', name: 'Vorhutspeer', art: 'lanze', rang: 'B', hb: 5, mt: 7, proc: { wert: 'str', teiler: 2, atk: 5 }, herkunft: FWT('Vanguard Spear'), beschreibung: 'Auslöser (Chance Str/2 %): Angriff +5.' },
  { id: 'frostspeer', name: 'Frostspeer', art: 'lanze', rang: 'B', hb: 5, mt: 7, magisch: true, herkunft: FWT('Frozen Spear'), beschreibung: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'schutzsturm', name: 'Schutzsturm', art: 'lanze', rang: 'A', hb: 6, mt: 5, bonus: { prot: 7 }, herkunft: FWT('Protective Storm'), beschreibung: 'Schutz/Abwehr +7 im Kampf.' },
  { id: 'rasender_sturm', name: 'Rasender Sturm', art: 'lanze', rang: 'S', hb: 8, mt: 12, hit: 20, herkunft: FWT('Raging Tempest'), beschreibung: 'Schwere Technik: viel Macht, sicherer Treffer.' },

  // ── Axt ─────────────────────────────────────────────────────────────────────
  { id: 'dorn', name: 'Dorn', art: 'axt', rang: 'D', hb: 2, mt: 4, hit: 10, herkunft: FW3H('Spike'), beschreibung: 'Grundtechnik: sicherer Treffer.' },
  { id: 'halbdorn', name: 'Halbdorn', art: 'axt', rang: 'D', hb: 2, mt: 3, bonus: { avoid: 10 }, herkunft: FWT('Half Spike'), beschreibung: 'Ausweichen +10 im Kampf.' },
  { id: 'wilde_hingabe', name: 'Wilde Hingabe', art: 'axt', rang: 'C', hb: 4, mt: 8, hit: -30, herkunft: FW3H('Wild Abandon'), beschreibung: 'Viel Macht, unsicherer Treffer.' },
  { id: 'helmspalter', name: 'Helmspalter', art: 'axt', rang: 'C', hb: 3, mt: 3, effektivGegen: ['gepanzert'], herkunft: FWT('Helm Splitter'), beschreibung: 'Effektiv gegen Gepanzerte.' },
  { id: 'schmettern', name: 'Schmettern', art: 'axt', rang: 'C', hb: 2, mt: 4, krit: 5, herkunft: FWT('Smash'), beschreibung: 'Grundtechnik: höhere Krit.' },
  { id: 'pruefender_hieb', name: 'Prüfender Hieb', art: 'axt', rang: 'B', hb: 3, hit: 50, schlaege: { anzahl: 1, prozent: 50 }, herkunft: FWT('Discerning Blow'), beschreibung: 'Trifft fast sicher, aber nur mit halbem Schaden.' },
  { id: 'blitzaxt', name: 'Blitzaxt', art: 'axt', rang: 'B', hb: 5, mt: 7, magisch: true, herkunft: FWT('Lightning Axe'), beschreibung: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'schutzdorn', name: 'Schutzdorn', art: 'axt', rang: 'A', hb: 6, mt: 7, bonus: { prot: 10 }, herkunft: FWT('Guard Spike'), beschreibung: 'Schutz/Abwehr +10 im Kampf.' },
  { id: 'kraftdorn', name: 'Kraftdorn', art: 'axt', rang: 'S', hb: 8, mt: 12, hit: 10, herkunft: FWT('Power Spike'), beschreibung: 'Schwere Technik: viel Macht.' },

  // ── Bogen ───────────────────────────────────────────────────────────────────
  { id: 'schweifschuss', name: 'Schweifschuss', art: 'bogen', rang: 'D', hb: 2, mt: 4, hit: 10, rwPlus: 1, herkunft: FW3H('Curved Shot'), beschreibung: 'Grundtechnik: sicherer Treffer, Reichweite +1.' },
  { id: 'warnschuss', name: 'Warnschuss', art: 'bogen', rang: 'D', hb: 2, mt: 3, bonus: { avoid: 10 }, herkunft: FWT('Warning Shot'), beschreibung: 'Ausweichen +10 im Kampf.' },
  { id: 'vitalschuss', name: 'Vitalschuss', art: 'bogen', rang: 'C', hb: 2, mt: 4, krit: 5, rwPlus: 1, herkunft: FWT('Vital Shot'), beschreibung: 'Grundtechnik: höhere Krit, Reichweite +1.' },
  { id: 'spiralschuss', name: 'Spiralschuss', art: 'bogen', rang: 'B', hb: 5, mt: 7, proc: { wert: 'dex', teiler: 2, atk: 5 }, herkunft: FWT('Spiral Shot'), beschreibung: 'Auslöser (Chance Dex/2 %): Angriff +5.' },
  { id: 'magiepfeil', name: 'Magiepfeil', art: 'bogen', rang: 'B', hb: 5, mt: 7, magisch: true, herkunft: FWT('Magic Arrow'), beschreibung: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'bleierner_zug', name: 'Bleierner Zug', art: 'bogen', rang: 'A', hb: 8, mt: 12, hit: 10, herkunft: FWT('Leaden Draw'), beschreibung: 'Schwere Technik: viel Macht.' },
  { id: 'maechtiger_schuss', name: 'Mächtiger Schuss', art: 'bogen', rang: 'A', hb: 4, mt: 12, hit: -30, herkunft: FWT('Mighty Shot'), beschreibung: 'Sehr viel Macht, unsicherer Treffer.' },
  { id: 'blick', name: 'Blick', art: 'bogen', rang: 'S', hb: 5, hit: -30, rwPlus: 3, keinNachsetzen: true, herkunft: FW3H('Deadeye'), beschreibung: 'Reichweite +3. Kein Nachsetzen.' },

  // ── Faust ───────────────────────────────────────────────────────────────────
  { id: 'maechtige_faust', name: 'Mächtige Faust', art: 'faust', rang: 'D', hb: 2, mt: 4, hit: 10, herkunft: FWT('Mighty Fist'), beschreibung: 'Grundtechnik: sicherer Treffer.' },
  { id: 'vorsichtiger_schlag', name: 'Vorsichtiger Schlag', art: 'faust', rang: 'D', hb: 2, mt: 3, bonus: { avoid: 10 }, herkunft: FWT('Cautious Blow'), beschreibung: 'Ausweichen +10 im Kampf.' },
  { id: 'todesschlag', name: 'Todesschlag', art: 'faust', rang: 'C', hb: 2, mt: 4, krit: 5, herkunft: FWT('Deal Death'), beschreibung: 'Grundtechnik: höhere Krit.' },
  { id: 'panzerbrecher', name: 'Panzerbrecher', art: 'faust', rang: 'C', hb: 4, mt: 5, effektivGegen: ['gepanzert'], herkunft: FWT('Crush Armor'), beschreibung: 'Effektiv gegen Gepanzerte.' },
  { id: 'meuchelfaust', name: 'Meuchelfaust', art: 'faust', rang: 'B', hb: 6, minSchaden: 20, herkunft: FWT("Assassin's Fist"), beschreibung: 'Verursacht mindestens 20 Schaden.' },
  { id: 'geistesauge', name: 'Geistesauge-Schlag', art: 'faust', rang: 'B', hb: 5, mt: 7, hit: 30, herkunft: FWT("Mind's-Eye Blow"), beschreibung: 'Sehr sicherer Treffer.' },
  { id: 'geisterschlag', name: 'Geisterschlag', art: 'faust', rang: 'A', hb: 8, mt: 12, hit: 10, herkunft: FWT('Spirit Blow'), beschreibung: 'Schwere Technik: viel Macht.' },
  { id: 'wilde_klaue', name: 'Wilde Klaue', art: 'faust', rang: 'S', hb: 10, schlaege: { anzahl: 3, prozent: 50 }, herkunft: FWT('Violent Claw'), beschreibung: 'Drei Schläge mit je 50 % Schaden.' },
]
