/**
 * Angeforderte Proben (E-103): Chance aus den Werten der Figur, gleich für Anzeige und Wurf.
 */
import { probeChance } from '@faden/rules'
import { SKILL_BONUS, SKILLS, characterUnit, characterMental, type Content } from '@faden/content'
import { skillsOf } from './figuren.ts'
import type { CheckRequest, GameState } from './state.ts'

export const STAT_LABELS: Record<string, string> = {
  wissen: 'Wissen',
  weisheit: 'Weisheit',
  wille: 'Wille',
  wunsch: 'Wunsch',
  str: 'Str',
  spd: 'Spd',
  dex: 'Dex',
  cha: 'Cha',
}

export function requestedCheck(c: Content, gameState: GameState, a: CheckRequest) {
  const f = c.figuren.get(a.figur)!
  const m = characterMental(c, a.figur) as unknown as Record<string, number>
  const st = characterUnit(c, a.figur).stats as unknown as Record<string, number>
  const num = m[a.wert] ?? st[a.wert] ?? 0
  const pc = gameState.figuren[a.figur]
  const practiced = !!a.fertigkeit && !!pc && skillsOf(pc.erschaffung).includes(a.fertigkeit)
  const chance = probeChance({ value: num, difficulty: a.schwierigkeit, skill: practiced ? SKILL_BONUS : 0, helpers: 0, bonus: a.bonus ?? 0 })
  const skill = a.fertigkeit ? SKILLS.find((x) => x.id === a.fertigkeit)?.name : undefined
  const note = [skill ? `${skill}${practiced ? ' (geübt)' : ''}` : '', a.notiz ?? ''].filter(Boolean).join(' · ')
  return { wer: f.name.split(' ')[0]!, wertName: STAT_LABELS[a.wert] ?? a.wert, zahl: num, chance, geuebt: practiced, notiz: note }
}
