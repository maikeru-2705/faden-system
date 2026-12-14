/**
 * Abilities and combat arts – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5, §6.
 *
 * Effects are data. The rules core evaluates everything that can be decided inside an exchange
 * of blows (stats, combat bonuses, rules, triggers). Effects that need the battlefield
 * (auras, phase start, movement, actions) are evaluated by the platform (phase 4).
 */
import { floor } from '@faden/shared'
import type { CombatBonus, MentalStats, StatKey, Stats, WeaponType } from './types.ts'

// ── Bedingungen ──────────────────────────────────────────────────────────────
export interface Condition {
  /** true = only when the unit attacks, false = only when it defends. */
  initiated?: boolean
  /** Own equipped weapon type. */
  weaponType?: readonly WeaponType[]
  /** Enemy's weapon type. */
  enemyWeaponType?: readonly WeaponType[]
  /** Own HP below x % of max HP. */
  hpBelowPercent?: number
  /** Own HP full. */
  hpFull?: boolean
  /** Own HP at least x % of max HP ("Standhaft"). */
  hpFromPercent?: number
  /** Distance to the enemy at least. */
  distanceMin?: number
  /** Target carries one of these tags. */
  targetTags?: readonly string[]
  /** Moved at least this many tiles this turn. */
  movedMin?: number
  /** Target used the same weapon/art twice in a row ("Das Drehbuch kennt dich", 04 §3). */
  targetPredictable?: boolean
  /** The unit itself used the same weapon/art twice in a row. */
  selfPredictable?: boolean
  /** Attack with (true) or without (false) a combat technique. */
  withArt?: boolean
}

// ── Effects ──────────────────────────────────────────────────
export type ProcEffect =
  | 'second_strike' // extra strike with half damage
  | 'halve_damage' // halve damage taken (defense)
  | 'halve_defense' // halve the target's defense/resistance
  | 'damage_plus_50' // damage multiplier +0.5
  | 'guaranteed_crit'
  | 'heal_from_damage' // user heals by the damage dealt
  | 'damage_plus_30' // damage multiplier +0.3 ("×1.3")
  | 'survive' // lethal hit: survives with 1 HP (defense, "Knapp davongekommen")

/** Built-in statuses a hit can trigger (E-95); "knockback" takes effect immediately. */
export const BUILT_IN_STATUSES = ['rooted', 'incapacitated', 'burdened', 'knockback'] as const
/**
 * A status a hit or effect can trigger: a built-in one, or the ID of a counter from the campaign's content
 * (e.g. Faden's "torpor"), which then rises by `levels`.
 */
export type Status = string

/** Lowers a counter (Faden: "Mamas Lied" lowers torpor). */
export interface CounterMinus {
  counter: string
  amount: number
}

export type RuleEffect =
  | { rule: 'guaranteed_follow_up' }
  | { rule: 'follow_up_threshold'; value: number }
  | { rule: 'no_enemy_counter' }
  | { rule: 'against_resistance' } // hits against the lower of defense and resistance
  | { rule: 'sturdy' } // at full HP the unit survives a lethal blow with 1 HP (once per combat)
  | { rule: 'effectiveness_protection'; tags: readonly string[] }
  | { rule: 'incorporeal' } // physical damage halved (E-99)
  | { rule: 'immovable' } // immune to rooted and knockback (E-99)
  | { rule: 'crit_damage_plus'; value: number } // critical hit: damage + value ("Verheerende Techniken")
  | { rule: 'ignore_terrain' } // terrain bonuses of the enemy do not count ("Schattenklinge")
  | { rule: 'damage_taken_percent'; value: number } // damage taken × value % ("Wächterpflicht": 90)

/**
 * An active ability. `action` names what it does: a built-in action ("lied" …) or one of the generic ones,
 * whose parameters come with it: "inflict" (a status or counter on an enemy in `range`, with a chance from
 * `status.base`) and "heal" (`heal` HP to an ally in `range`; `onlyFamilies`/`exceptTemplates` limit who).
 */
export interface ActionEffect {
  type: 'action'
  action: string
  range?: readonly [number, number]
  status?: { status: Status; base: number; levels?: number }
  heal?: number
  onlyFamilies?: readonly string[]
  exceptTemplates?: readonly string[]
}

