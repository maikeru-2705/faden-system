/**
 * Active abilities with real effect (E-98): Singen, Heilende Hand, Tiergestalt, Wort der Ruhe,
 * Tröstende Hand, Vorbestimmter Schlag. Each ability describes its targets and what it does;
 * the result is an "aktion/wirkung" event with all changes and rolls.
 * Uses and cooldowns (E-97) are checked by `faehigkeitFrei`.
 */
import { rollD100, type Rng } from '@faden/shared'
import { changeCounter, counterFull, counterName, counterOf, isCounter, sameCounters } from '../counters.ts'
import { downed, gambitForecast, manhattan, type ActionEffect } from '@faden/rules'
import type { Content } from '@faden/content'
import { combatUnit } from '../units.ts'
import type { GameEvent } from '../events.ts'
import { canAct, type UnitState, type GameState } from '../state.ts'
import { thisPhaseEnd, hasStatus, withStatus, nextPhaseEnd, type StatusKind } from '../statuses.ts'
import { gambitTiles, gambitOptions, gambitTargets, DIRECTION_NAME, statusChanceOf, type GambitEffect } from './areas.ts'
import { hitStatus } from '../texts.ts'

export type EffectEvent = Extract<GameEvent, { type: 'action/effect' }>
export type Change = EffectEvent['changes'][number]

export interface AbilityTarget {
  id: string
  /** For the selection list, e.g. "Bram (34/71)" or "Nima – Erstarrung +1: 64 %". */
  text: string
  /** Gambit (E-96): affected tiles and forecast per target. */
  tiles?: string[]
  preview?: Array<{ id: string; name: string; hit: number; damage: number | null; status: string | null; kind?: string; chance?: number }>
  /** Expected benefit for the enemy AI (E-98). */
  value?: number
}

/** Weight of a status for the enemy AI (in "HP damage"). */
export const STATUS_VALUE: Record<string, number> = { rooted: 6, incapacitated: 15, burdened: 5, knockback: 2, marked: 6 }
/** Worth of a status for the enemy AI: built-in ones from the table, a counter level 10. */
export const statusValue = (c: Pick<Content, 'counters'>, kind: string | undefined): number =>
  kind === undefined ? 0 : (STATUS_VALUE[kind] ?? (c.counters.has(kind) ? 10 : 0))

interface Handler {
  /** 'selbst' = no target choice. `fx`: the ability's action effect with its parameters. */
  targets: (c: Content, gameState: GameState, e: UnitState, fx: ActionEffect) => AbilityTarget[] | 'self'
  effect: (
    c: Content,
    gameState: GameState,
    e: UnitState,
    target: UnitState | null,
    rng: Rng,
    fx: ActionEffect,
  ) => Omit<EffectEvent, 'type' | 'from' | 'ability'>
}

const allies = (gameState: GameState, e: UnitState) => Object.values(gameState.units).filter((u) => u.active && u.side === e.side && u.id !== e.id)
const enemy = (gameState: GameState, e: UnitState) => Object.values(gameState.units).filter((u) => u.active && u.side !== e.side && !u.downed)
const inRangeOf = (e: UnitState, u: UnitState, min: number, max: number) => manhattan(e, u) >= min && manhattan(e, u) <= max
const hp = (u: UnitState) => `${u.hp}/${u.maxHp}`

/** Effects of a given type from the unit's abilities. */
const effects = <T extends string>(c: Content, gameState: GameState, id: string, type: T) =>
  (combatUnit(c, gameState, id).effects ?? []).filter((x): x is Extract<typeof x, { type: T }> => x.type === type)

/** Heals a unit (not above max HP); with care the healer also heals themselves for `selbstProzent`. */
function heal(c: Content, gameState: GameState, e: UnitState, target: UnitState, amount: number): Change[] {
  const isNew = Math.min(target.maxHp, target.hp + amount)
  const out: Change[] = [{ id: target.id, hp: isNew }]
  const self = effects(c, gameState, e.id, 'healing').reduce((s, fx) => Math.max(s, fx.selfPercent ?? 0), 0)
  if (self && target.id !== e.id && isNew > target.hp) {
    const plus = Math.floor(((isNew - target.hp) * self) / 100)
    if (plus > 0 && e.hp < e.maxHp) out.push({ id: e.id, hp: Math.min(e.maxHp, e.hp + plus) })
  }
  return out
}

