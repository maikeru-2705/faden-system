/**
 * What each viewer may see of the game state and the event log.
 *
 * The GM sees everything. Players do not get:
 * - reinforcements that have not arrived yet (including their secret trigger conditions),
 * - units on hidden fields of an exploration map (markers, enemies the group has not found yet),
 * - other players' characters before the GM has released them,
 * - whispers and GM-only chat not meant for them,
 * - encounters and maps that are not in play, and images of scenes not shown to them or of maps not in play.
 *
 * Map and content secrets (notes, hidden areas on the map itself) are handled where content is sent.
 */
import { own, type Content, type Encounter, type GameMap, type Scene, type TermsChange, type Plugin } from '@faden/content'
import type { PluginActionInfo } from '@faden/game'
import { apply, hiddenTilesMap, mapInFog, type GameEvent, type GameState, type StoredEvent, type UnitState } from '@faden/game'
import type { Me } from './auth.ts'

export interface Viewer {
  role: 'gm' | 'player'
  id: string | null
}

/** Fields of the current exploration map the group has not uncovered yet ("x,y"). */
/** How many log entries a client gets with the state. */
export const LOG_LENGTH = 300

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
  const { chronicleDrafts: _drafts, chapters: _chapters, ...rest } = gameState
  // Hidden chronicle entries and the GM's drafts stay with the GM
  return { ...rest, units, characters, ...(gameState.chronicle ? { chronicle: gameState.chronicle.filter((e) => !e.hidden) } : {}) }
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
      return units.length === ev.units.length ? e : { ...e, event: { ...ev, units } as GameEvent }
    }
    case 'marker/placed':
      return unitVisible(ev.unit, hiddenFields(gameState, content)) ? e : null
    case 'plugin/effects': {
      // Script errors are for the GM; changes to units players cannot see stay hidden
      if (ev.error) return null
      const hidden = hiddenFields(gameState, content)
      const changes = ev.changes.filter((x) => {
        const u = gameState.units[x.id]
        return !u || unitVisible(u, hidden)
      })
      if (!changes.length && !ev.messages.length && !ev.from) return null
      return changes.length === ev.changes.length ? e : { ...e, event: { ...ev, changes } }
    }
    case 'chapters/changed':
    case 'chronicle/drafted':
    case 'chronicle/draft_gone':
      return null
    case 'chronicle/added':
      return ev.entry.hidden ? null : e
    case 'chronicle/edited':
    case 'chronicle/removed':
      // Judged against the state now: a hidden entry's changes stay hidden (a reveal reaches the player as a fresh state)
      return gameState.chronicle?.find((x) => x.id === ev.id)?.hidden ? null : e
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

/** Players see no GM notes (E-68) and only the scene currently shown to them (E-102). */
export function projectContentFor(
  me: Me,
  gameState: GameState,
  content: Content,
  pluginActions: readonly PluginActionInfo[] = [],
): {
  maps: GameMap[]
  encounters: Encounter[]
  scenes: Scene[]
  abilities: unknown[]
  combatArts: unknown[]
  weapons: unknown[]
  items: unknown[]
  characters: unknown[]
  enemies: unknown[]
  categories: unknown[]
  classes: unknown[]
  /** The campaign's own plugins (players get them without the rule script). */
  plugins: Plugin[]
  /** Actions the switched-on plugins' rule scripts offer. */
  pluginActions: readonly PluginActionInfo[]
  packs: readonly string[]
  terms: TermsChange
} {
  const maps = [...content.maps.values()]
  const encounters = [...content.encounters.values()]
  // Everyone needs custom abilities and arts (arc, prediction); they are not GM secrets
  // The same goes for heir and enemy values from the workshop (status image, prediction, arcs)
  const rules = {
    abilities: own(content.abilities, content.fromPlugins),
    combatArts: own(content.combatArts, content.fromPlugins),
    // Own weapons and items are needed by everyone too (inventory, attack forecast)
    weapons: own(content.weapons),
    items: own(content.items),
    characters: [...content.characters.values()],
    enemies: [...content.enemies.values()],
    categories: [...content.categories.values()],
    // The GM's classes (changed built-in ones and new ones): everyone plays with them
    classes: [...content.classes.values()].filter((k) => content.ownClasses.has(k.id)),
    plugins: content.ownPlugins.map((p) => (me.role === 'gm' ? p : { ...p, rules: undefined })),
    pluginActions,
    packs: content.packs,
    terms: content.ownTerms,
  }
  if (me.role === 'gm') return { maps, encounters, scenes: [...content.scenes.values()], ...rules }
  const shown = sceneShownTo(me, gameState) ? content.scenes.get(gameState.scene!.id) : undefined
  // Only what is in play: the running encounter and the maps on the table. What the GM has prepared for later stays hidden.
  const running = encounters.filter((b) => b.id === gameState.encounter)
  const inPlay = mapsInPlay(gameState)
  for (const b of running) inPlay.add(b.map)
  // Exploration maps in fog (E-132): zones that the running encounter refers to stay
  const needed = new Set(running.flatMap((b) => [...b.startZones, ...b.victory.flatMap((s) => (s.kind === 'reach_tile' ? [s.zone] : []))]))
  const revealed = (id: string) => (gameState.exploration?.map === id ? gameState.exploration.revealed : [])
  return {
    ...rules,
    // Players only learn about battle dialogue (E-133) once it is running
    enemies: rules.enemies.map((g) => ({ ...(g as object), dialogues: [] })),
    scenes: shown ? [{ ...shown, note: undefined, script: undefined }] : [],
    maps: maps
      .filter((k) => inPlay.has(k.id))
      .map((k) => mapInFog(k, revealed(k.id), needed))
      .map((k) => ({
        ...k,
        template: undefined,
        templateAlignment: undefined,
        objects: k.objects.map(({ hint: _h, ...o }) => o),
        // Zones stay (encounters refer to them), only the GM hints are dropped
        zones: k.zones.map(({ hint: _h, ...z }) => z),
      })),
    encounters: running.map((b) => ({
      ...b,
      rules: [],
      old5e: undefined,
      // The GM's own wording of the objective may contain spoilers; players get the visible objective (`victory`)
      victoryCondition: '',
      enemies: b.enemies.map(({ note: _n, dialogues: _g, ...g }) => g),
      reinforcement: publicReinforcement(b),
    })),
  }
}

