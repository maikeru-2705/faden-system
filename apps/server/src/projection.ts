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
  rolle: 'sl' | 'spieler'
  id: string | null
}

/** Fields of the current exploration map the group has not uncovered yet ("x,y"). */
function hiddenFields(gameState: GameState, content: Content): ReadonlySet<string> {
  const exploration = gameState.erkundung
  if (!exploration) return new Set()
  const mapId = gameState.karte ?? exploration.karte
  if (mapId !== exploration.karte) return new Set()
  const map = content.karten.get(mapId)
  return map ? hiddenTilesMap(map, exploration.aufgedeckt) : new Set()
}

function unitVisible(u: UnitState, hidden: ReadonlySet<string>): boolean {
  if (u.status === 'wartet_auf_einsatz') return false
  // Heroes always stay visible (the GM may have moved one into a hidden area)
  if (u.quelle.kind === 'figur') return true
  return !hidden.has(`${u.x},${u.y}`)
}

const characterVisible = (viewer: Viewer, f: { besitzer: string | null; status: string }) => f.besitzer === viewer.id || f.status === 'freigegeben'

/** The game state as this viewer may see it. */
export function projectStateFor(viewer: Viewer, gameState: GameState, content: Content): GameState {
  if (viewer.rolle === 'sl') return gameState
  const hidden = hiddenFields(gameState, content)
  const units: GameState['einheiten'] = {}
  for (const [id, u] of Object.entries(gameState.einheiten)) if (unitVisible(u, hidden)) units[id] = u
  const characters: GameState['figuren'] = {}
  for (const [id, f] of Object.entries(gameState.figuren)) if (characterVisible(viewer, f)) characters[id] = f
  return { ...gameState, einheiten: units, figuren: characters }
}

/**
 * One stored event as this viewer may see it, judged against the current state: `null` if they may not
 * see it at all, otherwise the event (with hidden units removed from it).
 */
export function projectEventFor(viewer: Viewer, e: StoredEvent, gameState: GameState, content: Content): StoredEvent | null {
  if (viewer.rolle === 'sl') return e
  const ev = e.ereignis
  switch (ev.typ) {
    case 'chat':
      if (ev.nurSl) return ev.vonId === viewer.id ? e : null
      if (ev.an) return ev.vonId === viewer.id || (viewer.id !== null && ev.an.includes(viewer.id)) ? e : null
      return e
    case 'begegnung/gestartet':
    case 'erkundung/gestartet': {
      const hidden = hiddenFields(gameState, content)
      const units = ev.einheiten.filter((u) => unitVisible(u, hidden))
      return units.length === ev.einheiten.length ? e : { ...e, ereignis: { ...ev, einheiten: units } as GameEvent }
    }
    case 'marke/gesetzt':
      return unitVisible(ev.einheit, hiddenFields(gameState, content)) ? e : null
    case 'figur/eingereicht':
      return ev.besitzer === viewer.id || gameState.figuren[ev.figur]?.status === 'freigegeben' ? e : null
    default: {
      // Other character events: hidden while the character is someone else's unreleased draft
      const character = ev.typ.startsWith('figur/') ? (ev as { figur?: unknown }).figur : undefined
      const f = typeof character === 'string' ? gameState.figuren[character] : undefined
      return f && !characterVisible(viewer, f) ? null : e
    }
  }
}

export function projectLogFor(viewer: Viewer, log: readonly StoredEvent[], gameState: GameState, content: Content): StoredEvent[] {
  if (viewer.rolle === 'sl') return [...log]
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
    const expected = events.reduce((s, e) => apply(s, e.ereignis), before)
    return comparable(expected) === comparable(after)
  } catch {
    return false
  }
}