const HANDLER: Record<string, Handler> = {
  /** Singen (song): a neighbor who has already acted may act once more; additions from "Mamas Lied" and "Erstes Lied". */
  lied: {
    targets: (c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => manhattan(e, u) === 1 && u.hasActed && canAct(c, u) && !hasAction(c, gameState, u.id, 'lied'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    effect: (c, gameState, e, z) => {
      const extra = effects(c, gameState, e.id, 'song')
      const strengths = extra.some((fx) => fx.strengthen)
      const a: Change = { id: z!.id, hasMoved: false, hasActed: false, moved: 0, rest: 0 }
      const parts = [`${z!.name} darf noch einmal handeln`]
      let counters = z!.counters ?? {}
      for (const fx of extra) {
        if (!fx.counterMinus || counterOf({ counters }, fx.counterMinus.counter) <= 0) continue
        counters = changeCounter(c, { counters }, fx.counterMinus.counter, -fx.counterMinus.amount)
        parts.push(`${counterName(c, fx.counterMinus.counter)} ${counterOf({ counters }, fx.counterMinus.counter)}`)
      }
      if (!sameCounters(counters, z!.counters)) a.counters = counters
      if (strengths) {
        a.statuses = withStatus(z!.statuses, { kind: 'empowered', until: thisPhaseEnd(gameState), source: e.name })
        parts.push('gestärkt')
      }
      return { target: z!.id, changes: [a], text: parts.join(', ') }
    },
  },
  /** Heilende Hand: neighbor heals 10 + ⌊Mag/3⌋, without a staff. */
  heilende_hand: {
    targets: (_c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => manhattan(e, u) === 1 && !u.downed && u.hp < u.maxHp)
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    effect: (c, gameState, e, z) => {
      const amount = 10 + Math.floor(combatUnit(c, gameState, e.id).stats.mag / 3)
      const changes = heal(c, gameState, e, z!, amount)
      return { target: z!.id, changes, text: `${z!.name} heilt um ${changes[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Generic: a status or counter on an enemy in range, with a chance (like a status staff; "Wort der Ruhe"). */
  inflict: {
    targets: (c, gameState, e, fx) => {
      const s = fx.status
      if (!s) return []
      const [min, max] = fx.range ?? [1, 1]
      return enemy(gameState, e)
        .filter((u) => inRangeOf(e, u, min, max) && !(isCounter(c, s.status) && counterFull(c, u, s.status)))
        .map((u) => {
          const chance = statusChanceOf(c, gameState, e.id, u.id, s.status, s.base) ?? 0
          return {
            id: u.id,
            text: `${u.name} – ${hitStatus(c, { status: s.status, levels: s.levels ?? 1 })}: ${chance} %`,
            value: (chance / 100) * statusValue(c, s.status),
          }
        })
    },
    effect: (c, gameState, e, z, rng, fx) => {
      const s = fx.status!
      const chance = statusChanceOf(c, gameState, e.id, z!.id, s.status, s.base) ?? 0
      const roll = rollD100(rng)
      const success = roll <= chance
      const change: Change = { id: z!.id }
      if (success && isCounter(c, s.status)) change.counters = changeCounter(c, z!, s.status, s.levels ?? 1)
      else if (success) change.statuses = withStatus(z!.statuses, { kind: s.status as StatusKind, until: nextPhaseEnd(gameState, z!.side), source: e.name })
      return {
        target: z!.id,
        changes: success ? [change] : [],
        roll: { roll, chance, success },
        text: success
          ? isCounter(c, s.status)
            ? `${z!.name}: ${counterName(c, s.status)} ${change.counters![s.status] ?? 0}`
            : `${z!.name}: ${hitStatus(c, { status: s.status, levels: 1 })}`
          : `${z!.name} widersteht`,
      }
    },
  },
  /** Generic: an ally in range heals a fixed amount; families and templates can limit who ("Tröstende Hand"). */
  heal: {
    targets: (c, gameState, e, fx) => {
      const [min, max] = fx.range ?? [1, 1]
      const amount = fx.heal ?? 0
      return allies(gameState, e)
        .filter((u) => {
          if (!amount || !inRangeOf(e, u, min, max) || u.downed || u.hp >= u.maxHp) return false
          const template = u.source.kind === 'enemy' ? u.source.template : undefined
          if (fx.exceptTemplates?.length && template && fx.exceptTemplates.includes(template)) return false
          if (!fx.onlyFamilies?.length) return true
          const family = template ? c.enemies.get(template)?.family : undefined
          return !!family && fx.onlyFamilies.includes(family)
        })
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, value: Math.min(amount, u.maxHp - u.hp) }))
    },
    effect: (c, gameState, e, z, _rng, fx) => {
      const changes = heal(c, gameState, e, z!, fx.heal ?? 0)
      return { target: z!.id, changes, text: `${z!.name} heilt um ${changes[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Vorbestimmter Schlag: marks a target within 1–6 tiles until the end of its next phase. */
  vorbestimmter_schlag: {
    targets: (_c, gameState, e) =>
      enemy(gameState, e)
        .filter((u) => inRangeOf(e, u, 1, 6) && !hasStatus(u, 'marked'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, value: Math.floor(u.maxHp * 0.15) + STATUS_VALUE.marked! / 2 })),
    effect: (_c, gameState, e, z) => ({
      target: z!.id,
      changes: [{ id: z!.id, statuses: withStatus(z!.statuses, { kind: 'marked', until: nextPhaseEnd(gameState, z!.side), source: e.name }) }],
      text: `${z!.name} ist markiert – wer stehen bleibt, den trifft es`,
    }),
  },
}

/** The action effect of an ability. */
const actionEffectOf = (c: Content, ability: string): ActionEffect | undefined =>
  c.abilities.get(ability)?.effects.find((x) => x.type === 'action') as ActionEffect | undefined

/** Does the unit have an ability with this action? */
function hasAction(c: Content, gameState: GameState, id: string, action: string): boolean {
  return effects(c, gameState, id, 'action').some((fx) => fx.action === action)
}

/** Actions that do not belong in combat or are already built in differently. */
const NOT_IN_COMBAT = new Set(['herdfeuer', 'schloss_oeffnen'])

/** Gambit effect of an ability (E-96). */
export function gambitOf(c: Content, ability: string): GambitEffect | undefined {
  return c.abilities.get(ability)?.effects.find((x) => x.type === 'gambit') as GambitEffect | undefined
}

/** Does an ability have a real effect in the engine (own effect or gambit)? */
export function hasEffect(c: Content, ability: string): boolean {
  const action = actionOf(c, ability)
  return (!!action && action in HANDLER) || !!gambitOf(c, ability)
}

/** Options of a gambit with preview (only those with targets; clouds also without). */
function gambitList(c: Content, gameState: GameState, e: UnitState, g: GambitEffect): AbilityTarget[] {
  const map = gameState.map ? c.maps.get(gameState.map) : undefined
  if (!map) return []
  const width = map.rows[0]!.length
  const height = map.rows.length
  const a = combatUnit(c, gameState, e.id)
  const out: AbilityTarget[] = []
  for (const option of gambitOptions(gameState, e, g)) {
    const tiles = gambitTiles(g, e, option, width, height)
    const targets = gambitTargets(gameState, e, g, tiles)
    if (targets.length === 0 && !g.cloud) continue
    const preview = (g.mt !== undefined || g.status ? targets : []).map((z) => {
      const v = gambitForecast(a, combatUnit(c, gameState, z.id), g)
      return {
        id: z.id,
        name: z.name,
        hit: v.hit,
        damage: v.damage,
        status: v.status ? `${hitStatus(c, v.status)} ${v.status.chance} %` : null,
        ...(v.status ? { kind: v.status.status, chance: v.status.chance } : {}),
      }
    })
    const value = g.cloud
      ? targets.filter((z) => z.side !== e.side).length * 8
      : preview.reduce((s, v) => s + (v.hit / 100) * ((v.damage ?? 0) + ((v.chance ?? 0) / 100) * statusValue(c, v.kind)), 0)
    const where =
      option in DIRECTION_NAME
        ? `Richtung ${DIRECTION_NAME[option as keyof typeof DIRECTION_NAME]}`
        : option === 'hier'
          ? 'um sich'
          : `um ${Object.values(gameState.units).find((u) => u.active && `${u.x},${u.y}` === option)?.name ?? option}`
    out.push({ id: option, text: `${where}: ${targets.length} ${targets.length === 1 ? 'Ziel' : 'Ziele'}`, tiles, preview, value })
  }
  return out
}

/** Execute a gambit: one hit roll per target, damage, then possibly a status roll (E-96). */
function gambitEffect(
  c: Content,
  gameState: GameState,
  e: UnitState,
  g: GambitEffect,
  option: string,
  rng: Rng,
): Omit<EffectEvent, 'type' | 'from' | 'ability'> {
  const map = c.maps.get(gameState.map!)!
  const tiles = gambitTiles(g, e, option, map.rows[0]!.length, map.rows.length)
  const a = combatUnit(c, gameState, e.id)
  const changes: Change[] = []
  const hits: NonNullable<EffectEvent['hits']> = []
  const actsInstantly = g.mt !== undefined || !!g.status
  for (const z of actsInstantly ? gambitTargets(gameState, e, g, tiles) : []) {
    const v = gambitForecast(a, combatUnit(c, gameState, z.id), g)
    const roll = rollD100(rng)
    const hit = roll <= v.hit
    const damage = hit ? (v.damage ?? 0) : 0
    const hpNew = Math.max(0, z.hp - damage)
    const change: Change = { id: z.id }
    if (damage > 0) change.hp = hpNew
    if (hpNew === 0 && damage > 0) {
      if (z.side === 'enemy') Object.assign(change, { active: false, status: 'fallen' })
      else change.downed = z.downed ?? downed(false)
    }
    let status: string | undefined
    if (hit && hpNew > 0 && v.status && rollD100(rng) <= v.status.chance) {
      status = hitStatus(c, v.status)
      if (isCounter(c, v.status.status)) change.counters = changeCounter(c, z, v.status.status, v.status.levels)
      else change.statuses = withStatus(z.statuses, { kind: v.status.status as 'rooted', until: nextPhaseEnd(gameState, z.side), source: e.name })
    }
    if (Object.keys(change).length > 1) changes.push(change)
    hits.push({ id: z.id, roll, chance: v.hit, hit, damage, ...(status ? { status } : {}) })
  }
  const hitUnits = hits.filter((t) => t.hit).length
  const cloud = g.cloud
    ? {
        id: `w${gameState.seq}`,
        tiles,
        untilRound: gameState.round + g.cloud.rounds - 1,
        counter: g.cloud.counter,
        hit: g.cloud.hit ?? 0,
        base: g.cloud.base,
        sourceMag: a.stats.mag,
        source: e.name,
        name: [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(g)))?.name ?? 'Fläche',
      }
    : undefined
  return {
    changes,
    tiles,
    hits,
    ...(cloud ? { cloud } : {}),
    text: cloud ? `${cloud.name} liegt auf ${tiles.length} Feldern (bis Ende Runde ${cloud.untilRound})` : `${hitUnits} von ${hits.length} getroffen`,
  }
}

/** Options of a gambit for announcing (E-124): as when using it, with tiles. */
export function gambitAnnounceable(c: Content, gameState: GameState, e: UnitState, ability: string): AbilityTarget[] {
  const g = gambitOf(c, ability)
  return g ? gambitList(c, gameState, e, g) : []
}

/**
 * Execute an announced gambit (E-124): on the announced tiles, even if the target has since moved away.
 * Use and cooldown count as when using it.
 */
export function resolveAnnounced(c: Content, gameState: GameState, e: UnitState, ability: string, option: string, rng: Rng): EffectEvent | string {
  const g = gambitOf(c, ability)
  if (!g) return 'Nur Gambits lassen sich ankündigen.'
  return { type: 'action/effect', from: e.id, ability, ...gambitEffect(c, gameState, e, g, option, rng) }
}

/** Action (key) of an ability. */
export const actionOf = (c: Content, ability: string): string | undefined => actionEffectOf(c, ability)?.action

/** Uses and cooldown (E-97): null = free, otherwise the reason. */
export function abilityAvailable(c: Content, gameState: GameState, e: UnitState, ability: string): string | null {
  const f = c.abilities.get(ability)
  if (!f?.use) return null
  const n = e.uses?.[ability]
  if (!n) return null
  if (f.use.perEncounter && n.count >= f.use.perEncounter) return 'in dieser Begegnung verbraucht'
  if (f.use.cooldown && gameState.round < n.round + f.use.cooldown) return `wieder ab Runde ${n.round + f.use.cooldown}`
  return null
}

export interface ActiveAbility {
  id: string
  name: string
  action: string
  /** Has an automatic effect (otherwise: announce, the GM handles it). */
  automatic: boolean
  /** null = free, otherwise reason (used up, cooldown). */
  locked: string | null
  targets: AbilityTarget[] | 'self'
}

/** Active abilities of the unit for the command menu and sidebar. */
export function activeAbilities(c: Content, gameState: GameState, id: string): ActiveAbility[] {
  const e = gameState.units[id]
  if (!e) return []
  // The unit's own action effects (with parameters: two abilities may share a generic action)
  const own = new Set(effects(c, gameState, id, 'action').map((fx) => JSON.stringify(fx)))
  const out: ActiveAbility[] = []
  for (const f of c.abilities.values()) {
    const fx = actionEffectOf(c, f.id)
    const action = fx?.action
    if (!action || !own.has(JSON.stringify(fx)) || NOT_IN_COMBAT.has(action)) continue
    const h = HANDLER[action]
    const g = gambitOf(c, f.id)
    out.push({
      id: f.id,
      name: f.name,
      action,
      automatic: !!h || !!g,
      locked: abilityAvailable(c, gameState, e, f.id),
      targets: h ? h.targets(c, gameState, e, fx) : g ? gambitList(c, gameState, e, g) : [],
    })
  }
  return out
}

/** Executes an ability with effect (checks for control/acting are done by the caller). */
export function useAbility(c: Content, gameState: GameState, e: UnitState, ability: string, targetId: string | undefined, rng: Rng): EffectEvent | string {
  const action = actionOf(c, ability)
  const h = action ? HANDLER[action] : undefined
  const g = gambitOf(c, ability)
  if (!h && !g) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const locked = abilityAvailable(c, gameState, e, ability)
  if (locked) return `${c.abilities.get(ability)!.name}: ${locked}.`
  if (g) {
    if (!targetId) return 'Bitte Richtung oder Ziel wählen.'
    if (!gambitList(c, gameState, e, g).some((o) => o.id === targetId)) return 'Diese Richtung bzw. dieses Ziel ist nicht möglich.'
    return { type: 'action/effect', from: e.id, ability, ...gambitEffect(c, gameState, e, g, targetId, rng) }
  }
  if (!h) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const fx = actionEffectOf(c, ability)!
  const targets = h.targets(c, gameState, e, fx)
  let target: UnitState | null = null
  if (targets !== 'self') {
    if (!targetId) return 'Bitte ein Ziel wählen.'
    if (!targets.some((z) => z.id === targetId)) return 'Dieses Ziel ist nicht möglich (Reichweite, Zustand oder schon voll).'
    target = gameState.units[targetId]!
  }
  return { type: 'action/effect', from: e.id, ability, ...h.effect(c, gameState, e, target, rng, fx) }
}
