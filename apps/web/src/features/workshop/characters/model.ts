/** Data of the characters editor: kinds, sections, labels and the empty templates for new characters and enemies. */
import { type Category, type Character, CREATION, type Enemy } from '@faden/content'
import { RANKS, STAT_KEYS } from '@faden/rules'
import { content } from '../../../lib/content.ts'

export type Kind = 'characters' | 'enemies'
export type Notice = { text: string; problems?: string[]; good?: boolean } | null
export const MENTAL = ['knowledge', 'wisdom', 'will', 'wish'] as const
export const LEVEL_NAME: Record<string, string> = {
  base: 'Grund',
  beginner: 'Anfänger',
  specialist: 'Spezialist',
  advanced: 'Fortgeschritten',
  master: 'Meister',
  lore: 'Lore',
}
export const HEIR_SECTIONS = [
  { id: 'base', name: 'Grunddaten' },
  { id: 'class', name: 'Klasse & Werte' },
  { id: 'weapons', name: 'Waffen' },
  { id: 'abilities', name: 'Fähigkeiten' },
  { id: 'profile', name: 'Steckbrief' },
  { id: 'game', name: 'Im Spiel' },
] as const
export const ENEMY_SECTIONS = [
  { id: 'base', name: 'Grunddaten' },
  { id: 'stats', name: 'Werte' },
  { id: 'line', name: 'Klassen & Waffen' },
  { id: 'abilities', name: 'Fähigkeiten' },
  { id: 'dialogues', name: 'Gespräche' },
] as const
export type Section = (typeof HEIR_SECTIONS)[number]['id'] | (typeof ENEMY_SECTIONS)[number]['id']
/** Which section a validation problem concerns (for the marker on the tab). */
export function sectionOfProblem(kind: Kind, p: string): Section {
  const t = p.toLowerCase()
  if (kind === 'enemies')
    return /gespräch/.test(t)
      ? 'dialogues'
      : /linie|klasse|waffe/.test(t)
        ? 'line'
        : /fähigkeit|faehigkeit/.test(t)
          ? 'abilities'
          : /basis|wachstum/.test(t)
            ? 'stats'
            : 'base'
  if (/technik|fähigkeit|faehigkeit|ausgerüstet|ausgeruestet|persoenlich/.test(t)) return 'abilities'
  if (/waffe|gegenstand|inventar|kann .* nicht führen|braucht rang/.test(t)) return 'weapons'
  if (/pfad|klasse|stufe|basis|wachstum|anlage|erschaffung|rang/.test(t)) return 'class'
  if (/steckbrief/.test(t)) return 'profile'
  return 'base'
}
/** Categories in the GM's order. */

export const categoriesSorted = (): Category[] => [...content.categories.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
/** First base class with a weapon of its main type (for empty templates). */
function startClass() {
  const classId = [...content.classes.values()].find((k) => k.playable && k.level === 'base') ?? [...content.classes.values()][0]!
  const kind = classId.weapons.main[0]!
  const weapon = [...content.weapons.values()]
    .filter((w) => w.kind === kind && !w.natural && !w.spell)
    .sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))[0]
  return { classId, kind, weapon }
}
/** Empty character that already satisfies the creation rules (12 points, 350 % growth, aptitudes 16). */
export function emptyCharacter(k: Category): Character {
  const E = CREATION
  const { classId, kind, weapon } = startClass()
  const base = Object.fromEntries(
    STAT_KEYS.map((s) => [s, s === 'hp' ? E.baseline.hp : E.baseline.other + (['str', 'mag', 'spd', 'dex', 'def', 'res'].includes(s) ? 2 : 0)]),
  ) as Character['base']
  const growthRates = Object.fromEntries(STAT_KEYS.map((s) => [s, s === 'hp' ? 70 : 35])) as Character['growthRates']
  const aptitudes = Object.fromEntries(MENTAL.map((m) => [m, E.aptitudeSum / MENTAL.length])) as Character['aptitudes']
  const personal = [...content.abilities.values()].find((x) => x.source === 'personal' && !x.level)
  return {
    id: '',
    name: '',
    category: k.id,
    title: '',
    description: '',
    path: [classId.id],
    level: 1,
    base,
    growthRates,
    aptitudes,
    personal: personal?.id ?? '',
    extraAbilities: [],
    ranks: { [kind]: weapon?.rank ?? 'E' },
    inventory: weapon ? [weapon.id] : [],
    combatArts: [],
  }
}
/** Empty enemy template: stats like a freshly created character, one tier of the line. */
export function emptyEnemy(k: Category): Enemy {
  const f = emptyCharacter(k)
  const { classId, weapon } = startClass()
  return {
    id: '',
    name: '',
    category: k.id,
    family: 'human',
    role: 'standard',
    base: f.base,
    growthRates: f.growthRates,
    line: [{ fromLevel: 1, classId: classId.id, weapon: weapon?.id ?? '' }],
    tags: [],
    actionsPerPhase: 1,
    abilities: [],
    dialogues: [],
    description: '',
  }
}
export const SOURCE_NAME: Record<string, string> = {
  class: 'Klasse',
  mastery: 'Meisterung',
  weapon_rank: 'Waffenrang',
  personal: 'Persönlich',
  lore: 'Lore',
  enemy: 'Gegner',
}
