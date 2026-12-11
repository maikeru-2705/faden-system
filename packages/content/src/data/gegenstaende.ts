/**
 * Items that are not weapons (03 §7): consumables, keys, lockpick, talisman. Each takes one of the 5 inventory slots.
 */
import type { z } from 'zod'
import type { ItemSchema } from '../schemas.ts'

type In = z.input<typeof ItemSchema>

export const items: In[] = [
  { id: 'heiltrank', name: 'Heiltrank', kind: 'consumable', charges: 3, effect: { heal: 10 }, description: '+10 HP. Auch für eine benachbarte Einheit am Boden (sie steht auf).' },
  { id: 'starker_heiltrank', name: 'Starker Heiltrank', kind: 'consumable', charges: 3, effect: { heal: 20 }, description: '+20 HP.' },
  { id: 'elixier', name: 'Elixier', kind: 'consumable', charges: 1, effect: { heal: 'voll' }, description: 'Volle HP.' },
  { id: 'glutwasser', name: 'Glutwasser', kind: 'consumable', charges: 2, effect: { torpor: 1 }, description: 'Wasser aus der Ewigen Flamme: −1 Erstarrung (auch bei einer benachbarten Einheit).' },
  { id: 'dietrich', name: 'Dietrich', kind: 'lockpick', charges: 3, description: 'Öffnet verschlossene Türen und Truhen. Eine Ladung je Schloss.' },
  { id: 'tuerschluessel', name: 'Türschlüssel', kind: 'key_item', charges: 1, key: 'door', description: 'Öffnet eine verschlossene Tür.' },
  { id: 'laterne', name: 'Laterne der Ewigen Flamme', kind: 'talisman', charges: 1, ability: 'laterne_der_ewigen_flamme', description: 'Die letzte Glut von Korth. Wer sie trägt, und seine Nachbarn: Zustandschancen −20, nicht handlungsunfähig zu machen (E-95).' },
  { id: 'truhenschluessel', name: 'Truhenschlüssel', kind: 'key_item', charges: 1, key: 'chest', description: 'Öffnet eine verschlossene Truhe.' },
]
