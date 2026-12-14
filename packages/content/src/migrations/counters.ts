/**
 * Stored data from before counters (2026-12): Faden's torpor was built into the engine. Effects and items named it
 * directly; now they name a counter, and the Faden plugin defines the counter "torpor".
 */
const LEGACY_COUNTER = 'torpor'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Faden's actions that were built into the engine, as generic actions with their parameters. */
const LEGACY_ACTIONS: Record<string, Record<string, unknown>> = {
  wort_der_ruhe: { action: 'inflict', range: [1, 6], status: { status: LEGACY_COUNTER, base: 70 } },
  troestende_hand: { action: 'heal', heal: 15, range: [1, 3], onlyFamilies: ['written'], exceptTemplates: ['gewissheitswaechter'] },
}
/** Crystal clouds stored before they named their counter and hit change. */
export const LEGACY_CLOUD = { counter: LEGACY_COUNTER, hit: -10, name: 'Kristallwolke' } as const

/**
 * Effects as stored before: song and phase `torporMinus: n` → `counterMinus`; Faden's built-in actions → generic
 * ones; clouds without a counter → Faden's torpor with hit −10.
 */
export function upgradeEffect(fx: unknown): unknown {
  if (!isObject(fx)) return fx
  if (fx.type === 'action' && typeof fx.action === 'string' && LEGACY_ACTIONS[fx.action]) return { ...fx, ...LEGACY_ACTIONS[fx.action] }
  if (fx.type === 'gambit' && isObject(fx.cloud) && fx.cloud.counter === undefined)
    return { ...fx, cloud: { ...fx.cloud, counter: LEGACY_CLOUD.counter, hit: LEGACY_CLOUD.hit } }
  if (typeof fx.torporMinus !== 'number') return fx
  const { torporMinus, ...rest } = fx
  return (torporMinus as number) > 0 ? { ...rest, counterMinus: { counter: LEGACY_COUNTER, amount: torporMinus } } : rest
}

/** Item effects: `torpor: n` → `counterMinus`. */
export function upgradeItemEffect(effect: unknown): unknown {
  if (!isObject(effect) || typeof effect.torpor !== 'number') return effect
  const { torpor, ...rest } = effect
  return { ...rest, counterMinus: { counter: LEGACY_COUNTER, amount: torpor } }
}

/** An ability or item as stored: its effects upgraded. */
export function upgradeAbility(a: unknown): unknown {
  return isObject(a) && Array.isArray(a.effects) ? { ...a, effects: a.effects.map(upgradeEffect) } : a
}
export function upgradeItem(g: unknown): unknown {
  return isObject(g) && isObject(g.effect) ? { ...g, effect: upgradeItemEffect(g.effect) } : g
}

/**
 * Events and states as stored before counters: every `torpor`/`torporAfter` number becomes `counters`
 * (chapters lose it, counters end with the fight). The reducer reads the old fields too; this is for upcast logs.
 */
export function torporToCounters(value: unknown, field: string | null = null): unknown {
  if (Array.isArray(value)) return value.map((v) => torporToCounters(v, field))
  if (!isObject(value)) return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) {
    if ((k === 'torpor' || k === 'torporAfter') && typeof v === 'number') {
      if (field !== 'chapter') out.counters = v > 0 ? { [LEGACY_COUNTER]: v } : {}
      continue
    }
    out[k] = torporToCounters(v, k)
  }
  return out
}

/** Markers of Faden's enemy templates from before templates could name their own (kept so maps look the same). */
export const LEGACY_ABBREVIATIONS: Readonly<Record<string, string>> = {
  geschriebener_soldat: 'GS',
  geschriebener_brecher: 'GB',
  vollstrecker: 'GV',
  gewissheitswaechter: 'GW',
  herold_der_stille: 'HS',
}

/** Old encounter-end events do not list who is out: a unit at torpor 4 (or a state from before counters) was. */
export function legacyOut(e: { counters?: Record<string, number>; torpor?: number }): boolean {
  return (e.counters?.[LEGACY_COUNTER] ?? e.torpor ?? 0) >= 4
}

/** Counter values of a unit from a stored event or state: the old `torpor` field becomes the counter "torpor". */
export function legacyCounters(old: unknown): Record<string, number> | undefined {
  return typeof old === 'number' ? { [LEGACY_COUNTER]: old } : undefined
}
