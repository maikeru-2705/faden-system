/**
 * Vorhersage und Schlagabtausch – docs/specs/01-kernregeln.md §2.1, §2.2;
 * Fähigkeiten und Kampfkünste – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5, §6.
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
import { evaluateSkills, type CombatArt, type EvaluatedSkills, type ProcEffect, type Zustand } from './skills.ts'
import type { CombatBonus, CombatUnit, DamageKind, Weapon } from './types.ts'

/** Nachsetzen ab diesem AT-Vorsprung (E-10, 01 §2.1). */
export const FOLLOW_UP_THRESHOLD = 4
/** Krit-Schaden = Schaden × 3 → Zuschlag +2 (Multiplikatoren werden addiert). */
export const CRIT_BONUS = 2

export interface SideForecast {
  /** Schaden eines normalen Treffers (ohne Krit, ohne Schwert-Nachsetzbonus). */
  damage: number
  hit: number
  crit: number
  /** 1 oder 2 (Nachsetzen). */
  attacks: 1 | 2
  /** Schläge pro Angriff: 2 bei „mutigen“ Kampfkünsten. */
  strikes: 1 | 2
  effectiveness: 1 | 2 | 3
  /** Zustände, die ein Treffer dieser Seite auslösen kann, mit Chance (E-95). Fehlt: keine. */
  status?: StatusChance[]
}

export interface StatusChance {
  zustand: Zustand
  stufen: number
  /** Chance in % je Treffer. */
  chance: number
}

/** Chance eines Zustands gegen ein Ziel (E-95): Basis + ⌊(Mag − Res) / 2⌋, minus Schutz; immun → null. */
export function statusChance(
  quelle: { stats: { mag: number } },
  ziel: { stats: { res: number } },
  s: { zustand: Zustand; basis: number; fest: boolean },
  schutz: { minus: number; immun: readonly string[] },
  unverrueckbar: boolean,
): number | null {
  if (schutz.immun.includes(s.zustand)) return null
  if (unverrueckbar && (s.zustand === 'zurueckstossen' || s.zustand === 'festgesetzt')) return null
  const roh = s.fest ? s.basis : s.basis + floor((quelle.stats.mag - ziel.stats.res) / 2)
  return clamp(roh - (s.zustand === 'zurueckstossen' ? 0 : schutz.minus), 0, 100)
}

export interface Forecast {
  attacker: SideForecast
  /** null = kein Gegenangriff möglich (Reichweite, Stab, keine Waffe, Fähigkeit, Kampfkunst). */
  defender: SideForecast | null
  /** Eingesetzte Kampfkunst (für Haltbarkeitskosten). */
  art?: { id: string; hb: number }
}

export interface CombatOptions {
  /** Kampfkunst des Angreifers. Ersetzt den normalen Angriff; kein Nachsetzen des Angreifers. */
  art?: CombatArt
}

interface Prepared {
  unit: CombatUnit
  skills: EvaluatedSkills
  art: CombatArt | undefined
}

interface SideCalc extends SideForecast {
  /** Für Auslöser, die die Verteidigung halbieren. */
  atk: number
  prot: number
  minDamage: number
  /** Körperlos beim Ziel: jeder Schaden halbiert. */
  halb: boolean
}

const mergeBonus = (a: Partial<CombatBonus> | undefined, b: Partial<CombatBonus>): Partial<CombatBonus> => {
  const out: Partial<CombatBonus> = { ...a }
  for (const [k, v] of Object.entries(b) as [keyof CombatBonus, number][]) out[k] = (out[k] ?? 0) + v
  return out
}

function prepare(u: CombatUnit, enemy: CombatUnit, distance: number, initiated: boolean, art?: CombatArt): Prepared {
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
  })
  let weapon: Weapon | null = u.weapon
  if (weapon && (art || skills.rangePlus)) {
    if (art && art.weaponType !== weapon.type) throw new Error(`${art.name} braucht ${art.weaponType}, ${u.name} führt ${weapon.type}`)
    weapon = {
      ...weapon,
      mt: weapon.mt + (art?.mt ?? 0),
      hit: weapon.hit + (art?.hit ?? 0),
      crit: weapon.crit + (art?.crit ?? 0),
      range: [weapon.range[0], weapon.range[1] + skills.rangePlus + (art?.rangePlus ?? 0)],
      effectiveAgainst: [...weapon.effectiveAgainst, ...(art?.effectiveAgainst ?? [])],
    }
  }
  return { unit: { ...u, weapon, bonus: mergeBonus(u.bonus, skills.bonus) }, skills, art }
}

export const inRange = (u: CombatUnit, distance: number): boolean =>
  canAttackWith(u.weapon) && distance >= u.weapon.range[0] && distance <= u.weapon.range[1]

