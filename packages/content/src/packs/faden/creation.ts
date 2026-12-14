/** Faden's character creation: origins from Elyndra and Durnmark (at least one character per side), their lore skills. */
import type { z } from 'zod'
import type { BackgroundSchema, OriginSchema, SkillSchema } from '../../schemas.ts'

export const skills: Array<z.input<typeof SkillSchema>> = [
  { id: 'lore_wunsch', name: 'Lore (Wunsch)', hint: 'Elyndra, Herzlicht, Träume, Wunschmagie' },
  { id: 'lore_wille', name: 'Lore (Wille)', hint: 'Durnmark, Ewige Flamme, Eide, Willensmagie' },
]

export const origins: Array<z.input<typeof OriginSchema>> = [
  { id: 'wunsch', name: 'Wunschgeboren (Elyndra)', aptitude: 'wish', skill: 'lore_wunsch' },
  { id: 'wille', name: 'Willensgeboren (Durnmark)', aptitude: 'will', skill: 'lore_wille' },
]

export const backgrounds: Array<z.input<typeof BackgroundSchema>> = [
  { id: 'flammenhueter', name: 'Flammenhüter', skills: ['ueberzeugen', 'wahrnehmung'], description: 'Hat am Feuer gedient und Menschen Trost gegeben.' },
]

/** Faden's origins replace the core's. */
export const removedOrigins = ['stadt', 'wildnis', 'grenzland', 'fahrend']

export const backgroundPatches = [{ id: 'strassenkind', description: 'In den Gassen Saumbrücks groß geworden.' }]
