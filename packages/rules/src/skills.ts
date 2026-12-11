/**
 * Fähigkeiten und Kampfkünste – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5, §6.
 *
 * Effekte sind Daten. Der Regelkern wertet alles aus, was innerhalb eines Schlagabtauschs
 * entschieden werden kann (Werte, Kampfboni, Regeln, Auslöser). Effekte, die das Spielfeld
 * brauchen (Auren, Phasenbeginn, Bewegung, Aktionen), wertet die Plattform aus (Phase 4).
 */
import { floor } from '@faden/shared'
import type { CombatBonus, MentalStats, StatKey, Stats, WeaponType } from './types.ts'

// ── Bedingungen ──────────────────────────────────────────────────────────────
export interface Condition {
  /** true = nur wenn die Einheit angreift, false = nur wenn sie verteidigt. */
  initiated?: boolean
  /** Eigene ausgerüstete Waffenart. */
  weaponType?: readonly WeaponType[]
  /** Waffenart des Gegners. */
  enemyWeaponType?: readonly WeaponType[]
  /** Eigene HP unter x % der max HP. */
  hpBelowPercent?: number
  /** Eigene HP voll. */
  hpFull?: boolean
  /** Eigene HP mindestens x % der max HP („Standhaft“). */
  hpFromPercent?: number
  /** Entfernung zum Gegner mindestens. */
  distanceMin?: number
  /** Ziel trägt einen dieser Tags. */
  targetTags?: readonly string[]
  /** In diesem Zug mindestens so viele Felder bewegt. */
  movedMin?: number
  /** Ziel hat zweimal hintereinander dieselbe Waffe/Kunst genutzt („Das Drehbuch kennt dich“, 04 §3). */
  targetPredictable?: boolean
  /** Die Einheit selbst hat zweimal hintereinander dieselbe Waffe/Kunst genutzt. */
  selfPredictable?: boolean
  /** Mit (true) bzw. ohne (false) Kampftechnik angreifen. */
  withArt?: boolean
}

// ── Effekte ──────────────────────────────────────────────────────────────────
export type ProcEffect =
  | 'second_strike' // zusätzlicher Schlag mit halbem Schaden
  | 'halve_damage' // erlittenen Schaden halbieren (Verteidigung)
  | 'halve_defense' // Schutz/Abwehr des Ziels halbieren
  | 'damage_plus_50' // Schadensmultiplikator +0,5
  | 'guaranteed_crit'
  | 'heal_from_damage' // Anwender heilt um den verursachten Schaden
  | 'damage_plus_30' // Schadensmultiplikator +0,3 („×1,3“)
  | 'survive' // tödlicher Treffer: überlebt mit 1 HP (Verteidigung, „Knapp davongekommen“)

/** Zustände, die ein Treffer auslösen kann (E-95); „zurueckstossen“ wirkt sofort. */
export type Status = 'torpor' | 'rooted' | 'incapacitated' | 'burdened' | 'knockback'

export type RuleEffect =
  | { rule: 'guaranteed_follow_up' }
  | { rule: 'follow_up_threshold'; value: number }
  | { rule: 'no_enemy_counter' }
  | { rule: 'against_resistance' } // trifft gegen den niedrigeren Wert von Schutz und Abwehr
  | { rule: 'sturdy' } // bei vollen HP überlebt die Einheit einen tödlichen Schlag mit 1 HP (1× pro Kampf)
  | { rule: 'effectiveness_protection'; tags: readonly string[] }
  | { rule: 'incorporeal' } // physischer Schaden halbiert (E-99)
  | { rule: 'immovable' } // immun gegen festgesetzt und Zurückstoßen (E-99)
  | { rule: 'crit_damage_plus'; value: number } // kritischer Treffer: Schaden + wert („Verheerende Techniken“)
  | { rule: 'ignore_terrain' } // Geländeboni des Gegners zählen nicht („Schattenklinge“)
  | { rule: 'damage_taken_percent'; value: number } // erlittener Schaden × wert % („Wächterpflicht“: 90)

