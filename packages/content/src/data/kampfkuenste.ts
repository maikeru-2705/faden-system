/**
 * Kampftechniken – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5 (E-117).
 * `herkunft` hält die Quelle von Name und Werten fest.
 * Gelernt beim Erreichen des Waffenrangs, nach Stufe: Grund (Hb 2) auf D, Effektiv/Krit auf C,
 * Auslöser und magische auf B, schwere (Mt +12) auf A und S. Astra lernt man nur mit der Meisterung der Klingenheiligen.
 * Regeln: Der Bonus einer Technik gilt nur für den ersten Schlag; Nachsetzen ist erlaubt (normaler Schlag),
 * außer bei „kein Nachsetzen“. Stäbe und Magie haben keine Kampftechniken.
 */
import type { z } from 'zod'
import type { CombatArtSchema } from '../schemas.ts'

type In = z.input<typeof CombatArtSchema>

const FW3H = (en: string) => `FW (${en}), Name 3H`
const FWT = (en: string) => `FW (${en}), Name übersetzt`

export const combatArts: In[] = [
  // ── Schwert ─────────────────────────────────────────────────────────────────
  { id: 'zornesschlag', name: 'Zornesschlag', kind: 'sword', rank: 'D', uses: 2, mt: 4, hit: 10, origin: FW3H('Wrath Strike'), description: 'Grundtechnik: sicherer Treffer.' },
  { id: 'nebelschlitzer', name: 'Nebelschlitzer', kind: 'sword', rank: 'D', uses: 2, mt: 3, bonus: { avoid: 10 }, origin: FW3H('Haze Slice'), description: 'Ausweichen +10 im Kampf.' },
  { id: 'tiefer_fall', name: 'Tiefer Fall', kind: 'sword', rank: 'C', uses: 3, mt: 3, effectiveAgainst: ['flier'], origin: FW3H('Grounder'), description: 'Effektiv gegen Flieger.' },
  { id: 'ruestungsriss', name: 'Rüstungsriss', kind: 'sword', rank: 'C', uses: 3, mt: 3, effectiveAgainst: ['armored'], origin: FWT('Rend Armor'), description: 'Effektiv gegen Gepanzerte.' },
  { id: 'tigerhieb', name: 'Tigerhieb', kind: 'sword', rank: 'C', uses: 3, mt: 3, effectiveAgainst: ['cavalry'], origin: FWT('Tiger Slash'), description: 'Effektiv gegen Berittene.' },
  { id: 'flammenhieb', name: 'Flammenhieb', kind: 'sword', rank: 'B', uses: 5, mt: 7, proc: { value: 'str', divisor: 2, atk: 5 }, origin: FWT('Blaze Blow'), description: 'Auslöser (Chance Str/2 %): Angriff +5.' },
  { id: 'wendige_klinge', name: 'Wendige Klinge', kind: 'sword', rank: 'B', uses: 2, minDamage: 10, origin: FW3H('Finesse Blade'), description: 'Verursacht mindestens 10 Schaden.' },
  { id: 'hexklinge', name: 'Hexklinge', kind: 'sword', rank: 'B', uses: 5, mt: 7, magical: true, origin: FW3H('Hexblade'), description: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'himmelsspalter', name: 'Himmelsspalter', kind: 'sword', rank: 'B', uses: 5, mt: 1, bonus: { as: 5 }, origin: FWT('Skysplit'), description: 'AT +5 im Kampf.' },
  { id: 'rasender_hieb', name: 'Rasender Hieb', kind: 'sword', rank: 'A', uses: 8, mt: 12, hit: 10, origin: FWT('Furious Strike'), description: 'Schwere Technik: viel Macht.' },
  { id: 'zwillingsklingen', name: 'Zwillingsklingen', kind: 'sword', rank: 'S', uses: 10, strikes: { count: 2, percent: 80 }, origin: FWT('Twin Blades'), description: 'Zwei Schläge mit je 80 % Schaden.' },
  { id: 'astra', name: 'Astra', kind: 'sword', rank: 'S', uses: 5, strikes: { count: 5, percent: 50 }, noFollowUp: true, masteryOnly: true, origin: 'FW (Astra), Name 3H; Hb eigen (FW ohne Angabe)', description: 'Fünf Schläge mit je 50 % Schaden. Kein Nachsetzen. Gelernt mit der Meisterung der Klingenheiligen.' },

  // ── Lanze ───────────────────────────────────────────────────────────────────
  { id: 'sturmlanze', name: 'Sturmlanze', kind: 'lance', rank: 'D', uses: 2, mt: 4, hit: 10, origin: FW3H('Tempest Spear'), description: 'Grundtechnik: sicherer Treffer.' },
  { id: 'fliessende_lanze', name: 'Fließende Lanze', kind: 'lance', rank: 'D', uses: 2, mt: 3, bonus: { avoid: 10 }, origin: FWT('Flowing Spear'), description: 'Ausweichen +10 im Kampf.' },
  { id: 'windspeer', name: 'Windspeer', kind: 'lance', rank: 'C', uses: 2, mt: 4, crit: 5, origin: FWT('Gale Spear'), description: 'Grundtechnik: höhere Krit.' },
  { id: 'schneller_stoss', name: 'Schneller Stoß', kind: 'lance', rank: 'C', uses: 2, bonus: { as: 3 }, origin: FWT('Quick Thrust'), description: 'AT +3 im Kampf.' },
  { id: 'vorhutspeer', name: 'Vorhutspeer', kind: 'lance', rank: 'B', uses: 5, mt: 7, proc: { value: 'str', divisor: 2, atk: 5 }, origin: FWT('Vanguard Spear'), description: 'Auslöser (Chance Str/2 %): Angriff +5.' },
  { id: 'frostspeer', name: 'Frostspeer', kind: 'lance', rank: 'B', uses: 5, mt: 7, magical: true, origin: FWT('Frozen Spear'), description: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'schutzsturm', name: 'Schutzsturm', kind: 'lance', rank: 'A', uses: 6, mt: 5, bonus: { prot: 7 }, origin: FWT('Protective Storm'), description: 'Schutz/Abwehr +7 im Kampf.' },
  { id: 'rasender_sturm', name: 'Rasender Sturm', kind: 'lance', rank: 'S', uses: 8, mt: 12, hit: 20, origin: FWT('Raging Tempest'), description: 'Schwere Technik: viel Macht, sicherer Treffer.' },

  // ── Axt ─────────────────────────────────────────────────────────────────────
  { id: 'dorn', name: 'Dorn', kind: 'axe', rank: 'D', uses: 2, mt: 4, hit: 10, origin: FW3H('Spike'), description: 'Grundtechnik: sicherer Treffer.' },
  { id: 'halbdorn', name: 'Halbdorn', kind: 'axe', rank: 'D', uses: 2, mt: 3, bonus: { avoid: 10 }, origin: FWT('Half Spike'), description: 'Ausweichen +10 im Kampf.' },
  { id: 'wilde_hingabe', name: 'Wilde Hingabe', kind: 'axe', rank: 'C', uses: 4, mt: 8, hit: -30, origin: FW3H('Wild Abandon'), description: 'Viel Macht, unsicherer Treffer.' },
  { id: 'helmspalter', name: 'Helmspalter', kind: 'axe', rank: 'C', uses: 3, mt: 3, effectiveAgainst: ['armored'], origin: FWT('Helm Splitter'), description: 'Effektiv gegen Gepanzerte.' },
  { id: 'schmettern', name: 'Schmettern', kind: 'axe', rank: 'C', uses: 2, mt: 4, crit: 5, origin: FWT('Smash'), description: 'Grundtechnik: höhere Krit.' },
  { id: 'pruefender_hieb', name: 'Prüfender Hieb', kind: 'axe', rank: 'B', uses: 3, hit: 50, strikes: { count: 1, percent: 50 }, origin: FWT('Discerning Blow'), description: 'Trifft fast sicher, aber nur mit halbem Schaden.' },
  { id: 'blitzaxt', name: 'Blitzaxt', kind: 'axe', rank: 'B', uses: 5, mt: 7, magical: true, origin: FWT('Lightning Axe'), description: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'schutzdorn', name: 'Schutzdorn', kind: 'axe', rank: 'A', uses: 6, mt: 7, bonus: { prot: 10 }, origin: FWT('Guard Spike'), description: 'Schutz/Abwehr +10 im Kampf.' },
  { id: 'kraftdorn', name: 'Kraftdorn', kind: 'axe', rank: 'S', uses: 8, mt: 12, hit: 10, origin: FWT('Power Spike'), description: 'Schwere Technik: viel Macht.' },

  // ── Bogen ───────────────────────────────────────────────────────────────────
  { id: 'schweifschuss', name: 'Schweifschuss', kind: 'bow', rank: 'D', uses: 2, mt: 4, hit: 10, rangePlus: 1, origin: FW3H('Curved Shot'), description: 'Grundtechnik: sicherer Treffer, Reichweite +1.' },
  { id: 'warnschuss', name: 'Warnschuss', kind: 'bow', rank: 'D', uses: 2, mt: 3, bonus: { avoid: 10 }, origin: FWT('Warning Shot'), description: 'Ausweichen +10 im Kampf.' },
  { id: 'vitalschuss', name: 'Vitalschuss', kind: 'bow', rank: 'C', uses: 2, mt: 4, crit: 5, rangePlus: 1, origin: FWT('Vital Shot'), description: 'Grundtechnik: höhere Krit, Reichweite +1.' },
  { id: 'spiralschuss', name: 'Spiralschuss', kind: 'bow', rank: 'B', uses: 5, mt: 7, proc: { value: 'dex', divisor: 2, atk: 5 }, origin: FWT('Spiral Shot'), description: 'Auslöser (Chance Dex/2 %): Angriff +5.' },
  { id: 'magiepfeil', name: 'Magiepfeil', kind: 'bow', rank: 'B', uses: 5, mt: 7, magical: true, origin: FWT('Magic Arrow'), description: 'Magischer Angriff (Mag gegen Res).' },
  { id: 'bleierner_zug', name: 'Bleierner Zug', kind: 'bow', rank: 'A', uses: 8, mt: 12, hit: 10, origin: FWT('Leaden Draw'), description: 'Schwere Technik: viel Macht.' },
  { id: 'maechtiger_schuss', name: 'Mächtiger Schuss', kind: 'bow', rank: 'A', uses: 4, mt: 12, hit: -30, origin: FWT('Mighty Shot'), description: 'Sehr viel Macht, unsicherer Treffer.' },
  { id: 'blick', name: 'Blick', kind: 'bow', rank: 'S', uses: 5, hit: -30, rangePlus: 3, noFollowUp: true, origin: FW3H('Deadeye'), description: 'Reichweite +3. Kein Nachsetzen.' },

  // ── Faust ───────────────────────────────────────────────────────────────────
  { id: 'maechtige_faust', name: 'Mächtige Faust', kind: 'fist', rank: 'D', uses: 2, mt: 4, hit: 10, origin: FWT('Mighty Fist'), description: 'Grundtechnik: sicherer Treffer.' },
  { id: 'vorsichtiger_schlag', name: 'Vorsichtiger Schlag', kind: 'fist', rank: 'D', uses: 2, mt: 3, bonus: { avoid: 10 }, origin: FWT('Cautious Blow'), description: 'Ausweichen +10 im Kampf.' },
  { id: 'todesschlag', name: 'Todesschlag', kind: 'fist', rank: 'C', uses: 2, mt: 4, crit: 5, origin: FWT('Deal Death'), description: 'Grundtechnik: höhere Krit.' },
  { id: 'panzerbrecher', name: 'Panzerbrecher', kind: 'fist', rank: 'C', uses: 4, mt: 5, effectiveAgainst: ['armored'], origin: FWT('Crush Armor'), description: 'Effektiv gegen Gepanzerte.' },
  { id: 'meuchelfaust', name: 'Meuchelfaust', kind: 'fist', rank: 'B', uses: 6, minDamage: 20, origin: FWT("Assassin's Fist"), description: 'Verursacht mindestens 20 Schaden.' },
  { id: 'geistesauge', name: 'Geistesauge-Schlag', kind: 'fist', rank: 'B', uses: 5, mt: 7, hit: 30, origin: FWT("Mind's-Eye Blow"), description: 'Sehr sicherer Treffer.' },
  { id: 'geisterschlag', name: 'Geisterschlag', kind: 'fist', rank: 'A', uses: 8, mt: 12, hit: 10, origin: FWT('Spirit Blow'), description: 'Schwere Technik: viel Macht.' },
  { id: 'wilde_klaue', name: 'Wilde Klaue', kind: 'fist', rank: 'S', uses: 10, strikes: { count: 3, percent: 50 }, origin: FWT('Violent Claw'), description: 'Drei Schläge mit je 50 % Schaden.' },
]
