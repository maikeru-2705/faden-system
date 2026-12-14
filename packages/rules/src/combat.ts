/**
 * Forecast and exchange of blows – docs/specs/01-kernregeln.md §2.1, §2.2;
 * Abilities and combat arts – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5, §6.
 */
import { clamp, floor, rollD100, type Rng } from '@faden/shared'
import {
  attackSpeed,
  attackStatValue,
  avoid,
  canAttackWith,
  critAvoid,
  critRate,
  effectiveness,
  followUpBonusOf,
  hitRate,
  minDamageOf,
  protection,
} from './derive.ts'
import { evaluateSkills, type CombatArt, type EvaluatedSkills, type ProcEffect, type Status } from './skills.ts'
import type { CombatBonus, CombatUnit, DamageKind, Weapon } from './types.ts'

/** Follow-up from this AT lead (E-10, 01 §2.1). */
export const FOLLOW_UP_THRESHOLD = 4
/** Crit damage = damage × 3 → surcharge +2 (multipliers are added). */
export const CRIT_BONUS = 2

export interface SideForecast {
  /** Damage of a normal hit (without crit, without the sword follow-up bonus). */
  damage: number
  hit: number
  crit: number
  /** 1 or 2 (follow-up). */
  attacks: 1 | 2
  /** Strikes of the first attack (several for techniques like Astra). A follow-up after a technique is 1 strike without it. */
  strikes: number
  /** Follow-up after a combat technique: without its bonuses. Missing: same as the first attack. */
  sequence?: { damage: number; hit: number; crit: number }
  /** Combat technique trigger: attack + atk with this chance. */
  artProc?: { chance: number; atk: number }
  effectiveness: 1 | 2 | 3
  /** Statuses a hit from this side can trigger, with chance (E-95). Missing: none. */
  status?: StatusChance[]
}

export interface StatusChance {
  status: Status
  levels: number
  /** Chance in % per hit. */
  chance: number
}

/** Chance of a status against a target (E-95): base + ⌊(Mag − Res) / 2⌋, minus protection; immune → null. */
export function statusChance(
  source: { stats: { mag: number } },
  target: { stats: { res: number } },
  s: { status: Status; base: number; fixed: boolean },
  protValue: { minus: number; immune: readonly string[] },
  immovable: boolean,
): number | null {
  if (protValue.immune.includes(s.status)) return null
  if (immovable && (s.status === 'knockback' || s.status === 'rooted')) return null
  const raw = s.fixed ? s.base : s.base + floor((source.stats.mag - target.stats.res) / 2)
  return clamp(raw - (s.status === 'knockback' ? 0 : protValue.minus), 0, 100)
}

export interface Forecast {
  attacker: SideForecast
  /** null = no counterattack possible (range, staff, no weapon, ability, combat art). */
  defender: SideForecast | null
  /** Combat art used (for durability costs). */
  kind?: { id: string; uses: number }
}

export interface CombatOptions {
  /** Attacker's combat technique: its bonuses apply to the first attack; a follow-up remains possible. */
  kind?: CombatArt
}

interface Prepared {
  unit: CombatUnit
  /** The same unit without the technique's Mt/hit/crit/effectiveness (for the follow-up). */
  plain?: CombatUnit
  skills: EvaluatedSkills
  kind: CombatArt | undefined
}

interface SideCalc extends SideForecast {
  /** For triggers that halve the defense. */
  atk: number
  prot: number
  minDamage: number
  /** Incorporeal on the target: all damage is halved. */
  half: boolean
  /** Damage share per strike in % (multi-strikes). */
  percent: number
}

const mergeBonus = (a: Partial<CombatBonus> | undefined, b: Partial<CombatBonus>): Partial<CombatBonus> => {
  const out: Partial<CombatBonus> = { ...a }
  for (const [k, v] of Object.entries(b) as [keyof CombatBonus, number][]) out[k] = (out[k] ?? 0) + v
  return out
}

