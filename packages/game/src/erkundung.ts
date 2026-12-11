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

type Actor = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }
type Result = { ok: true; ereignisse: GameEvent[] } | { ok: false; fehler: string }
const ok = (...events: GameEvent[]): Result => ({ ok: true, ereignisse: events })
const error = (f: string): Result => ({ ok: false, fehler: f })

export type ExplorationCommand =
  | { typ: 'erkundung_starten'; karte: string; startzone?: string; teilnehmer?: string[] }
  | { typ: 'erkunden_ziehen'; id: string; x: number; y: number }
  | { typ: 'bereich_aufdecken'; bereich: string; aufgedeckt: boolean }
  | { typ: 'erkundung_sperren'; an: boolean }
  | { typ: 'marke_setzen'; vorlage: string; stufe: number; x: number; y: number; name?: string }
  | { typ: 'marke_setzen'; figur: string; x: number; y: number }
  | { typ: 'marke_entfernen'; id: string }
  | { typ: 'kampf_hier'; begegnung?: string; beginnt: 'spieler' | 'gegner' }
  | { typ: 'erkundung_beenden' }

export const EXPLORATION_COMMANDS: ReadonlySet<string> = new Set([
  'erkundung_starten',
  'erkunden_ziehen',
  'bereich_aufdecken',
  'erkundung_sperren',
  'marke_setzen',
  'marke_entfernen',
  'kampf_hier',
  'erkundung_beenden',
])

/** Was Einheiten während der freien Erkundung tun dürfen (alles andere ist Kampf). */
export const ALLOWED_IN_EXPLORATION: ReadonlySet<string> = new Set(['interagieren', 'gegenstand_benutzen', 'tauschen', 'einheit_gegenstand', 'waffe_wechseln'])

const k = (x: number, y: number) => `${x},${y}`

/** Felder der noch verdeckten Bereiche der laufenden Erkundung ("x,y"). */
export function hiddenTiles(c: Content, gameState: GameState): Set<string> {
  const map = gameState.erkundung ? c.karten.get(gameState.erkundung.karte) : undefined
  return map && gameState.erkundung ? hiddenTilesMap(map, gameState.erkundung.aufgedeckt) : new Set()
}

/**
 * Erkundungskarte, wie Spieler sie sehen (E-132): verdeckte Felder als „unbekannt“, ohne Objekte darauf;
 * verdeckte Bereiche heißen nur „Verdeckt“, andere Zonen zeigen nur sichtbare Felder.
 * `gebraucht`: Zonen, auf die Begegnungen verweisen (bleiben in jedem Fall).
 */
export function mapInFog(map: GameMap, revealed: readonly string[], needed: ReadonlySet<string> = new Set()): GameMap {
  if (map.art !== 'erkundung') return map
  const hidden = hiddenTilesMap(map, revealed)
  if (hidden.size === 0) return map
  const used = new Set(map.zeilen.join(''))
  const char = ['?', '¿', '~', '§', '°'].find((z) => !used.has(z) && !(z in map.legende)) ?? '?'
  const lines = map.zeilen.map((line, y) => [...line].map((ch, x) => (hidden.has(k(x, y)) ? char : ch)).join(''))
  const onto = new Set(revealed)
  const zones: GameMap['zonen'] = []
  for (const z of map.zonen) {
    if (z.art === 'bereich') {
      zones.push(onto.has(z.id) ? z : { ...z, name: 'Verdeckt' })
      continue
    }
    const tiles = z.felder.filter(([x, y]) => !hidden.has(k(x, y)))
    if (tiles.length) zones.push({ ...z, felder: tiles })
    else if (needed.has(z.id)) zones.push(z)
  }
  return {
    ...map,
    legende: { ...map.legende, [char]: 'unbekannt' },
    zeilen: lines,
    objekte: map.objekte.filter((o) => !hidden.has(k(o.feld[0], o.feld[1]))),
    zonen: zones,
  }
}

/**
 * Wohin kann die Einheit frei ziehen (E-132)? Wände, Abgründe, geschlossene Türen und die andere Seite sperren;
 * Spieler können nicht in verdeckte Bereiche (die SL schon).
 */
export function explorationRange(c: Content, gameState: GameState, id: string, asGm = false): Map<string, number> {
  const e = gameState.einheiten[id]
  if (!e || !gameState.karte) return new Map()
  const enemy = new Set<string>()
  const friends = new Set<string>()
  for (const u of Object.values(gameState.einheiten)) {
    if (!u.aktiv || u.id === id) continue
    ;(u.seite === e.seite ? friends : enemy).add(k(u.x, u.y))
  }
  const lock = new Set([...enemy, ...closedDoors(c, gameState), ...(asGm ? [] : hiddenTiles(c, gameState))])
  const kind = movementType(c, gameState, id)
  return reachableCells(movementGrid(c, gameState.karte), { x: e.x, y: e.y }, 999, kind, { enemies: lock, allies: friends })
}

