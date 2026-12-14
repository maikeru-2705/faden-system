/**
 * Areas (E-96, E-98): gambit shapes on the grid, crystal clouds as map zones with duration,
 * phase effects with status chance (Sog, Gewicht der Gewissheit) and summonings (Ruf der Leere).
 */
import { rollD100, type Rng } from '@faden/shared'
import { changeCounter, counterFull, isCounter } from '../counters.ts'
import { chanceOf, manhattan, statusChance, type SkillEffect, type Status } from '@faden/rules'
import { enemyUnit, movementGrid, type Content } from '@faden/content'
import { combatUnit } from '../units.ts'
import { type GameEvent } from '../events.ts'
import type { UnitState, Side, GameState } from '../state.ts'
import { thisPhaseEnd, withStatus, type StatusKind } from '../statuses.ts'
import { apply } from '../reducer/index.ts'

export type GambitEffect = Extract<SkillEffect, { type: 'gambit' }>
export type PhaseEffect = Extract<SkillEffect, { type: 'phase' }>

export interface Cloud {
  id: string
  tiles: string[]
  /** Lasts until the end of this round. */
  untilRound: number
  /** Counter the area raises by 1 per roll, base chance and Mag of the source (E-95). Old areas: the first counter. */
  counter?: string
  base: number
  sourceMag: number
  source: string
  /** Name for the log (the ability that left it); old areas: "Kristallwolke". */
  name?: string
}

export const DIRECTIONS = { n: [0, -1], o: [1, 0], s: [0, 1], w: [-1, 0] } as const
export const DIRECTION_NAME: Record<keyof typeof DIRECTIONS, string> = { n: 'Norden', o: 'Osten', s: 'Süden', w: 'Westen' }

const k = (x: number, y: number) => `${x},${y}`

/** Tiles of a gambit. `option`: direction (n/o/s/w) for line/cone, "x,y" for circle/square around a target, otherwise around itself. */
export function gambitTiles(g: GambitEffect, from: { x: number; y: number }, option: string, width: number, height: number): string[] {
  const out: string[] = []
  const add = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && out.push(k(x, y))
  if (g.form === 'line' || g.form === 'cone') {
    const r = DIRECTIONS[option as keyof typeof DIRECTIONS]
    if (!r) return []
    const [dx, dy] = r
    for (let i = 1; i <= g.size; i++) {
      const widthHere = g.form === 'cone' ? i - 1 : 0
      for (let q = -widthHere; q <= widthHere; q++) add(from.x + dx * i + (dy !== 0 ? q : 0), from.y + dy * i + (dx !== 0 ? q : 0))
    }
    return out
  }
  const [cx, cy] = g.around === 'target' ? (option.split(',').map(Number) as [number, number]) : [from.x, from.y]
  for (let x = cx - g.size; x <= cx + g.size; x++) {
    for (let y = cy - g.size; y <= cy + g.size; y++) {
      const inside = g.form === 'square' ? true : Math.abs(x - cx) + Math.abs(y - cy) <= g.size
      if (inside && !(g.around !== 'target' && x === from.x && y === from.y)) add(x, y)
    }
  }
  return out
}

/** Possible options of a gambit: directions, target tiles (units in range) or "hier" (here). */
export function gambitOptions(gameState: GameState, e: UnitState, g: GambitEffect): string[] {
  if (g.form === 'line' || g.form === 'cone') return Object.keys(DIRECTIONS)
  if (g.around !== 'target') return ['hier']
  const r = g.range ?? 1
  return Object.values(gameState.units)
    .filter((u) => u.active && u.side !== e.side && !u.downed && manhattan(e, u) <= r)
    .map((u) => k(u.x, u.y))
}

/** Units a gambit hits. */
export function gambitTargets(gameState: GameState, e: UnitState, g: GambitEffect, tiles: string[]): UnitState[] {
  const f = new Set(tiles)
  return Object.values(gameState.units).filter(
    (u) => u.active && !u.downed && u.id !== e.id && f.has(k(u.x, u.y)) && ((g.targets ?? 'enemy') === 'all' || u.side !== e.side),
  )
}

/** Is the tile in a cloud? */
export const cloudAt = (gameState: GameState, x: number, y: number): Cloud | undefined => gameState.clouds?.find((w) => w.tiles.includes(k(x, y)))

/** The counter an area raises (old stored areas name none: the campaign's first counter). */
export const cloudCounter = (c: Content, w: Cloud): string | undefined => w.counter ?? [...c.counters.keys()][0]