function prepare(u: CombatUnit, enemy: CombatUnit, distance: number, initiated: boolean, kind?: CombatArt): Prepared {
  const skills = evaluateSkills(u.effects ?? [], u.stats, {
    initiated,
    distance,
    moved: u.moved ?? 0,
    ownHp: u.stats.hp,
    ownMaxHp: u.maxHp ?? u.stats.hp,
    ownWeapon: u.weapon?.type ?? null,
    enemyWeapon: enemy.weapon?.type ?? null,
    enemyTags: enemy.tags,
    enemyPredictable: enemy.predictable ?? false,
    ownPredictable: u.predictable ?? false,
    kind: !!kind,
  })
  let weapon: Weapon | null = u.weapon
  let plain: CombatUnit | undefined
  const bonus = mergeBonus(mergeBonus(u.bonus, skills.bonus), kind?.bonus ?? {})
  if (weapon && (kind || skills.rangePlus)) {
    if (kind && kind.weaponType !== weapon.type) throw new Error(`${kind.name} braucht ${kind.weaponType}, ${u.name} führt ${weapon.type}`)
    const reason: Weapon = { ...weapon, range: [weapon.range[0], weapon.range[1] + skills.rangePlus + (kind?.rangePlus ?? 0)] }
    if (kind) plain = { ...u, weapon: reason, bonus }
    weapon = kind
      ? {
          ...reason,
          mt: weapon.mt + (kind.mt ?? 0),
          hit: weapon.hit + (kind.hit ?? 0),
          crit: weapon.crit + (kind.crit ?? 0),
          effectiveAgainst: [...weapon.effectiveAgainst, ...(kind.effectiveAgainst ?? [])],
          ...(kind.magical ? { damage: 'magical' as const, attackStat: 'mag' as const } : {}),
        }
      : reason
  }
  return { unit: { ...u, weapon, bonus }, ...(plain ? { plain } : {}), skills, kind }
}

export const inRange = (u: CombatUnit, distance: number): boolean => canAttackWith(u.weapon) && distance >= u.weapon.range[0] && distance <= u.weapon.range[1]

function side(a: Prepared, d0: Prepared): SideCalc {
  const w = a.unit.weapon
  // "ignore_terrain": the target's terrain bonuses do not count
  const d: Prepared = a.skills.rules.ignoreTerrain ? { ...d0, unit: withoutTerrain(d0.unit) } : d0
  if (!canAttackWith(w)) throw new Error(`${a.unit.name} kann nicht angreifen`)
  const kind: DamageKind = w.damage
  const targetTags = d.unit.tags.filter((t) => !d.skills.rules.effectivenessProtection.includes(t))
  const eff = effectiveness(w, targetTags)
  const atk = attackStatValue(a.unit, w) + w.mt * eff + (a.unit.bonus?.atk ?? 0)
  // "against_resistance": hits against the lower of defense and resistance (E-54)
  const fullProt = a.skills.rules.againstResistance ? Math.min(protection(d.unit, 'physical'), protection(d.unit, 'magical')) : protection(d.unit, kind)
  const prot = a.kind?.halveDefense ? floor(fullProt / 2) : fullProt
  const minDamage = Math.max(minDamageOf(w), a.kind?.minDamage ?? 0)
  const percent = a.kind?.strikes?.percent ?? 100
  // Incorporeal: physical damage halved (E-99)
  const half = d.skills.rules.incorporeal && kind === 'physical'
  const threshold = a.skills.rules.followUpThreshold ?? FOLLOW_UP_THRESHOLD
  const doubles = a.skills.rules.guaranteedFollowUp || attackSpeed(a.unit) - attackSpeed(d.unit) >= threshold
  const protValue = {
    minus: d.skills.protection.minus + (d.unit.statusProtection?.minus ?? 0),
    immune: [...d.skills.protection.immune, ...(d.unit.statusProtection?.immune ?? [])],
  }
  const status = a.skills.onHit
    .map((s) => ({ status: s.status, levels: s.levels, chance: statusChance(a.unit, d.unit, s, protValue, d.skills.rules.immovable) }))
    .filter((s): s is StatusChance => s.chance !== null)
  const raw = floor((Math.max(atk - prot, 0) * percent) / 100)
  return {
    // Minimum damage is a floor on what lands, so it also holds against incorporeal targets (Phase 5 decision)
    damage: Math.max(minDamage, half ? floor(raw / 2) : raw, 0),
    ...(status.length ? { status } : {}),
    hit: clamp(hitRate(a.unit) - avoid(d.unit), 0, 100),
    crit: clamp(critRate(a.unit) - critAvoid(d.unit), 0, 100),
    attacks: doubles && !a.kind?.noFollowUp ? 2 : 1,
    strikes: a.kind?.strikes?.count ?? (a.kind?.brave ? 2 : 1),
    ...(a.kind?.proc ? { artProc: { chance: clamp(floor(a.unit.stats[a.kind.proc.value] / a.kind.proc.divisor), 0, 100), atk: a.kind.proc.atk } } : {}),
    effectiveness: eff,
    atk,
    prot,
    minDamage,
    half,
    percent,
  }
}

