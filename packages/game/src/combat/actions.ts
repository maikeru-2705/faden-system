/**
 * Actions from 01 §3.2 (2c-3a, E-85 to E-87): use item, swap (free), rescue/set down,
 * interact (door, chest, lever) and abilities of type "Aktion" as a general button.
 */
import { manhattan } from '@faden/rules'
import { changeCounter, counterName, counterOf, outByCounter, outText } from '../counters.ts'
import { movementGrid, type Content } from '@faden/content'
import { type GameEvent, type Support } from '../events.ts'
import { closedDoors, combatUnit, remainingAfterAction } from '../units.ts'
import { cloudAt, cloudRoll } from './areas.ts'
import type { Rng } from '@faden/shared'
import { abilityAvailable, useAbility, hasEffect } from './abilities.ts'
import { canAct, type UnitState, type GameState } from '../state.ts'
import { MAX_INVENTORY } from '../characters/commands.ts'
import { type Actor, type Result, fail, ok } from '../result.ts'
import { apply } from '../reducer/index.ts'

export type ActionCommand =
  | { type: 'use_item'; id: string; item: string; target?: string }
  | { type: 'swap'; id: string; withValue: string; give?: number; take?: number }
  | { type: 'rescue'; id: string; target: string }
  | { type: 'drop'; id: string; x: number; y: number }
  | { type: 'interact'; id: string; x: number; y: number }
  | { type: 'use_ability'; id: string; ability: string; target?: string; used?: boolean }
  | { type: 'unit_item'; id: string; item: string }
  | { type: 'support'; id: string; target: string; kind: Support }

export const ACTION_COMMANDS: ReadonlySet<string> = new Set(['use_item', 'swap', 'rescue', 'drop', 'interact', 'use_ability', 'unit_item', 'support'])

export const SUPPORT_NAMES: Record<Support, string> = {
  shove: 'Stoßen',
  reposition: 'Umstellen',
  swap_places: 'Platztausch',
  pull_back: 'Zurückziehen',
}

export const SUPPORT_TEXTS: Record<Support, string> = {
  shove: 'Schiebt einen benachbarten Verbündeten ein Feld weiter.',
  reposition: 'Setzt einen benachbarten Verbündeten auf die andere Seite.',
  swap_places: 'Tauscht den Platz mit einem benachbarten Verbündeten.',
  pull_back: 'Weicht ein Feld zurück und zieht den Verbündeten mit.',
}

/**
 * Supporting commands (E-110): what `e` can do with the adjacent ally `z` and
 * where each ends up. Targets must be free tiles the respective unit can enter (no chasms).
 */
export function supportTiles(
  c: Content,
  gameState: GameState,
  e: UnitState,
  z: UnitState,
  kind: Support,
): Array<{ id: string; x: number; y: number }> | string {
  if (!gameState.map) return 'Keine Karte.'
  if (z.id === e.id || !z.active || z.side !== e.side || manhattan(e, z) !== 1) return 'Nur mit einem benachbarten Verbündeten.'
  const grid = movementGrid(c, gameState.map)
  const doors = closedDoors(c, gameState)
  const free = (u: UnitState, x: number, y: number, except: string[]) =>
    x >= 0 &&
    y >= 0 &&
    x < grid.width &&
    y < grid.height &&
    !doors.has(`${x},${y}`) &&
    grid.costAt(x, y, combatUnit(c, gameState, u.id).movement) !== null &&
    !Object.values(gameState.units).some((o) => o.active && !except.includes(o.id) && o.x === x && o.y === y)
  const dx = z.x - e.x
  const dy = z.y - e.y
  const target = (u: UnitState, x: number, y: number, except: string[], reason: string) => (free(u, x, y, except) ? null : reason)
  let tiles: Array<{ id: string; x: number; y: number }>
  let no: string | null
  switch (kind) {
    case 'shove':
      tiles = [{ id: z.id, x: z.x + dx, y: z.y + dy }]
      no = target(z, z.x + dx, z.y + dy, [z.id], `Hinter ${z.name} ist kein freies Feld.`)
      break
    case 'reposition':
      tiles = [{ id: z.id, x: e.x - dx, y: e.y - dy }]
      no = target(z, e.x - dx, e.y - dy, [z.id], `Hinter ${e.name} ist kein freies Feld.`)
      break
    case 'swap_places':
      tiles = [
        { id: e.id, x: z.x, y: z.y },
        { id: z.id, x: e.x, y: e.y },
      ]
      no = target(e, z.x, z.y, [e.id, z.id], `${e.name} kann dort nicht stehen.`) ?? target(z, e.x, e.y, [e.id, z.id], `${z.name} kann dort nicht stehen.`)
      break
    case 'pull_back':
      tiles = [
        { id: e.id, x: e.x - dx, y: e.y - dy },
        { id: z.id, x: e.x, y: e.y },
      ]
      no =
        target(e, e.x - dx, e.y - dy, [e.id], `Hinter ${e.name} ist kein freies Feld.`) ??
        target(z, e.x, e.y, [e.id, z.id], `${z.name} kann dort nicht stehen.`)
      break
  }
  return no ?? tiles
}