function side(a: Prepared, d: Prepared): SideCalc {
  const w = a.unit.weapon
  if (!canAttackWith(w)) throw new Error(`${a.unit.name} kann nicht angreifen`)
  const kind: DamageKind = w.damage
  const targetTags = d.unit.tags.filter((t) => !d.skills.rules.effectivenessProtection.includes(t))
  const eff = effectiveness(w, targetTags)
  const atk = attackStatValue(a.unit, w) + w.mt * eff + (a.unit.bonus?.atk ?? 0)
  // „gegen_abwehr“: trifft gegen den niedrigeren Wert von Schutz und Abwehr (E-54)
  const fullProt = a.skills.rules.againstResistance
    ? Math.min(protection(d.unit, 'physisch'), protection(d.unit, 'magisch'))
    : protection(d.unit, kind)
  const prot = a.art?.verteidigungHalbieren ? floor(fullProt / 2) : fullProt
  const minDamage = minDamageOf(w)
  // Körperlos: physischer Schaden halbiert (E-99)
  const halb = d.skills.rules.koerperlos && kind === 'physisch'
  const threshold = a.skills.rules.followUpThreshold ?? FOLLOW_UP_THRESHOLD
  const doubles = a.skills.rules.guaranteedFollowUp || attackSpeed(a.unit) - attackSpeed(d.unit) >= threshold
  const schutz = {
    minus: d.skills.schutz.minus + (d.unit.statusSchutz?.minus ?? 0),
    immun: [...d.skills.schutz.immun, ...(d.unit.statusSchutz?.immun ?? [])],
  }
  const status = a.skills.onHit
    .map((s) => ({ zustand: s.zustand, stufen: s.stufen, chance: statusChance(a.unit, d.unit, s, schutz, d.skills.rules.unverrueckbar) }))
    .filter((s): s is StatusChance => s.chance !== null)
  const roh = Math.max(minDamage, atk - prot, 0)
  return {
    damage: halb ? floor(roh / 2) : roh,
    ...(status.length ? { status } : {}),
    hit: clamp(hitRate(a.unit) - avoid(d.unit), 0, 100),
    crit: clamp(critRate(a.unit) - critAvoid(d.unit), 0, 100),
    attacks: !a.art && doubles ? 2 : 1,
    strikes: a.art?.mutig ? 2 : 1,
    effectiveness: eff,
    atk,
    prot,
    minDamage,
    halb,
  }
}

const publicSide = ({ damage, hit, crit, attacks, strikes, effectiveness, status }: SideCalc): SideForecast => ({
  damage,
  hit,
  crit,
  attacks,
  strikes,
  effectiveness,
  ...(status?.length ? { status } : {}),
})

function forecastPrepared(A: Prepared, D: Prepared, distance: number) {
  if (!inRange(A.unit, distance)) {
    throw new Error(`${A.unit.name} erreicht ${D.unit.name} auf Entfernung ${distance} nicht`)
  }
  const counterBlocked = A.skills.rules.noCounterForEnemy || A.art?.keinGegenangriff === true
  return {
    attacker: side(A, D),
    defender: !counterBlocked && inRange(D.unit, distance) ? side(D, A) : null,
  }
}

export function forecast(attacker: CombatUnit, defender: CombatUnit, distance: number, opts: CombatOptions = {}): Forecast {
  const A = prepare(attacker, defender, distance, true, opts.art)
  const D = prepare(defender, attacker, distance, false)
  const fc = forecastPrepared(A, D, distance)
  return {
    attacker: publicSide(fc.attacker),
    defender: fc.defender ? publicSide(fc.defender) : null,
    ...(opts.art ? { art: { id: opts.art.id, hb: opts.art.hb } } : {}),
  }
}

export interface Strike {
  by: 'attacker' | 'defender'
  followUp: boolean
  hitRoll: number
  hit: boolean
  critRoll: number | null
  crit: boolean
  /** Ausgelöste Fähigkeiten (beider Seiten) bei diesem Schlag. */
  procs: ProcEffect[]
  damage: number
  /** Heilung des Schlagenden durch „heilen_schaden“. */
  healed: number
  targetHpAfter: number
  /** Ausgelöste Zustände beim Ziel (E-95). Fehlt: keine. */
  status?: Array<{ zustand: Zustand; stufen: number }>
}

export interface CombatResult {
  forecast: Forecast
  strikes: Strike[]
  attackerHp: number
  defenderHp: number
}

const OFFENSIVE: ReadonlySet<ProcEffect> = new Set([
  'zweiter_schlag',
  'verteidigung_halbieren',
  'schaden_plus_50',
  'krit_garantiert',
  'heilen_schaden',
])

/**
 * Löst einen Schlagabtausch auf: Angriff → Gegenangriff → Nachsetzen (nach dem Gegenangriff).
 * Echter Treffer (E-04): Treffer, wenn W100 ≤ Trefferchance.
 * Reihenfolge der Würfe je Treffer: Treffer → Auslöser des Schlagenden (in Datenreihenfolge)
 * → Krit (entfällt bei „krit_garantiert“) → Auslöser des Getroffenen.
 */
