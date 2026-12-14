import type { Plugin } from '../types.ts'
import { abilities, classes, counters, items, patches, terrain, weapons } from './data.ts'
import { backgroundPatches, backgrounds, origins, removedOrigins, skills } from './creation.ts'

/** The rules of the campaign Faden: lore enemies and their powers, the heirs' unique weapons, Faden's names. */
export const fadenPlugin: Plugin = {
  id: 'faden',
  name: 'Faden',
  version: '1',
  description: 'Lore-Gegner, Erstarrung, Waffen der Erben und die Namen aus Faden (Wunsch- und Willensmagie).',
  content: { classes, weapons, items, terrain, abilities, skills, origins, backgrounds, counters },
  patches: { ...patches, backgrounds: backgroundPatches },
  remove: { origins: removedOrigins },
  terms: {
    weaponTypes: { white_magic: 'Wunschmagie', black_magic: 'Willensmagie' },
    mental: { wish: 'Wunsch' },
    heir: { one: 'Erbe', many: 'Erben' },
    families: { wishless: 'Wunschlose', willless: 'Willenlose', silent_hands: 'Stille Hände', written: 'Geschriebene', dream_eater: 'Traumfresser' },
  },
}
