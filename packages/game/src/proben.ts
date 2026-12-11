/**
 * Angeforderte Proben (E-103): Chance aus den Werten der Figur, gleich für Anzeige und Wurf.
 */
import { probeChance } from '@faden/rules'
import { SKILL_BONUS, SKILLS, characterUnit, characterMental, type Content } from '@faden/content'
import { skillsOf } from './figuren.ts'
import type { CheckRequest, GameState } from './state.ts'

export const STAT_LABELS: Record<string, string> = {
  knowledge: 'Wissen',
  wisdom: 'Weisheit',
  will: 'Wille',
  wish: 'Wunsch',
  str: 'Str',
  spd: 'Spd',
  dex: 'Dex',
  cha: 'Cha',
}

export function requestedCheck(c: Content, gameState: GameState, a: CheckRequest) {
  const f = c.characters.get(a.character)!
  const m = characterMental(c, a.character) as unknown as Record<string, number>
  const st = characterUnit(c, a.character).stats as unknown as Record<string, number>
  const num = m[a.value] ?? st[a.value] ?? 0
  const pc = gameState.characters[a.character]
  const practiced = !!a.skill && !!pc && skillsOf(pc.creation).includes(a.skill)
  const chance = probeChance({ value: num, difficulty: a.difficulty, skill: practiced ? SKILL_BONUS : 0, helpers: 0, bonus: a.bonus ?? 0 })
  const skill = a.skill ? SKILLS.find((x) => x.id === a.skill)?.name : undefined
  const note = [skill ? `${skill}${practiced ? ' (geübt)' : ''}` : '', a.note ?? ''].filter(Boolean).join(' · ')
  return { who: f.name.split(' ')[0]!, statName: STAT_LABELS[a.value] ?? a.value, number: num, chance, practiced: practiced, note: note }
}
