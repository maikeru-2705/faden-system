/**
 * Aktionen aus 01 §3.2 (2c-3a, E-85 bis E-87): Gegenstand benutzen, Tauschen (frei), Retten/Absetzen,
 * Interagieren (Tür, Truhe, Hebel) und Fähigkeiten mit Typ „Aktion“ als allgemeiner Knopf.
 */
import { manhattan } from '@faden/rules'
import { movementGrid, type Content } from '@faden/content'
import { apply, type GameEvent, type Support } from './events.ts'
import { closedDoors, combatUnit, remainingAfterAction } from './einheiten.ts'
import { cloudAt, cloudRoll } from './flaeche.ts'
import type { Rng } from '@faden/shared'
import { abilityAvailable, useAbility, hasEffect } from './faehigkeiten.ts'
import { canAct, type UnitState, type GameState } from './state.ts'
import { MAX_INVENTORY } from './figurBefehle.ts'

type Actor = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }
type Result = { ok: true; ereignisse: GameEvent[] } | { ok: false; fehler: string }
const ok = (...events: GameEvent[]): Result => ({ ok: true, ereignisse: events })
const error = (f: string): Result => ({ ok: false, fehler: f })

export type ActionCommand =
  | { typ: 'gegenstand_benutzen'; id: string; gegenstand: string; ziel?: string }
  | { typ: 'tauschen'; id: string; mit: string; gib?: number; nimm?: number }
  | { typ: 'retten'; id: string; ziel: string }
  | { typ: 'absetzen'; id: string; x: number; y: number }
  | { typ: 'interagieren'; id: string; x: number; y: number }
  | { typ: 'faehigkeit_einsetzen'; id: string; faehigkeit: string; ziel?: string; verbraucht?: boolean }
  | { typ: 'einheit_gegenstand'; id: string; gegenstand: string }
  | { typ: 'unterstuetzen'; id: string; ziel: string; art: Support }

export const ACTION_COMMANDS: ReadonlySet<string> = new Set([
  'gegenstand_benutzen',
  'tauschen',
  'retten',
  'absetzen',
  'interagieren',
  'faehigkeit_einsetzen',
  'einheit_gegenstand',
  'unterstuetzen',
])

export const SUPPORT_NAMES: Record<Support, string> = {
  stossen: 'Stoßen',
  umstellen: 'Umstellen',
  platztausch: 'Platztausch',
  zurueckziehen: 'Zurückziehen',
}

export const SUPPORT_TEXTS: Record<Support, string> = {
  stossen: 'Schiebt einen benachbarten Verbündeten ein Feld weiter.',
  umstellen: 'Setzt einen benachbarten Verbündeten auf die andere Seite.',
  platztausch: 'Tauscht den Platz mit einem benachbarten Verbündeten.',
  zurueckziehen: 'Weicht ein Feld zurück und zieht den Verbündeten mit.',
}

/**
 * Unterstützende Befehle (E-110): Was `e` mit dem benachbarten Verbündeten `z` tun kann und
 * wohin dann wer kommt. Ziel müssen freie, für die jeweilige Einheit betretbare Felder sein (keine Abgründe).
 */