/** Whether the scene currently shown is shown to this viewer (E-102). */
function sceneShownTo(me: Viewer, gameState: GameState): boolean {
  const scene = gameState.scene
  return !!scene && (me.role === 'gm' || scene.on === null || (me.id !== null && scene.on.includes(me.id)))
}

/** The maps on the table: the one being fought or explored on. */
function mapsInPlay(gameState: GameState): Set<string> {
  return new Set([gameState.map, gameState.exploration?.map].filter((id): id is string => !!id))
}

/**
 * Players do not learn when, where or how many reinforcements come. One thing must stay: a target the visible
 * objective names ("defeat X") that only arrives as reinforcement, because the content check looks for it in the
 * encounter. It stays as a placeholder without its round, count or tiles.
 */
function publicReinforcement(b: Encounter): Encounter['reinforcement'] {
  const present = new Set(b.enemies.map((g) => g.template))
  const targets = new Set(b.victory.flatMap((s) => (s.kind === 'defeat_target' && !present.has(s.template) ? [s.template] : [])))
  const out: Encounter['reinforcement'] = []
  for (const template of targets) {
    const v = b.reinforcement.find((x) => x.template === template)
    if (v) out.push({ round: 1, template, level: v.level, count: 1, tiles: [], zone: b.startZones[0] })
  }
  return out
}

/**
 * Whether this viewer may fetch the image with this key. Players get no image of a scene that is not shown to
 * them and no image of a map that is not in play; portraits are open to everyone in the campaign.
 */
export function imageVisibleFor(me: Viewer, key: string, gameState: GameState): boolean {
  if (me.role === 'gm') return true
  const scene = /^szene_(.+)$/.exec(key)?.[1]
  if (scene !== undefined) return sceneShownTo(me, gameState) && gameState.scene!.id === scene
  const map = /^karte_(.+)$/.exec(key)?.[1]
  if (map !== undefined) return mapsInPlay(gameState).has(map)
  return true
}

/** The image list (key → version) as this viewer may see it. */
export function projectImagesFor(me: Viewer, images: Record<string, number>, gameState: GameState): Record<string, number> {
  if (me.role === 'gm') return images
  return Object.fromEntries(Object.entries(images).filter(([key]) => imageVisibleFor(me, key, gameState)))
}

/**
 * Whether these events change which content a player may see, so everyone needs the content again: a
 * scene shown or ended (only those entitled get its text, E-102), an area uncovered, exploration started or
 * ended, or an encounter started or ended (players only get the running encounter and the maps in play).
 */
export function changesVisibleContent(added: readonly StoredEvent[]): boolean {
  return added.some(({ event: { type } }) => {
    if (type.startsWith('scene/') || type.startsWith('area/')) return true
    if (type === 'exploration/started' || type === 'exploration/ended') return true
    return type === 'encounter/started' || type === 'encounter/ended'
  })
}