function withoutTerrain(u: CombatUnit): CombatUnit {
  const { terrain: _t, ...rest } = u
  return rest
}

const publicSide = ({ damage, hit, crit, attacks, strikes, effectiveness, status, artProc }: SideCalc, sequence?: SideCalc | null): SideForecast => ({
  damage,
  hit,
  crit,
  attacks,
  strikes,
  effectiveness,
  ...(status?.length ? { status } : {}),
  ...(artProc ? { artProc } : {}),
  ...(sequence ? { sequence: { damage: sequence.damage, hit: sequence.hit, crit: sequence.crit } } : {}),
})

function forecastPrepared(A: Prepared, D: Prepared, distance: number) {
  if (!inRange(A.unit, distance)) {
    throw new Error(`${A.unit.name} erreicht ${D.unit.name} auf Entfernung ${distance} nicht`)
  }
  const counterBlocked = A.skills.rules.noCounterForEnemy || A.kind?.noCounter === true
  const attacker = side(A, D)
  // Follow-up after a combat technique: without its bonuses
  const sequence = A.plain && attacker.attacks === 2 ? side({ unit: A.plain, skills: A.skills, kind: undefined }, D) : null
  return {
    attacker,
    sequence,
    defender: !counterBlocked && inRange(D.unit, distance) ? side(D, A) : null,
  }
}

export function forecast(attacker: CombatUnit, defender: CombatUnit, distance: number, opts: CombatOptions = {}): Forecast {
  const A = prepare(attacker, defender, distance, true, opts.kind)
  const D = prepare(defender, attacker, distance, false)
  const fc = forecastPrepared(A, D, distance)
  return {
    attacker: publicSide(fc.attacker, fc.sequence),
    defender: fc.defender ? publicSide(fc.defender) : null,
    ...(opts.kind ? { kind: { id: opts.kind.id, uses: opts.kind.uses } } : {}),
  }
}

export interface Strike {
  by: 'attacker' | 'defender'
  followUp: boolean
  hitRoll: number
  hit: boolean
  critRoll: number | null
  crit: boolean
  /** Abilities triggered (of both sides) on this strike. */
  procs: ProcEffect[]
  damage: number
  /** Healing of the striker through "heal_from_damage". */
  healed: number
  /** Combat technique trigger took effect (attack + n). */
  artProc?: boolean
  targetHpAfter: number
  /** Statuses triggered on the target (E-95). Missing: none. */
  status?: Array<{ status: Status; levels: number }>
}

export interface CombatResult {
  forecast: Forecast
  strikes: Strike[]
  attackerHp: number
  defenderHp: number
}

const OFFENSIVE: ReadonlySet<ProcEffect> = new Set([
  'second_strike',
  'halve_defense',
  'damage_plus_50',
  'guaranteed_crit',
  'heal_from_damage',
  'damage_plus_30',
])