export type SkillEffect =
  | { type: 'stats'; stats: Partial<Stats> }
  | { type: 'mental'; stats: Partial<MentalStats> }
  | { type: 'combat'; bonus: Partial<CombatBonus>; condition?: Condition }
  | ({ type: 'rule'; condition?: Condition } & RuleEffect)
  | { type: 'trigger'; chance: { value: StatKey; factor: number } | { fixed: number }; effect: ProcEffect; condition?: Condition }
  /**
   * Heilbonus; `selbstProzent`: der Heiler heilt sich um diesen Anteil mit (Fürsorge).
   * `chance`: gilt nur, wenn der Wurf gelingt („Gabe des Glaubens“); `kostenlos`: Heilzauber verbraucht dann keine Nutzung („Gnadenlicht“).
   */
  | { type: 'healing'; plus: number; selfPercent?: number; chance?: Chance; free?: boolean }
  /** Zusatz zum Singen (Mamas Lied, Erstes Lied, E-98). */
  | { type: 'song'; torporMinus?: number; strengthen?: boolean }
  | { type: 'range'; weaponType: readonly WeaponType[]; plus: number }
  | { type: 'check'; bonus: number; against: string }
  /** Beim Treffer: Zustand mit Chance = Basis + ⌊(Mag − Res des Ziels) / 2⌋ (E-95); `fest`: Basis gilt unverändert. */
  | { type: 'on_hit'; status: Status; levels?: number; base: number; fixed?: boolean; condition?: Condition }
  /** Zustandschancen gegen diese Einheit − minus; gegen `immun` gar nicht (Ungeschrieben, Laterne). */
  | { type: 'status_protection'; minus?: number; immune?: readonly Status[] }
  // ── Spielfeld-Effekte: Plattform, Phase 4 ──
  | {
      type: 'aura'
      radius: number
      target: 'allies' | 'enemy'
      bonus: Partial<CombatBonus>
      targetTags?: readonly string[]
      /** Mov-Änderung im Radius (Gewissheit, Hohl). */
      mov?: number
      /** Wertänderung im Radius („Bindung“, „Barriere“, „Mutiger Beistand“); die Plattform rechnet sie ein. */
      stats?: Partial<Stats>
      /** Zustandsschutz im Radius (Laterne); `selbst`: wirkt auch auf die Quelle. */
      protection?: { minus?: number; immune?: readonly Status[] }
      self?: boolean
      /** Wirkt nur, wenn der Wurf zu Beginn der eigenen Phase gelingt; gilt bis zur nächsten („Regieanweisung“, E-123). */
      chance?: Chance
    }
  /** Je besiegtem Gegner in dieser Begegnung („Beschleunigen“, „Teufelsglück“), höchstens `max` je Wert. */
  | { type: 'per_victory'; stats: Partial<Stats>; max: number }
  | { type: 'movement'; mov?: number; remainingMove?: number; klettern?: boolean }
  | {
      type: 'phase'
      healPercent?: number
      torporMinus?: number
      radius?: number
      /** Zu Beginn der eigenen (Standard) oder der gegnerischen Phase (E-98). */
      when?: 'own' | 'opposing'
      /** Zustand für Einheiten im Radius (Sog, Gewicht der Gewissheit), mit Chance (E-95). */
      status?: { status: Status; base: number; levels?: number }
      target?: 'allies' | 'enemy'
      /** Ruft Einheiten herbei (Ruf der Leere): `anzahl`, in geraden Runden `anzahlGerade`. */
      summon?: { template: string; count: number; countEven?: number }
    }
  /** Flächenangriff (E-96): Form und Größe auf dem Raster; Schaden/Zustand je Ziel; `wolke` hinterlässt eine Kristallwolke. */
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
      cloud?: { rounds: number; base: number }
    }
  | { type: 'after_combat'; healPercent?: number }
  | { type: 'action'; action: string }
  | { type: 'exp'; percent: number }

/** Chance eines Auslösers: Wert × Faktor oder fest (in %). */
export type Chance = { value: StatKey; factor: number } | { fixed: number }

/** Effekttypen, die der Regelkern im Schlagabtausch selbst auswertet. */
export const COMBAT_EVALUATED: ReadonlySet<SkillEffect['type']> = new Set(['combat', 'rule', 'trigger', 'range', 'on_hit', 'status_protection'])
/** Effekttypen, die die Plattform (Phase 4) oder andere Teile des Regelkerns auswerten. */
export const isBoardEffect = (e: SkillEffect): boolean =>
  ['aura', 'movement', 'phase', 'after_combat', 'action', 'exp', 'song', 'gambit', 'per_victory'].includes(e.type)

