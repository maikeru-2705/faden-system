/**
 * Geländetypen – docs/specs/01-kernregeln.md §4.2 (Startwerte).
 * Kosten: infanterie / gepanzert / beritten / flier / tier; null = nicht betretbar.
 */
import type { z } from 'zod'
import type { TerrainSchema } from '../schemas.ts'

type In = z.input<typeof TerrainSchema>

const k = (inf: number | null, arm: number | null, cav: number | null, fl: number | null, beast = inf) => ({
  infantry: inf,
  armored: arm,
  cavalry: cav,
  flier: fl,
  beast: beast,
})
const none = { avoid: 0, def: 0, res: 0 }

export const terrain: In[] = [
  // Verdeckte Felder einer Erkundungskarte (E-132): So sehen Spieler, was die SL noch nicht aufgedeckt hat.
  // Betreten sperrt die Engine über die Bereiche (verdeckteFelder), nicht über die Kosten.
  { id: 'unbekannt', name: 'Unbekannt', category: 'ground', cost: k(1, 1, 1, 1), bonus: none, hint: 'Noch nicht aufgedeckt.' },
  { id: 'ebene', name: 'Ebene', category: 'ground', cost: k(1, 1, 1, 1), bonus: none, hint: 'Auch Straße, Boden, Brücke.' },
  { id: 'wald', name: 'Wald', category: 'cover', cost: k(2, 2, 3, 1), bonus: { avoid: 20, def: 0, res: 0 } },
  { id: 'truemmer', name: 'Trümmer', category: 'cover', cost: k(2, 2, 3, 1), bonus: { avoid: 10, def: 0, res: 0 }, hint: 'Auch Ruine.' },
  { id: 'beet', name: 'Beet', category: 'ground', cost: k(2, 2, 3, 1), bonus: none, hint: 'Auch Gestrüpp, Schutt ohne Deckung. Schwieriges Gelände.' },
  { id: 'sand', name: 'Sand', category: 'ground', cost: k(2, 3, 3, 1), bonus: none, hint: 'Auch Geröll, Schnee.' },
  {
    id: 'festung',
    name: 'Festung',
    category: 'cover',
    cost: k(2, 2, 2, 1),
    bonus: { avoid: 20, def: 3, res: 3 },
    healingPercent: 20,
    hint: 'Auch Tor, Thron. Heilt zu Beginn der eigenen Phase.',
  },
  { id: 'saeule', name: 'Säule', category: 'cover', cost: k(2, 2, 3, 1), bonus: { avoid: 20, def: 2, res: 0 }, hint: 'Auch Deckung, Statue.' },
  { id: 'flachwasser', name: 'Flaches Wasser', category: 'water', cost: k(3, 4, 4, 1), bonus: { avoid: -10, def: 0, res: 0 }, hint: 'Auch Sumpf.' },
  { id: 'treppe', name: 'Treppe', category: 'ground', cost: k(2, 3, 3, 1), bonus: none, hint: 'Auch Hang.' },
  {
    id: 'haengesteg',
    name: 'Hängesteg',
    category: 'ground',
    cost: k(2, 3, null, 1),
    bonus: { avoid: -10, def: 0, res: 0 },
    hint: 'Auch schmaler Sims. Wer verschoben wird, macht eine Sturzprobe.',
  },
  { id: 'abgrund', name: 'Abgrund', category: 'obstacle', cost: k(null, null, null, 1), bonus: none, hint: 'Auch tiefes Wasser. Nur Flieger.' },
  { id: 'mauer', name: 'Mauer', category: 'obstacle', cost: k(null, null, null, null), bonus: none, hint: 'Auch Fels. Nur mit Kletter-Fähigkeit.' },
  {
    id: 'stillstaub',
    name: 'Stillstaub-Feld',
    category: 'lore',
    cost: k(1, 1, 1, 1),
    bonus: none,
    hint: 'Beim Betreten Erstarrungsprobe (Weisheit), auch für Flieger (04 §1).',
  },
  {
    id: 'riss_rand',
    name: 'Riss-Rand',
    category: 'lore',
    cost: k(1, 1, 1, 1),
    bonus: none,
    hint: 'Wer verschoben wird: Spd-Probe gegen Sturz → zeitverloren (04 §10).',
  },
]