export function supportTiles(
  c: Content,
  gameState: GameState,
  e: UnitState,
  z: UnitState,
  kind: Support,
): Array<{ id: string; x: number; y: number }> | string {
  if (!gameState.karte) return 'Keine Karte.'
  if (z.id === e.id || !z.aktiv || z.seite !== e.seite || manhattan(e, z) !== 1) return 'Nur mit einem benachbarten Verbündeten.'
  const grid = movementGrid(c, gameState.karte)
  const doors = closedDoors(c, gameState)
  const free = (u: UnitState, x: number, y: number, except: string[]) =>
    x >= 0 &&
    y >= 0 &&
    x < grid.width &&
    y < grid.height &&
    !doors.has(`${x},${y}`) &&
    grid.costAt(x, y, combatUnit(c, gameState, u.id).movement) !== null &&
    !Object.values(gameState.einheiten).some((o) => o.aktiv && !except.includes(o.id) && o.x === x && o.y === y)
  const dx = z.x - e.x
  const dy = z.y - e.y
  const target = (u: UnitState, x: number, y: number, except: string[], reason: string) => (free(u, x, y, except) ? null : reason)
  let tiles: Array<{ id: string; x: number; y: number }>
  let no: string | null
  switch (kind) {
    case 'stossen':
      tiles = [{ id: z.id, x: z.x + dx, y: z.y + dy }]
      no = target(z, z.x + dx, z.y + dy, [z.id], `Hinter ${z.name} ist kein freies Feld.`)
      break
    case 'umstellen':
      tiles = [{ id: z.id, x: e.x - dx, y: e.y - dy }]
      no = target(z, e.x - dx, e.y - dy, [z.id], `Hinter ${e.name} ist kein freies Feld.`)
      break
    case 'platztausch':
      tiles = [
        { id: e.id, x: z.x, y: z.y },
        { id: z.id, x: e.x, y: e.y },
      ]
      no = target(e, z.x, z.y, [e.id, z.id], `${e.name} kann dort nicht stehen.`) ?? target(z, e.x, e.y, [e.id, z.id], `${z.name} kann dort nicht stehen.`)
      break
    case 'zurueckziehen':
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

/** Alle unterstützenden Befehle, die `e` gerade ausführen kann (für das Befehlsmenü). */
export function possibleSupports(
  c: Content,
  gameState: GameState,
  e: UnitState,
): Array<{ art: Support; ziel: UnitState; felder: Array<{ id: string; x: number; y: number }> }> {
  const out: Array<{ art: Support; ziel: UnitState; felder: Array<{ id: string; x: number; y: number }> }> = []
  if (e.traegt) return out
  for (const z of Object.values(gameState.einheiten)) {
    if (!z.aktiv || z.id === e.id || z.seite !== e.seite || manhattan(e, z) !== 1) continue
    for (const kind of Object.keys(SUPPORT_NAMES) as Support[]) {
      const f = supportTiles(c, gameState, e, z, kind)
      if (typeof f !== 'string') out.push({ art: kind, ziel: z, felder: f })
    }
  }
  return out
}

// ── Helfer ───────────────────────────────────────────────────────────────────

/** Inventar der Einheit (während der Begegnung an der Einheit, sonst aus den Daten). */
export function inventoryOf(c: Content, e: UnitState): string[] {
  if (e.inventar) return e.inventar
  return e.quelle.kind === 'figur' ? [...(c.figuren.get(e.quelle.id)?.inventar ?? [])] : []
}

/** Fähigkeiten mit Typ „Aktion“, die die Einheit hat (für den allgemeinen Knopf). */
export function actionAbilities(c: Content, gameState: GameState, id: string): string[] {
  const u = combatUnit(c, gameState, id)
  const ids: string[] = []
  for (const f of c.faehigkeiten.values()) {
    if (!f.effekte.some((x) => x.typ === 'aktion')) continue
    const actions = f.effekte.filter((x) => x.typ === 'aktion').map((x) => (x as { aktion: string }).aktion)
    if ((u.effects ?? []).some((x) => x.typ === 'aktion' && actions.includes(x.aktion))) ids.push(f.id)
  }
  return ids
}

const canOpenLocks = (c: Content, gameState: GameState, id: string) =>
  (combatUnit(c, gameState, id).effects ?? []).some((x) => x.typ === 'aktion' && x.aktion === 'schloss_oeffnen')

/** Freie, für die Einheit betretbare Felder um (x, y), nächste zuerst (bis Abstand `max`). */
export function freeTilesNear(c: Content, gameState: GameState, e: UnitState, x: number, y: number, max = 1): Array<[number, number]> {
  if (!gameState.karte) return []
  const grid = movementGrid(c, gameState.karte)
  const kind = combatUnit(c, gameState, e.id).movement
  const occupied = new Set(
    Object.values(gameState.einheiten)
      .filter((u) => u.aktiv && u.id !== e.id)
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
 * Fällt eine tragende Einheit (am Boden oder besiegt), landet die getragene auf dem nächsten freien Feld
 * (keine Aktion). Aufruf nach einem Kampf mit dem Stand danach.
 */
export function dropCarried(c: Content, gameState: GameState, ids: string[]): GameEvent[] {
  const out: GameEvent[] = []
  for (const id of ids) {
    const t = gameState.einheiten[id]
    if (!t?.traegt || (t.aktiv && !t.amBoden)) continue
    const g = gameState.einheiten[t.traegt]
    if (!g) continue
    const tile = freeTilesNear(c, gameState, g, t.x, t.y, 4)[0]
    if (tile) out.push({ typ: 'einheit/abgesetzt', von: t.id, ziel: g.id, x: tile[0], y: tile[1], aktion: false })
  }
  return out
}

// ── Befehle ──────────────────────────────────────────────────────────────────

export function actionCommand(c: Content, gameState: GameState, actor: Actor, b: ActionCommand, rng: Rng): Result {
  const control = (e: UnitState): string | null => {
    if (actor.rolle === 'sl') return null
    if (e.seite !== 'spieler' || e.spielerId !== actor.id) return `${e.name} wird nicht von dir gesteuert.`
    if (gameState.phase !== 'spieler') return 'Es ist Gegnerphase.'
    return null
  }
  const act = (id: string): UnitState | string => {
    const e = gameState.einheiten[id]
    if (!e) return 'Diese Einheit gibt es nicht.'
    const s = control(e)
    if (s) return s
    if (!canAct(e)) return `${e.name} kann nicht handeln.`
    if (e.hatGehandelt) return `${e.name} hat in dieser Phase schon gehandelt.`
    return e
  }
  const neighbour = (e: UnitState, z: UnitState) => manhattan(e, z) === 1

  switch (b.typ) {
    case 'gegenstand_benutzen': {
      const e = act(b.id)
      if (typeof e === 'string') return error(e)
      const g = c.gegenstaende.get(b.gegenstand)
      if (!g || !inventoryOf(c, e).includes(g.id)) return error(`${e.name} hat keinen ${g?.name ?? 'solchen Gegenstand'}.`)
      if (g.art !== 'verbrauch') return error(`${g.name} benutzt man beim Interagieren (Tür, Truhe).`)
      const rest = (e.ladungen?.[g.id] ?? g.ladungen) - 1
      if (rest < 0) return error(`${g.name} ist leer.`)
      const z = b.ziel ? gameState.einheiten[b.ziel] : e
      if (!z || z.seite !== e.seite || !z.aktiv) return error('Nur für dich selbst oder einen benachbarten Verbündeten.')
      if (z.id !== e.id && !neighbour(e, z)) return error(`${z.name} steht nicht neben ${e.name}.`)
      const w = g.wirkung
      let hp = z.hp
      let first = z.erstarrung
      let standsUp = false
      if (w.heilen !== undefined) {
        if (z.amBoden) {
          if (z.aufgestandenGenutzt) return error(`${z.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
          if (z.erstarrung >= 4) return error(`${z.name} ist ganz erstarrt. Erst Wachrütteln, dann heilen.`)
          standsUp = true
          hp = Math.max(1, w.heilen === 'voll' ? z.maxHp : Math.min(z.maxHp, w.heilen))
        } else {
          if (z.hp >= z.maxHp && w.erstarrung === undefined) return error(`${z.name} hat volle HP.`)
          hp = w.heilen === 'voll' ? z.maxHp : Math.min(z.maxHp, z.hp + w.heilen)
        }
      }
      if (w.erstarrung !== undefined) {
        if (z.erstarrung <= 0 && w.heilen === undefined) return error(`${z.name} ist nicht erstarrt.`)
        first = Math.max(0, z.erstarrung - w.erstarrung)
      }
      return ok({ typ: 'gegenstand/benutzt', von: e.id, ziel: z.id, gegenstand: g.id, rest, hpDanach: hp, erstarrungDanach: first, stehtAuf: standsUp })
    }

    case 'tauschen': {
      // Frei: vor der Aktion, beliebig oft (01 §3.2)
      const e = gameState.einheiten[b.id]
      const z = gameState.einheiten[b.mit]
      if (!e || !z) return error('Diese Einheit gibt es nicht.')
      const s = control(e)
      if (s) return error(s)
      if (e.hatGehandelt) return error(`${e.name} hat schon gehandelt.`)
      if (z.seite !== e.seite || !z.aktiv || !e.aktiv || z.amBoden || e.amBoden) return error('Tauschen geht nur mit einem stehenden Verbündeten.')
      if (!neighbour(e, z)) return error(`${z.name} steht nicht neben ${e.name}.`)
      const invA = [...inventoryOf(c, e)]
      const invB = [...inventoryOf(c, z)]
      const usesA = { ...(e.ladungen ?? {}) }
      const usesB = { ...(z.ladungen ?? {}) }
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
      const ga = b.gib !== undefined ? invA[b.gib] : undefined
      const nb = b.nimm !== undefined ? invB[b.nimm] : undefined
      if (b.gib === undefined && b.nimm === undefined) return error('Nichts zu tauschen.')
      if ((b.gib !== undefined && !ga) || (b.nimm !== undefined && !nb)) return error('Diesen Gegenstand gibt es nicht.')
      if (ga && !nb && invB.length >= MAX_INVENTORY) return error(`${z.name} hat keinen Platz mehr.`)
      if (nb && !ga && invA.length >= MAX_INVENTORY) return error(`${e.name} hat keinen Platz mehr.`)
      // Erst nehmen, dann geben (Indizes beziehen sich auf den Stand vorher)
      if (nb) shift(invB, invA, usesB, usesA, b.nimm!)
      if (ga) shift(invA, invB, usesA, usesB, b.gib!)
      const weaponAfter = (inv: string[], old: string) => (inv.includes(old) ? old : (inv.find((x) => c.waffen.has(x)) ?? old))
      return ok({
        typ: 'einheit/getauscht',
        a: e.id,
        b: z.id,
        inventarA: invA,
        inventarB: invB,
        ladungenA: usesA,
        ladungenB: usesB,
        waffeA: weaponAfter(invA, e.waffe),
        waffeB: weaponAfter(invB, z.waffe),
      })
    }

    case 'retten': {
      const e = act(b.id)
      if (typeof e === 'string') return error(e)
      const z = gameState.einheiten[b.ziel]
      if (!z || z.seite !== e.seite || !z.aktiv) return error('Retten geht nur bei einem Verbündeten auf der Karte.')
      if (!neighbour(e, z)) return error(`${z.name} steht nicht neben ${e.name}.`)
      if (e.traegt) return error(`${e.name} trägt schon jemanden.`)
      if (z.traegt) return error(`${z.name} trägt selbst jemanden.`)
      return ok({ typ: 'einheit/gerettet', von: e.id, ziel: z.id })
    }

    case 'unterstuetzen': {
      const e = act(b.id)
      if (typeof e === 'string') return error(e)
      if (e.traegt) return error(`${e.name} trägt gerade jemanden.`)
      const z = gameState.einheiten[b.ziel]
      if (!z) return error('Dieses Ziel gibt es nicht.')
      const tiles = supportTiles(c, gameState, e, z, b.art)
      if (typeof tiles === 'string') return error(`${SUPPORT_NAMES[b.art]}: ${tiles}`)
      const relocated: GameEvent = { typ: 'einheit/versetzt', von: e.id, ziel: z.id, art: b.art, felder: tiles }
      // Wer dabei eine Wolke betritt, würfelt wie beim Ziehen
      let after = apply(gameState, relocated)
      const clouds: GameEvent[] = []
      for (const f of tiles) {
        const u = gameState.einheiten[f.id]!
        const w = cloudAt(gameState, f.x, f.y)
        if (!w || cloudAt(gameState, u.x, u.y)?.id === w.id) continue
        const evs = cloudRoll(c, after, w, after.einheiten[f.id]!, rng, 'betreten')
        for (const ev of evs) after = apply(after, ev)
        clouds.push(...evs)
      }
      return ok(relocated, ...clouds, ...remainingAfterAction(c, e))
    }

    case 'absetzen': {
      const e = act(b.id)
      if (typeof e === 'string') return error(e)
      if (!e.traegt) return error(`${e.name} trägt niemanden.`)
      const g = gameState.einheiten[e.traegt]!
      const free = freeTilesNear(c, gameState, g, e.x, e.y, 1)
      if (!free.some(([x, y]) => x === b.x && y === b.y)) return error('Dort kann niemand abgesetzt werden (frei, benachbart, betretbar).')
      return ok({ typ: 'einheit/abgesetzt', von: e.id, ziel: g.id, x: b.x, y: b.y, aktion: true })
    }

    case 'interagieren': {
      const e = act(b.id)
      if (typeof e === 'string') return error(e)
      const k = gameState.karte ? c.karten.get(gameState.karte) : undefined
      const o = k?.objekte.find((x) => x.feld[0] === b.x && x.feld[1] === b.y)
      if (!o || !['tuer', 'truhe', 'hebel'].includes(o.art)) return error('Hier gibt es nichts zu öffnen.')
      if (manhattan(e, { x: b.x, y: b.y }) > 1) return error(`${o.name} ist zu weit weg (benachbart oder darauf).`)
      if (gameState.geoeffnet.includes(`${b.x},${b.y}`)) return error(`${o.name} ist schon ${o.art === 'hebel' ? 'umgelegt' : 'offen'}.`)
      if (o.art === 'tuer' && !o.geschlossen) return error(`${o.name} ist nicht geschlossen.`)
      let used: { gegenstand: string; rest: number } | undefined
      if (o.verschlossen && !canOpenLocks(c, gameState, e.id)) {
        const inv = inventoryOf(c, e)
        const fitting = (id: string) => {
          const g = c.gegenstaende.get(id)
          return g?.art === 'schluessel' && (g.schluessel === 'alle' || g.schluessel === o.art)
        }
        const medium = inv.find(fitting) ?? inv.find((id) => c.gegenstaende.get(id)?.art === 'dietrich')
        if (!medium) return error(`${o.name} ist verschlossen: Schlüssel, Dietrich oder „Schlösser öffnen“ nötig.`)
        const g = c.gegenstaende.get(medium)!
        used = { gegenstand: medium, rest: (e.ladungen?.[medium] ?? g.ladungen) - 1 }
      }
      const ev: Extract<GameEvent, { typ: 'objekt/geoeffnet' }> = {
        typ: 'objekt/geoeffnet',
        von: e.id,
        x: b.x,
        y: b.y,
        art: o.art,
        ...(used ? { verbraucht: used } : {}),
      }
      if (o.art === 'truhe' && o.inhalt) {
        const place = inventoryOf(c, e).length - (used && used.rest <= 0 ? 1 : 0) < MAX_INVENTORY
        ev.gegenstand = o.inhalt
        ev.ins = place ? 'inventar' : 'konvoi'
      }
      return ok(ev)
    }

    case 'einheit_gegenstand': {
      if (actor.rolle !== 'sl') return error('Das darf nur die Spielleitung.')
      const e = gameState.einheiten[b.id]
      if (!e) return error('Diese Einheit gibt es nicht.')
      if (!c.gegenstaende.has(b.gegenstand) && !c.waffen.has(b.gegenstand)) return error('Unbekannter Gegenstand.')
      if (inventoryOf(c, e).length >= MAX_INVENTORY) return error(`${e.name} hat keinen Platz mehr (höchstens ${MAX_INVENTORY}).`)
      return ok({ typ: 'einheit/gegenstand', id: e.id, gegenstand: b.gegenstand, ladungen: c.gegenstaende.get(b.gegenstand)?.ladungen ?? 0 })
    }
    case 'faehigkeit_einsetzen': {
      const used = b.verbraucht ?? true
      const e = used ? act(b.id) : gameState.einheiten[b.id]
      if (!e) return error('Diese Einheit gibt es nicht.')
      if (typeof e === 'string') return error(e)
      if (!used) {
        const s = control(e)
        if (s) return error(s)
      }
      if (!actionAbilities(c, gameState, e.id).includes(b.faehigkeit)) return error(`${e.name} hat diese Fähigkeit nicht.`)
      // Mit echter Wirkung (E-98): immer die Aktion der Einheit
      if (hasEffect(c, b.faehigkeit)) {
        const h = act(b.id)
        if (typeof h === 'string') return error(h)
        const w = useAbility(c, gameState, h, b.faehigkeit, b.ziel, rng)
        if (typeof w === 'string') return error(w)
        return ok(w, ...remainingAfterAction(c, h))
      }
      const locked = abilityAvailable(c, gameState, e, b.faehigkeit)
      if (locked) return error(`${c.faehigkeiten.get(b.faehigkeit)!.name}: ${locked}.`)
      if (b.ziel && !gameState.einheiten[b.ziel]) return error('Dieses Ziel gibt es nicht.')
      return ok({ typ: 'aktion/eingesetzt', von: e.id, faehigkeit: b.faehigkeit, ...(b.ziel ? { ziel: b.ziel } : {}), verbraucht: used })
    }
  }
}