export type SkillEffect =
  | { type: 'stats'; stats: Partial<Stats> }
  | { type: 'mental'; stats: Partial<MentalStats> }
  | { type: 'combat'; bonus: Partial<CombatBonus>; condition?: Condition }
  | ({ type: 'rule'; condition?: Condition } & RuleEffect)
  | { type: 'trigger'; chance: { value: StatKey; factor: number } | { fixed: number }; effect: ProcEffect; condition?: Condition }
  /**
   * Healing bonus; `selbstProzent`: the healer also heals themselves by this share (Fürsorge).
   * `chance`: applies only if the roll succeeds ("Gabe des Glaubens"); `kostenlos`: the healing spell then uses no charge ("Gnadenlicht").
   */
  | { type: 'healing'; plus: number; selfPercent?: number; chance?: Chance; free?: boolean }
  /** Extra for singing (Mamas Lied, Erstes Lied, E-98). */
  | { type: 'song'; counterMinus?: CounterMinus; strengthen?: boolean }
  | { type: 'range'; weaponType: readonly WeaponType[]; plus: number }
  | { type: 'check'; bonus: number; against: string }
  /** On hit: status with chance = base + ⌊(target's Mag − Res) / 2⌋ (E-95); `fest`: base applies unchanged. */
  | { type: 'on_hit'; status: Status; levels?: number; base: number; fixed?: boolean; condition?: Condition }
  /** Status chances against this unit − minus; against `immun` not at all (Ungeschrieben, Laterne). */
  | { type: 'status_protection'; minus?: number; immune?: readonly Status[] }
  // ── Battlefield effects: platform, phase 4 ──
  | {
      type: 'aura'
      radius: number
      target: 'allies' | 'enemy'
      bonus: Partial<CombatBonus>
      targetTags?: readonly string[]
      /** Mov change in the radius (Gewissheit, Hohl). */
      mov?: number
      /** Stat change in the radius ("Bindung", "Barriere", "Mutiger Beistand"); the platform factors it in. */
      stats?: Partial<Stats>
      /** Status protection in the radius (Laterne); `selbst`: also affects the source. */
      protection?: { minus?: number; immune?: readonly Status[] }
      self?: boolean
      /** Applies only if the roll at the start of the own phase succeeds; lasts until the next ("Regieanweisung", E-123). */
      chance?: Chance
    }
  /**
   * Per unit nearby: for each ally (or enemy) within `radius` tiles – not counting the unit itself, nor units
   * on the ground – the bonus and stats apply once more, for at most `max` units ("Rudeltaktik").
   */
  | { type: 'per_nearby'; radius: number; who: 'allies' | 'enemy'; bonus?: Partial<CombatBonus>; stats?: Partial<Stats>; max?: number }
  /** Per defeated enemy in this encounter ("Beschleunigen", "Teufelsglück"), at most `max` per stat. */
  | { type: 'per_victory'; stats: Partial<Stats>; max: number }
  | { type: 'movement'; mov?: number; remainingMove?: number; klettern?: boolean }
  | {
      type: 'phase'
      healPercent?: number
      counterMinus?: CounterMinus
      radius?: number
      /** At the start of the own phase (default) or the enemy phase (E-98). */
      when?: 'own' | 'opposing'
      /** Status for units in the radius (Sog, Gewicht der Gewissheit), with chance (E-95). */
      status?: { status: Status; base: number; levels?: number }
      target?: 'allies' | 'enemy'
      /** Summons units (Ruf der Leere): `anzahl`, in even rounds `anzahlGerade`. */
      summon?: { template: string; count: number; countEven?: number }
    }
  /** Area attack (E-96): shape and size on the grid; damage/status per target; `wolke` leaves a crystal cloud. */
  | {
      type: 'gambit'
      form: 'line' | 'cone' | 'circle' | 'square'
      size: number
      around?: 'self' | 'target'
      range?: number
      mt?: number
      hit: number
      damageType: 'physical' | 'magical'
      status?: { status: Status; base: number; levels?: number }
      targets?: 'enemy' | 'all'
      cloud?: { rounds: number; base: number; counter: string; hit?: number }
    }
  | { type: 'after_combat'; healPercent?: number }
  | ActionEffect
  | { type: 'exp'; percent: number }

/** Chance of a trigger: value × factor or fixed (in %). */
export type Chance = { value: StatKey; factor: number } | { fixed: number }

/** Effect types the rules core evaluates itself in the exchange of blows. */
export const COMBAT_EVALUATED: ReadonlySet<SkillEffect['type']> = new Set(['combat', 'rule', 'trigger', 'range', 'on_hit', 'status_protection'])
/** Effect types the platform (phase 4) or other parts of the rules core evaluate. */
export const isBoardEffect = (e: SkillEffect): boolean =>
  ['aura', 'per_nearby', 'movement', 'phase', 'after_combat', 'action', 'exp', 'song', 'gambit', 'per_victory'].includes(e.type)

