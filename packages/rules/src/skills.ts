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
  initiiert?: boolean
  /** Eigene ausgerüstete Waffenart. */
  waffenart?: readonly WeaponType[]
  /** Waffenart des Gegners. */
  gegnerWaffenart?: readonly WeaponType[]
  /** Eigene HP unter x % der max HP. */
  hpUnterProzent?: number
  /** Eigene HP voll. */
  hpVoll?: boolean
  /** Eigene HP mindestens x % der max HP (FW „Standhaft“). */
  hpAbProzent?: number
  /** Entfernung zum Gegner mindestens. */
  entfernungMin?: number
  /** Ziel trägt einen dieser Tags. */
  zielTags?: readonly string[]
  /** In diesem Zug mindestens so viele Felder bewegt. */
  bewegtMin?: number
  /** Ziel hat zweimal hintereinander dieselbe Waffe/Kunst genutzt („Das Drehbuch kennt dich“, 04 §3). */
  zielVorhersehbar?: boolean
  /** Die Einheit selbst hat zweimal hintereinander dieselbe Waffe/Kunst genutzt. */
  selbstVorhersehbar?: boolean
  /** Mit (true) bzw. ohne (false) Kampftechnik angreifen. */
  mitKunst?: boolean
}

// ── Effekte ──────────────────────────────────────────────────────────────────
export type ProcEffect =
  | 'zweiter_schlag' // zusätzlicher Schlag mit halbem Schaden
  | 'schaden_halbieren' // erlittenen Schaden halbieren (Verteidigung)
  | 'verteidigung_halbieren' // Schutz/Abwehr des Ziels halbieren
  | 'schaden_plus_50' // Schadensmultiplikator +0,5
  | 'krit_garantiert'
  | 'heilen_schaden' // Anwender heilt um den verursachten Schaden
  | 'schaden_plus_30' // Schadensmultiplikator +0,3 (FW „×1,3“)
  | 'ueberleben' // tödlicher Treffer: überlebt mit 1 HP (Verteidigung, FW „Knapp davongekommen“)

/** Zustände, die ein Treffer auslösen kann (E-95); „zurueckstossen“ wirkt sofort. */
export type Zustand = 'erstarrung' | 'festgesetzt' | 'handlungsunfaehig' | 'beschwert' | 'zurueckstossen'

export type RuleEffect =
  | { regel: 'nachsetzen_garantiert' }
  | { regel: 'nachsetz_schwelle'; wert: number }
  | { regel: 'kein_gegenangriff_gegner' }
  | { regel: 'gegen_abwehr' } // trifft gegen den niedrigeren Wert von Schutz und Abwehr
  | { regel: 'unverwuestlich' } // bei vollen HP überlebt die Einheit einen tödlichen Schlag mit 1 HP (1× pro Kampf)
  | { regel: 'effektivitaetsschutz'; tags: readonly string[] }
  | { regel: 'koerperlos' } // physischer Schaden halbiert (E-99)
  | { regel: 'unverrueckbar' } // immun gegen festgesetzt und Zurückstoßen (E-99)
  | { regel: 'krit_schaden_plus'; wert: number } // kritischer Treffer: Schaden + wert (FW „Verheerende Techniken“)
  | { regel: 'gelaende_ignorieren' } // Geländeboni des Gegners zählen nicht (FW „Schattenklinge“)
  | { regel: 'erlittener_schaden_prozent'; wert: number } // erlittener Schaden × wert % (FW „Wächterpflicht“: 90)

