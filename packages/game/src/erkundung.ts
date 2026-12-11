/**
 * Erkundung (E-132): Die Gruppe zieht frei über eine Erkundungskarte, ohne Züge. Die SL deckt Bereiche auf,
 * setzt Marken und beginnt den Kampf dort, wo alle gerade stehen; danach geht die Erkundung weiter.
 */
import { reachableCells, type MovementType } from '@faden/rules'
import { characterUnit, movementGrid, terrainAt, type Content, type GameMap } from '@faden/content'
import type { Rng } from '@faden/shared'
import { apply, type GameEvent } from './events.ts'
import { closedDoors, combatUnit, hiddenTilesMap } from './einheiten.ts'
import { auraRolls } from './flaeche.ts'
import { exploredFree, SPONTANEOUS, type UnitState, type GameState } from './state.ts'

type Actor = { role: 'gm'; name: string } | { role: 'player'; id: string; name: string }
type Result = { ok: true; events: GameEvent[] } | { ok: false; error: string }
const ok = (...events: GameEvent[]): Result => ({ ok: true, events: events })
const error = (f: string): Result => ({ ok: false, error: f })

export type ExplorationCommand =
  | { type: 'start_exploration'; map: string; startZone?: string; participants?: string[] }
  | { type: 'explore_move'; id: string; x: number; y: number }
  | { type: 'reveal_area'; area: string; revealed: boolean }
  | { type: 'lock_exploration'; on: boolean }
  | { type: 'place_marker'; template: string; level: number; x: number; y: number; name?: string }
  | { type: 'place_marker'; character: string; x: number; y: number }
  | { type: 'remove_marker'; id: string }
  | { type: 'combat_here'; encounter?: string; starts: 'player' | 'enemy' }
  | { type: 'end_exploration' }

export const EXPLORATION_COMMANDS: ReadonlySet<string> = new Set([
  'start_exploration',
  'explore_move',
  'reveal_area',
  'lock_exploration',
  'place_marker',
  'remove_marker',
  'combat_here',
  'end_exploration',
])

/** Was Einheiten während der freien Erkundung tun dürfen (alles andere ist Kampf). */
export const ALLOWED_IN_EXPLORATION: ReadonlySet<string> = new Set(['interact', 'use_item', 'swap', 'unit_item', 'switch_weapon'])

const k = (x: number, y: number) => `${x},${y}`

/** Felder der noch verdeckten Bereiche der laufenden Erkundung ("x,y"). */
export function hiddenTiles(c: Content, gameState: GameState): Set<string> {
  const map = gameState.exploration ? c.maps.get(gameState.exploration.map) : undefined
  return map && gameState.exploration ? hiddenTilesMap(map, gameState.exploration.revealed) : new Set()
}

/**
 * Erkundungskarte, wie Spieler sie sehen (E-132): verdeckte Felder als „unbekannt“, ohne Objekte darauf;
 * verdeckte Bereiche heißen nur „Verdeckt“, andere Zonen zeigen nur sichtbare Felder.
 * `gebraucht`: Zonen, auf die Begegnungen verweisen (bleiben in jedem Fall).
 */
export function mapInFog(map: GameMap, revealed: readonly string[], needed: ReadonlySet<string> = new Set()): GameMap {
  if (map.kind !== 'exploration') return map
  const hidden = hiddenTilesMap(map, revealed)
  if (hidden.size === 0) return map
  const used = new Set(map.rows.join(''))
  const char = ['?', '¿', '~', '§', '°'].find((z) => !used.has(z) && !(z in map.legend)) ?? '?'
  const lines = map.rows.map((line, y) => [...line].map((ch, x) => (hidden.has(k(x, y)) ? char : ch)).join(''))
  const onto = new Set(revealed)
  const zones: GameMap['zones'] = []
  for (const z of map.zones) {
    if (z.kind === 'area') {
      zones.push(onto.has(z.id) ? z : { ...z, name: 'Verdeckt' })
      continue
    }
    const tiles = z.tiles.filter(([x, y]) => !hidden.has(k(x, y)))
    if (tiles.length) zones.push({ ...z, tiles: tiles })
    else if (needed.has(z.id)) zones.push(z)
  }
  return {
    ...map,
    legend: { ...map.legend, [char]: 'unbekannt' },
    rows: lines,
    objects: map.objects.filter((o) => !hidden.has(k(o.tile[0], o.tile[1]))),
    zones: zones,
  }
}

/**
 * Wohin kann die Einheit frei ziehen (E-132)? Wände, Abgründe, geschlossene Türen und die andere Seite sperren;
 * Spieler können nicht in verdeckte Bereiche (die SL schon).
 */