// ── Combat arts ──────────────────────────────────────────────────────────────
export interface CombatArt {
  id: string
  name: string
  weaponType: WeaponType
  /** Durability costs. */
  uses: number
  mt?: number
  hit?: number
  crit?: number
  /** Range + n (both limits stay, maximum rises). */
  rangePlus?: number
  effectiveAgainst?: readonly string[]
  /** Two strikes directly in a row. */
  brave?: boolean
  /** Target cannot counter. */
  noCounter?: boolean
  halveDefense?: boolean
  healDamage?: boolean
  /** Battlefield: push the target back n tiles (the platform implements it). */
  knockback?: number
  /** Bonuses for the whole combat ("Avoid +10 in combat", "Def +7 in combat"). */
  bonus?: Partial<CombatBonus>
  /** No follow-up with this technique. */
  noFollowUp?: boolean
  /** Several strikes with `prozent` % damage each (Astra 5 × 50 %); replaces `mutig`. */
  strikes?: { count: number; percent: number }
  /** Magic attack (Mag against Res). */
  magical?: boolean
  /** Minimum damage per strike. */
  minDamage?: number
  /** Trigger: attack + atk with chance ⌊value / divisor⌋ % ("Flammenhieb"). */
  proc?: { value: StatKey; divisor: number; atk: number }
}

// ── Context and evaluation ───────────────────────────────────────────────────
export interface SideContext {
  initiated: boolean
  distance: number
  /** Tiles the unit moved this turn. */
  moved: number
  ownHp: number
  ownMaxHp: number
  ownWeapon: WeaponType | null
  enemyWeapon: WeaponType | null
  enemyTags: readonly string[]
  enemyPredictable: boolean
  ownPredictable: boolean
  /** Attacks with a combat technique. */
  kind?: boolean
}

export function conditionHolds(c: Condition | undefined, x: SideContext): boolean {
  if (!c) return true
  if (c.initiated !== undefined && c.initiated !== x.initiated) return false
  if (c.weaponType && (!x.ownWeapon || !c.weaponType.includes(x.ownWeapon))) return false
  if (c.enemyWeaponType && (!x.enemyWeapon || !c.enemyWeaponType.includes(x.enemyWeapon))) return false
  if (c.hpBelowPercent !== undefined && x.ownHp * 100 >= x.ownMaxHp * c.hpBelowPercent) return false
  if (c.hpFull && x.ownHp < x.ownMaxHp) return false
  if (c.hpFromPercent !== undefined && x.ownHp * 100 < x.ownMaxHp * c.hpFromPercent) return false
  if (c.distanceMin !== undefined && x.distance < c.distanceMin) return false
  if (c.targetTags && !c.targetTags.some((t) => x.enemyTags.includes(t))) return false
  if (c.movedMin !== undefined && x.moved < c.movedMin) return false
  if (c.targetPredictable && !x.enemyPredictable) return false
  if (c.selfPredictable && !x.ownPredictable) return false
  if (c.withArt !== undefined && c.withArt !== (x.kind ?? false)) return false
  return true
}

export interface ActiveRules {
  guaranteedFollowUp: boolean
  followUpThreshold: number | null
  noCounterForEnemy: boolean
  againstResistance: boolean
  sturdy: boolean
  effectivenessProtection: string[]
  incorporeal: boolean
  immovable: boolean
  /** Extra damage on critical hits. */
  critDamagePlus: number
  /** Ignore the enemy's terrain bonuses. */
  ignoreTerrain: boolean
  /** Damage taken in % (100 = normal). */
  damageTakenPct: number
}

export interface OnHitStatus {
  status: Status
  levels: number
  base: number
  fixed: boolean
}

export interface ActiveProc {
  effect: ProcEffect
  /** Chance in % (0–100). */
  chance: number
}

export interface EvaluatedSkills {
  bonus: Partial<CombatBonus>
  rules: ActiveRules
  procs: ActiveProc[]
  rangePlus: number
  /** Statuses that hits by this unit can trigger. */
  onHit: OnHitStatus[]
  /** This unit's protection against statuses. */
  protection: { minus: number; immune: Status[] }
}

const addInto = <K extends string>(target: Partial<Record<K, number>>, add: Partial<Record<K, number>>) => {
  for (const [k, v] of Object.entries(add) as [K, number][]) target[k] = (target[k] ?? 0) + v
}