// ── Kampfkünste ──────────────────────────────────────────────────────────────
export interface CombatArt {
  id: string
  name: string
  weaponType: WeaponType
  /** Haltbarkeitskosten. */
  uses: number
  mt?: number
  hit?: number
  crit?: number
  /** Reichweite + n (beide Grenzen bleiben, Maximum steigt). */
  rangePlus?: number
  effectiveAgainst?: readonly string[]
  /** Zwei Schläge direkt hintereinander. */
  brave?: boolean
  /** Ziel kann nicht kontern. */
  noCounter?: boolean
  halveDefense?: boolean
  healDamage?: boolean
  /** Spielfeld: Ziel n Felder zurückstoßen (die Plattform setzt es um). */
  knockback?: number
  /** Boni für den ganzen Kampf („Ausw. +10 im Kampf“, „Schutz +7 im Kampf“). */
  bonus?: Partial<CombatBonus>
  /** Kein Nachsetzen mit dieser Technik. */
  noFollowUp?: boolean
  /** Mehrere Schläge mit je `prozent` % Schaden (Astra 5 × 50 %); ersetzt `mutig`. */
  strikes?: { count: number; percent: number }
  /** Magischer Angriff (Mag gegen Res). */
  magical?: boolean
  /** Mindestschaden je Schlag. */
  minDamage?: number
  /** Auslöser: Angriff + atk mit Chance ⌊Wert / teiler⌋ % („Flammenhieb“). */
  proc?: { value: StatKey; divisor: number; atk: number }
}

// ── Kontext und Auswertung ───────────────────────────────────────────────────
export interface SideContext {
  initiated: boolean
  distance: number
  /** Felder, die die Einheit in diesem Zug gegangen ist. */
  moved: number
  ownHp: number
  ownMaxHp: number
  ownWeapon: WeaponType | null
  enemyWeapon: WeaponType | null
  enemyTags: readonly string[]
  enemyPredictable: boolean
  ownPredictable: boolean
  /** Greift mit einer Kampftechnik an. */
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
  /** Zusatzschaden bei kritischen Treffern. */
  critDamagePlus: number
  /** Geländeboni des Gegners ignorieren. */
  ignoreTerrain: boolean
  /** Erlittener Schaden in % (100 = normal). */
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
  /** Zustände, die Treffer dieser Einheit auslösen können. */
  onHit: OnHitStatus[]
  /** Schutz dieser Einheit gegen Zustände. */
  protection: { minus: number; immune: Status[] }
}

const addInto = <K extends string>(target: Partial<Record<K, number>>, add: Partial<Record<K, number>>) => {
  for (const [k, v] of Object.entries(add) as [K, number][]) target[k] = (target[k] ?? 0) + v
}

/**
 * Wertet alle kampfrelevanten Effekte einer Einheit im gegebenen Kontext aus.
 * `werte`-Effekte sind dauerhaft und stecken schon in den angezeigten Werten (siehe passiveStats).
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
        break // Spielfeld-, Proben- und Heilungseffekte: nicht im Schlagabtausch
    }
  }
  return out
}

/** Summe der festen Heilungsboni (03 §6); Boni mit Chance würfelt die Plattform. */
export const healingBonus = (effects: readonly SkillEffect[]): number => effects.reduce((sum, e) => (e.type === 'healing' && !e.chance ? sum + e.plus : sum), 0)

/** Chance in % für einen Auslöser mit diesen Grundwerten. */
export const chanceOf = (c: Chance, stats: Stats): number => Math.max(0, Math.min(100, 'fixed' in c ? c.fixed : floor(stats[c.value] * c.factor)))

/** Summe der Probenboni gegen etwas Bestimmtes, z. B. 'erstarrung' (04 §9). */
export const probeBonus = (effects: readonly SkillEffect[], against: string): number =>
  effects.reduce((sum, e) => (e.type === 'check' && e.against === against ? sum + e.bonus : sum), 0)

/** Dauerhafte Wertänderungen (`werte`) aller Fähigkeiten, für den Charakterbogen. */
export function passiveStats(effects: readonly SkillEffect[]): Partial<Stats> {
  const out: Partial<Stats> = {}
  for (const e of effects) if (e.type === 'stats') addInto(out, e.stats)
  return out
}

/** Summe der mentalen Boni (`mental`). */
export function passiveMental(effects: readonly SkillEffect[]): Partial<MentalStats> {
  const out: Partial<MentalStats> = {}
  for (const e of effects) if (e.type === 'mental') addInto(out, e.stats)
  return out
}
