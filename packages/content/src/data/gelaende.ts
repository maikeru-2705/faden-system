/**
 * Geländetypen – docs/specs/01-kernregeln.md §4.2 (Startwerte).
 * Kosten: infanterie / gepanzert / beritten / flieger / tier; null = nicht betretbar.
 */
import type { z } from 'zod'
import type { TerrainSchema } from '../schemas.ts'

type In = z.input<typeof TerrainSchema>

const k = (inf: number | null, arm: number | null, cav: number | null, fl: number | null, beast = inf) => ({
  infanterie: inf,
  gepanzert: arm,
  beritten: cav,
  flieger: fl,
  tier: beast,
})
const none = { ausweichen: 0, def: 0, res: 0 }

export const terrain: In[] = [
  // Verdeckte Felder einer Erkundungskarte (E-132): So sehen Spieler, was die SL noch nicht aufgedeckt hat.
  // Betreten sperrt die Engine über die Bereiche (verdeckteFelder), nicht über die Kosten.
  { id: 'unbekannt', name: 'Unbekannt', kategorie: 'boden', kosten: k(1, 1, 1, 1), bonus: none, hinweis: 'Noch nicht aufgedeckt.' },
  { id: 'ebene', name: 'Ebene', kategorie: 'boden', kosten: k(1, 1, 1, 1), bonus: none, hinweis: 'Auch Straße, Boden, Brücke.' },
  { id: 'wald', name: 'Wald', kategorie: 'deckung', kosten: k(2, 2, 3, 1), bonus: { ausweichen: 20, def: 0, res: 0 } },
  { id: 'truemmer', name: 'Trümmer', kategorie: 'deckung', kosten: k(2, 2, 3, 1), bonus: { ausweichen: 10, def: 0, res: 0 }, hinweis: 'Auch Ruine.' },
  { id: 'beet', name: 'Beet', kategorie: 'boden', kosten: k(2, 2, 3, 1), bonus: none, hinweis: 'Auch Gestrüpp, Schutt ohne Deckung. Schwieriges Gelände.' },
  { id: 'sand', name: 'Sand', kategorie: 'boden', kosten: k(2, 3, 3, 1), bonus: none, hinweis: 'Auch Geröll, Schnee.' },
  {
    id: 'festung',
    name: 'Festung',
    kategorie: 'deckung',
    kosten: k(2, 2, 2, 1),
    bonus: { ausweichen: 20, def: 3, res: 3 },
    heilungProzent: 20,
    hinweis: 'Auch Tor, Thron. Heilt zu Beginn der eigenen Phase.',
  },
  { id: 'saeule', name: 'Säule', kategorie: 'deckung', kosten: k(2, 2, 3, 1), bonus: { ausweichen: 20, def: 2, res: 0 }, hinweis: 'Auch Deckung, Statue.' },
  { id: 'flachwasser', name: 'Flaches Wasser', kategorie: 'wasser', kosten: k(3, 4, 4, 1), bonus: { ausweichen: -10, def: 0, res: 0 }, hinweis: 'Auch Sumpf.' },
  { id: 'treppe', name: 'Treppe', kategorie: 'boden', kosten: k(2, 3, 3, 1), bonus: none, hinweis: 'Auch Hang.' },
  {
    id: 'haengesteg',
    name: 'Hängesteg',
    kategorie: 'boden',
    kosten: k(2, 3, null, 1),
    bonus: { ausweichen: -10, def: 0, res: 0 },
    hinweis: 'Auch schmaler Sims. Wer verschoben wird, macht eine Sturzprobe.',
  },
  { id: 'abgrund', name: 'Abgrund', kategorie: 'hindernis', kosten: k(null, null, null, 1), bonus: none, hinweis: 'Auch tiefes Wasser. Nur Flieger.' },
  { id: 'mauer', name: 'Mauer', kategorie: 'hindernis', kosten: k(null, null, null, null), bonus: none, hinweis: 'Auch Fels. Nur mit Kletter-Fähigkeit.' },
  {
    id: 'stillstaub',
    name: 'Stillstaub-Feld',
    kategorie: 'lore',
    kosten: k(1, 1, 1, 1),
    bonus: none,
    hinweis: 'Beim Betreten Erstarrungsprobe (Weisheit), auch für Flieger (04 §1).',
  },
  {
    id: 'riss_rand',
    name: 'Riss-Rand',
    kategorie: 'lore',
    kosten: k(1, 1, 1, 1),
    bonus: none,
    hinweis: 'Wer verschoben wird: Spd-Probe gegen Sturz → zeitverloren (04 §10).',
  },
]