/**
 * Resolves an exchange of blows: attack → counterattack → follow-up (after the counterattack).
 * Real hit (E-04): hit if d100 ≤ hit chance.
 * Order of rolls per hit: hit → trigger of the striker (in data order)
 * → crit (skipped with "guaranteed_crit") → trigger of the one hit.
 */
export function resolveCombat(attacker: CombatUnit, defender: CombatUnit, distance: number, rng: Rng, opts: CombatOptions = {}): CombatResult {
  const A = prepare(attacker, defender, distance, true, opts.kind)
  const D = prepare(defender, attacker, distance, false)
  const fc = forecastPrepared(A, D, distance)
  const sides = { attacker: { p: A, s: fc.attacker }, defender: { p: D, s: fc.defender } }
  const hp = { attacker: attacker.stats.hp, defender: defender.stats.hp }
  const maxHp = { attacker: attacker.maxHp ?? attacker.stats.hp, defender: defender.maxHp ?? defender.stats.hp }
  const sturdyUsed = { attacker: false, defender: false }
  const strikes: Strike[] = []

  type Step = { by: 'attacker' | 'defender'; followUp: boolean }
  const order: Step[] = []
  const push = (by: Step['by'], followUp: boolean, n: number) => {
    for (let i = 0; i < n; i++) order.push({ by, followUp })
  }
  push('attacker', false, fc.attacker.strikes)
  if (fc.defender) push('defender', false, fc.defender.strikes)
  if (fc.attacker.attacks === 2) push('attacker', true, fc.sequence ? 1 : fc.attacker.strikes)
  if (fc.defender?.attacks === 2) push('defender', true, fc.defender.strikes)

  for (const step of order) {
    if (hp.attacker <= 0 || hp.defender <= 0) break
    const me = sides[step.by]
    const target = step.by === 'attacker' ? 'defender' : 'attacker'
    const them = sides[target]
    const s = step.by === 'attacker' && step.followUp && fc.sequence ? fc.sequence : me.s
    const weapon = me.p.unit.weapon
    if (!s || !weapon) continue

    const hitRoll = rollD100(rng)
    const hit = hitRoll <= s.hit
    let critRoll: number | null = null
    let crit = false
    let damage = 0
    let healed = 0
    const procs: ProcEffect[] = []
    let artProc = false

    if (hit) {
      if (step.by === 'attacker' && !step.followUp && s.artProc) artProc = rollD100(rng) <= s.artProc.chance
      for (const p of me.p.skills.procs) {
        if (OFFENSIVE.has(p.effect) && rollD100(rng) <= p.chance) procs.push(p.effect)
      }
      if (procs.includes('guaranteed_crit')) crit = true
      else {
        critRoll = rollD100(rng)
        crit = critRoll <= s.crit
      }
      const extra = artProc && s.artProc ? s.artProc.atk : 0
      const raw = (prot: number) => floor((Math.max(s.atk + extra - prot, 0) * s.percent) / 100)
      const beforeHalving = procs.includes('halve_defense') ? raw(floor(s.prot / 2)) : extra ? raw(s.prot) : null
      const base = beforeHalving === null ? s.damage : Math.max(s.minDamage, s.half ? floor(beforeHalving / 2) : beforeHalving, 0)
      const multiplier =
        1 +
        (step.followUp ? followUpBonusOf(weapon) : 0) +
        (crit ? CRIT_BONUS : 0) +
        (procs.includes('damage_plus_50') ? 0.5 : 0) +
        (procs.includes('damage_plus_30') ? 0.3 : 0)
      damage = floor(base * multiplier) + (procs.includes('second_strike') ? floor(base / 2) : 0) + (crit ? me.p.skills.rules.critDamagePlus : 0)

      for (const p of them.p.skills.procs) {
        if (p.effect === 'halve_damage' && rollD100(rng) <= p.chance) {
          procs.push(p.effect)
          damage = floor(damage / 2)
        }
      }
      if (them.p.skills.rules.damageTakenPct !== 100) damage = floor((damage * them.p.skills.rules.damageTakenPct) / 100)
      if (damage >= hp[target] && hp[target] > 1) {
        const survive = them.p.skills.procs.find((p) => p.effect === 'survive')
        if (survive && rollD100(rng) <= survive.chance) {
          procs.push('survive')
          damage = hp[target] - 1
        }
      }
      if (them.p.skills.rules.sturdy && !sturdyUsed[target] && hp[target] === maxHp[target] && damage >= hp[target]) {
        damage = hp[target] - 1
        sturdyUsed[target] = true
      }
      hp[target] = Math.max(0, hp[target] - damage)
      if (procs.includes('heal_from_damage') || (step.by === 'attacker' && !step.followUp && me.p.kind?.healDamage)) {
        healed = Math.min(damage, maxHp[step.by] - hp[step.by])
        hp[step.by] += healed
      }
    }
    // Statuses (E-95): one roll per possible status per hit, only if the target is standing
    const status: Array<{ status: Status; levels: number }> = []
    if (hit && hp[target] > 0) for (const z of s.status ?? []) if (rollD100(rng) <= z.chance) status.push({ status: z.status, levels: z.levels })
    strikes.push({
      ...step,
      hitRoll,
      hit,
      critRoll,
      crit,
      procs,
      damage,
      healed,
      ...(artProc ? { artProc } : {}),
      targetHpAfter: hp[target],
      ...(status.length ? { status } : {}),
    })
  }

  return {
    forecast: {
      attacker: publicSide(fc.attacker, fc.sequence),
      defender: fc.defender ? publicSide(fc.defender) : null,
      ...(opts.kind ? { kind: { id: opts.kind.id, uses: opts.kind.uses } } : {}),
    },
    strikes,
    attackerHp: hp.attacker,
    defenderHp: hp.defender,
  }
}