/** All supporting commands `e` can currently perform (for the command menu). */
export function possibleSupports(
  c: Content,
  gameState: GameState,
  e: UnitState,
): Array<{ kind: Support; target: UnitState; tiles: Array<{ id: string; x: number; y: number }> }> {
  const out: Array<{ kind: Support; target: UnitState; tiles: Array<{ id: string; x: number; y: number }> }> = []
  if (e.carries) return out
  for (const z of Object.values(gameState.units)) {
    if (!z.active || z.id === e.id || z.side !== e.side || manhattan(e, z) !== 1) continue
    for (const kind of Object.keys(SUPPORT_NAMES) as Support[]) {
      const f = supportTiles(c, gameState, e, z, kind)
      if (typeof f !== 'string') out.push({ kind, target: z, tiles: f })
    }
  }
  return out
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Inventory of the unit (on the unit during the encounter, otherwise from the data). */
export function inventoryOf(c: Content, e: UnitState): string[] {
  if (e.inventory) return e.inventory
  return e.source.kind === 'character' ? [...(c.characters.get(e.source.id)?.inventory ?? [])] : []
}

/** Abilities of type "Aktion" the unit has (for the general button). */
export function actionAbilities(c: Content, gameState: GameState, id: string): string[] {
  const u = combatUnit(c, gameState, id)
  const ids: string[] = []
  for (const f of c.abilities.values()) {
    if (!f.effects.some((x) => x.type === 'action')) continue
    const actions = f.effects.filter((x) => x.type === 'action').map((x) => (x as { action: string }).action)
    if ((u.effects ?? []).some((x) => x.type === 'action' && actions.includes(x.action))) ids.push(f.id)
  }
  return ids
}

const canOpenLocks = (c: Content, gameState: GameState, id: string) =>
  (combatUnit(c, gameState, id).effects ?? []).some((x) => x.type === 'action' && x.action === 'schloss_oeffnen')

/** Free tiles around (x, y) the unit can enter, nearest first (up to distance `max`). */
export function freeTilesNear(c: Content, gameState: GameState, e: UnitState, x: number, y: number, max = 1): Array<[number, number]> {
  if (!gameState.map) return []
  const grid = movementGrid(c, gameState.map)
  const kind = combatUnit(c, gameState, e.id).movement
  const occupied = new Set(
    Object.values(gameState.units)
      .filter((u) => u.active && u.id !== e.id)
      .map((u) => `${u.x},${u.y}`),
  )
  const out: Array<[number, number]> = []
  for (let r = 1; r <= max; r++) {
    for (let dx = -r; dx <= r; dx++) {
      const dy = r - Math.abs(dx)
      for (const [fx, fy] of dy === 0
        ? [[x + dx, y]]
        : [
            [x + dx, y + dy],
            [x + dx, y - dy],
          ]) {
        if (fx! < 0 || fy! < 0 || fx! >= grid.width || fy! >= grid.height) continue
        if (occupied.has(`${fx},${fy}`) || grid.costAt(fx!, fy!, kind) === null) continue
        out.push([fx!, fy!])
      }
    }
  }
  return out
}

/**
 * If a carrying unit falls (on the ground or defeated), the carried one lands on the nearest free tile
 * (no action). Called after a fight with the resulting state.
 */
export function dropCarried(c: Content, gameState: GameState, ids: string[]): GameEvent[] {
  const out: GameEvent[] = []
  for (const id of ids) {
    const t = gameState.units[id]
    if (!t?.carries || (t.active && !t.downed)) continue
    const g = gameState.units[t.carries]
    if (!g) continue
    const tile = freeTilesNear(c, gameState, g, t.x, t.y, 4)[0]
    if (tile) out.push({ type: 'unit/dropped', from: t.id, target: g.id, x: tile[0], y: tile[1], action: false })
  }
  return out
}

// ── Commands ──────────────────────────────────────────────────────────────────

export function actionCommand(c: Content, gameState: GameState, actor: Actor, b: ActionCommand, rng: Rng): Result {
  const control = (e: UnitState): string | null => {
    if (actor.role === 'gm') return null
    if (e.side !== 'player' || e.playerId !== actor.id) return `${e.name} wird nicht von dir gesteuert.`
    if (gameState.phase !== 'player') return 'Es ist Gegnerphase.'
    return null
  }
  const act = (id: string): UnitState | string => {
    const e = gameState.units[id]
    if (!e) return 'Diese Einheit gibt es nicht.'
    const s = control(e)
    if (s) return s
    if (!canAct(c, e)) return `${e.name} kann nicht handeln.`
    if (e.hasActed) return `${e.name} hat in dieser Phase schon gehandelt.`
    return e
  }
  const neighbour = (e: UnitState, z: UnitState) => manhattan(e, z) === 1

  switch (b.type) {
    case 'use_item': {
      const e = act(b.id)
      if (typeof e === 'string') return fail(e)
      const g = c.items.get(b.item)
      if (!g || !inventoryOf(c, e).includes(g.id)) return fail(`${e.name} hat keinen ${g?.name ?? 'solchen Gegenstand'}.`)
      if (g.kind !== 'consumable') return fail(`${g.name} benutzt man beim Interagieren (Tür, Truhe).`)
      const rest = (e.charges?.[g.id] ?? g.charges) - 1
      if (rest < 0) return fail(`${g.name} ist leer.`)
      const z = b.target ? gameState.units[b.target] : e
      if (!z || z.side !== e.side || !z.active) return fail('Nur für dich selbst oder einen benachbarten Verbündeten.')
      if (z.id !== e.id && !neighbour(e, z)) return fail(`${z.name} steht nicht neben ${e.name}.`)
      const w = g.effect
      let hp = z.hp
      let counters = z.counters
      let standsUp = false
      if (w.heal !== undefined) {
        if (z.downed) {
          if (z.stoodUpUsed) return fail(`${z.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
          if (outByCounter(c, z)) return fail(outText(c, z))
          standsUp = true
          hp = Math.max(1, w.heal === 'voll' ? z.maxHp : Math.min(z.maxHp, w.heal))
        } else {
          if (z.hp >= z.maxHp && !w.counterMinus) return fail(`${z.name} hat volle HP.`)
          hp = w.heal === 'voll' ? z.maxHp : Math.min(z.maxHp, z.hp + w.heal)
        }
      }
      if (w.counterMinus) {
        const { counter, amount } = w.counterMinus
        if (counterOf(z, counter) <= 0 && w.heal === undefined) return fail(`${z.name} hat keine ${counterName(c, counter)}.`)
        counters = changeCounter(c, z, counter, -amount)
      }
      return ok({ type: 'item/used', from: e.id, target: z.id, item: g.id, rest, hpAfter: hp, counters: counters ?? {}, standsUp })
    }

    case 'swap': {
      // Free: before the action, as often as you like (01 §3.2)
      const e = gameState.units[b.id]
      const z = gameState.units[b.withValue]
      if (!e || !z) return fail('Diese Einheit gibt es nicht.')
      const s = control(e)
      if (s) return fail(s)
      if (e.hasActed) return fail(`${e.name} hat schon gehandelt.`)
      if (z.side !== e.side || !z.active || !e.active || z.downed || e.downed) return fail('Tauschen geht nur mit einem stehenden Verbündeten.')
      if (!neighbour(e, z)) return fail(`${z.name} steht nicht neben ${e.name}.`)
      const invA = [...inventoryOf(c, e)]
      const invB = [...inventoryOf(c, z)]
      const usesA = { ...(e.charges ?? {}) }
      const usesB = { ...(z.charges ?? {}) }
      const shift = (from: string[], after: string[], lv: Record<string, number>, ln: Record<string, number>, i: number) => {
        const [x] = from.splice(i, 1)
        if (!x) return false
        after.push(x)
        if (x in lv) {
          ln[x] = lv[x]!
          delete lv[x]
        }
        return true
      }
      const ga = b.give !== undefined ? invA[b.give] : undefined
      const nb = b.take !== undefined ? invB[b.take] : undefined
      if (b.give === undefined && b.take === undefined) return fail('Nichts zu tauschen.')
      if ((b.give !== undefined && !ga) || (b.take !== undefined && !nb)) return fail('Diesen Gegenstand gibt es nicht.')
      if (ga && !nb && invB.length >= MAX_INVENTORY) return fail(`${z.name} hat keinen Platz mehr.`)
      if (nb && !ga && invA.length >= MAX_INVENTORY) return fail(`${e.name} hat keinen Platz mehr.`)
      // Take first, then give (indices refer to the state before)
      if (nb) shift(invB, invA, usesB, usesA, b.take!)
      if (ga) shift(invA, invB, usesA, usesB, b.give!)
      const weaponAfter = (inv: string[], old: string) => (inv.includes(old) ? old : (inv.find((x) => c.weapons.has(x)) ?? old))
      return ok({
        type: 'unit/swapped',
        a: e.id,
        b: z.id,
        inventoryA: invA,
        inventoryB: invB,
        chargesA: usesA,
        chargesB: usesB,
        weaponA: weaponAfter(invA, e.weapon),
        weaponB: weaponAfter(invB, z.weapon),
      })
    }

    case 'rescue': {
      const e = act(b.id)
      if (typeof e === 'string') return fail(e)
      const z = gameState.units[b.target]
      if (!z || z.side !== e.side || !z.active) return fail('Retten geht nur bei einem Verbündeten auf der Karte.')
      if (!neighbour(e, z)) return fail(`${z.name} steht nicht neben ${e.name}.`)
      if (e.carries) return fail(`${e.name} trägt schon jemanden.`)
      if (z.carries) return fail(`${z.name} trägt selbst jemanden.`)
      return ok({ type: 'unit/rescued', from: e.id, target: z.id })
    }

    case 'support': {
      const e = act(b.id)
      if (typeof e === 'string') return fail(e)
      if (e.carries) return fail(`${e.name} trägt gerade jemanden.`)
      const z = gameState.units[b.target]
      if (!z) return fail('Dieses Ziel gibt es nicht.')
      const tiles = supportTiles(c, gameState, e, z, b.kind)
      if (typeof tiles === 'string') return fail(`${SUPPORT_NAMES[b.kind]}: ${tiles}`)
      const relocated: GameEvent = { type: 'unit/relocated', from: e.id, target: z.id, kind: b.kind, tiles }
      // Whoever enters a cloud in the process rolls as when moving
      let after = apply(gameState, relocated)
      const clouds: GameEvent[] = []
      for (const f of tiles) {
        const u = gameState.units[f.id]!
        const w = cloudAt(gameState, f.x, f.y)
        if (!w || cloudAt(gameState, u.x, u.y)?.id === w.id) continue
        const evs = cloudRoll(c, after, w, after.units[f.id]!, rng, 'betreten')
        for (const ev of evs) after = apply(after, ev)
        clouds.push(...evs)
      }
      return ok(relocated, ...clouds, ...remainingAfterAction(c, e))
    }

    case 'drop': {
      const e = act(b.id)
      if (typeof e === 'string') return fail(e)
      if (!e.carries) return fail(`${e.name} trägt niemanden.`)
      const g = gameState.units[e.carries]!
      const free = freeTilesNear(c, gameState, g, e.x, e.y, 1)
      if (!free.some(([x, y]) => x === b.x && y === b.y)) return fail('Dort kann niemand abgesetzt werden (frei, benachbart, betretbar).')
      return ok({ type: 'unit/dropped', from: e.id, target: g.id, x: b.x, y: b.y, action: true })
    }

    case 'interact': {
      const e = act(b.id)
      if (typeof e === 'string') return fail(e)
      const k = gameState.map ? c.maps.get(gameState.map) : undefined
      const o = k?.objects.find((x) => x.tile[0] === b.x && x.tile[1] === b.y)
      if (!o || !['door', 'chest', 'lever'].includes(o.kind)) return fail('Hier gibt es nichts zu öffnen.')
      if (manhattan(e, { x: b.x, y: b.y }) > 1) return fail(`${o.name} ist zu weit weg (benachbart oder darauf).`)
      if (gameState.opened.includes(`${b.x},${b.y}`)) return fail(`${o.name} ist schon ${o.kind === 'lever' ? 'umgelegt' : 'offen'}.`)
      if (o.kind === 'door' && !o.closed) return fail(`${o.name} ist nicht geschlossen.`)
      let used: { item: string; rest: number } | undefined
      if (o.locked && !canOpenLocks(c, gameState, e.id)) {
        const inv = inventoryOf(c, e)
        const fitting = (id: string) => {
          const g = c.items.get(id)
          return g?.kind === 'key_item' && (g.key === 'all' || g.key === o.kind)
        }
        const medium = inv.find(fitting) ?? inv.find((id) => c.items.get(id)?.kind === 'lockpick')
        if (!medium) return fail(`${o.name} ist verschlossen: Schlüssel, Dietrich oder „Schlösser öffnen“ nötig.`)
        const g = c.items.get(medium)!
        used = { item: medium, rest: (e.charges?.[medium] ?? g.charges) - 1 }
      }
      const ev: Extract<GameEvent, { type: 'object/opened' }> = {
        type: 'object/opened',
        from: e.id,
        x: b.x,
        y: b.y,
        kind: o.kind,
        ...(used ? { used } : {}),
      }
      if (o.kind === 'chest' && o.content) {
        const place = inventoryOf(c, e).length - (used && used.rest <= 0 ? 1 : 0) < MAX_INVENTORY
        ev.item = o.content
        ev.into = place ? 'inventory' : 'konvoi'
      }
      return ok(ev)
    }

    case 'unit_item': {
      if (actor.role !== 'gm') return fail('Das darf nur die Spielleitung.')
      const e = gameState.units[b.id]
      if (!e) return fail('Diese Einheit gibt es nicht.')
      if (!c.items.has(b.item) && !c.weapons.has(b.item)) return fail('Unbekannter Gegenstand.')
      if (inventoryOf(c, e).length >= MAX_INVENTORY) return fail(`${e.name} hat keinen Platz mehr (höchstens ${MAX_INVENTORY}).`)
      return ok({ type: 'unit/item', id: e.id, item: b.item, charges: c.items.get(b.item)?.charges ?? 0 })
    }
    case 'use_ability': {
      const used = b.used ?? true
      const e = used ? act(b.id) : gameState.units[b.id]
      if (!e) return fail('Diese Einheit gibt es nicht.')
      if (typeof e === 'string') return fail(e)
      if (!used) {
        const s = control(e)
        if (s) return fail(s)
      }
      if (!actionAbilities(c, gameState, e.id).includes(b.ability)) return fail(`${e.name} hat diese Fähigkeit nicht.`)
      // With real effect (E-98): always the unit's action
      if (hasEffect(c, b.ability)) {
        const h = act(b.id)
        if (typeof h === 'string') return fail(h)
        const w = useAbility(c, gameState, h, b.ability, b.target, rng)
        if (typeof w === 'string') return fail(w)
        return ok(w, ...remainingAfterAction(c, h))
      }
      const locked = abilityAvailable(c, gameState, e, b.ability)
      if (locked) return fail(`${c.abilities.get(b.ability)!.name}: ${locked}.`)
      if (b.target && !gameState.units[b.target]) return fail('Dieses Ziel gibt es nicht.')
      return ok({ type: 'action/used', from: e.id, ability: b.ability, ...(b.target ? { target: b.target } : {}), used })
    }
  }
}
