/**
 * Aktive Fähigkeiten mit echter Wirkung (E-98): Singen, Heilende Hand, Tiergestalt, Wort der Ruhe,
 * Tröstende Hand, Vorbestimmter Schlag. Jede Fähigkeit beschreibt ihre Ziele und was sie bewirkt;
 * das Ergebnis ist ein Ereignis „aktion/wirkung“ mit allen Änderungen und Würfen.
 * Nutzungen und Abklingzeiten (E-97) prüft `faehigkeitFrei`.
 */
import { rollD100, type Rng } from '@faden/shared'
import { downed, gambitForecast, manhattan } from '@faden/rules'
import type { Content } from '@faden/content'
import { combatUnit } from './einheiten.ts'
import type { GameEvent } from './events.ts'
import { canAct, type UnitState, type GameState } from './state.ts'
import { thisPhaseEnd, hasStatus, withStatus, nextPhaseEnd } from './zustaende.ts'
import { gambitTiles, gambitOptions, gambitTargets, DIRECTION_NAME, statusChanceOf, type GambitEffect } from './flaeche.ts'
import { hitStatus } from './texte.ts'

export type EffectEvent = Extract<GameEvent, { type: 'action/effect' }>
export type Change = EffectEvent['changes'][number]

export interface AbilityTarget {
  id: string
  /** Für die Auswahlliste, z. B. „Bram (34/71)“ oder „Nima – Erstarrung +1: 64 %“. */
  text: string
  /** Gambit (E-96): betroffene Felder und Vorhersage je Ziel. */
  tiles?: string[]
  preview?: Array<{ id: string; name: string; hit: number; damage: number | null; status: string | null; kind?: string; chance?: number }>
  /** Erwarteter Nutzen für die Gegner-KI (E-98). */
  value?: number
}

/** Gewicht eines Zustands für die Gegner-KI (in „HP Schaden“). */
export const STATUS_VALUE: Record<string, number> = { torpor: 10, rooted: 6, incapacitated: 15, burdened: 5, knockback: 2, marked: 6 }

interface Handler {
  /** 'selbst' = keine Zielwahl. */
  targets: (c: Content, gameState: GameState, e: UnitState) => AbilityTarget[] | 'self'
  effect: (c: Content, gameState: GameState, e: UnitState, target: UnitState | null, rng: Rng) => Omit<EffectEvent, 'type' | 'from' | 'ability'>
}

const allies = (gameState: GameState, e: UnitState) => Object.values(gameState.units).filter((u) => u.active && u.side === e.side && u.id !== e.id)
const enemy = (gameState: GameState, e: UnitState) => Object.values(gameState.units).filter((u) => u.active && u.side !== e.side && !u.downed)
const inRangeOf = (e: UnitState, u: UnitState, min: number, max: number) => manhattan(e, u) >= min && manhattan(e, u) <= max
const hp = (u: UnitState) => `${u.hp}/${u.maxHp}`

/** Effekte eines bestimmten Typs aus den Fähigkeiten der Einheit. */
const effects = <T extends string>(c: Content, gameState: GameState, id: string, type: T) =>
  (combatUnit(c, gameState, id).effects ?? []).filter((x): x is Extract<typeof x, { type: T }> => x.type === type)