export function resolveCombat(
  attacker: CombatUnit,
  defender: CombatUnit,
  distance: number,
  rng: Rng,
  opts: CombatOptions = {},
): CombatResult {
  const A = prepare(attacker, defender, distance, true, opts.art)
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
  if (fc.attacker.attacks === 2) push('attacker', true, fc.attacker.strikes)
  if (fc.defender?.attacks === 2) push('defender', true, fc.defender.strikes)

  for (const step of order) {
    if (hp.attacker <= 0 || hp.defender <= 0) break
    const me = sides[step.by]
    const target = step.by === 'attacker' ? 'defender' : 'attacker'
    const them = sides[target]
    const s = me.s
    const weapon = me.p.unit.weapon
    if (!s || !weapon) continue

    const hitRoll = rollD100(rng)
    const hit = hitRoll <= s.hit
    let critRoll: number | null = null
    let crit = false
    let damage = 0
    let healed = 0
    const procs: ProcEffect[] = []

    if (hit) {
      for (const p of me.p.skills.procs) {
        if (OFFENSIVE.has(p.wirkung) && rollD100(rng) <= p.chance) procs.push(p.wirkung)
      }
      if (procs.includes('krit_garantiert')) crit = true
      else {
        critRoll = rollD100(rng)
        crit = critRoll <= s.crit
      }
      const halbiert = Math.max(s.minDamage, s.atk - floor(s.prot / 2), 0)
      const base = procs.includes('verteidigung_halbieren') ? (s.halb ? floor(halbiert / 2) : halbiert) : s.damage
      const multiplier =
        1 +
        (step.followUp ? followUpBonusOf(weapon) : 0) +
        (crit ? CRIT_BONUS : 0) +
        (procs.includes('schaden_plus_50') ? 0.5 : 0)
      damage = floor(base * multiplier) + (procs.includes('zweiter_schlag') ? floor(base / 2) : 0)

      for (const p of them.p.skills.procs) {
        if (p.wirkung === 'schaden_halbieren' && rollD100(rng) <= p.chance) {
          procs.push(p.wirkung)
          damage = floor(damage / 2)
        }
      }
      if (them.p.skills.rules.sturdy && !sturdyUsed[target] && hp[target] === maxHp[target] && damage >= hp[target]) {
        damage = hp[target] - 1
        sturdyUsed[target] = true
      }
      hp[target] = Math.max(0, hp[target] - damage)
      if (procs.includes('heilen_schaden') || (step.by === 'attacker' && me.p.art?.heilenSchaden)) {
        healed = Math.min(damage, maxHp[step.by] - hp[step.by])
        hp[step.by] += healed
      }
    }
    // Zustände (E-95): je Treffer ein Wurf pro möglichem Zustand, nur wenn das Ziel steht
    const status: Array<{ zustand: Zustand; stufen: number }> = []
    if (hit && hp[target] > 0) for (const z of s.status ?? []) if (rollD100(rng) <= z.chance) status.push({ zustand: z.zustand, stufen: z.stufen })
    strikes.push({ ...step, hitRoll, hit, critRoll, crit, procs, damage, healed, targetHpAfter: hp[target], ...(status.length ? { status } : {}) })
  }

  return {
    forecast: {
      attacker: publicSide(fc.attacker),
      defender: fc.defender ? publicSide(fc.defender) : null,
      ...(opts.art ? { art: { id: opts.art.id, hb: opts.art.hb } } : {}),
    },
    strikes,
    attackerHp: hp.attacker,
    defenderHp: hp.defender,
  }
}

// ── Gambits: Flächenangriffe (E-96) ──────────────────────────────────────────
export interface GambitDef {
  /** Macht (fehlt: kein Schaden, nur Zustand). */
  mt?: number
  /** Grund-Treffer. */
  hit: number
  schadensart: DamageKind
  zustand?: { zustand: Zustand; basis: number; stufen?: number }
}

export interface GambitVorhersage {
  hit: number
  /** null = kein Schaden. */
  damage: number | null
  status: StatusChance | null
}

/**
 * Vorhersage eines Gambits gegen ein Ziel (E-96): kein Gegenangriff, kein Nachsetzen, keine Krits.
 * Treffer = Grund + Dex − Ausweichen des Ziels (wie ein magischer Angriff ohne Waffe);
 * Schaden = Mt + Str bzw. Mag − Def bzw. Res (Körperlos halbiert physischen Schaden).
 */
export function gambitVorhersage(a: CombatUnit, d: CombatUnit, g: GambitDef): GambitVorhersage {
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
    const stat = g.schadensart === 'magisch' ? a.stats.mag : a.stats.str
    const roh = Math.max(0, g.mt + stat + (a.bonus?.atk ?? 0) - protection(d, g.schadensart))
    damage = skills.rules.koerperlos && g.schadensart === 'physisch' ? floor(roh / 2) : roh
  }
  let status: StatusChance | null = null
  if (g.zustand) {
    const schutz = { minus: skills.schutz.minus + (d.statusSchutz?.minus ?? 0), immun: [...skills.schutz.immun, ...(d.statusSchutz?.immun ?? [])] }
    const chance = statusChance(a, d, { zustand: g.zustand.zustand, basis: g.zustand.basis, fest: false }, schutz, skills.rules.unverrueckbar)
    if (chance !== null) status = { zustand: g.zustand.zustand, stufen: g.zustand.stufen ?? 1, chance }
  }
  return { hit, damage, status }
}
