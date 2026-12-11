/**
 * Brücke zwischen Spielzustand und Regelkern: Kampfeinheiten, Bewegung, Reichweiten.
 */
import { attackCells, manhattan, reachableCells, type CombatBonus, type CombatUnit, type SkillEffect, type Stats, type Weapon } from '@faden/rules'
import { enemyUnit, characterUnit, movementGrid, talismanAbilities, terrainAt, characterWeapons, toWeapon, type Content, type GameMap } from '@faden/content'
import { occupancy, isPredictable, type UnitState, type GameState } from './state.ts'
import { hasStatus } from './zustaende.ts'
import type { GameEvent } from './events.ts'

const get = <T>(m: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = m.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/**
 * Waffen, die die Einheit führen kann: Inventar und gelernte Zauber der Figur (ohne aufgebrauchte Zauber, E-121)
 * bzw. Waffen der Gegnerlinie.
 */
export function weaponsOf(c: Content, e: UnitState): string[] {
  if (e.source.kind === 'character') {
    const f = get(c.characters, e.source.id, 'Figur')
    return characterWeapons(c, f, e.inventory ?? f.inventory).filter((id) => !spellsUsedUp(c, e, id))
  }
  const g = get(c.enemies, e.source.template, 'Gegner')
  return [...new Set(g.line.map((l) => l.weapon))]
}

/** Kampftechniken einer Figur (Gegner haben keine). */
export function artsOf(c: Content, e: UnitState): string[] {
  return e.source.kind === 'character' ? [...get(c.characters, e.source.id, 'Figur').combatArts] : []
}

/**
 * Bewegung der Einheit (01 §4.1): Klasse + Mov-Fähigkeiten + Mov-Auren, dann Zustände:
 * Erstarrung 2+ und beschwert halbieren, festgesetzt/handlungsunfähig/Erstarrung 4 → 0, Tiergestalt +1 (04 §1, E-99, E-119).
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
  if (e.downed || e.torpor >= 4 || hasStatus(e, 'rooted') || hasStatus(e, 'incapacitated')) return 0
  let mov = classId.mov
  for (const fx of baseUnitOf(c, e).effects ?? []) if (fx.type === 'movement' && fx.mov) mov += fx.mov
  if (gameState) mov += aurasEffect(c, gameState, e.id, baseUnitOf(c, e).tags).mov
  mov = Math.max(0, mov)
  return e.torpor >= 2 || hasStatus(e, 'burdened') ? Math.floor(mov / 2) : mov
}

/** Restbewegung nach einer Aktion (Canto, E-99): größte `restbewegung` der Fähigkeiten, sonst 0. */
export function remainingMoveOf(c: Content, e: UnitState): number {
  let rest = 0
  for (const fx of baseUnitOf(c, e).effects ?? []) if (fx.type === 'movement' && fx.remainingMove) rest = Math.max(rest, fx.remainingMove)
  return rest
}

/** Kann diese Einheit als Verteidiger nicht kontern? (Erstarrung 3+, beschwert, handlungsunfähig – 04 §1, E-99) */
export const withoutCounter = (z: UnitState): boolean => !!z.everywhere || z.torpor >= 3 || hasStatus(z, 'burdened') || hasStatus(z, 'incapacitated')

/** Distanz für einen Angriff: gegen Einheiten, die überall stehen (E-124), die kürzeste Reichweite der Waffe. */
export function combatDistance(c: Content, gameState: GameState, from: UnitState, target: UnitState, weaponId: string): number {
  if (!target.everywhere) return manhattan(from, target)
  return Math.max(1, range(c, gameState, from.id, weaponId)[0])
}

/** Zauber einer Figur ohne Nutzungen mehr in dieser Begegnung (E-121). Gegnerzauber verbrauchen sich nicht. */
export function spellsUsedUp(c: Content, e: UnitState, id: string): boolean {
  const w = c.weapons.get(id)
  return !!w?.spell && w.uses > 0 && e.source.kind === 'character' && (e.durability[id] ?? w.uses) <= 0
}

/** Zauber einer Figur: Nutzungen übrig / je Begegnung, sonst null. */
export function spellUses(c: Content, e: UnitState, id: string): { rest: number; max: number } | null {
  const w = c.weapons.get(id)
  if (!w?.spell || w.uses <= 0 || e.source.kind !== 'character') return null
  return { rest: e.durability[id] ?? w.uses, max: w.uses }
}

/** Waffe mit Haltbarkeit 0: Mt und Hit halbiert (E-13). */
function wornOut(w: Weapon, rest: number | undefined, usesMax: number): Weapon {
  if (usesMax > 0 && rest !== undefined && rest <= 0) return { ...w, mt: Math.floor(w.mt / 2), hit: Math.floor(w.hit / 2) }
  return w
}

/** Grund-Einheit (Daten, ohne Spielzustand) – zwischengespeichert, weil Auren sie für jeden Nachbarn brauchen. */
const baseCache = new WeakMap<Content, Map<string, CombatUnit>>()
function baseUnitOf(c: Content, e: UnitState): CombatUnit {
  let m = baseCache.get(c)
  if (!m) baseCache.set(c, (m = new Map()))
  // Talismane im Inventar (Brams Laterne) gehören zur Grund-Einheit
  const inventory = e.source.kind === 'character' ? (e.inventory ?? c.characters.get(e.source.id)?.inventory ?? []) : []
  const talis = talismanAbilities(c, inventory)
  const key = e.source.kind === 'character' ? `f:${e.source.id}:${talis.join(',')}` : `g:${e.source.template}:${e.source.level}`
  let u = m.get(key)
  if (!u)
    m.set(key, (u = e.source.kind === 'character' ? characterUnit(c, e.source.id, { inventory: inventory }) : enemyUnit(c, e.source.template, e.source.level)))
  return u
}

/**
 * Auren anderer Einheiten auf dieser Einheit (E-83): Verbündete bzw. Gegner im Radius, nie auf sich selbst,
 * nicht von Einheiten am Boden; mit `zielTags` nur auf Einheiten mit einem dieser Tags.
 */
export function aurasBonus(c: Content, gameState: GameState, id: string, tags: readonly string[]): Partial<CombatBonus> {
  return aurasEffect(c, gameState, id, tags).bonus
}

/** Alles, was Auren auf eine Einheit bewirken: Kampfboni, Mov, Zustandsschutz (E-83, E-99). `selbst`: wirkt auch auf die Quelle. */
export function aurasEffect(c: Content, gameState: GameState, id: string, tags: readonly string[]) {
  const e = gameState.units[id]!
  const out = { bonus: {} as Partial<CombatBonus>, stats: {} as Partial<Stats>, mov: 0, protection: { minus: 0, immune: [] as string[] } }
  for (const q of Object.values(gameState.units)) {
    if (!q.active || q.downed) continue
    const d = manhattan(q, e)
    for (const fx of baseUnitOf(c, q).effects ?? []) {
      if (fx.type !== 'aura' || d > fx.radius) continue
      // Auren mit Chance nur, wenn sie zu Beginn der Phase ausgelöst haben (E-123)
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
  return out
}

/**
 * Kampfeinheit für den Regelkern aus dem Spielzustand:
 * Werte aus den Daten, dazu aktuelle HP, Gelände unter der Einheit, Erstarrung, „vorhersehbar“, Bewegung.
 */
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
  // Aufgebrauchter Zauber: keine Waffe (kein Angriff, kein Gegenangriff); sonst abgenutzte Waffe halbiert
  const weapon = u.weapon && w ? (spellsUsedUp(c, e, weaponEntry) ? null : wornOut(u.weapon, e.durability[weaponEntry], w.uses)) : u.weapon
  const tags = e.torpor >= 1 ? [...u.tags, 'torpid'] : u.tags
  const inCloud = gameState.clouds?.some((w) => w.tiles.includes(`${e.x},${e.y}`)) ?? false
  const bonus: Partial<CombatBonus> = { ...u.bonus, hit: (u.bonus?.hit ?? 0) + (e.torpor >= 1 ? -10 : 0) + (inCloud ? -10 : 0) }
  const auras = aurasEffect(c, gameState, id, tags)
  for (const [k, v] of Object.entries(auras.bonus) as [keyof CombatBonus, number][]) bonus[k] = (bonus[k] ?? 0) + v
  // Werte aus Auren („Bindung“, „Barriere“, „Mutiger Beistand“) und gestärkt („Besonderer Tanz“: Dex/Spd +3)
  const stats = { ...u.stats }
  for (const [k, v] of Object.entries(auras.stats) as [keyof Stats, number][]) stats[k] = Math.max(0, stats[k] + v)
  // Je Sieg in dieser Begegnung („Beschleunigen“, E-123)
  if (e.victories)
    for (const fx of u.effects ?? [])
      if (fx.type === 'per_victory') for (const [k, v] of Object.entries(fx.stats) as [keyof Stats, number][]) stats[k] += Math.min(fx.max, v * e.victories)
  if (hasStatus(e, 'empowered')) {
    stats.dex += 3
    stats.spd += 3
  }
  // Wer jemanden trägt, hat halbe Spd und Dex (01 §3.2)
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

/** Regel-Effekt: Ziel kann nicht kontern (für Verteidiger mit Erstarrung 3+, 04 §1). */
export const NO_COUNTER: SkillEffect = { type: 'rule', rule: 'no_enemy_counter' }

/** Felder, auf denen die Einheit ihren Zug beenden kann, mit Kosten. */
export function moveRange(c: Content, gameState: GameState, id: string): Map<string, number> {
  const e = gameState.units[id]
  // Nach der Aktion nur noch die Restbewegung (Canto, E-99)
  const canto = !!e && e.hasActed && (e.rest ?? 0) > 0
  if (!e || !gameState.map || (!canto && (e.hasMoved || e.hasActed))) return new Map(e ? [[`${e.x},${e.y}`, 0]] : [])
  const occupiedSet = occupancy(gameState, id)
  // Geschlossene Türen sperren das Feld für alle
  const doors = closedDoors(c, gameState)
  // Kampf auf einer Erkundungskarte (E-132): Spieler ziehen nicht in verdeckte Bereiche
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

/** Felder der noch verdeckten Bereiche einer Karte ("x,y"). */
export function hiddenTilesMap(map: Pick<GameMap, 'zones'>, revealed: readonly string[]): Set<string> {
  const out = new Set<string>()
  const onto = new Set(revealed)
  for (const z of map.zones) if (z.kind === 'area' && !onto.has(z.id)) for (const [x, y] of z.tiles) out.add(`${x},${y}`)
  // Was in einem aufgedeckten Bereich liegt, bleibt sichtbar, auch wenn ein verdeckter Bereich es überlappt
  for (const z of map.zones) if (z.kind === 'area' && onto.has(z.id)) for (const [x, y] of z.tiles) out.delete(`${x},${y}`)
  return out
}

/** Felder mit geschlossenen, noch nicht geöffneten Türen ("x,y"). */
export function closedDoors(c: Content, gameState: GameState): Set<string> {
  const k = gameState.map ? c.maps.get(gameState.map) : undefined
  const out = new Set<string>()
  for (const o of k?.objects ?? []) if (o.kind === 'door' && o.closed) out.add(`${o.tile[0]},${o.tile[1]}`)
  for (const f of gameState.opened ?? []) out.delete(f)
  return out
}

/** Reichweite [min, max] einer Waffe inkl. Reichweiten-Fähigkeiten der Einheit. */
export function range(c: Content, gameState: GameState, id: string, weaponId?: string): [number, number] {
  const u = combatUnit(c, gameState, id, weaponId)
  if (!u.weapon) return [0, 0]
  let plus = 0
  for (const fx of u.effects ?? []) if (fx.type === 'range' && fx.weaponType.includes(u.weapon.type)) plus += fx.plus
  return [u.weapon.range[0], u.weapon.range[1] + plus]
}

/** Felder, die die Einheit von ihren erreichbaren Feldern aus mit irgendeiner ihrer Waffen angreifen kann. */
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

/** Bedrohungsbereich aller aktiven Gegner einer Seite (ignoriert „schon bewegt“). */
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

/** Canto (E-99): Wer `restbewegung` hat, darf nach der Aktion noch so viele Felder ziehen. */
export function remainingAfterAction(c: Content, e: UnitState): GameEvent[] {
  const rest = remainingMoveOf(c, e)
  return rest > 0 ? [{ type: 'unit/rest', id: e.id, rest }] : []
}

/** Felder, auf die die Einheit von ihren erreichbaren Feldern aus einen Stab oder Heilzauber wirken kann (grün auf der Karte). */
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
 * Wen die Einheit von ihrem Feld aus mit einem Stab heilen kann – und wenn niemand, warum nicht.
 * Stäbe heilen nur andere; Ziele: verwundet oder am Boden.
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
  if (targets.length) return { targets: targets, reason: null, hasStaff: true }
  const rw = area.map(({ s, range: [min, max] }) => `${c.weapons.get(s)?.name ?? s} ${min === max ? min : `${min}–${max}`}`).join(', ')
  const reason = wounded.length
    ? `Niemand Verwundetes in Reichweite (${rw}). Verwundet: ${wounded.map((u) => `${u.name} ${u.hp}/${u.maxHp}, ${manhattan(e, u)} Felder entfernt`).join('; ')}.`
    : e.hp < e.maxHp
      ? 'Stäbe und Heilzauber heilen nur andere, nicht den Heiler selbst. Sonst ist niemand verwundet.'
      : 'Niemand ist verwundet.'
  return { targets: targets, reason: reason, hasStaff: true }
}