// ── Gambits: area attacks (E-96) ──────────────────────────────────────────
export interface GambitDef {
  /** Power (missing: no damage, status only). */
  mt?: number
  /** Base hit. */
  hit: number
  damageType: DamageKind
  status?: { status: Status; base: number; levels?: number }
}

export interface GambitForecast {
  hit: number
  /** null = no damage. */
  damage: number | null
  status: StatusChance | null
}

/**
 * Forecast of a gambit against a target (E-96): no counterattack, no follow-up, no crits.
 * Hit = base + Dex − avoid of the target (like a magic attack without a weapon);
 * damage = Mt + Str or Mag − Def or Res (incorporeal halves physical damage).
 */
export function gambitForecast(a: CombatUnit, d: CombatUnit, g: GambitDef): GambitForecast {
  const skills = evaluateSkills(d.effects ?? [], d.stats, {
    initiated: false,
    distance: 1,
    moved: 0,
    ownHp: d.stats.hp,
    ownMaxHp: d.maxHp ?? d.stats.hp,
    ownWeapon: d.weapon?.type ?? null,
    enemyWeapon: null,
    enemyTags: a.tags,
    enemyPredictable: false,
    ownPredictable: d.predictable ?? false,
  })
  const hit = clamp(g.hit + a.stats.dex + (a.bonus?.hit ?? 0) - avoid(d), 0, 100)
  let damage: number | null = null
  if (g.mt !== undefined) {
    const stat = g.damageType === 'magical' ? a.stats.mag : a.stats.str
    const raw = Math.max(0, g.mt + stat + (a.bonus?.atk ?? 0) - protection(d, g.damageType))
    damage = skills.rules.incorporeal && g.damageType === 'physical' ? floor(raw / 2) : raw
  }
  let status: StatusChance | null = null
  if (g.status) {
    const protValue = {
      minus: skills.protection.minus + (d.statusProtection?.minus ?? 0),
      immune: [...skills.protection.immune, ...(d.statusProtection?.immune ?? [])],
    }
    const chance = statusChance(a, d, { status: g.status.status, base: g.status.base, fixed: false }, protValue, skills.rules.immovable)
    if (chance !== null) status = { status: g.status.status, levels: g.status.levels ?? 1, chance }
  }
  return { hit, damage, status }
}
