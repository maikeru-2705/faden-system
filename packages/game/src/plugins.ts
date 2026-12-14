/**
 * Rule scripts of plugins (step 4 of the platform): the engine asks them at fixed moments (hooks) and for their
 * actions, and turns what they return into one `plugin/effects` event with concrete changes.
 *
 * The engine never runs plugin code itself: `RuleHooks` is implemented by the server (sandboxed QuickJS) and by
 * tests (plain functions). Replay only applies the stored events, so it never needs the scripts.
 */
import type { Rng } from '@faden/shared'
import { downed, type DownedState } from '@faden/rules'
import { movementGrid, type Content } from '@faden/content'
import type { GameEvent } from './events.ts'
import type { GameState, UnitState } from './state.ts'
import { withCounter } from './counters.ts'
import { STATUS_NAME, nextPhaseEnd, withStatus, type StatusKind } from './statuses.ts'
import { apply } from './reducer/index.ts'

export const HOOKS = ['encounterStart', 'phaseStart', 'afterAttack', 'afterAction', 'unitDowned'] as const
export type HookName = (typeof HOOKS)[number]

/** A unit as a script sees it (read-only copy). */
export interface UnitSnapshot {
  id: string
  name: string
  side: 'player' | 'enemy'
  x: number
  y: number
  hp: number
  maxHp: number
  active: boolean
  downed: boolean
  hasActed: boolean
  counters: Record<string, number>
  statuses: string[]
  /** Enemy template or character ID. */
  source: string
}

/** What a script gets: the moment, who it is about, and the whole field (read-only). */
export interface RuleContext {
  hook: HookName | 'action'
  round: number
  phase: 'player' | 'enemy'
  /** The unit the moment is about (acting, attacking, downed …). */
  unit?: string
  /** The other unit (defender, chosen target). */
  target?: string
  /** The chosen tile of an action aimed at a tile. */
  tile?: { x: number; y: number }
  units: UnitSnapshot[]
}

/** One plugin's answer: what its handlers returned (still unchecked), or why it failed. */
export interface HookOutcome {
  plugin: string
  effects: unknown[]
  error?: string
}

/** Implemented by the server (sandbox) or by tests. */
export interface RuleHooks {
  /** Runs every handler of every switched-on plugin for this moment. */
  hook(name: HookName, ctx: RuleContext, rng: Rng): HookOutcome[]
  /** Runs one action of one plugin. */
  action(plugin: string, action: string, ctx: RuleContext, rng: Rng): { effects: unknown[] } | { error: string }
}

/** An action a plugin offers, as the browser shows it in the command menu. */
export interface PluginActionInfo {
  plugin: string
  id: string
  name: string
  description: string
  /** Whom it is aimed at. */
  targets: 'self' | 'ally' | 'enemy' | 'unit'
  /** Distance to the target (min, max). */
  range: [number, number]
  /** Who may use it; missing: every unit. */
  side?: 'player' | 'enemy'
}

/** Units an action can aim at from where `e` stands (none for 'self'). */
export function pluginActionTargets(gameState: GameState, e: UnitState, a: PluginActionInfo): UnitState[] {
  if (a.targets === 'self') return []
  return Object.values(gameState.units).filter((u) => {
    if (!u.active || u.id === e.id) return false
    if (a.targets === 'ally' && u.side !== e.side) return false
    if (a.targets === 'enemy' && u.side === e.side) return false
    const d = Math.abs(u.x - e.x) + Math.abs(u.y - e.y)
    return d >= a.range[0] && d <= a.range[1]
  })
}

/** A change a plugin makes to a unit, as stored. */
export interface PluginChange {
  id: string
  hp?: number
  counters?: Record<string, number>
  statuses?: UnitState['statuses']
  x?: number
  y?: number
  downed?: DownedState | null
  active?: boolean
  status?: UnitState['status']
}

export function ruleContext(gameState: GameState, hook: RuleContext['hook'], unit?: string, target?: string): RuleContext {
  return {
    hook,
    round: gameState.round,
    phase: gameState.phase,
    ...(unit ? { unit } : {}),
    ...(target ? { target } : {}),
    units: Object.values(gameState.units).map((e) => ({
      id: e.id,
      name: e.name,
      side: e.side,
      x: e.x,
      y: e.y,
      hp: e.hp,
      maxHp: e.maxHp,
      active: e.active,
      downed: e.downed !== null,
      hasActed: e.hasActed,
      counters: { ...(e.counters ?? {}) },
      statuses: (e.statuses ?? []).map((s) => s.kind),
      source: e.source.kind === 'enemy' ? e.source.template : e.source.id,
    })),
  }
}

const MAX_EFFECTS = 50
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null)

/**
 * Checks what a script returned and turns it into changes (against the current state, one after the other).
 * Anything unknown or out of bounds makes the whole answer invalid: a script either works or says why not.
 */
