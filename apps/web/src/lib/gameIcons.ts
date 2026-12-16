/** Which picture belongs to which game thing: weapon kinds, movement, statuses, terrain, items, enemy families, classes. */
import type { CharClass } from '@faden/content'
import type { MentalKey, MovementType, WeaponType } from '@faden/rules'
import type { StatusKind } from '@faden/game'
import type { GameIconName } from './gameIconNames.ts'
import { content } from './content.ts'

export const WEAPON_TYPE_ICON: Record<WeaponType, GameIconName> = {
  sword: 'broadsword',
  lance: 'spears',
  axe: 'battle-axe',
  bow: 'bow-arrow',
  fist: 'punch',
  white_magic: 'sparkles',
  black_magic: 'fire-spell-cast',
  staff: 'wizard-staff',
}

export const MOVEMENT_ICON: Record<MovementType, GameIconName> = {
  infantry: 'footsteps',
  armored: 'visored-helm',
  cavalry: 'cavalry',
  flier: 'wing-cloak',
  beast: 'paw-print',
}

export const MENTAL_ICON: Record<MentalKey, GameIconName> = {
  knowledge: 'brain',
  wisdom: 'owl',
  will: 'biceps',
  wish: 'falling-star',
}

export const STATUS_ICON: Record<StatusKind, GameIconName> = {
  rooted: 'cobweb',
  incapacitated: 'knockout',
  burdened: 'weight-lifting-up',
  marked: 'target-arrows',
  empowered: 'rolling-energy',
}

/** Terrain ids as the map stores them. */
export const TERRAIN_ICON: Record<string, GameIconName> = {
  ebene: 'grass',
  beet: 'flowers',
  truemmer: 'broken-wall',
  sand: 'sand-castle',
  wald: 'pine-tree',
  saeule: 'stone-block',
  festung: 'castle',
  treppe: 'stairs',
  haengesteg: 'rope-bridge',
  abgrund: 'cliff-crossing',
  mauer: 'stone-wall',
  stillstaub: 'silence',
  riss_rand: 'cracked-glass',
  flachwasser: 'water-drop',
  unbekannt: 'fog',
}

export const ITEM_ICON: Record<string, GameIconName> = {
  heiltrank: 'health-potion',
  starker_heiltrank: 'magic-potion',
  elixier: 'round-potion',
  dietrich: 'lockpicks',
  tuerschluessel: 'key',
  truhenschluessel: 'padlock',
  glutwasser: 'fizzing-flask',
  laterne: 'lantern',
}

/** Enemy family ids (the core's and the Faden pack's). */
export const FAMILY_ICON: Record<string, GameIconName> = {
  human: 'pikeman',
  beast: 'wolf-head',
  undead: 'skull-crossed-bones',
  unique: 'crown',
  wishless: 'shattered-heart',
  willless: 'sleepy',
  silent_hands: 'hand-of-god',
  written: 'quill-ink',
  dream_eater: 'moon-bats',
}

const WEAPON_ICON: Record<string, GameIconName> = {
  dolchpaar: 'daggers',
  stiller_dolch: 'daggers',
  hammer: 'warhammer',
  wurfspeer: 'thrown-spear',
}

export const weaponIcon = (id: string, type: WeaponType): GameIconName => WEAPON_ICON[id] ?? WEAPON_TYPE_ICON[type]
export const itemIcon = (id: string): GameIconName => ITEM_ICON[id] ?? 'chest'
/** An inventory entry is a weapon or an item; the content knows which. */
export const inventoryIcon = (id: string): GameIconName => {
  const w = content.weapons.get(id)
  return w ? weaponIcon(id, w.kind) : itemIcon(id)
}
export const terrainIcon = (id: string): GameIconName => TERRAIN_ICON[id] ?? 'fog'
export const familyIcon = (id: string): GameIconName => FAMILY_ICON[id] ?? 'skull-crossed-bones'

/** A class shows how it moves when that is special (mounted, flying, armoured, beast), otherwise its main weapon. */
export function classIcon(c: Pick<CharClass, 'id' | 'movementType' | 'weapons'>): GameIconName {
  if (c.id.startsWith('lore_')) return 'ghost'
  switch (c.movementType) {
    case 'cavalry':
      return 'horse-head'
    case 'flier':
      return 'griffin-symbol'
    case 'armored':
      return 'winged-shield'
    case 'beast':
      return 'paw-print'
  }
  return WEAPON_TYPE_ICON[c.weapons.main[0]!]
}
