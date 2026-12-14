/** Rules text generated from effects and conditions, offered as the description of an ability. */
import { RULES, PROC_EFFECTS, type Effect, WEAPON_TYPE_LABEL, MENTAL_LABEL, TARGET_TAG_LABEL, statusLabel } from '@faden/content'
import { content } from '../../../lib/content.ts'
import type { MentalKey } from '@faden/rules'
import { STAT_LABEL } from '../../characters/sheetData.ts'

export const RULE_NAME: Record<(typeof RULES)[number], string> = {
  guaranteed_follow_up: 'Nachsetzen garantiert',
  follow_up_threshold: 'Nachsetzen ab n AT Vorsprung',
  no_enemy_counter: 'Gegner kann nicht kontern',
  against_resistance: 'trifft gegen den niedrigeren von Schutz und Abwehr',
  sturdy: 'überlebt bei vollen HP mit 1 HP',
  effectiveness_protection: 'Schutz vor Effektivität',
  incorporeal: 'physischer Schaden halbiert',
  immovable: 'nicht zurückzustoßen oder festzusetzen',
  crit_damage_plus: 'Krit: Schaden + n',
  ignore_terrain: 'ignoriert Geländeboni des Gegners',
  damage_taken_percent: 'erlittener Schaden in %',
}
export const EFFECT_NAME: Record<(typeof PROC_EFFECTS)[number], string> = {
  second_strike: 'zusätzlicher Schlag mit halbem Schaden',
  halve_damage: 'erlittenen Schaden halbieren',
  halve_defense: 'halbiert Schutz/Abwehr des Ziels',
  damage_plus_50: 'Schaden ×1,5',
  guaranteed_crit: 'Krit garantiert',
  heal_from_damage: 'heilt sich um den Schaden',
  damage_plus_30: 'Schaden ×1,3',
  survive: 'überlebt einen tödlichen Treffer mit 1 HP',
}
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`
/** Combat bonuses, stats and Mov as one list, e.g. "Treffer +10, Def −2". */
function valuesText(bonus: Partial<Record<string, number>> = {}, stats: Partial<Record<string, number>> = {}, mov?: number): string {
  return [
    ...BONUS.filter(([k]) => bonus[k]).map(([k, n]) => `${n} ${signed(bonus[k]!)}`),
    ...Object.entries(stats)
      .filter(([, v]) => v)
      .map(([k, v]) => `${STAT_LABEL[k as keyof typeof STAT_LABEL] ?? k} ${signed(v!)}`),
    ...(mov ? [`Mov ${signed(mov)}`] : []),
  ].join(', ')
}
/** Condition as text, e.g. “When attacking with a sword”. */
export function conditionText(b: Extract<Effect, { type: 'combat' }>['condition']): string {
  if (!b) return ''
  const t: string[] = []
  if (b.initiated === true) t.push('beim Angreifen')
  if (b.initiated === false) t.push('beim Verteidigen')
  if (b.weaponType?.length) t.push(`mit ${b.weaponType.map((a) => WEAPON_TYPE_LABEL[a]).join('/')}`)
  if (b.enemyWeaponType?.length) t.push(`gegen ${b.enemyWeaponType.map((a) => WEAPON_TYPE_LABEL[a]).join('/')}`)
  if (b.hpBelowPercent) t.push(`unter ${b.hpBelowPercent} % HP`)
  if (b.hpFull) t.push('bei vollen HP')
  if (b.hpFromPercent) t.push(`ab ${b.hpFromPercent} % HP`)
  if (b.distanceMin) t.push(`auf ${b.distanceMin} oder mehr Felder`)
  if (b.movedMin) t.push(`nach mindestens ${b.movedMin} Feldern Bewegung`)
  if (b.withArt === true) t.push('mit Kampftechnik')
  if (b.withArt === false) t.push('ohne Kampftechnik')
  if (b.targetTags?.length) t.push(`gegen ${b.targetTags.map((x) => TARGET_TAG_LABEL[x] ?? x).join('/')}`)
  if (b.targetPredictable) t.push('wenn das Ziel zweimal nacheinander dieselbe Waffe oder Technik nutzt')
  if (b.selfPredictable) t.push('wenn die Figur zweimal nacheinander dieselbe Waffe oder Technik nutzt')
  if (!t.length) return ''
  const s = t.join(', ')
  return s[0]!.toUpperCase() + s.slice(1) + ': '
}
/** Rules text for an effect (suggestion for the description). */

export function effectText(e: Effect): string {
  switch (e.type) {
    case 'combat':
      return (
        conditionText(e.condition) +
        BONUS.filter(([k]) => e.bonus[k])
          .map(([k, n]) => `${n} ${signed(e.bonus[k]!)}`)
          .join(', ')
      )
    case 'stats':
      return Object.entries(e.stats)
        .map(([k, v]) => `${STAT_LABEL[k as keyof typeof STAT_LABEL] ?? k} ${signed(v)}`)
        .join(', ')
    case 'mental':
      return Object.entries(e.stats)
        .map(([k, v]) => `${MENTAL_LABEL[k as MentalKey] ?? k} ${signed(v)}`)
        .join(', ')
    case 'rule':
      return (
        conditionText(e.condition) +
        (e.rule === 'follow_up_threshold'
          ? `Nachsetzen schon ab ${e.value ?? 4} AT Vorsprung`
          : e.rule === 'damage_taken_percent'
            ? `Erlittener Schaden ${e.value ?? 100} %`
            : e.rule === 'effectiveness_protection'
              ? `Hebt Effektivität gegen ${(e.tags ?? []).join(', ')} auf`
              : RULE_NAME[e.rule])
      )
    case 'trigger':
      return (
        conditionText(e.condition) +
        `Chance ${'fixed' in e.chance ? `${e.chance.fixed}` : `${e.chance.value[0]!.toUpperCase() + e.chance.value.slice(1)}×${e.chance.factor}`} %: ${EFFECT_NAME[e.effect]}`
      )
    case 'range':
      return `${e.weaponType.map((a) => WEAPON_TYPE_LABEL[a]).join('/')}-Reichweite ${signed(e.plus)}`
    case 'movement':
      return [e.mov && `Mov ${signed(e.mov)}`, e.remainingMove && `Nach dem Angriff: ${e.remainingMove} Felder Restbewegung`].filter(Boolean).join(', ')
    case 'healing':
      return `Heilung ${signed(e.plus)}${e.selfPercent ? `, heilt sich um ${e.selfPercent} % mit` : ''}`
    case 'status_protection':
      return [e.minus && `Zustandschancen gegen sie −${e.minus}`, e.immune?.length && `immun gegen ${e.immune.map((z) => statusLabel(content, z)).join(', ')}`]
        .filter(Boolean)
        .join(', ')
    case 'aura': {
      const who = e.target === 'allies' ? 'Verbündete' : 'Gegner'
      const where = e.radius === 1 ? `Benachbarte ${who}` : `${who} bis ${e.radius} Felder entfernt`
      return `${where}${e.self ? ' und die Figur selbst' : ''}: ${valuesText(e.bonus, e.stats, e.mov)}`
    }
    case 'per_nearby': {
      const who = e.who === 'allies' ? 'Verbündetem' : 'Gegner'
      const where = e.radius === 1 ? `Je benachbartem ${who}` : `Je ${who} bis ${e.radius} Felder entfernt`
      return `${where}: ${valuesText(e.bonus, e.stats)}${e.max ? ` (höchstens ${e.max}×)` : ''}`
    }
    case 'action':
      return 'Aktion (die SL handhabt die Wirkung)'
    default:
      return JSON.stringify(e)
  }
}
export const BONUS: Array<[keyof Extract<Effect, { type: 'combat' }>['bonus'], string]> = [
  ['atk', 'Angriff'],
  ['hit', 'Treffer'],
  ['avoid', 'Ausweichen'],
  ['crit', 'Krit'],
  ['critAvoid', 'Krit-Ausweichen'],
  ['prot', 'Schutz/Abwehr'],
  ['as', 'AT'],
]
