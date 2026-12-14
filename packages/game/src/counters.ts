/**
 * Counters on units (from the campaign's plugins, e.g. Faden's "Erstarrung"): their value per unit and what the
 * reached levels do. The engine knows no counter by name; everything comes from `Content.counters`.
 */
import type { Content, Counter } from '@faden/content'
import type { UnitState } from './state.ts'

export const counterOf = (e: Pick<UnitState, 'counters'>, id: string): number => e.counters?.[id] ?? 0

/** What the counters of a unit do together (levels reached: hit changes add up, flags hold if any level sets them). */
export interface CounterEffects {
  hit: number
  tags: string[]
  moveHalved: boolean
  noMove: boolean
  noCounter: boolean
  /** Cannot act and cannot stand up; counts as defeated. */
  out: boolean
}

const NONE: CounterEffects = { hit: 0, tags: [], moveHalved: false, noMove: false, noCounter: false, out: false }

export function counterEffects(c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>): CounterEffects {
  if (!e.counters) return NONE
  let out: CounterEffects | null = null
  for (const [id, value] of Object.entries(e.counters)) {
    if (value <= 0) continue
    const def = c.counters.get(id)
    if (!def) continue
    out ??= { ...NONE, tags: [] }
    for (const l of def.levels) {
      if (l.at > value) continue
      out.hit += l.hit ?? 0
      if (l.tag && !out.tags.includes(l.tag)) out.tags.push(l.tag)
      out.moveHalved ||= !!l.moveHalved
      out.noMove ||= !!l.noMove
      out.noCounter ||= !!l.noCounter
      out.out ||= !!l.out
    }
  }
  return out ?? NONE
}

/** Is the unit out because of a counter (e.g. torpor 4)? */
export const outByCounter = (c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>): boolean => counterEffects(c, e).out

/** Why a unit that is out by a counter cannot be healed back up (e.g. "Lio ist ganz erstarrt …"). */
export function outText(c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters' | 'name'>): string {
  const which = Object.entries(e.counters ?? {})
    .map(([id, v]) => ({ def: c.counters.get(id), v }))
    .find(({ def, v }) => def?.levels.some((l) => l.out && l.at <= v))
  return `${e.name}: ${which?.def?.name ?? 'Zähler'} ${which?.v ?? ''} – erst senken, dann heilen.`
}

/** Counter map with one counter set to `value` (clamped to 0 … max; 0 removes it). */
export function withCounter(c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>, id: string, value: number): Record<string, number> {
  const max = c.counters.get(id)?.max ?? value
  const v = Math.max(0, Math.min(max, value))
  const { [id]: _old, ...rest } = e.counters ?? {}
  return v > 0 ? { ...rest, [id]: v } : rest
}

/** Counter map after a counter rises (or falls, with a negative amount). */
export const changeCounter = (c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>, id: string, by: number): Record<string, number> =>
  withCounter(c, e, id, counterOf(e, id) + by)

/** Has the counter reached its maximum? (then it cannot rise further) */
export const counterFull = (c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>, id: string): boolean =>
  counterOf(e, id) >= (c.counters.get(id)?.max ?? Infinity)

/** The unit's raised counters, in the campaign's order. */
export const raisedCounters = (c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>): Array<{ def: Counter; value: number }> =>
  [...c.counters.values()].filter((def) => counterOf(e, def.id) > 0).map((def) => ({ def, value: counterOf(e, def.id) }))

/** Short text for lists and the log: "Erstarrung 2" (several separated by commas; empty without any). */
export const countersText = (c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>): string =>
  raisedCounters(c, e)
    .map(({ def, value }) => `${def.name} ${value}`)
    .join(', ')

/** Can a neighbour shake this unit awake ("Wachrütteln": a raised counter that allows it)? */
export const canBeRoused = (c: Pick<Content, 'counters'>, e: Pick<UnitState, 'counters'>): boolean => raisedCounters(c, e).some(({ def }) => def.rouse > 0)

/** Is this status name a counter of the campaign? */
export const isCounter = (c: Pick<Content, 'counters'>, status: string): boolean => c.counters.has(status)

export const counterName = (c: Pick<Content, 'counters'>, id: string): string => c.counters.get(id)?.name ?? id

/** Same counter values? (missing = 0) */
export function sameCounters(a: UnitState['counters'], b: UnitState['counters']): boolean {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])
  for (const k of keys) if ((a?.[k] ?? 0) !== (b?.[k] ?? 0)) return false
  return true
}

export type { Counter }