/** Chance of the cloud against a unit (its counter +1; protection from abilities and auras). */
export function cloudChance(c: Content, gameState: GameState, w: Cloud, target: string): number | null {
  const z = combatUnit(c, gameState, target)
  const protection = { minus: z.statusProtection?.minus ?? 0, immune: [...(z.statusProtection?.immune ?? [])] }
  for (const fx of z.effects ?? []) {
    if (fx.type !== 'status_protection') continue
    protection.minus += fx.minus ?? 0
    protection.immune.push(...(fx.immune ?? []))
  }
  const counter = cloudCounter(c, w)
  if (!counter) return null
  return statusChance({ stats: { mag: w.sourceMag } }, z, { status: counter, base: w.base, fixed: false }, protection, false)
}

/** Counter roll of a cloud against a unit; event only on success. */
export function cloudRoll(c: Content, gameState: GameState, w: Cloud, e: UnitState, rng: Rng, occasion: string): GameEvent[] {
  const counter = cloudCounter(c, w)
  if (!counter || counterFull(c, e, counter)) return []
  const chance = cloudChance(c, gameState, w, e.id) ?? 0
  const roll = rollD100(rng)
  if (roll > chance) return []
  return [
    {
      type: 'unit/status',
      id: e.id,
      statuses: e.statuses ?? [],
      counters: changeCounter(c, e, counter, 1),
      reason: `${w.name ?? 'Wolke'} (${w.source}, ${occasion}: ${roll} gegen ${chance} %)`,
    },
  ]
}

/**
 * At the start of a phase (E-98): cloud rolls for the units of the starting side that are in clouds,
 * phase effects with status (own or enemy phase) and summonings.
 */
