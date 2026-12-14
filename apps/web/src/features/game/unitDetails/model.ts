/** Labels and helpers of the unit details: bonuses, ability sources, movement, tags, effects and auras. */
import { ABILITY_SOURCE_LABEL, type Content, characterAbilities, type CharClass, characterUnit, enemyUnit, statusLabel, terrainAt } from '@faden/content'
import { type UnitState, type GameState, combatUnit, STATUS_NAME, STATUS_TEXT, isPredictable, raisedCounters, counterName } from '@faden/game'
import { type CombatBonus, type MovementType, type CombatUnit, manhattan } from '@faden/rules'
import type { IconName } from '../../../components/Icon.tsx'
import { counterEffect, counterTooltip } from '../../../lib/explanations.ts'

const BONUS_NAME: Record<keyof CombatBonus, string> = {
  atk: 'Angriff',
  prot: 'Schutz/Abwehr',
  hit: 'Treffer',
  avoid: 'Ausweichen',
  crit: 'Krit',
  critAvoid: 'Krit-Ausweichen',
  as: 'AT',
}
export const SOURCE_NAME: Record<string, string> = {
  ...ABILITY_SOURCE_LABEL,
  personal_line: 'Persönliche Linie',
}
export const MOVEMENT: Record<MovementType, { name: string; symbol: IconName; text: string }> = {
  infantry: { name: 'Infanterie', symbol: 'infantry', text: 'Zu Fuß: normale Geländekosten.' },
  armored: { name: 'Gepanzert', symbol: 'armored', text: 'Schwere Rüstung: langsam in schwerem Gelände; anfällig für Waffen gegen Gepanzerte.' },
  cavalry: { name: 'Beritten', symbol: 'cavalry', text: 'Zu Pferd: schnell auf Ebenen, schwer im Wald; anfällig für Waffen gegen Beritten.' },
  flier: { name: 'Flieger', symbol: 'flier', text: 'Fliegt über Gelände hinweg; Bögen treffen Flieger besonders hart.' },
  beast: { name: 'Tier', symbol: 'beast', text: 'Tiergestalt: bewegt sich wie ein Tier durchs Gelände.' },
}
export const TAG_NAME: Record<string, string> = {
  armored: 'Gepanzert',
  written: 'Geschriebener',
  hollow: 'Leere',
  silence: 'Stille',
  broken: 'Gebrochen',
  song: 'Lied',
  cavalry: 'Beritten',
  flier: 'Flieger',
}
export const SIDES = ['Übersicht', 'Techniken und Magie', 'Klassen', 'Steckbrief', 'Wichtiges'] as const
export const vz = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)
const bonuses = (b: Partial<CombatBonus>) =>
  (Object.entries(b) as [keyof CombatBonus, number][])
    .filter(([, v]) => v)
    .map(([k, v]) => `${BONUS_NAME[k]} ${vz(v)}`)
    .join(', ')
/** Effect currently on the unit (for "buffs" and "debuffs"). */

export interface EffectDef {
  name: string
  text: string
  good: boolean
  duration?: string
  /** Levels with the current one marked (counters). */
  levels?: Array<{ text: string; active: boolean }>
  tooltip?: string
}
/** Ability IDs of a unit: character (personal, class, equipped) or enemy template. */

