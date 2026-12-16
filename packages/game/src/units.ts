/**
 * Bridge between game state and rules core: combat units, movement, ranges.
 */
import { attackCells, manhattan, reachableCells, type CombatBonus, type CombatUnit, type SkillEffect, type Stats, type Weapon } from '@faden/rules'
import { counterEffects } from './counters.ts'
import { enemyUnit, characterUnit, movementGrid, talismanAbilities, terrainAt, characterWeapons, toWeapon, type Content, type GameMap } from '@faden/content'
import { occupancy, isPredictable, type UnitState, type GameState } from './state.ts'
import { hasStatus } from './statuses.ts'
import type { GameEvent } from './events.ts'

const get = <T>(m: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = m.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/**
 * Weapons the unit can wield: the character's inventory and learned spells (excluding used-up spells, E-121)
 * or the weapons of the enemy line.
 */
export function weaponsOf(c: Content, e: UnitState): string[] {
  if (e.source.kind === 'character') {
    const f = get(c.characters, e.source.id, 'Figur')
    return characterWeapons(c, f, e.inventory ?? f.inventory).filter((id) => !spellsUsedUp(c, e, id))
  }
  const g = get(c.enemies, e.source.template, 'Gegner')
  return [...new Set(g.line.map((l) => l.weapon))]
}

/** Combat arts of a character (enemies have none). */
export function artsOf(c: Content, e: UnitState): string[] {
  return e.source.kind === 'character' ? [...get(c.characters, e.source.id, 'Figur').combatArts] : []
}

/**
 * Movement of the unit (01 §4.1): class + Mov abilities + Mov auras, then statuses:
 * counters (e.g. torpor) and burdened halve, immobilized/incapacitated/counter "no move" → 0 (04 §1, E-99, E-119).
 */
export function movOfUnit(c: Content, e: UnitState, gameState?: GameState): number {
  const classId =
    e.source.kind === 'character'
      ? get(c.classes, get(c.characters, e.source.id, 'Figur').path.at(-1)!, 'Klasse')
      : (() => {
          const g = get(c.enemies, e.source.template, 'Gegner')
          const step = [...g.line].reverse().find((l) => l.fromLevel <= (e.source as { level: number }).level) ?? g.line[0]!
          return get(c.classes, step.classId, 'Klasse')
        })()
  const counters = counterEffects(c, e)
  if (e.downed || counters.noMove || hasStatus(e, 'rooted') || hasStatus(e, 'incapacitated')) return 0
  let mov = classId.mov
  for (const fx of baseUnitOf(c, e).effects ?? []) if (fx.type === 'movement' && fx.mov) mov += fx.mov
  if (gameState) mov += aurasEffect(c, gameState, e.id, baseUnitOf(c, e).tags).mov
  mov = Math.max(0, mov)
  return counters.moveHalved || hasStatus(e, 'burdened') ? Math.floor(mov / 2) : mov
}

/** Remaining movement after an action (Canto, E-99): largest `restbewegung` among the abilities, otherwise 0. */
export function remainingMoveOf(c: Content, e: UnitState): number {
  let rest = 0
  for (const fx of baseUnitOf(c, e).effects ?? []) if (fx.type === 'movement' && fx.remainingMove) rest = Math.max(rest, fx.remainingMove)
  return rest
}

/** Can this unit not counter as a defender? (a counter level such as torpor 3, burdened, incapacitated – 04 §1, E-99) */
export const withoutCounter = (c: Pick<Content, 'counters'>, z: UnitState): boolean =>
  !!z.everywhere || counterEffects(c, z).noCounter || hasStatus(z, 'burdened') || hasStatus(z, 'incapacitated')

/** Distance for an attack: against units that stand everywhere (E-124), the weapon's shortest range. */
export function combatDistance(c: Content, gameState: GameState, from: UnitState, target: UnitState, weaponId: string): number {
  if (!target.everywhere) return manhattan(from, target)
  return Math.max(1, range(c, gameState, from.id, weaponId)[0])
}

/** Spells of a character with no uses left in this encounter (E-121). Enemy spells are not used up. */
export function spellsUsedUp(c: Content, e: UnitState, id: string): boolean {
  const w = c.weapons.get(id)
  return !!w?.spell && w.uses > 0 && e.source.kind === 'character' && (e.durability[id] ?? w.uses) <= 0
}

/** Spells of a character: uses left / per encounter, otherwise null. */
export function spellUses(c: Content, e: UnitState, id: string): { rest: number; max: number } | null {
  const w = c.weapons.get(id)
  if (!w?.spell || w.uses <= 0 || e.source.kind !== 'character') return null
  return { rest: e.durability[id] ?? w.uses, max: w.uses }
}

/** Weapon with durability 0: Mt and Hit halved (E-13). */
function wornOut(w: Weapon, rest: number | undefined, usesMax: number): Weapon {
  if (usesMax > 0 && rest !== undefined && rest <= 0) return { ...w, mt: Math.floor(w.mt / 2), hit: Math.floor(w.hit / 2) }
  return w
}

/** Base unit (data, without game state) – cached because auras need it for every neighbor. */
const baseCache = new WeakMap<Content, Map<string, CombatUnit>>()
function baseUnitOf(c: Content, e: UnitState): CombatUnit {
  let m = baseCache.get(c)
  if (!m) baseCache.set(c, (m = new Map()))
  // Talismans in the inventory (Bram's lantern) belong to the base unit
  const inventory = e.source.kind === 'character' ? (e.inventory ?? c.characters.get(e.source.id)?.inventory ?? []) : []
  const talis = talismanAbilities(c, inventory)
  const key = e.source.kind === 'character' ? `f:${e.source.id}:${talis.join(',')}` : `g:${e.source.template}:${e.source.level}`
  let u = m.get(key)
  if (!u) m.set(key, (u = e.source.kind === 'character' ? characterUnit(c, e.source.id, { inventory }) : enemyUnit(c, e.source.template, e.source.level)))
  return u
}

/**
 * Auras of other units on this unit (E-83): allies or enemies in radius, never on themselves,
 * not from units on the ground; with `zielTags` only on units with one of these tags.
 */
export function aurasBonus(c: Content, gameState: GameState, id: string, tags: readonly string[]): Partial<CombatBonus> {
  return aurasEffect(c, gameState, id, tags).bonus
}

/**
 * Everything the units around do to a unit: auras of others (combat bonuses, stats, Mov, status protection; E-83, E-99;
 * `self`: also affects the source) and its own "per unit nearby" effects.
 */
export function aurasEffect(c: Content, gameState: GameState, id: string, tags: readonly string[]) {
  const e = gameState.units[id]!
  const out = { bonus: {} as Partial<CombatBonus>, stats: {} as Partial<Stats>, mov: 0, protection: { minus: 0, immune: [] as string[] } }
  for (const q of Object.values(gameState.units)) {
    if (!q.active || q.downed) continue
    const d = manhattan(q, e)
    for (const fx of baseUnitOf(c, q).effects ?? []) {
      if (fx.type !== 'aura' || d > fx.radius) continue
      // Auras with a chance only if they triggered at the start of the phase (E-123)
      if (fx.chance && !q.auraActive) continue
      if (q.id === id && !fx.self) continue
      const fits = fx.target === 'allies' ? q.side === e.side : q.side !== e.side
      if (!fits) continue
      if (fx.targetTags && !fx.targetTags.some((t) => tags.includes(t))) continue
      for (const [k, v] of Object.entries(fx.bonus) as [keyof CombatBonus, number][]) out.bonus[k] = (out.bonus[k] ?? 0) + v
      for (const [k, v] of Object.entries(fx.stats ?? {}) as [keyof Stats, number][]) out.stats[k] = (out.stats[k] ?? 0) + v
      out.mov += fx.mov ?? 0
      out.protection.minus += fx.protection?.minus ?? 0
      out.protection.immune.push(...(fx.protection?.immune ?? []))
    }
  }
  if (e.active && !e.downed)
    for (const fx of baseUnitOf(c, e).effects ?? []) {
      if (fx.type !== 'per_nearby') continue
      const near = Object.values(gameState.units).filter(
        (q) => q.id !== id && q.active && !q.downed && (fx.who === 'allies' ? q.side === e.side : q.side !== e.side) && manhattan(q, e) <= fx.radius,
      ).length
      const n = fx.max === undefined ? near : Math.min(near, fx.max)
      if (!n) continue
      for (const [k, v] of Object.entries(fx.bonus ?? {}) as [keyof CombatBonus, number][]) out.bonus[k] = (out.bonus[k] ?? 0) + v * n
      for (const [k, v] of Object.entries(fx.stats ?? {}) as [keyof Stats, number][]) out.stats[k] = (out.stats[k] ?? 0) + v * n
    }
  return out
}

/**
 * Combat unit for the rules core from the game state:
 * values from the data, plus current HP, terrain under the unit, counters, "predictable", movement.
 */
import { bondBonus } from './bonds.ts'

export function combatUnit(c: Content, gameState: GameState, id: string, weaponId?: string): CombatUnit {
  const e = gameState.units[id]
  if (!e) throw new Error(`Einheit ${id} nicht gefunden`)
  const map = gameState.map ? get(c.maps, gameState.map, 'Karte') : null
  const g = map ? terrainAt(c, map, e.x, e.y) : undefined
  const terrain = g ? { avoid: g.bonus.avoid, def: g.bonus.def, res: g.bonus.res } : undefined
  const weaponEntry = weaponId ?? e.weapon
  const opts = { weapon: weaponEntry, ...(terrain ? { terrain } : {}), ...(e.inventory ? { inventory: e.inventory } : {}) }
  const u = e.source.kind === 'character' ? characterUnit(c, e.source.id, opts) : enemyUnit(c, e.source.template, e.source.level, opts)
  const w = c.weapons.get(weaponEntry)
  // Used-up spell: no weapon (no attack, no counterattack); otherwise a worn weapon is halved
  const weapon = u.weapon && w ? (spellsUsedUp(c, e, weaponEntry) ? null : wornOut(u.weapon, e.durability[weaponEntry], w.uses)) : u.weapon
  const counters = counterEffects(c, e)
  const tags = counters.tags.length ? [...u.tags, ...counters.tags.filter((t) => !u.tags.includes(t))] : u.tags
  const cloudHit = gameState.clouds?.find((w) => w.tiles.includes(`${e.x},${e.y}`))?.hit ?? 0
  const bonus: Partial<CombatBonus> = { ...u.bonus, hit: (u.bonus?.hit ?? 0) + counters.hit + cloudHit }
  const auras = aurasEffect(c, gameState, id, tags)
  for (const [k, v] of Object.entries(auras.bonus) as [keyof CombatBonus, number][]) bonus[k] = (bonus[k] ?? 0) + v
  for (const [k, v] of Object.entries(bondBonus(gameState, id)) as [keyof CombatBonus, number][]) bonus[k] = (bonus[k] ?? 0) + v
  // Values from auras ("Bindung", "Barriere", "Mutiger Beistand") and empowered ("Besonderer Tanz": Dex/Spd +3)
  const stats = { ...u.stats }
  for (const [k, v] of Object.entries(auras.stats) as [keyof Stats, number][]) stats[k] = Math.max(0, stats[k] + v)
  // Per victory in this encounter ("Beschleunigen", E-123)
  if (e.victories)
    for (const fx of u.effects ?? [])
      if (fx.type === 'per_victory') for (const [k, v] of Object.entries(fx.stats) as [keyof Stats, number][]) stats[k] += Math.min(fx.max, v * e.victories)
  if (hasStatus(e, 'empowered')) {
    stats.dex += 3
    stats.spd += 3
  }
  // Whoever carries someone has half Spd and Dex (01 §3.2)
  const carries = e.carries ? { spd: Math.floor(stats.spd / 2), dex: Math.floor(stats.dex / 2) } : {}
  return {
    ...u,
    name: e.name,
    weapon,
    maxHp: e.maxHp,
    stats: { ...stats, hp: e.hp, ...carries },
    moved: e.moved,
    predictable: isPredictable(e),
    tags,
    bonus,
    ...(auras.protection.minus || auras.protection.immune.length ? { statusProtection: auras.protection } : {}),
  }
}

/** Rule effect: target cannot counter (for defenders whose counters forbid it, 04 §1). */
export const NO_COUNTER: SkillEffect = { type: 'rule', rule: 'no_enemy_counter' }

/** Tiles on which the unit can end its turn, with costs. */
export function moveRange(c: Content, gameState: GameState, id: string): Map<string, number> {
  const e = gameState.units[id]
  // After the action only the remaining movement (Canto, E-99)
  const canto = !!e && e.hasActed && (e.rest ?? 0) > 0
  if (!e || !gameState.map || (!canto && (e.hasMoved || e.hasActed))) return new Map(e ? [[`${e.x},${e.y}`, 0]] : [])
  const occupiedSet = occupancy(gameState, id)
  // Closed doors block the tile for everyone
  const doors = closedDoors(c, gameState)
  // Fight on an exploration map (E-132): players do not move into hidden areas
  const map = gameState.exploration ? c.maps.get(gameState.exploration.map) : undefined
  const hidden = map && gameState.exploration ? hiddenTilesMap(map, gameState.exploration.revealed) : []
  const occ =
    e.side === 'player'
      ? { enemies: new Set([...occupiedSet.enemies, ...doors, ...hidden]), allies: occupiedSet.player }
      : { enemies: new Set([...occupiedSet.player, ...doors]), allies: occupiedSet.enemies }
  const kind = combatUnit(c, gameState, id).movement
  const mov = canto ? Math.min(e.rest ?? 0, movOfUnit(c, e, gameState)) : movOfUnit(c, e, gameState)
  return reachableCells(movementGrid(c, gameState.map), { x: e.x, y: e.y }, mov, kind, occ)
}

/** Tiles of the still hidden areas of a map ("x,y"). */
export function hiddenTilesMap(map: Pick<GameMap, 'zones'>, revealed: readonly string[]): Set<string> {
  const out = new Set<string>()
  const onto = new Set(revealed)
  for (const z of map.zones) if (z.kind === 'area' && !onto.has(z.id)) for (const [x, y] of z.tiles) out.add(`${x},${y}`)
  // What lies in a revealed area stays visible even if a hidden area overlaps it
  for (const z of map.zones) if (z.kind === 'area' && onto.has(z.id)) for (const [x, y] of z.tiles) out.delete(`${x},${y}`)
  return out
}

/** Tiles with closed, not yet opened doors ("x,y"). */
export function closedDoors(c: Content, gameState: GameState): Set<string> {
  const k = gameState.map ? c.maps.get(gameState.map) : undefined
  const out = new Set<string>()
  for (const o of k?.objects ?? []) if (o.kind === 'door' && o.closed) out.add(`${o.tile[0]},${o.tile[1]}`)
  for (const f of gameState.opened ?? []) out.delete(f)
  return out
}

/** Range [min, max] of a weapon including the unit's range abilities. */
export function range(c: Content, gameState: GameState, id: string, weaponId?: string): [number, number] {
  const u = combatUnit(c, gameState, id, weaponId)
  if (!u.weapon) return [0, 0]
  let plus = 0
  for (const fx of u.effects ?? []) if (fx.type === 'range' && fx.weaponType.includes(u.weapon.type)) plus += fx.plus
  return [u.weapon.range[0], u.weapon.range[1] + plus]
}

/** Tiles the unit can attack with any of its weapons from its reachable tiles. */
export function attackRange(c: Content, gameState: GameState, id: string): Set<string> {
  const e = gameState.units[id]
  if (!e || !gameState.map) return new Set()
  const map = get(c.maps, gameState.map, 'Karte')
  const stand = e.hasMoved ? [`${e.x},${e.y}`] : [...moveRange(c, gameState, id).keys()]
  const out = new Set<string>()
  for (const wid of weaponsOf(c, e)) {
    const w = c.weapons.get(wid)
    if (!w || w.kind === 'staff') continue
    for (const f of attackCells({ width: map.rows[0]!.length, height: map.rows.length }, stand, range(c, gameState, id, wid))) out.add(f)
  }
  return out
}

/** Threat area of all active enemies of a side (ignores "already moved"). */
export function threat(c: Content, gameState: GameState, side: UnitState['side']): Set<string> {
  const out = new Set<string>()
  for (const e of Object.values(gameState.units)) {
    if (e.side !== side || !e.active || e.downed) continue
    const fresh = { ...gameState, units: { ...gameState.units, [e.id]: { ...e, hasMoved: false, hasActed: false, moved: 0 } } }
    for (const f of attackRange(c, fresh, e.id)) out.add(f)
  }
  return out
}

export const dist = (a: UnitState, b: UnitState) => manhattan(a, b)

export { toWeapon }

/** Canto (E-99): whoever has `restbewegung` may still move that many tiles after the action. */
export function remainingAfterAction(c: Content, e: UnitState): GameEvent[] {
  const rest = remainingMoveOf(c, e)
  return rest > 0 ? [{ type: 'unit/rest', id: e.id, rest }] : []
}

/** Tiles the unit can reach with a staff or healing spell from its reachable tiles (green on the map). */
export function staffRange(c: Content, gameState: GameState, id: string): Set<string> {
  const e = gameState.units[id]
  if (!e || !gameState.map) return new Set()
  const map = get(c.maps, gameState.map, 'Karte')
  const stand = e.hasMoved ? [`${e.x},${e.y}`] : [...moveRange(c, gameState, id).keys()]
  const out = new Set<string>()
  for (const wid of weaponsOf(c, e)) {
    if (c.weapons.get(wid)?.kind !== 'staff') continue
    for (const f of attackCells({ width: map.rows[0]!.length, height: map.rows.length }, stand, range(c, gameState, id, wid))) out.add(f)
  }
  return out
}

/**
 * Whom the unit can heal with a staff from its tile – and if no one, why not.
 * Staves only heal others; targets: wounded or on the ground.
 */
export function healTargetsOf(
  c: Content,
  gameState: GameState,
  id: string,
): { targets: Array<{ staff: string; target: UnitState }>; reason: string | null; hasStaff: boolean } {
  const e = gameState.units[id]
  if (!e) return { targets: [], reason: null, hasStaff: false }
  const staves = weaponsOf(c, e).filter((w) => c.weapons.get(w)?.kind === 'staff')
  if (!staves.length) return { targets: [], reason: null, hasStaff: false }
  const allies = Object.values(gameState.units).filter((u) => u.active && u.side === e.side && u.id !== e.id)
  const wounded = allies.filter((u) => u.hp < u.maxHp || u.downed)
  const area = staves.map((s) => ({ s, range: range(c, gameState, id, s) }))
  const targets = area.flatMap(({ s, range: [min, max] }) =>
    wounded.filter((u) => manhattan(e, u) >= min && manhattan(e, u) <= max).map((u) => ({ staff: s, target: u })),
  )
  if (targets.length) return { targets, reason: null, hasStaff: true }
  const rw = area.map(({ s, range: [min, max] }) => `${c.weapons.get(s)?.name ?? s} ${min === max ? min : `${min}–${max}`}`).join(', ')
  const reason = wounded.length
    ? `Niemand Verwundetes in Reichweite (${rw}). Verwundet: ${wounded.map((u) => `${u.name} ${u.hp}/${u.maxHp}, ${manhattan(e, u)} Felder entfernt`).join('; ')}.`
    : e.hp < e.maxHp
      ? 'Stäbe und Heilzauber heilen nur andere, nicht den Heiler selbst. Sonst ist niemand verwundet.'
      : 'Niemand ist verwundet.'
  return { targets, reason, hasStaff: true }
}
