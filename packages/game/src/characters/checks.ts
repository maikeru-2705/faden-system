/**
 * Requested checks (E-103): chance from the character's values, the same for display and roll.
 */
import { probeChance } from '@faden/rules'
import { MENTAL_LABEL, SKILL_BONUS, characterUnit, characterMental, type Content } from '@faden/content'
import { skillsOf } from './rules.ts'
import { CHECK_MAX_HELPERS, type CheckRequest, type GameState } from '../state.ts'

/** Names of the values a check can use; mental values by the label table (the browser puts the campaign's names in). */
export const STAT_LABELS: Record<string, string> = {
  get knowledge() {
    return MENTAL_LABEL.knowledge
  },
  get wisdom() {
    return MENTAL_LABEL.wisdom
  },
  get will() {
    return MENTAL_LABEL.will
  },
  get wish() {
    return MENTAL_LABEL.wish
  },
  str: 'Str',
  spd: 'Spd',
  dex: 'Dex',
  cha: 'Cha',
}

/** A character's value for a check: a mental value or a stat (0 when the name is unknown). */
export function checkValue(c: Content, characterId: string, key: string): number {
  const m = characterMental(c, characterId) as unknown as Record<string, number>
  const st = characterUnit(c, characterId).stats as unknown as Record<string, number>
  return m[key] ?? st[key] ?? 0
}

export function requestedCheck(c: Content, gameState: GameState, a: CheckRequest) {
  const f = c.characters.get(a.character)!
  const num = checkValue(c, a.character, a.value)
  const helpers = Math.min(a.helpers?.length ?? 0, CHECK_MAX_HELPERS)
  const pc = gameState.characters[a.character]
  const practiced = !!a.skill && !!pc && skillsOf(c, pc.creation).includes(a.skill)
  const chance = probeChance({ value: num, difficulty: a.difficulty, skill: practiced ? SKILL_BONUS : 0, helpers, bonus: a.bonus ?? 0 })
  const skill = a.skill ? c.skills.get(a.skill)?.name : undefined
  const note = [skill ? `${skill}${practiced ? ' (geübt)' : ''}` : '', a.note ?? ''].filter(Boolean).join(' · ')
  return { who: f.name.split(' ')[0]!, statName: STAT_LABELS[a.value] ?? a.value, number: num, chance, practiced, note, helpers }
}