/** Heilt eine Einheit (nicht über max HP); mit Fürsorge heilt der Heiler sich um `selbstProzent` mit. */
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
  /** Singen (Lied): Nachbar, der schon gehandelt hat, darf noch einmal; Zusätze aus Mamas Lied und Erstem Lied. */
  lied: {
    targets: (c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => manhattan(e, u) === 1 && u.hasActed && canAct(u) && !hasAction(c, gameState, u.id, 'lied'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    effect: (c, gameState, e, z) => {
      const extra = effects(c, gameState, e.id, 'song')
      const minus = extra.reduce((s, fx) => s + (fx.torporMinus ?? 0), 0)
      const strengths = extra.some((fx) => fx.strengthen)
      const a: Change = { id: z!.id, hasMoved: false, hasActed: false, moved: 0, rest: 0 }
      const parts = [`${z!.name} darf noch einmal handeln`]
      if (minus && z!.torpor > 0) {
        a.torpor = Math.max(0, z!.torpor - minus)
        parts.push(`Erstarrung ${a.torpor}`)
      }
      if (strengths) {
        a.statuses = withStatus(z!.statuses, { kind: 'empowered', until: thisPhaseEnd(gameState), source: e.name })
        parts.push('gestärkt')
      }
      return { target: z!.id, changes: [a], text: parts.join(', ') }
    },
  },
  /** Heilende Hand: Nachbar heilt 10 + ⌊Mag/3⌋, ohne Stab. */
  heilende_hand: {
    targets: (_c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => manhattan(e, u) === 1 && !u.downed && u.hp < u.maxHp)
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    effect: (c, gameState, e, z) => {
      const amount = 10 + Math.floor(combatUnit(c, gameState, e.id).stats.mag / 3)
      const changes = heal(c, gameState, e, z!, amount)
      return { target: z!.id, changes: changes, text: `${z!.name} heilt um ${changes[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Wort der Ruhe: wie ein Zustandsstab, Reichweite 1–6, Erstarrung +1 (Basis 70). */
  wort_der_ruhe: {
    targets: (c, gameState, e) =>
      enemy(gameState, e)
        .filter((u) => inRangeOf(e, u, 1, 6) && u.torpor < 4)
        .map((u) => {
          const chance = statusChanceOf(c, gameState, e.id, u.id, 'torpor', 70) ?? 0
          return { id: u.id, text: `${u.name} – Erstarrung +1: ${chance} %`, value: (chance / 100) * STATUS_VALUE.torpor! }
        }),
    effect: (c, gameState, e, z, rng) => {
      const chance = statusChanceOf(c, gameState, e.id, z!.id, 'torpor', 70) ?? 0
      const roll = rollD100(rng)
      const success = roll <= chance
      return {
        target: z!.id,
        changes: success ? [{ id: z!.id, torpor: Math.min(4, z!.torpor + 1) }] : [],
        roll: { roll: roll, chance, success: success },
        text: success ? `${z!.name}: Erstarrung ${Math.min(4, z!.torpor + 1)}` : `${z!.name} widersteht`,
      }
    },
  },
  /** Tröstende Hand: ein Geschriebener in 1–3 Feldern heilt 15 HP (nicht der Gewissheitswächter). */
  troestende_hand: {
    targets: (c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => {
          if (!inRangeOf(e, u, 1, 3) || u.hp >= u.maxHp || u.source.kind !== 'enemy') return false
          return c.enemies.get(u.source.template)?.family === 'written' && u.source.template !== 'gewissheitswaechter'
        })
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, value: Math.min(15, u.maxHp - u.hp) })),
    effect: (c, gameState, e, z) => {
      const changes = heal(c, gameState, e, z!, 15)
      return { target: z!.id, changes: changes, text: `${z!.name} heilt um ${changes[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Vorbestimmter Schlag: markiert ein Ziel in 1–6 Feldern bis zum Ende seiner nächsten Phase. */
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

/** Hat die Einheit eine Fähigkeit mit dieser Aktion? */
function hasAction(c: Content, gameState: GameState, id: string, action: string): boolean {
  return effects(c, gameState, id, 'action').some((fx) => fx.action === action)
}

/** Aktionen, die nicht in den Kampf gehören oder schon anders eingebaut sind. */
const NOT_IN_COMBAT = new Set(['herdfeuer', 'schloss_oeffnen'])

/** Gambit-Effekt einer Fähigkeit (E-96). */
export function gambitOf(c: Content, ability: string): GambitEffect | undefined {
  return c.abilities.get(ability)?.effects.find((x) => x.type === 'gambit') as GambitEffect | undefined
}

/** Hat eine Fähigkeit eine echte Wirkung in der Engine (eigene Wirkung oder Gambit)? */
export function hasEffect(c: Content, ability: string): boolean {
  const action = actionOf(c, ability)
  return (!!action && action in HANDLER) || !!gambitOf(c, ability)
}

/** Optionen eines Gambits mit Vorschau (nur solche mit Zielen; Wolken auch ohne). */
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
        status: v.status ? `${hitStatus(v.status)} ${v.status.chance} %` : null,
        ...(v.status ? { kind: v.status.status, chance: v.status.chance } : {}),
      }
    })
    const value = g.cloud
      ? targets.filter((z) => z.side !== e.side).length * 8
      : preview.reduce((s, v) => s + (v.hit / 100) * ((v.damage ?? 0) + ((v.chance ?? 0) / 100) * (STATUS_VALUE[v.kind ?? ''] ?? 0)), 0)
    const where =
      option in DIRECTION_NAME
        ? `Richtung ${DIRECTION_NAME[option as keyof typeof DIRECTION_NAME]}`
        : option === 'hier'
          ? 'um sich'
          : `um ${Object.values(gameState.units).find((u) => u.active && `${u.x},${u.y}` === option)?.name ?? option}`
    out.push({ id: option, text: `${where}: ${targets.length} ${targets.length === 1 ? 'Ziel' : 'Ziele'}`, tiles: tiles, preview: preview, value: value })
  }
  return out
}

/** Gambit ausführen: je Ziel ein Treffer-Wurf, Schaden, dann ggf. ein Zustands-Wurf (E-96). */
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
      status = hitStatus(v.status)
      if (v.status.status === 'torpor') change.torpor = Math.min(4, z.torpor + v.status.levels)
      else change.statuses = withStatus(z.statuses, { kind: v.status.status as 'rooted', until: nextPhaseEnd(gameState, z.side), source: e.name })
    }
    if (Object.keys(change).length > 1) changes.push(change)
    hits.push({ id: z.id, roll: roll, chance: v.hit, hit: hit, damage: damage, ...(status ? { status: status } : {}) })
  }
  const hitUnits = hits.filter((t) => t.hit).length
  const cloud = g.cloud
    ? { id: `w${gameState.seq}`, tiles: tiles, untilRound: gameState.round + g.cloud.rounds - 1, base: g.cloud.base, sourceMag: a.stats.mag, source: e.name }
    : undefined
  return {
    changes: changes,
    tiles: tiles,
    hits: hits,
    ...(cloud ? { cloud: cloud } : {}),
    text: cloud ? `eine Kristallwolke liegt auf ${tiles.length} Feldern (bis Ende Runde ${cloud.untilRound})` : `${hitUnits} von ${hits.length} getroffen`,
  }
}