export type SkillEffect =
  | { typ: 'werte'; werte: Partial<Stats> }
  | { typ: 'mental'; werte: Partial<MentalStats> }
  | { typ: 'kampf'; bonus: Partial<CombatBonus>; bedingung?: Condition }
  | ({ typ: 'regel'; bedingung?: Condition } & RuleEffect)
  | { typ: 'ausloeser'; chance: { wert: StatKey; faktor: number } | { fest: number }; wirkung: ProcEffect; bedingung?: Condition }
  /**
   * Heilbonus; `selbstProzent`: der Heiler heilt sich um diesen Anteil mit (Fürsorge).
   * `chance`: gilt nur, wenn der Wurf gelingt (FW „Gabe des Glaubens“); `kostenlos`: Heilzauber verbraucht dann keine Nutzung (FW „Gnadenlicht“).
   */
  | { typ: 'heilung'; plus: number; selbstProzent?: number; chance?: Chance; kostenlos?: boolean }
  /** Zusatz zum Singen (Mamas Lied, Erstes Lied, E-98). */
  | { typ: 'lied'; erstarrungMinus?: number; staerken?: boolean }
  | { typ: 'reichweite'; waffenart: readonly WeaponType[]; plus: number }
  | { typ: 'probe'; bonus: number; gegen: string }
  /** Beim Treffer: Zustand mit Chance = Basis + ⌊(Mag − Res des Ziels) / 2⌋ (E-95); `fest`: Basis gilt unverändert. */
  | { typ: 'beim_treffer'; zustand: Zustand; stufen?: number; basis: number; fest?: boolean; bedingung?: Condition }
  /** Zustandschancen gegen diese Einheit − minus; gegen `immun` gar nicht (Ungeschrieben, Laterne). */
  | { typ: 'zustandsschutz'; minus?: number; immun?: readonly Zustand[] }
  // ── Spielfeld-Effekte: Plattform, Phase 4 ──
  | {
      typ: 'aura'
      radius: number
      ziel: 'verbuendete' | 'gegner'
      bonus: Partial<CombatBonus>
      zielTags?: readonly string[]
      /** Mov-Änderung im Radius (Gewissheit, Hohl). */
      mov?: number
      /** Wertänderung im Radius (FW „Bindung“, „Barriere“, „Mutiger Beistand“); die Plattform rechnet sie ein. */
      werte?: Partial<Stats>
      /** Zustandsschutz im Radius (Laterne); `selbst`: wirkt auch auf die Quelle. */
      schutz?: { minus?: number; immun?: readonly Zustand[] }
      selbst?: boolean
      /** Wirkt nur, wenn der Wurf zu Beginn der eigenen Phase gelingt; gilt bis zur nächsten (FW „Regieanweisung“, E-123). */
      chance?: Chance
    }
  /** Je besiegtem Gegner in dieser Begegnung (FW „Beschleunigen“, „Teufelsglück“), höchstens `max` je Wert. */
  | { typ: 'pro_sieg'; werte: Partial<Stats>; max: number }
  | { typ: 'bewegung'; mov?: number; restbewegung?: number; klettern?: boolean }
  | {
      typ: 'phase'
      heilenProzent?: number
      erstarrungMinus?: number
      radius?: number
      /** Zu Beginn der eigenen (Standard) oder der gegnerischen Phase (E-98). */
      wann?: 'eigene' | 'gegnerische'
      /** Zustand für Einheiten im Radius (Sog, Gewicht der Gewissheit), mit Chance (E-95). */
      zustand?: { zustand: Zustand; basis: number; stufen?: number }
      ziel?: 'verbuendete' | 'gegner'
      /** Ruft Einheiten herbei (Ruf der Leere): `anzahl`, in geraden Runden `anzahlGerade`. */
      beschwoeren?: { vorlage: string; anzahl: number; anzahlGerade?: number }
    }
  /** Flächenangriff (E-96): Form und Größe auf dem Raster; Schaden/Zustand je Ziel; `wolke` hinterlässt eine Kristallwolke. */
  | {
      typ: 'gambit'
      form: 'linie' | 'kegel' | 'kreis' | 'quadrat'
      groesse: number
      um?: 'selbst' | 'ziel'
      reichweite?: number
      mt?: number
      hit: number
      schadensart: 'physisch' | 'magisch'
      zustand?: { zustand: Zustand; basis: number; stufen?: number }
      ziele?: 'gegner' | 'alle'
      wolke?: { runden: number; basis: number }
    }
  | { typ: 'nach_kampf'; heilenProzent?: number }
  | { typ: 'aktion'; aktion: string }
  | { typ: 'ep'; prozent: number }

/** Chance eines Auslösers: Wert × Faktor oder fest (in %). */
export type Chance = { wert: StatKey; faktor: number } | { fest: number }