function movementType(c: Content, gameState: GameState, id: string): MovementType {
  try {
    return combatUnit(c, gameState, id).movement
  } catch {
    return 'infanterie'
  }
}

/** Ist das Feld frei und begehbar (zu Fuß oder fliegend)? */
function tileFree(c: Content, gameState: GameState, mapId: string, x: number, y: number): boolean {
  const map = c.karten.get(mapId)
  if (!map) return false
  const t = terrainAt(c, map, x, y)
  if (!t || t.id === 'unbekannt' || Object.values(t.kosten).every((v) => v === null)) return false
  if (closedDoors(c, gameState).has(k(x, y))) return false
  return !Object.values(gameState.einheiten).some((u) => u.aktiv && u.x === x && u.y === y)
}

/** Nächstes freies Feld (Breitensuche), falls das gewünschte besetzt ist. */
function nextFree(c: Content, gameState: GameState, mapId: string, x: number, y: number, occupied: Set<string>): [number, number] | null {
  const map = c.karten.get(mapId)!
  const h = map.zeilen.length
  const w = map.zeilen[0]!.length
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
  standardTeilnehmer: (c: Content, gameState: GameState) => string[]
  heldenEinheiten: (c: Content, gameState: GameState, ids: string[], tiles: Array<[number, number]>) => UnitState[] | string
  begegnungsGegner: (c: Content, encounterId: string, gameState?: GameState) => UnitState[]
  neueMarke: (c: Content, gameState: GameState, template: string, level: number, x: number, y: number, name?: string) => UnitState
}