/** Optionen eines Gambits zum Ankündigen (E-124): wie beim Einsetzen, mit Feldern. */
export function gambitAnnounceable(c: Content, gameState: GameState, e: UnitState, ability: string): AbilityTarget[] {
  const g = gambitOf(c, ability)
  return g ? gambitList(c, gameState, e, g) : []
}

/**
 * Angekündigtes Gambit ausführen (E-124): auf den angekündigten Feldern, auch wenn das Ziel inzwischen weggezogen ist.
 * Nutzung und Abklingzeit zählen wie beim Einsetzen.
 */
export function resolveAnnounced(c: Content, gameState: GameState, e: UnitState, ability: string, option: string, rng: Rng): EffectEvent | string {
  const g = gambitOf(c, ability)
  if (!g) return 'Nur Gambits lassen sich ankündigen.'
  return { type: 'action/effect', from: e.id, ability: ability, ...gambitEffect(c, gameState, e, g, option, rng) }
}

/** Aktion (Schlüssel) einer Fähigkeit. */
export function actionOf(c: Content, ability: string): string | undefined {
  const fx = c.abilities.get(ability)?.effects.find((x) => x.type === 'action')
  return fx && fx.type === 'action' ? fx.action : undefined
}

/** Nutzungen und Abklingzeit (E-97): null = frei, sonst der Grund. */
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
  /** Hat eine automatische Wirkung (sonst: ansagen, die SL handhabt sie). */
  automatic: boolean
  /** null = frei, sonst Grund (verbraucht, Abklingzeit). */
  locked: string | null
  targets: AbilityTarget[] | 'self'
}

/** Aktive Fähigkeiten der Einheit für Befehlsmenü und Seitenleiste. */
export function activeAbilities(c: Content, gameState: GameState, id: string): ActiveAbility[] {
  const e = gameState.units[id]
  if (!e) return []
  const own = new Set(effects(c, gameState, id, 'action').map((fx) => fx.action))
  const out: ActiveAbility[] = []
  for (const f of c.abilities.values()) {
    const action = actionOf(c, f.id)
    if (!action || !own.has(action) || NOT_IN_COMBAT.has(action)) continue
    const h = HANDLER[action]
    const g = gambitOf(c, f.id)
    out.push({
      id: f.id,
      name: f.name,
      action: action,
      automatic: !!h || !!g,
      locked: abilityAvailable(c, gameState, e, f.id),
      targets: h ? h.targets(c, gameState, e) : g ? gambitList(c, gameState, e, g) : [],
    })
  }
  return out
}

/** Führt eine Fähigkeit mit Wirkung aus (Prüfungen auf Steuern/Handeln macht der Aufrufer). */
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
    return { type: 'action/effect', from: e.id, ability: ability, ...gambitEffect(c, gameState, e, g, targetId, rng) }
  }
  if (!h) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const targets = h.targets(c, gameState, e)
  let target: UnitState | null = null
  if (targets !== 'self') {
    if (!targetId) return 'Bitte ein Ziel wählen.'
    if (!targets.some((z) => z.id === targetId)) return 'Dieses Ziel ist nicht möglich (Reichweite, Zustand oder schon voll).'
    target = gameState.units[targetId]!
  }
  return { type: 'action/effect', from: e.id, ability: ability, ...h.effect(c, gameState, e, target, rng) }
}