export function pluginChanges(c: Content, gameState: GameState, effects: unknown[]): { changes: PluginChange[]; messages: string[] } | { error: string } {
  if (!Array.isArray(effects)) return { error: 'Das Skript hat keine Liste von Wirkungen zurückgegeben.' }
  if (effects.length > MAX_EFFECTS) return { error: `Höchstens ${MAX_EFFECTS} Wirkungen auf einmal.` }
  const units = new Map<string, UnitState>()
  const unitOf = (id: unknown): UnitState | string => {
    if (typeof id !== 'string') return 'Wirkung ohne Einheit.'
    const e = units.get(id) ?? gameState.units[id]
    return e && e.active ? e : `Einheit ${id} ist nicht auf dem Feld.`
  }
  const changes = new Map<string, PluginChange>()
  const change = (e: UnitState, patch: Omit<PluginChange, 'id'>) => {
    changes.set(e.id, { ...(changes.get(e.id) ?? { id: e.id }), ...patch })
    units.set(e.id, { ...e, ...(patch as Partial<UnitState>) })
  }
  const messages: string[] = []
  for (const fx of effects) {
    if (!isObject(fx) || typeof fx.type !== 'string') return { error: 'Unbekannte Wirkung.' }
    if (fx.type === 'message') {
      if (typeof fx.text !== 'string' || !fx.text.trim()) return { error: 'Nachricht ohne Text.' }
      messages.push(fx.text.trim().slice(0, 500))
      continue
    }
    const e = unitOf(fx.unit)
    if (typeof e === 'string') return { error: e }
    switch (fx.type) {
      case 'damage':
      case 'heal': {
        const amount = int(fx.amount)
        if (amount === null || amount < 0 || amount > 999) return { error: `${fx.type}: Menge 0–999.` }
        if (fx.type === 'heal') {
          if (e.downed) return { error: `${e.name} liegt am Boden.` }
          change(e, { hp: Math.min(e.maxHp, e.hp + amount) })
          break
        }
        const hp = Math.max(0, e.hp - amount)
        if (hp > 0 || e.downed) change(e, { hp })
        else if (e.side === 'enemy') change(e, { hp, active: false, status: 'fallen' })
        else change(e, { hp, downed: downed(false) })
        break
      }
      case 'setCounter': {
        const value = int(fx.value)
        if (typeof fx.counter !== 'string' || !c.counters.has(fx.counter)) return { error: `Zähler ${String(fx.counter)} gibt es nicht.` }
        if (value === null) return { error: 'setCounter: Wert fehlt.' }
        change(e, { counters: withCounter(c, e, fx.counter, value) })
        break
      }
      case 'addStatus':
      case 'removeStatus': {
        if (typeof fx.status !== 'string' || !(fx.status in STATUS_NAME)) return { error: `Zustand ${String(fx.status)} gibt es nicht.` }
        const kind = fx.status as StatusKind
        const statuses =
          fx.type === 'addStatus'
            ? withStatus(e.statuses, { kind, until: nextPhaseEnd(gameState, e.side), source: 'Plugin' })
            : (e.statuses ?? []).filter((s) => s.kind !== kind)
        change(e, { statuses })
        break
      }
      case 'move': {
        const x = int(fx.x)
        const y = int(fx.y)
        if (x === null || y === null || !gameState.map) return { error: 'move: Feld fehlt.' }
        const grid = movementGrid(c, gameState.map)
        if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return { error: `Feld [${x}, ${y}] liegt nicht auf der Karte.` }
        const taken = [...Object.values(gameState.units), ...units.values()].some(
          (u) => u.id !== e.id && u.active && (units.get(u.id) ?? u).x === x && (units.get(u.id) ?? u).y === y,
        )
        if (taken) return { error: `Feld [${x}, ${y}] ist besetzt.` }
        change(e, { x, y })
        break
      }
      default:
        return { error: `Unbekannte Wirkung „${fx.type}“.` }
    }
  }
  return { changes: [...changes.values()], messages }
}

const UNIT_ACTIONS = new Set(['attack', 'heal', 'rouse', 'wait', 'use_item', 'use_ability', 'plugin_action', 'swap', 'rescue', 'drop', 'interact'])

/**
 * After a command (E-98 for hooks): which moments it produced, in order. Plugin events of one moment are applied
 * before the next moment is asked; what plugins change does not start new moments.
 */
export function withHooks(c: Content, before: GameState, events: GameEvent[], commandType: string, hooks: RuleHooks, rng: Rng): GameEvent[] {
  const out = [...events]
  let s = before
  for (const ev of events) s = apply(s, ev)
  const moments: Array<{ hook: HookName; unit?: string; target?: string }> = []
  for (const ev of events) {
    if (ev.type === 'encounter/started') moments.push({ hook: 'encounterStart' })
    if (ev.type === 'phase/changed') moments.push({ hook: 'phaseStart' })
    if (ev.type === 'combat') moments.push({ hook: 'afterAttack', unit: ev.attacker, target: ev.defender })
  }
  if (UNIT_ACTIONS.has(commandType))
    for (const e of Object.values(s.units)) if (e.hasActed && !before.units[e.id]?.hasActed) moments.push({ hook: 'afterAction', unit: e.id })
  for (const e of Object.values(s.units)) {
    const old = before.units[e.id]
    if (!old) continue
    if ((e.downed && !old.downed) || (old.active && !e.active && e.status === 'fallen')) moments.push({ hook: 'unitDowned', unit: e.id })
  }
  for (const m of moments) {
    for (const answer of hooks.hook(m.hook, ruleContext(s, m.hook, m.unit, m.target), rng)) {
      const ev = pluginEvent(c, s, answer.plugin, m.hook, answer.error ? { error: answer.error } : { effects: answer.effects })
      if (!ev) continue
      out.push(ev)
      s = apply(s, ev)
    }
  }
  return out
}

/** The event for one plugin answer; null if it changes nothing and says nothing. */
export function pluginEvent(
  c: Content,
  gameState: GameState,
  plugin: string,
  hook: string,
  answer: { effects: unknown[] } | { error: string },
  from?: string,
): Extract<GameEvent, { type: 'plugin/effects' }> | null {
  const checked = 'error' in answer ? answer : pluginChanges(c, gameState, answer.effects)
  if ('error' in checked) return { type: 'plugin/effects', plugin, hook, changes: [], messages: [], error: checked.error.slice(0, 500) }
  if (!from && !checked.changes.length && !checked.messages.length) return null
  return { type: 'plugin/effects', plugin, hook, changes: checked.changes, messages: checked.messages, ...(from ? { from } : {}) }
}