export function explorationRange(c: Content, gameState: GameState, id: string, asGm = false): Map<string, number> {
  const e = gameState.units[id]
  if (!e || !gameState.map) return new Map()
  const enemy = new Set<string>()
  const friends = new Set<string>()
  for (const u of Object.values(gameState.units)) {
    if (!u.active || u.id === id) continue
    ;(u.side === e.side ? friends : enemy).add(k(u.x, u.y))
  }
  const lock = new Set([...enemy, ...closedDoors(c, gameState), ...(asGm ? [] : hiddenTiles(c, gameState))])
  const kind = movementType(c, gameState, id)
  return reachableCells(movementGrid(c, gameState.map), { x: e.x, y: e.y }, 999, kind, { enemies: lock, allies: friends })
}

function movementType(c: Content, gameState: GameState, id: string): MovementType {
  try {
    return combatUnit(c, gameState, id).movement
  } catch {
    return 'infantry'
  }
}

/** Ist das Feld frei und begehbar (zu Fuß oder fliegend)? */
function tileFree(c: Content, gameState: GameState, mapId: string, x: number, y: number): boolean {
  const map = c.maps.get(mapId)
  if (!map) return false
  const t = terrainAt(c, map, x, y)
  if (!t || t.id === 'unbekannt' || Object.values(t.cost).every((v) => v === null)) return false
  if (closedDoors(c, gameState).has(k(x, y))) return false
  return !Object.values(gameState.units).some((u) => u.active && u.x === x && u.y === y)
}

/** Nächstes freies Feld (Breitensuche), falls das gewünschte besetzt ist. */
function nextFree(c: Content, gameState: GameState, mapId: string, x: number, y: number, occupied: Set<string>): [number, number] | null {
  const map = c.maps.get(mapId)!
  const h = map.rows.length
  const w = map.rows[0]!.length
  const seen = new Set([k(x, y)])
  const queue: Array<[number, number]> = [[x, y]]
  while (queue.length) {
    const [cx, cy] = queue.shift()!
    if (!occupied.has(k(cx, cy)) && tileFree(c, gameState, mapId, cx, cy)) return [cx, cy]
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(k(nx, ny))) continue
      seen.add(k(nx, ny))
      queue.push([nx, ny])
    }
  }
  return null
}

/** Bauteile aus befehle.ts (dort definiert; hier übergeben, um einen Ring-Import zu vermeiden). */
export interface Parts {
  defaultParticipants: (c: Content, gameState: GameState) => string[]
  heroUnits: (c: Content, gameState: GameState, ids: string[], tiles: Array<[number, number]>) => UnitState[] | string
  encounterEnemies: (c: Content, encounterId: string, gameState?: GameState) => UnitState[]
  newMarker: (c: Content, gameState: GameState, template: string, level: number, x: number, y: number, name?: string) => UnitState
}