/** Effekttypen, die der Regelkern im Schlagabtausch selbst auswertet. */
export const COMBAT_EVALUATED: ReadonlySet<SkillEffect['typ']> = new Set(['kampf', 'regel', 'ausloeser', 'reichweite', 'beim_treffer', 'zustandsschutz'])
/** Effekttypen, die die Plattform (Phase 4) oder andere Teile des Regelkerns auswerten. */
export const isBoardEffect = (e: SkillEffect): boolean =>
  ['aura', 'bewegung', 'phase', 'nach_kampf', 'aktion', 'ep', 'lied', 'gambit', 'pro_sieg'].includes(e.typ)

// ── Kampfkünste ──────────────────────────────────────────────────────────────
export interface CombatArt {
  id: string
  name: string
  weaponType: WeaponType
  /** Haltbarkeitskosten. */
  hb: number
  mt?: number
  hit?: number
  crit?: number
  /** Reichweite + n (beide Grenzen bleiben, Maximum steigt). */
  rangePlus?: number
  effectiveAgainst?: readonly string[]
  /** Zwei Schläge direkt hintereinander. */
  mutig?: boolean
  /** Ziel kann nicht kontern. */
  keinGegenangriff?: boolean
  verteidigungHalbieren?: boolean
  heilenSchaden?: boolean
  /** Spielfeld: Ziel n Felder zurückstoßen (die Plattform setzt es um). */
  zurueckstossen?: number
  /** Boni für den ganzen Kampf (FW: „Ausw. +10 im Kampf“, „Schutz +7 im Kampf“). */
  bonus?: Partial<CombatBonus>
  /** Kein Nachsetzen mit dieser Technik. */
  keinNachsetzen?: boolean
  /** Mehrere Schläge mit je `prozent` % Schaden (Astra 5 × 50 %); ersetzt `mutig`. */
  schlaege?: { anzahl: number; prozent: number }
  /** Magischer Angriff (Mag gegen Res). */
  magisch?: boolean
  /** Mindestschaden je Schlag. */
  minSchaden?: number
  /** Auslöser: Angriff + atk mit Chance ⌊Wert / teiler⌋ % (FW „Flammenhieb“). */
  proc?: { wert: StatKey; teiler: number; atk: number }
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
  art?: boolean
}

export function conditionHolds(c: Condition | undefined, x: SideContext): boolean {
  if (!c) return true
  if (c.initiiert !== undefined && c.initiiert !== x.initiated) return false
  if (c.waffenart && (!x.ownWeapon || !c.waffenart.includes(x.ownWeapon))) return false
  if (c.gegnerWaffenart && (!x.enemyWeapon || !c.gegnerWaffenart.includes(x.enemyWeapon))) return false
  if (c.hpUnterProzent !== undefined && x.ownHp * 100 >= x.ownMaxHp * c.hpUnterProzent) return false
  if (c.hpVoll && x.ownHp < x.ownMaxHp) return false
  if (c.hpAbProzent !== undefined && x.ownHp * 100 < x.ownMaxHp * c.hpAbProzent) return false
  if (c.entfernungMin !== undefined && x.distance < c.entfernungMin) return false
  if (c.zielTags && !c.zielTags.some((t) => x.enemyTags.includes(t))) return false
  if (c.bewegtMin !== undefined && x.moved < c.bewegtMin) return false
  if (c.zielVorhersehbar && !x.enemyPredictable) return false
  if (c.selbstVorhersehbar && !x.ownPredictable) return false
  if (c.mitKunst !== undefined && c.mitKunst !== (x.art ?? false)) return false
  return true
}

export interface ActiveRules {
  guaranteedFollowUp: boolean
  followUpThreshold: number | null
  noCounterForEnemy: boolean
  againstResistance: boolean
  sturdy: boolean
  effectivenessProtection: string[]
  koerperlos: boolean
  unverrueckbar: boolean
  /** Zusatzschaden bei kritischen Treffern. */
  critDamagePlus: number
  /** Geländeboni des Gegners ignorieren. */
  ignoreTerrain: boolean
  /** Erlittener Schaden in % (100 = normal). */
  damageTakenPct: number
}

export interface OnHitStatus {
  zustand: Zustand
  stufen: number
  basis: number
  fest: boolean
}

