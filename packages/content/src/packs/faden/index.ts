import type { RulePack } from '../types.ts'
import { abilities, classes, items, patches, terrain, weapons } from './data.ts'

/** The rules of the campaign Faden: lore enemies and their powers, the heirs' unique weapons, Faden's names. */
export const fadenPack: RulePack = {
  id: 'faden',
  name: 'Faden',
  description: 'Lore-Gegner, Erstarrung, Waffen der Erben und die Namen aus Faden (Wunsch- und Willensmagie).',
  content: { classes, weapons, items, terrain, abilities },
  patches,
}