export function explorationCommand(c: Content, gameState: GameState, actor: Actor, b: ExplorationCommand, rng: Rng, build: Parts): Result {
  const gm = actor.rolle === 'sl'
  if (!gm && b.typ !== 'erkunden_ziehen') return error('Das darf nur die Spielleitung.')
  switch (b.typ) {
    case 'erkundung_starten': {
      if (gameState.begegnung) return error('Erst die Begegnung beenden.')
      if (gameState.erkundung) return error('Es läuft schon eine Erkundung.')
      const map = c.karten.get(b.karte)
      if (!map) return error('Diese Karte gibt es nicht.')
      if (map.art !== 'erkundung') return error(`${map.name} ist eine Kampfkarte – Erkundung geht nur auf Erkundungskarten.`)
      const starts = map.zonen.filter((z) => z.art === 'start')
      const zone = b.startzone ? starts.find((z) => z.id === b.startzone) : starts[0]
      if (!zone) return error(b.startzone ? 'Diese Startzone gibt es auf der Karte nicht.' : 'Die Karte braucht eine Startzone.')
      const heroes = build.heldenEinheiten(c, gameState, b.teilnehmer ?? build.standardTeilnehmer(c, gameState), zone.felder)
      if (typeof heroes === 'string') return error(heroes)
      return ok({ typ: 'erkundung/gestartet', karte: map.id, einheiten: heroes })
    }
    case 'erkunden_ziehen': {
      if (!exploredFree(gameState)) return error(gameState.begegnung ? 'Im Kampf wird mit Zügen gezogen.' : 'Gerade wird nicht erkundet.')
      const e = gameState.einheiten[b.id]
      if (!e || !e.aktiv) return error('Diese Einheit ist nicht auf der Karte.')
      if (!gm) {
        if (e.seite !== 'spieler' || e.spielerId !== actor.id) return error(`${e.name} wird nicht von dir gesteuert.`)
        if (gameState.erkundung!.gesperrt) return error('Die Spielleitung hat die Bewegung gerade angehalten.')
      }
      if (e.x === b.x && e.y === b.y) return error('Da steht die Figur schon.')
      if (!explorationRange(c, gameState, e.id, gm).has(k(b.x, b.y))) return error('Dorthin kommt die Figur nicht.')
      return ok({ typ: 'einheit/gezogen', id: e.id, x: b.x, y: b.y })
    }
    case 'bereich_aufdecken': {
      if (!gameState.erkundung) return error('Gerade wird nicht erkundet.')
      const z = c.karten.get(gameState.erkundung.karte)?.zonen.find((x) => x.id === b.bereich && x.art === 'bereich')
      if (!z) return error('Diesen Bereich gibt es nicht.')
      if (gameState.erkundung.aufgedeckt.includes(z.id) === b.aufgedeckt)
        return error(b.aufgedeckt ? 'Der Bereich ist schon aufgedeckt.' : 'Der Bereich ist schon verdeckt.')
      return ok({ typ: 'bereich/aufgedeckt', bereich: z.id, aufgedeckt: b.aufgedeckt })
    }
    case 'erkundung_sperren':
      if (!gameState.erkundung) return error('Gerade wird nicht erkundet.')
      return ok({ typ: 'erkundung/gesperrt', gesperrt: b.an })
    case 'marke_setzen': {
      if (!exploredFree(gameState)) return error(gameState.begegnung ? 'Im Kampf setzt die SL keine Marken.' : 'Gerade wird nicht erkundet.')
      if (!tileFree(c, gameState, gameState.erkundung!.karte, b.x, b.y)) return error('Das Feld ist besetzt oder nicht begehbar.')
      if ('figur' in b) {
        if (gameState.einheiten[`figur:${b.figur}`]) return error('Die Figur ist schon auf der Karte.')
        const e = build.heldenEinheiten(c, gameState, [b.figur], [[b.x, b.y]])
        if (typeof e === 'string') return error(e)
        return ok({ typ: 'marke/gesetzt', einheit: e[0]! })
      }
      const g = c.gegner.get(b.vorlage)
      if (!g) return error('Diese Gegnervorlage gibt es nicht.')
      const level = Math.max(1, Math.min(50, Math.round(b.stufe)))
      return ok({ typ: 'marke/gesetzt', einheit: build.neueMarke(c, gameState, b.vorlage, level, b.x, b.y, b.name?.trim() || undefined) })
    }
    case 'marke_entfernen': {
      if (!exploredFree(gameState)) return error('Marken entfernt die SL nur außerhalb des Kampfs.')
      if (!gameState.einheiten[b.id]) return error('Diese Marke gibt es nicht.')
      return ok({ typ: 'marke/entfernt', id: b.id })
    }
    case 'kampf_hier': {
      if (!exploredFree(gameState)) return error(gameState.begegnung ? 'Es wird schon gekämpft.' : 'Gerade wird nicht erkundet.')
      const mapId = gameState.erkundung!.karte
      const units = Object.values(gameState.einheiten).map((e) => ({ ...e }))
      if (b.begegnung) {
        const enc = c.begegnungen.get(b.begegnung)
        if (!enc) return error('Diese Begegnung gibt es nicht.')
        if (enc.karte !== mapId) return error('Diese Begegnung gehört zu einer anderen Karte.')
        const occupied = new Set(units.filter((e) => e.aktiv).map((e) => k(e.x, e.y)))
        for (const g of build.begegnungsGegner(c, b.begegnung, gameState)) {
          // Steht dort schon jemand, rückt der Gegner aufs nächste freie Feld
          if (g.aktiv) {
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
      if (!units.some((e) => e.aktiv && e.seite === 'gegner')) return error('Keine Gegner auf der Karte: erst Marken setzen oder eine Begegnung wählen.')
      if (!units.some((e) => e.aktiv && e.seite === 'spieler')) return error('Keine Helden auf der Karte.')
      // Bereiche, in denen gekämpft wird, deckt der Kampf auf
      const hidden = hiddenTiles(c, gameState)
      const map = c.karten.get(mapId)!
      const reveal = map.zonen
        .filter((z) => z.art === 'bereich' && !gameState.erkundung!.aufgedeckt.includes(z.id))
        .filter((z) => z.felder.some(([x, y]) => hidden.has(k(x, y)) && units.some((e) => e.aktiv && e.x === x && e.y === y)))
        .map((z) => z.id)
      const start: GameEvent = {
        typ: 'begegnung/gestartet',
        begegnung: b.begegnung ?? SPONTANEOUS,
        karte: mapId,
        einheiten: units,
        keinRueckzug: false,
        ...(b.beginnt === 'gegner' ? { beginnt: 'gegner' as const } : {}),
        ...(reveal.length ? { aufdecken: reveal } : {}),
      }
      const auras = auraRolls(c, apply(gameState, start), b.beginnt, rng)
      return ok(start, ...(auras ? [auras] : []))
    }
    case 'erkundung_beenden':
      if (!gameState.erkundung) return error('Gerade wird nicht erkundet.')
      if (gameState.begegnung) return error('Erst den Kampf beenden.')
      return ok({ typ: 'erkundung/beendet' })
  }
}

/** Volle HP der Helden auf der Erkundungskarte nach dem Lager (E-132). */
export function campHp(c: Content, gameState: GameState): Record<string, number> | undefined {
  if (!gameState.erkundung) return undefined
  const hp: Record<string, number> = {}
  for (const e of Object.values(gameState.einheiten)) if (e.quelle.kind === 'figur') hp[e.id] = characterUnit(c, e.quelle.id).stats.hp
  return hp
}