export interface ActiveProc {
  wirkung: ProcEffect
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
  schutz: { minus: number; immun: Zustand[] }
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
      koerperlos: false,
      unverrueckbar: false,
      critDamagePlus: 0,
      ignoreTerrain: false,
      damageTakenPct: 100,
    },
    procs: [],
    rangePlus: 0,
    onHit: [],
    schutz: { minus: 0, immun: [] },
  }
  for (const e of effects) {
    switch (e.typ) {
      case 'kampf':
        if (conditionHolds(e.bedingung, x)) addInto(out.bonus, e.bonus)
        break
      case 'reichweite':
        if (x.ownWeapon && e.waffenart.includes(x.ownWeapon)) out.rangePlus += e.plus
        break
      case 'regel':
        if (!conditionHolds(e.bedingung, x)) break
        if (e.regel === 'nachsetzen_garantiert') out.rules.guaranteedFollowUp = true
        if (e.regel === 'nachsetz_schwelle') {
          out.rules.followUpThreshold = Math.min(out.rules.followUpThreshold ?? Infinity, e.wert)
        }
        if (e.regel === 'kein_gegenangriff_gegner') out.rules.noCounterForEnemy = true
        if (e.regel === 'gegen_abwehr') out.rules.againstResistance = true
        if (e.regel === 'unverwuestlich') out.rules.sturdy = true
        if (e.regel === 'effektivitaetsschutz') out.rules.effectivenessProtection.push(...e.tags)
        if (e.regel === 'koerperlos') out.rules.koerperlos = true
        if (e.regel === 'unverrueckbar') out.rules.unverrueckbar = true
        if (e.regel === 'krit_schaden_plus') out.rules.critDamagePlus += e.wert
        if (e.regel === 'gelaende_ignorieren') out.rules.ignoreTerrain = true
        if (e.regel === 'erlittener_schaden_prozent') out.rules.damageTakenPct = floor((out.rules.damageTakenPct * e.wert) / 100)
        break
      case 'beim_treffer':
        if (conditionHolds(e.bedingung, x)) out.onHit.push({ zustand: e.zustand, stufen: e.stufen ?? 1, basis: e.basis, fest: e.fest ?? false })
        break
      case 'zustandsschutz':
        out.schutz.minus += e.minus ?? 0
        out.schutz.immun.push(...(e.immun ?? []))
        break
      case 'ausloeser':
        if (conditionHolds(e.bedingung, x)) {
          const raw = 'fest' in e.chance ? e.chance.fest : floor(baseStats[e.chance.wert] * e.chance.faktor)
          out.procs.push({ wirkung: e.wirkung, chance: Math.max(0, Math.min(100, raw)) })
        }
        break
      default:
        break // Spielfeld-, Proben- und Heilungseffekte: nicht im Schlagabtausch
    }
  }
  return out
}

/** Summe der festen Heilungsboni (03 §6); Boni mit Chance würfelt die Plattform. */
export const healingBonus = (effects: readonly SkillEffect[]): number =>
  effects.reduce((sum, e) => (e.typ === 'heilung' && !e.chance ? sum + e.plus : sum), 0)

/** Chance in % für einen Auslöser mit diesen Grundwerten. */
export const chanceVon = (c: Chance, stats: Stats): number => Math.max(0, Math.min(100, 'fest' in c ? c.fest : floor(stats[c.wert] * c.faktor)))

/** Summe der Probenboni gegen etwas Bestimmtes, z. B. 'erstarrung' (04 §9). */
export const probeBonus = (effects: readonly SkillEffect[], gegen: string): number =>
  effects.reduce((sum, e) => (e.typ === 'probe' && e.gegen === gegen ? sum + e.bonus : sum), 0)

/** Dauerhafte Wertänderungen (`werte`) aller Fähigkeiten, für den Charakterbogen. */
export function passiveStats(effects: readonly SkillEffect[]): Partial<Stats> {
  const out: Partial<Stats> = {}
  for (const e of effects) if (e.typ === 'werte') addInto(out, e.werte)
  return out
}

/** Summe der mentalen Boni (`mental`). */
export function passiveMental(effects: readonly SkillEffect[]): Partial<MentalStats> {
  const out: Partial<MentalStats> = {}
  for (const e of effects) if (e.typ === 'mental') addInto(out, e.werte)
  return out
}
