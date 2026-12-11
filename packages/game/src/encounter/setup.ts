/**
 * Setting up an encounter: the heroes and enemies it starts with, markers and their names.
 */
import { enemyUnit, characterUnit, characterWeapons, defaultWeapon, type Content } from '@faden/content'
import { type UnitState, type Side, type GameState } from '../state.ts'
import { maxHpWithWoundsOf, WOUND_LIMIT } from '../characters/rules.ts'

const ABBREVIATIONS: Record<string, string> = {
  geschriebener_soldat: 'GS',
  geschriebener_brecher: 'GB',
  vollstrecker: 'GV',
  gewissheitswaechter: 'GW',
  herold_der_stille: 'HS',
}
/** Abbreviation of an enemy template for the marker on the map. */
export const abbreviationOf = (template: string) => ABBREVIATIONS[template] ?? template.slice(0, 2).toUpperCase()

// ── Setting up an encounter ───────────────────────────────────────────────
/**
 * Who fights (E-74)? Without specification: all released player characters; if there are none, the prefabricated characters (heirs).
 * Companions (Lio, Jorin) are added by the GM by hand (E-129).
 */
export function defaultParticipants(c: Content, gameState: GameState): string[] {
  const pcs = Object.values(gameState.characters)
    .filter((f) => f.status === 'released' && (f.chapter?.wounds ?? 0) < WOUND_LIMIT)
    .map((f) => f.id)
  if (pcs.length) return pcs
  return [...c.characters.values()].filter((f) => !gameState.characters[f.id] && !f.companion).map((f) => f.id)
}

/** Basic frame of a unit. */
function baseUnit(
  id: string,
  name: string,
  abbreviation: string,
  side: Side,
  x: number,
  y: number,
  hp: number,
  weapon: string,
  source: UnitState['source'],
): UnitState {
  return {
    id,
    name,
    abbreviation: abbreviation,
    source: source,
    side: side,
    active: true,
    x,
    y,
    hp,
    maxHp: hp,
    weapon: weapon,
    durability: {},
    torpor: 0,
    downed: null,
    stoodUpUsed: false,
    hasMoved: false,
    hasActed: false,
    moved: 0,
    actions: [],
    playerId: null,
    status: 'ready',
  }
}

/** Hero units onto the tiles (encounter or exploration, E-132); chapter (E-100) and wounds count. */
export function heroUnits(c: Content, gameState: GameState, ids: string[], tiles: Array<[number, number]>): UnitState[] | string {
  if (ids.length === 0) return 'Niemand kämpft mit: erst eine Figur freigeben oder Teilnehmer wählen.'
  if (ids.length > tiles.length) return `Die Startzone hat nur ${tiles.length} Felder für ${ids.length} Figuren.`
  const characters = ids.map((id) => c.characters.get(id))
  if (characters.some((f) => !f)) return 'Unbekannte Figur unter den Teilnehmern.'
  const wounded = ids.find((id) => (gameState.characters[id]?.chapter?.wounds ?? 0) >= WOUND_LIMIT)
  if (wounded) return `${c.characters.get(wounded)!.name} hat ${WOUND_LIMIT} Wunden und kann bis zum Lager nicht kämpfen.`
  return (characters as NonNullable<(typeof characters)[number]>[]).map((f, i) => {
    const tile = tiles[i]!
    const u = characterUnit(c, f.id)
    const firstWeapon = defaultWeapon(c, f) ?? f.inventory[0]!
    const e = baseUnit(`figur:${f.id}`, f.name.split(' ')[0]!, f.name[0]!, 'player', tile[0], tile[1], u.stats.hp, firstWeapon, { kind: 'character', id: f.id })
    // Weapons in the inventory and learned spells (uses per encounter, E-121)
    for (const wid of characterWeapons(c, f)) e.durability[wid] = c.weapons.get(wid)?.uses ?? 0
    // Inventory and charges live on the unit during the encounter (swapping, consumption)
    e.inventory = [...f.inventory]
    const pc = gameState.characters[f.id]
    // Chapter (E-100): HP and durability since the last camp (torpor ends with the fight, E-128); wounds lower max HP
    if (pc?.chapter) {
      e.maxHp = maxHpWithWoundsOf(e.maxHp, pc.chapter.wounds)
      e.hp = Math.max(1, Math.min(e.maxHp, pc.chapter.hp))
      e.torpor = pc.chapter.torpor
      for (const [wid, rest] of Object.entries(pc.chapter.durability)) if (wid in e.durability && !c.weapons.get(wid)?.spell) e.durability[wid] = rest
    }
    e.charges = {}
    for (const id of f.inventory) {
      const g = c.items.get(id)
      if (g) e.charges[id] = pc?.charges?.[id] ?? g.charges
    }
    e.carries = null
    e.carriedBy = null
    e.playerId = gameState.assignment[f.id] ?? null
    return e
  })
}