export function explorationCommand(c: Content, gameState: GameState, actor: Actor, b: ExplorationCommand, rng: Rng, build: Parts): Result {
  const gm = actor.role === 'gm'
  if (!gm && b.type !== 'explore_move') return error('Das darf nur die Spielleitung.')
  switch (b.type) {
    case 'start_exploration': {
      if (gameState.encounter) return error('Erst die Begegnung beenden.')
      if (gameState.exploration) return error('Es läuft schon eine Erkundung.')
      const map = c.maps.get(b.map)
      if (!map) return error('Diese Karte gibt es nicht.')
      if (map.kind !== 'exploration') return error(`${map.name} ist eine Kampfkarte – Erkundung geht nur auf Erkundungskarten.`)
      const starts = map.zones.filter((z) => z.kind === 'start')
      const zone = b.startZone ? starts.find((z) => z.id === b.startZone) : starts[0]
      if (!zone) return error(b.startZone ? 'Diese Startzone gibt es auf der Karte nicht.' : 'Die Karte braucht eine Startzone.')
      const heroes = build.heroUnits(c, gameState, b.participants ?? build.defaultParticipants(c, gameState), zone.tiles)
      if (typeof heroes === 'string') return error(heroes)
      return ok({ type: 'exploration/started', map: map.id, units: heroes })
    }
    case 'explore_move': {
      if (!exploredFree(gameState)) return error(gameState.encounter ? 'Im Kampf wird mit Zügen gezogen.' : 'Gerade wird nicht erkundet.')
      const e = gameState.units[b.id]
      if (!e || !e.active) return error('Diese Einheit ist nicht auf der Karte.')
      if (!gm) {
        if (e.side !== 'player' || e.playerId !== actor.id) return error(`${e.name} wird nicht von dir gesteuert.`)
        if (gameState.exploration!.locked) return error('Die Spielleitung hat die Bewegung gerade angehalten.')
      }
      if (e.x === b.x && e.y === b.y) return error('Da steht die Figur schon.')
      if (!explorationRange(c, gameState, e.id, gm).has(k(b.x, b.y))) return error('Dorthin kommt die Figur nicht.')
      return ok({ type: 'unit/dragged', id: e.id, x: b.x, y: b.y })
    }
    case 'reveal_area': {
      if (!gameState.exploration) return error('Gerade wird nicht erkundet.')
      const z = c.maps.get(gameState.exploration.map)?.zones.find((x) => x.id === b.area && x.kind === 'area')
      if (!z) return error('Diesen Bereich gibt es nicht.')
      if (gameState.exploration.revealed.includes(z.id) === b.revealed)
        return error(b.revealed ? 'Der Bereich ist schon aufgedeckt.' : 'Der Bereich ist schon verdeckt.')
      return ok({ type: 'area/revealed', area: z.id, revealed: b.revealed })
    }
    case 'lock_exploration':
      if (!gameState.exploration) return error('Gerade wird nicht erkundet.')
      return ok({ type: 'exploration/locked', locked: b.on })
    case 'place_marker': {
      if (!exploredFree(gameState)) return error(gameState.encounter ? 'Im Kampf setzt die SL keine Marken.' : 'Gerade wird nicht erkundet.')
      if (!tileFree(c, gameState, gameState.exploration!.map, b.x, b.y)) return error('Das Feld ist besetzt oder nicht begehbar.')
      if ('character' in b) {
        if (gameState.units[`figur:${b.character}`]) return error('Die Figur ist schon auf der Karte.')
        const e = build.heroUnits(c, gameState, [b.character], [[b.x, b.y]])
        if (typeof e === 'string') return error(e)
        return ok({ type: 'marker/placed', unit: e[0]! })
      }
      const g = c.enemies.get(b.template)
      if (!g) return error('Diese Gegnervorlage gibt es nicht.')
      const level = Math.max(1, Math.min(50, Math.round(b.level)))
      return ok({ type: 'marker/placed', unit: build.newMarker(c, gameState, b.template, level, b.x, b.y, b.name?.trim() || undefined) })
    }
    case 'remove_marker': {
      if (!exploredFree(gameState)) return error('Marken entfernt die SL nur außerhalb des Kampfs.')
      if (!gameState.units[b.id]) return error('Diese Marke gibt es nicht.')
      return ok({ type: 'marker/removed', id: b.id })
    }
    case 'combat_here': {
      if (!exploredFree(gameState)) return error(gameState.encounter ? 'Es wird schon gekämpft.' : 'Gerade wird nicht erkundet.')
      const mapId = gameState.exploration!.map
      const units = Object.values(gameState.units).map((e) => ({ ...e }))
      if (b.encounter) {
        const enc = c.encounters.get(b.encounter)
        if (!enc) return error('Diese Begegnung gibt es nicht.')
        if (enc.map !== mapId) return error('Diese Begegnung gehört zu einer anderen Karte.')
        const occupied = new Set(units.filter((e) => e.active).map((e) => k(e.x, e.y)))
        for (const g of build.encounterEnemies(c, b.encounter, gameState)) {
          // Steht dort schon jemand, rückt der Gegner aufs nächste freie Feld
          if (g.active) {
            const f = nextFree(c, gameState, mapId, g.x, g.y, occupied)
            if (!f) continue
            g.x = f[0]
            g.y = f[1]
            g.start = [f[0], f[1]]
            occupied.add(k(f[0], f[1]))
          }
          units.push(g)
        }
      }
      if (!units.some((e) => e.active && e.side === 'enemy')) return error('Keine Gegner auf der Karte: erst Marken setzen oder eine Begegnung wählen.')
      if (!units.some((e) => e.active && e.side === 'player')) return error('Keine Helden auf der Karte.')
      // Bereiche, in denen gekämpft wird, deckt der Kampf auf
      const hidden = hiddenTiles(c, gameState)
      const map = c.maps.get(mapId)!
      const reveal = map.zones
        .filter((z) => z.kind === 'area' && !gameState.exploration!.revealed.includes(z.id))
        .filter((z) => z.tiles.some(([x, y]) => hidden.has(k(x, y)) && units.some((e) => e.active && e.x === x && e.y === y)))
        .map((z) => z.id)
      const start: GameEvent = {
        type: 'encounter/started',
        encounter: b.encounter ?? SPONTANEOUS,
        map: mapId,
        units: units,
        noRetreat: false,
        ...(b.starts === 'enemy' ? { starts: 'enemy' as const } : {}),
        ...(reveal.length ? { reveal: reveal } : {}),
      }
      const auras = auraRolls(c, apply(gameState, start), b.starts, rng)
      return ok(start, ...(auras ? [auras] : []))
    }
    case 'end_exploration':
      if (!gameState.exploration) return error('Gerade wird nicht erkundet.')
      if (gameState.encounter) return error('Erst den Kampf beenden.')
      return ok({ type: 'exploration/ended' })
  }
}

/** Volle HP der Helden auf der Erkundungskarte nach dem Lager (E-132). */
export function campHp(c: Content, gameState: GameState): Record<string, number> | undefined {
  if (!gameState.exploration) return undefined
  const hp: Record<string, number> = {}
  for (const e of Object.values(gameState.units)) if (e.source.kind === 'character') hp[e.id] = characterUnit(c, e.source.id).stats.hp
  return hp
}
