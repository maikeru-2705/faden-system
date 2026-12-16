/**
 * Ready-made starting builds for the quick path in character creation. Each fills in class, talents, points,
 * growth and aptitudes; the player still names the figure and picks origin, background and personal ability.
 */
import type { Creation } from './rules.ts'

export interface Archetype {
  id: string
  name: string
  description: string
  build: Pick<Creation, 'baseClass' | 'talents' | 'points' | 'growthRates' | 'aptitudes'>
}

const stats = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number) => ({
  hp,
  str,
  mag,
  spd,
  dex,
  def,
  res,
  lck,
  cha,
})

export const ARCHETYPES: readonly Archetype[] = [
  {
    id: 'swordsman',
    name: 'Schwertkämpfer',
    description: 'Ausgewogen im Nahkampf: schnell, treffsicher, hält einiges aus.',
    build: {
      baseClass: 'rekrut',
      talents: ['sword', 'lance'],
      points: stats(2, 3, 0, 2, 2, 2, 0, 1, 0),
      growthRates: stats(55, 50, 10, 45, 45, 40, 25, 30, 50),
      aptitudes: { knowledge: 4, wisdom: 4, will: 4, wish: 4 },
    },
  },
  {
    id: 'guardian',
    name: 'Wächter',
    description: 'Hält die Linie: viel HP und Rüstung, schlägt dafür langsamer zu.',
    build: {
      baseClass: 'rekrut',
      talents: ['lance', 'axe'],
      points: stats(3, 2, 0, 0, 1, 4, 2, 0, 0),
      growthRates: stats(65, 45, 10, 30, 35, 55, 35, 25, 50),
      aptitudes: { knowledge: 3, wisdom: 4, will: 5, wish: 4 },
    },
  },
  {
    id: 'archer',
    name: 'Schütze',
    description: 'Trifft aus der zweiten Reihe, schnell und geschickt.',
    build: {
      baseClass: 'rekrut',
      talents: ['bow', 'sword'],
      points: stats(2, 1, 0, 3, 4, 0, 0, 2, 0),
      growthRates: stats(45, 35, 10, 50, 60, 30, 25, 45, 50),
      aptitudes: { knowledge: 4, wisdom: 5, will: 3, wish: 4 },
    },
  },
  {
    id: 'mage',
    name: 'Magier',
    description: 'Starke Zauber auf Abstand, empfindlich gegen Treffer.',
    build: {
      baseClass: 'novize',
      talents: ['black_magic', 'white_magic'],
      points: stats(1, 0, 4, 2, 2, 0, 2, 1, 0),
      growthRates: stats(40, 5, 65, 45, 45, 25, 45, 40, 40),
      aptitudes: { knowledge: 6, wisdom: 3, will: 4, wish: 3 },
    },
  },
  {
    id: 'healer',
    name: 'Heiler',
    description: 'Unterstützt die Gruppe mit Licht und Stab, redegewandt.',
    build: {
      baseClass: 'novize',
      talents: ['white_magic', 'staff'],
      points: stats(2, 0, 3, 0, 0, 0, 3, 2, 2),
      growthRates: stats(45, 5, 55, 35, 35, 30, 55, 45, 45),
      aptitudes: { knowledge: 4, wisdom: 4, will: 3, wish: 5 },
    },
  },
]