/** Enemy unit from a template (encounter, marker on the exploration map). */
export function enemyUnitOf(c: Content, id: string, template: string, level: number, x: number, y: number, name: string): UnitState {
  const g = c.enemies.get(template)!
  const step = [...g.line].reverse().find((l) => l.fromLevel <= level) ?? g.line[0]!
  const hp = enemyUnit(c, template, level).stats.hp
  const e = baseUnit(id, name, abbreviationOf(template), 'enemy', x, y, hp, step.weapon, { kind: 'enemy', template: template, level: level })
  for (const wid of new Set(g.line.map((l) => l.weapon))) e.durability[wid] = c.weapons.get(wid)?.uses ?? 0
  if (g.barrier) e.barrier = { circles: g.barrier.circles, points: g.barrier.points, max: g.barrier.points, sealed: g.barrier.sealed }
  if (g.everywhere) e.everywhere = true
  return e
}

/** Next free enemy ID and name numbers when units are already on the map (E-132). */
function enemyCounter(gameState: GameState) {
  let idx = 1
  const counter: Record<string, number> = {}
  for (const e of Object.values(gameState.units)) {
    const m = /^g(\d+)$/.exec(e.id)
    if (m) idx = Math.max(idx, Number(m[1]) + 1)
    if (e.source.kind === 'enemy') counter[e.source.template] = (counter[e.source.template] ?? 0) + 1
  }
  return { idx, counter: counter }
}

/** The enemies of an encounter (including reinforcements). With a game state: IDs and numbers after the existing ones (E-132). */
export function encounterEnemies(c: Content, encounterId: string, gameState?: GameState): UnitState[] {
  const b = c.encounters.get(encounterId)!
  const map = c.maps.get(b.map)!
  const z = gameState ? enemyCounter(gameState) : { idx: 1, counter: {} as Record<string, number> }
  let idx = z.idx
  const isNew = (template: string, level: number, x: number, y: number, name?: string) => {
    z.counter[template] = (z.counter[template] ?? 0) + 1
    return enemyUnitOf(c, `g${idx++}`, template, level, x, y, name ?? `${c.enemies.get(template)!.name} ${z.counter[template]}`)
  }
  const units: UnitState[] = []
  for (const [nr, g] of b.enemies.entries()) {
    const e = isNew(g.template, g.level, g.tile[0], g.tile[1], g.name)
    if (g.dialogues?.length) e.enemyNo = nr
    e.behavior = g.behavior
    e.start = [g.tile[0], g.tile[1]]
    const turns = c.enemies.get(g.template)?.actionsPerPhase ?? 1
    if (turns > 1) {
      e.turnsPerPhase = turns
      e.turnsLeft = turns - 1
    }
    units.push(e)
  }
  for (const v of b.reinforcement) {
    for (let n = 0; n < v.count; n++) {
      const tile = v.tiles[n] ?? v.tiles[0] ?? map.zones.find((zz) => zz.id === v.zone)?.tiles[n] ?? [0, 0]
      const e = isNew(v.template, v.level, tile[0], tile[1])
      e.active = false
      e.status = 'awaiting_deployment'
      e.start = [tile[0], tile[1]]
      e.use = { round: v.round, ...(v.condition ? { condition: v.condition } : {}) }
      units.push(e)
    }
  }
  return units
}

/** New marker from an enemy template (E-132), with consecutive ID and number. */
export function newMarker(c: Content, gameState: GameState, template: string, level: number, x: number, y: number, name?: string): UnitState {
  const z = enemyCounter(gameState)
  return enemyUnitOf(c, `g${z.idx}`, template, level, x, y, name ?? `${c.enemies.get(template)!.name} ${(z.counter[template] ?? 0) + 1}`)
}

export function encounterUnits(c: Content, gameState: GameState, encounterId: string, startZone?: string, participants?: string[]): UnitState[] | string {
  const b = c.encounters.get(encounterId)
  if (!b) return `Begegnung ${encounterId} gibt es nicht.`
  const map = c.maps.get(b.map)!
  const zoneId = startZone ?? b.startZones[0]!
  const zone = map.zones.find((z) => z.id === zoneId)
  if (!zone || !b.startZones.includes(zoneId)) return `Startzone ${zoneId} passt nicht zu dieser Begegnung.`
  // Participants into the start zone
  const heroes = heroUnits(c, gameState, participants ?? defaultParticipants(c, gameState), zone.tiles)
  if (typeof heroes === 'string') return heroes
  return [...heroes, ...encounterEnemies(c, encounterId)]
}