/**
 * Evaluates all combat-relevant effects of a unit in the given context.
 * `werte` effects are permanent and already included in the displayed stats (see passiveStats).
 */
export function evaluateSkills(effects: readonly SkillEffect[], baseStats: Stats, x: SideContext): EvaluatedSkills {
  const out: EvaluatedSkills = {
    bonus: {},
    rules: {
      guaranteedFollowUp: false,
      followUpThreshold: null,
      noCounterForEnemy: false,
      againstResistance: false,
      sturdy: false,
      effectivenessProtection: [],
      incorporeal: false,
      immovable: false,
      critDamagePlus: 0,
      ignoreTerrain: false,
      damageTakenPct: 100,
    },
    procs: [],
    rangePlus: 0,
    onHit: [],
    protection: { minus: 0, immune: [] },
  }
  for (const e of effects) {
    switch (e.type) {
      case 'combat':
        if (conditionHolds(e.condition, x)) addInto(out.bonus, e.bonus)
        break
      case 'range':
        if (x.ownWeapon && e.weaponType.includes(x.ownWeapon)) out.rangePlus += e.plus
        break
      case 'rule':
        if (!conditionHolds(e.condition, x)) break
        if (e.rule === 'guaranteed_follow_up') out.rules.guaranteedFollowUp = true
        if (e.rule === 'follow_up_threshold') {
          out.rules.followUpThreshold = Math.min(out.rules.followUpThreshold ?? Infinity, e.value)
        }
        if (e.rule === 'no_enemy_counter') out.rules.noCounterForEnemy = true
        if (e.rule === 'against_resistance') out.rules.againstResistance = true
        if (e.rule === 'sturdy') out.rules.sturdy = true
        if (e.rule === 'effectiveness_protection') out.rules.effectivenessProtection.push(...e.tags)
        if (e.rule === 'incorporeal') out.rules.incorporeal = true
        if (e.rule === 'immovable') out.rules.immovable = true
        if (e.rule === 'crit_damage_plus') out.rules.critDamagePlus += e.value
        if (e.rule === 'ignore_terrain') out.rules.ignoreTerrain = true
        if (e.rule === 'damage_taken_percent') out.rules.damageTakenPct = floor((out.rules.damageTakenPct * e.value) / 100)
        break
      case 'on_hit':
        if (conditionHolds(e.condition, x)) out.onHit.push({ status: e.status, levels: e.levels ?? 1, base: e.base, fixed: e.fixed ?? false })
        break
      case 'status_protection':
        out.protection.minus += e.minus ?? 0
        out.protection.immune.push(...(e.immune ?? []))
        break
      case 'trigger':
        if (conditionHolds(e.condition, x)) {
          const raw = 'fixed' in e.chance ? e.chance.fixed : floor(baseStats[e.chance.value] * e.chance.factor)
          out.procs.push({ effect: e.effect, chance: Math.max(0, Math.min(100, raw)) })
        }
        break
      default:
        break // battlefield, check and healing effects: not in the exchange of blows
    }
  }
  return out
}

/** Sum of the fixed healing bonuses (03 §6); bonuses with chance are rolled by the platform. */
export const healingBonus = (effects: readonly SkillEffect[]): number => effects.reduce((sum, e) => (e.type === 'healing' && !e.chance ? sum + e.plus : sum), 0)

/** Chance in % for a trigger with these base values. */
export const chanceOf = (c: Chance, stats: Stats): number => Math.max(0, Math.min(100, 'fixed' in c ? c.fixed : floor(stats[c.value] * c.factor)))

/** Sum of the check bonuses against something specific, e.g. 'erstarrung' (04 §9). */
export const probeBonus = (effects: readonly SkillEffect[], against: string): number =>
  effects.reduce((sum, e) => (e.type === 'check' && e.against === against ? sum + e.bonus : sum), 0)

/** Permanent stat changes (`werte`) of all abilities, for the character sheet. */
export function passiveStats(effects: readonly SkillEffect[]): Partial<Stats> {
  const out: Partial<Stats> = {}
  for (const e of effects) if (e.type === 'stats') addInto(out, e.stats)
  return out
}

/** Sum of the mental bonuses (`mental`). */
export function passiveMental(effects: readonly SkillEffect[]): Partial<MentalStats> {
  const out: Partial<MentalStats> = {}
  for (const e of effects) if (e.type === 'mental') addInto(out, e.stats)
  return out
}