export function phaseStart(c: Content, gameState: GameState, side: Side, rng: Rng): GameEvent[] {
  const out: GameEvent[] = []
  let s = gameState
  // Auras with a chance (E-123)
  const auras = auraRolls(c, s, side, rng)
  if (auras) {
    out.push(auras)
    s = apply(s, auras)
  }
  // Clouds
  for (const e of Object.values(s.units)) {
    if (!e.active || e.downed || e.side !== side) continue
    const w = cloudAt(s, e.x, e.y)
    if (w) out.push(...cloudRoll(c, s, w, e, rng, 'Phasenbeginn'))
  }
  // Phase effects with status
  const sofar = new Map<string, UnitState>()
  const current = (u: UnitState) => sofar.get(u.id) ?? u
  for (const q of Object.values(s.units)) {
    if (!q.active || q.downed) continue
    for (const fx of (combatUnit(c, s, q.id).effects ?? []) as PhaseEffect[]) {
      if (fx.type !== 'phase' || !fx.status) continue
      const when = fx.when ?? 'own'
      if ((when === 'own') !== (q.side === side)) continue
      const targetSide = (fx.target ?? 'enemy') === 'enemy' ? (q.side === 'player' ? 'enemy' : 'player') : q.side
      for (const z0 of Object.values(s.units)) {
        const z = current(z0)
        if (!z.active || z.downed || z.side !== targetSide || manhattan(q, z) > (fx.radius ?? 1)) continue
        const chance = statusChanceOf(c, s, q.id, z.id, fx.status.status, fx.status.base)
        if (chance === null) continue
        const roll = rollD100(rng)
        if (roll > chance) continue
        const isNew: UnitState = isCounter(c, fx.status.status)
          ? { ...z, counters: changeCounter(c, z, fx.status.status, fx.status.levels ?? 1) }
          : { ...z, statuses: withStatus(z.statuses, { kind: fx.status.status as StatusKind, until: thisPhaseEnd(s), source: q.name }) }
        sofar.set(z.id, isNew)
        const name = [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Phasen-Wirkung'
        out.push({
          type: 'unit/status',
          id: z.id,
          statuses: isNew.statuses ?? [],
          counters: isNew.counters ?? {},
          reason: `${name} (${q.name}, ${roll} gegen ${chance} %)`,
        })
      }
    }
  }
  // Summonings (only at the start of the own phase)
  for (const q of Object.values(s.units)) {
    if (!q.active || q.downed || q.side !== side) continue
    for (const fx of (combatUnit(c, s, q.id).effects ?? []) as PhaseEffect[]) {
      if (fx.type !== 'phase' || !fx.summon || !c.enemies.has(fx.summon.template)) continue
      const count = s.round % 2 === 0 && fx.summon.countEven ? fx.summon.countEven : fx.summon.count
      for (let i = 0; i < count; i++) {
        const tile = freeNeighbour(c, s, q, fx.summon.template)
        if (!tile) break
        const level = q.source.kind === 'enemy' ? Math.max(1, q.source.level - 8) : 10
        const unit = summonedUnit(c, s, fx.summon.template, level, tile[0], tile[1], q.side)
        const ev: GameEvent = { type: 'unit/appeared', unit, source: q.name }
        out.push(ev)
        s = { ...s, units: { ...s.units, [unit.id]: unit } }
      }
    }
  }
  return out
}

/** Chance of a status from `von` against `ziel` (E-95, with protection from abilities and auras). */
export function statusChanceOf(c: Content, gameState: GameState, from: string, target: string, status: Status, base: number): number | null {
  const a = combatUnit(c, gameState, from)
  const z = combatUnit(c, gameState, target)
  const protection = { minus: z.statusProtection?.minus ?? 0, immune: [...(z.statusProtection?.immune ?? [])] }
  let immovable = false
  for (const fx of z.effects ?? []) {
    if (fx.type === 'status_protection') {
      protection.minus += fx.minus ?? 0
      protection.immune.push(...(fx.immune ?? []))
    }
    if (fx.type === 'rule' && fx.rule === 'immovable') immovable = true
  }
  return statusChance(a, z, { status, base, fixed: false }, protection, immovable)
}

function freeNeighbour(c: Content, gameState: GameState, q: UnitState, template: string): [number, number] | null {
  if (!gameState.map) return null
  const grid = movementGrid(c, gameState.map)
  const kind = enemyUnit(c, template, 1).movement
  const occupied = new Set(
    Object.values(gameState.units)
      .filter((u) => u.active)
      .map((u) => k(u.x, u.y)),
  )
  for (let r = 1; r <= 3; r++) {
    for (let dx = -r; dx <= r; dx++) {
      const dy = r - Math.abs(dx)
      for (const [x, y] of [
        [q.x + dx, q.y + dy],
        [q.x + dx, q.y - dy],
      ] as const) {
        if (x < 0 || y < 0 || x >= grid.width || y >= grid.height || occupied.has(k(x, y))) continue
        if (grid.costAt(x, y, kind) !== null) return [x, y]
      }
    }
  }
  return null
}

/** New enemy unit for summonings (as in the encounter setup). */
function summonedUnit(c: Content, gameState: GameState, template: string, level: number, x: number, y: number, side: Side): UnitState {
  const g = c.enemies.get(template)!
  const step = [...g.line].reverse().find((l) => l.fromLevel <= level) ?? g.line[0]!
  const hp = enemyUnit(c, template, level).stats.hp
  const nr = Object.keys(gameState.units).filter((id) => id.startsWith('r')).length + 1
  const same = Object.values(gameState.units).filter((u) => u.source.kind === 'enemy' && u.source.template === template).length + 1
  const durability: Record<string, number> = {}
  for (const wid of new Set(g.line.map((l) => l.weapon))) durability[wid] = c.weapons.get(wid)?.uses ?? 0
  return {
    id: `r${nr}`,
    name: `${g.name} ${same}`,
    abbreviation: template.slice(0, 2).toUpperCase(),
    source: { kind: 'enemy', template, level },
    side,
    active: true,
    x,
    y,
    hp,
    maxHp: hp,
    weapon: step.weapon,
    durability,
    counters: {},
    downed: null,
    stoodUpUsed: false,
    hasMoved: false,
    hasActed: false,
    moved: 0,
    actions: [],
    playerId: null,
    status: 'ready',
    behavior: 'attack',
    start: [x, y],
  }
}

/**
 * Auras with a chance ("Regieanweisung", E-123): at the start of the own phase each unit of the side rolls once
 * with the highest chance of its auras; if the roll succeeds, these auras take effect until the next roll.
 */
export function auraRolls(c: Content, gameState: GameState, side: Side, rng: Rng): GameEvent | null {
  const rolls: Extract<GameEvent, { type: 'aura/rolled' }>['rolls'] = []
  for (const q of Object.values(gameState.units)) {
    if (!q.active || q.side !== side) continue
    const u = combatUnit(c, gameState, q.id)
    let best: { chance: number; fx: SkillEffect } | null = null
    for (const fx of u.effects ?? []) {
      if (fx.type !== 'aura' || !fx.chance) continue
      const chance = chanceOf(fx.chance, u.stats)
      if (!best || chance > best.chance) best = { chance, fx }
    }
    if (!best) continue
    if (q.downed) {
      if (q.auraActive) rolls.push({ id: q.id, ability: abilityWith(c, best.fx), roll: 0, chance: 0, active: false })
      continue
    }
    const roll = rollD100(rng)
    rolls.push({ id: q.id, ability: abilityWith(c, best.fx), roll, chance: best.chance, active: roll <= best.chance })
  }
  return rolls.length ? { type: 'aura/rolled', rolls } : null
}

/** Name of the ability an effect belongs to. */
const abilityWith = (c: Content, fx: SkillEffect): string =>
  [...c.abilities.values()].find((f) => f.effects.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Aura'