export function abilitiesOf(c: Content, e: UnitState): string[] {
  if (e.source.kind === 'character') return c.characters.has(e.source.id) ? characterAbilities(c, e.source.id, e.inventory) : []
  return c.enemies.get(e.source.template)?.abilities ?? []
}
/** Current class and level of the unit. */
export function classAndLevel(c: Content, e: UnitState): { classId: CharClass | undefined; level: number } {
  if (e.source.kind === 'character') {
    const f = c.characters.get(e.source.id)
    return { classId: c.classes.get(f?.path.at(-1) ?? ''), level: f?.level ?? 0 }
  }
  const q = e.source
  const g = c.enemies.get(q.template)
  const step = g ? ([...g.line].reverse().find((s) => s.fromLevel <= q.level) ?? g.line[0]!) : null
  return { classId: step ? c.classes.get(step.classId) : undefined, level: q.level }
}
/** Unit without game state (no terrain, auras, statuses) – comparison baseline for the bonuses. */
export function reason(c: Content, e: UnitState, weapon: string): CombatUnit {
  return e.source.kind === 'character'
    ? characterUnit(c, e.source.id, { weapon, ...(e.inventory ? { inventory: e.inventory } : {}) })
    : enemyUnit(c, e.source.template, e.source.level, { weapon })
}
/** Auras of other units on this unit, per source (cf. `aurenWirkung`). */
function auras(c: Content, gameState: GameState, e: UnitState): EffectDef[] {
  const tags = combatUnit(c, gameState, e.id).tags
  const out: EffectDef[] = []
  for (const q of Object.values(gameState.units)) {
    if (!q.active || q.downed) continue
    const d = manhattan(q, e)
    for (const fid of abilitiesOf(c, q)) {
      const fx = c.abilities.get(fid)
      for (const a of fx?.effects ?? []) {
        if (a.type !== 'aura' || d > a.radius) continue
        if (q.id === e.id && !a.self) continue
        const fits = a.target === 'allies' ? q.side === e.side : q.side !== e.side
        if (!fits || (a.targetTags && !a.targetTags.some((t) => tags.includes(t)))) continue
        const parts = [
          bonuses(a.bonus),
          a.mov ? `Mov ${vz(a.mov)}` : '',
          a.protection?.minus ? `Zustandschancen gegen sie −${a.protection.minus}` : '',
          a.protection?.immune?.length ? `geschützt vor: ${a.protection.immune.map((z) => statusLabel(c, z)).join(', ')}` : '',
        ].filter(Boolean)
        out.push({ name: `${fx!.name} (${q.id === e.id ? 'selbst' : q.name})`, text: parts.join(' · ') || fx!.description, good: a.target === 'allies' })
      }
    }
  }
  return out
}
export function effectList(c: Content, gameState: GameState, e: UnitState): EffectDef[] {
  const out: EffectDef[] = []
  for (const z of e.statuses ?? []) {
    out.push({
      name: STATUS_NAME[z.kind],
      text: STATUS_TEXT[z.kind],
      good: z.kind === 'empowered',
      duration: z.until ? `bis Ende Runde ${z.until.round}, ${z.until.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}` : 'bis aufgehoben',
      ...(z.source ? { name: `${STATUS_NAME[z.kind]} (durch ${z.source})` } : {}),
    })
  }
  for (const { def, value } of raisedCounters(c, e))
    out.push({
      name: `${def.name} ${value} von ${def.max}`,
      text: [`Wirkt jetzt: ${counterEffect(def, value) || '–'}.`, def.description].filter(Boolean).join(' '),
      good: false,
      levels: def.levels.map((s) => ({ text: `Stufe ${s.at}: ${s.text}`, active: s.at <= value })),
      tooltip: counterTooltip(def, value),
    })
  if (e.downed) out.push({ name: 'Am Boden', text: 'Kann nicht handeln, bis jemand hilft.', good: false })
  if (isPredictable(e))
    out.push({
      name: 'Vorhersehbar',
      text: 'Zweimal hintereinander dasselbe genutzt: „Das Drehbuch kennt dich“ wirkt gegen sie (Treffer +30, Krit +10).',
      good: false,
    })
  if (e.carries) out.push({ name: 'Trägt jemanden', text: `Spd und Dex halbiert (trägt ${gameState.units[e.carries]?.name ?? '…'}).`, good: false })
  for (const w of gameState.clouds?.filter((w) => w.tiles.includes(`${e.x},${e.y}`)) ?? [])
    out.push({
      name: `In: ${w.name}`,
      text:
        [w.hit ? `Treffer ${w.hit > 0 ? '+' : '−'}${Math.abs(w.hit)}` : '', `zu Beginn der Phase droht ${counterName(c, w.counter)}`]
          .filter(Boolean)
          .join('; ') + '.',
      good: false,
    })
  const map = gameState.map ? c.maps.get(gameState.map) : undefined
  const g = map ? terrainAt(c, map, e.x, e.y) : undefined
  if (g && (g.bonus.avoid || g.bonus.def || g.bonus.res))
    out.push({
      name: `Gelände: ${g.name}`,
      text: [g.bonus.avoid && `Ausweichen ${vz(g.bonus.avoid)}`, g.bonus.def && `Def ${vz(g.bonus.def)}`, g.bonus.res && `Res ${vz(g.bonus.res)}`]
        .filter(Boolean)
        .join(', '),
      good: g.bonus.avoid + g.bonus.def + g.bonus.res >= 0,
    })
  return [...out, ...auras(c, gameState, e)]
}
