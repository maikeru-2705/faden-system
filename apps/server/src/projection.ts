/**
 * What each viewer may see of the game state and the event log.
 *
 * The GM sees everything. Players do not get:
 * - reinforcements that have not arrived yet (including their secret trigger conditions),
 * - units on hidden fields of an exploration map (markers, enemies the group has not found yet),
 * - other players' characters before the GM has released them,
 * - whispers and GM-only chat not meant for them.
 *
 * Map and content secrets (notes, hidden areas on the map itself) are handled where content is sent.
 */
import type { Content } from '@faden/content'
import { apply, hiddenTilesMap, type UnitState, type GameEvent, type StoredEvent, type GameState } from '@faden/game'

export interface Viewer {
  role: 'gm' | 'player'
  id: string | null
}

/** Fields of the current exploration map the group has not uncovered yet ("x,y"). */
function hiddenFields(gameState: GameState, content: Content): ReadonlySet<string> {
  const exploration = gameState.exploration
  if (!exploration) return new Set()
  const mapId = gameState.map ?? exploration.map
  if (mapId !== exploration.map) return new Set()
  const map = content.maps.get(mapId)
  return map ? hiddenTilesMap(map, exploration.revealed) : new Set()
}

function unitVisible(u: UnitState, hidden: ReadonlySet<string>): boolean {
  if (u.status === 'awaiting_deployment') return false
  // Heroes always stay visible (the GM may have moved one into a hidden area)
  if (u.source.kind === 'character') return true
  return !hidden.has(`${u.x},${u.y}`)
}

const characterVisible = (viewer: Viewer, f: { owner: string | null; status: string }) => f.owner === viewer.id || f.status === 'released'

/** The game state as this viewer may see it. */
export function projectStateFor(viewer: Viewer, gameState: GameState, content: Content): GameState {
  if (viewer.role === 'gm') return gameState
  const hidden = hiddenFields(gameState, content)
  const units: GameState['units'] = {}
  for (const [id, u] of Object.entries(gameState.units)) if (unitVisible(u, hidden)) units[id] = u
  const characters: GameState['characters'] = {}
  for (const [id, f] of Object.entries(gameState.characters)) if (characterVisible(viewer, f)) characters[id] = f
  return { ...gameState, units: units, characters: characters }
}

/**
 * One stored event as this viewer may see it, judged against the current state: `null` if they may not
 * see it at all, otherwise the event (with hidden units removed from it).
 */
export function projectEventFor(viewer: Viewer, e: StoredEvent, gameState: GameState, content: Content): StoredEvent | null {
  if (viewer.role === 'gm') return e
  const ev = e.event
  switch (ev.type) {
    case 'chat':
      if (ev.gmOnly) return ev.fromId === viewer.id ? e : null
      if (ev.on) return ev.fromId === viewer.id || (viewer.id !== null && ev.on.includes(viewer.id)) ? e : null
      return e
    case 'encounter/started':
    case 'exploration/started': {
      const hidden = hiddenFields(gameState, content)
      const units = ev.units.filter((u) => unitVisible(u, hidden))
      return units.length === ev.units.length ? e : { ...e, event: { ...ev, units: units } as GameEvent }
    }
    case 'marker/placed':
      return unitVisible(ev.unit, hiddenFields(gameState, content)) ? e : null
    case 'character/submitted':
      return ev.owner === viewer.id || gameState.characters[ev.character]?.status === 'released' ? e : null
    default: {
      // Other character events: hidden while the character is someone else's unreleased draft
      const character = ev.type.startsWith('character/') ? (ev as { character?: unknown }).character : undefined
      const f = typeof character === 'string' ? gameState.characters[character] : undefined
      return f && !characterVisible(viewer, f) ? null : e
    }
  }
}

export function projectLogFor(viewer: Viewer, log: readonly StoredEvent[], gameState: GameState, content: Content): StoredEvent[] {
  if (viewer.role === 'gm') return [...log]
  const out: StoredEvent[] = []
  for (const e of log) {
    const p = projectEventFor(viewer, e, gameState, content)
    if (p) out.push(p)
  }
  return out
}

/** State comparison for the "does the client still agree" check; the event counter may differ (hidden chat). */
const comparable = (s: GameState) => JSON.stringify({ ...s, seq: 0 })

/**
 * Would a client holding `before` (already projected) end up at `after` (projected) by applying `events`?
 * If not, it must get the full state instead of the events.
 */
export function clientStaysInSync(before: GameState, events: readonly StoredEvent[], after: GameState): boolean {
  try {
    const expected = events.reduce((s, e) => apply(s, e.event), before)
    return comparable(expected) === comparable(after)
  } catch {
    return false
  }
}
