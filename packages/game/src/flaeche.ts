/**
 * Flächen (E-96, E-98): Gambit-Formen auf dem Raster, Kristallwolken als Kartenzonen mit Dauer,
 * Phasen-Wirkungen mit Zustandschance (Sog, Gewicht der Gewissheit) und Beschwörungen (Ruf der Leere).
 */
import { rollD100, type Rng } from '@faden/shared'
import { chanceOf, manhattan, statusChance, type SkillEffect, type Status } from '@faden/rules'
import { enemyUnit, movementGrid, type Content } from '@faden/content'
import { combatUnit } from './einheiten.ts'
import { apply, type GameEvent } from './events.ts'
import type { UnitState, Side, GameState } from './state.ts'
import { thisPhaseEnd, withStatus, type StatusKind } from './zustaende.ts'

export type GambitEffect = Extract<SkillEffect, { typ: 'gambit' }>
export type PhaseEffect = Extract<SkillEffect, { typ: 'phase' }>

export interface Cloud {
  id: string
  felder: string[]
  /** Liegt bis zum Ende dieser Runde. */
  bisRunde: number
  /** Grund-Chance für Erstarrung +1 und Mag der Quelle (E-95). */
  basis: number
  quelleMag: number
  quelle: string
}

export const DIRECTIONS = { n: [0, -1], o: [1, 0], s: [0, 1], w: [-1, 0] } as const
export const DIRECTION_NAME: Record<keyof typeof DIRECTIONS, string> = { n: 'Norden', o: 'Osten', s: 'Süden', w: 'Westen' }

const k = (x: number, y: number) => `${x},${y}`

/** Felder eines Gambits. `option`: Richtung (n/o/s/w) für Linie/Kegel, „x,y“ für Kreis/Quadrat um ein Ziel, sonst um sich. */
export function gambitTiles(g: GambitEffect, from: { x: number; y: number }, option: string, width: number, height: number): string[] {
  const out: string[] = []
  const add = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && out.push(k(x, y))
  if (g.form === 'linie' || g.form === 'kegel') {
    const r = DIRECTIONS[option as keyof typeof DIRECTIONS]
    if (!r) return []
    const [dx, dy] = r
    for (let i = 1; i <= g.groesse; i++) {
      const widthHere = g.form === 'kegel' ? i - 1 : 0
      for (let q = -widthHere; q <= widthHere; q++) add(from.x + dx * i + (dy !== 0 ? q : 0), from.y + dy * i + (dx !== 0 ? q : 0))
    }
    return out
  }
  const [cx, cy] = g.um === 'ziel' ? (option.split(',').map(Number) as [number, number]) : [from.x, from.y]
  for (let x = cx - g.groesse; x <= cx + g.groesse; x++) {
    for (let y = cy - g.groesse; y <= cy + g.groesse; y++) {
      const inside = g.form === 'quadrat' ? true : Math.abs(x - cx) + Math.abs(y - cy) <= g.groesse
      if (inside && !(g.um !== 'ziel' && x === from.x && y === from.y)) add(x, y)
    }
  }
  return out
}

/** Mögliche Optionen eines Gambits: Richtungen, Zielfelder (Einheiten in Reichweite) oder „hier“. */
export function gambitOptions(gameState: GameState, e: UnitState, g: GambitEffect): string[] {
  if (g.form === 'linie' || g.form === 'kegel') return Object.keys(DIRECTIONS)
  if (g.um !== 'ziel') return ['hier']
  const r = g.reichweite ?? 1
  return Object.values(gameState.einheiten)
    .filter((u) => u.aktiv && u.seite !== e.seite && !u.amBoden && manhattan(e, u) <= r)
    .map((u) => k(u.x, u.y))
}

/** Einheiten, die ein Gambit trifft. */
export function gambitTargets(gameState: GameState, e: UnitState, g: GambitEffect, tiles: string[]): UnitState[] {
  const f = new Set(tiles)
  return Object.values(gameState.einheiten).filter(
    (u) => u.aktiv && !u.amBoden && u.id !== e.id && f.has(k(u.x, u.y)) && ((g.ziele ?? 'gegner') === 'alle' || u.seite !== e.seite),
  )
}

/** Liegt das Feld in einer Wolke? */
export const cloudAt = (gameState: GameState, x: number, y: number): Cloud | undefined => gameState.wolken?.find((w) => w.felder.includes(k(x, y)))

/** Chance der Wolke gegen eine Einheit (Erstarrung +1; Schutz aus Fähigkeiten und Auren). */
export function cloudChance(c: Content, gameState: GameState, w: Cloud, target: string): number | null {
  const z = combatUnit(c, gameState, target)
  const protection = { minus: z.statusSchutz?.minus ?? 0, immun: [...(z.statusSchutz?.immun ?? [])] }
  for (const fx of z.effects ?? []) {
    if (fx.typ !== 'zustandsschutz') continue
    protection.minus += fx.minus ?? 0
    protection.immun.push(...(fx.immun ?? []))
  }
  return statusChance({ stats: { mag: w.quelleMag } }, z, { zustand: 'erstarrung', basis: w.basis, fest: false }, protection, false)
}

/** Erstarrungswurf einer Wolke gegen eine Einheit; Ereignis nur bei Erfolg. */
export function cloudRoll(c: Content, gameState: GameState, w: Cloud, e: UnitState, rng: Rng, occasion: string): GameEvent[] {
  if (e.erstarrung >= 4) return []
  const chance = cloudChance(c, gameState, w, e.id) ?? 0
  const roll = rollD100(rng)
  if (roll > chance) return []
  return [
    {
      typ: 'einheit/zustand',
      id: e.id,
      zustaende: e.zustaende ?? [],
      erstarrung: e.erstarrung + 1,
      grund: `Kristallwolke (${w.quelle}, ${occasion}: ${roll} gegen ${chance} %)`,
    },
  ]
}

/**
 * Zu Beginn einer Phase (E-98): Wolken-Würfe für die Einheiten der beginnenden Seite in Wolken,
 * Phasen-Wirkungen mit Zustand (eigene oder gegnerische Phase) und Beschwörungen.
 */
export function phaseStart(c: Content, gameState: GameState, side: Side, rng: Rng): GameEvent[] {
  const out: GameEvent[] = []
  let s = gameState
  // Auren mit Chance (E-123)
  const auras = auraRolls(c, s, side, rng)
  if (auras) {
    out.push(auras)
    s = apply(s, auras)
  }
  // Wolken
  for (const e of Object.values(s.einheiten)) {
    if (!e.aktiv || e.amBoden || e.seite !== side) continue
    const w = cloudAt(s, e.x, e.y)
    if (w) out.push(...cloudRoll(c, s, w, e, rng, 'Phasenbeginn'))
  }
  // Phasen-Wirkungen mit Zustand
  const sofar = new Map<string, UnitState>()
  const current = (u: UnitState) => sofar.get(u.id) ?? u
  for (const q of Object.values(s.einheiten)) {
    if (!q.aktiv || q.amBoden) continue
    for (const fx of (combatUnit(c, s, q.id).effects ?? []) as PhaseEffect[]) {
      if (fx.typ !== 'phase' || !fx.zustand) continue
      const when = fx.wann ?? 'eigene'
      if ((when === 'eigene') !== (q.seite === side)) continue
      const targetSide = (fx.ziel ?? 'gegner') === 'gegner' ? (q.seite === 'spieler' ? 'gegner' : 'spieler') : q.seite
      for (const z0 of Object.values(s.einheiten)) {
        const z = current(z0)
        if (!z.aktiv || z.amBoden || z.seite !== targetSide || manhattan(q, z) > (fx.radius ?? 1)) continue
        const chance = statusChanceOf(c, s, q.id, z.id, fx.zustand.zustand, fx.zustand.basis)
        if (chance === null) continue
        const roll = rollD100(rng)
        if (roll > chance) continue
        const isNew: UnitState =
          fx.zustand.zustand === 'erstarrung'
            ? { ...z, erstarrung: Math.min(4, z.erstarrung + (fx.zustand.stufen ?? 1)) }
            : { ...z, zustaende: withStatus(z.zustaende, { art: fx.zustand.zustand as StatusKind, bis: thisPhaseEnd(s), quelle: q.name }) }
        sofar.set(z.id, isNew)
        const name = [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Phasen-Wirkung'
        out.push({
          typ: 'einheit/zustand',
          id: z.id,
          zustaende: isNew.zustaende ?? [],
          erstarrung: isNew.erstarrung,
          grund: `${name} (${q.name}, ${roll} gegen ${chance} %)`,
        })
      }
    }
  }
  // Beschwörungen (nur zu Beginn der eigenen Phase)
  for (const q of Object.values(s.einheiten)) {
    if (!q.aktiv || q.amBoden || q.seite !== side) continue
    for (const fx of (combatUnit(c, s, q.id).effects ?? []) as PhaseEffect[]) {
      if (fx.typ !== 'phase' || !fx.beschwoeren || !c.gegner.has(fx.beschwoeren.vorlage)) continue
      const count = s.runde % 2 === 0 && fx.beschwoeren.anzahlGerade ? fx.beschwoeren.anzahlGerade : fx.beschwoeren.anzahl
      for (let i = 0; i < count; i++) {
        const tile = freeNeighbour(c, s, q, fx.beschwoeren.vorlage)
        if (!tile) break
        const level = q.quelle.kind === 'gegner' ? Math.max(1, q.quelle.stufe - 8) : 10
        const unit = summonedUnit(c, s, fx.beschwoeren.vorlage, level, tile[0], tile[1], q.seite)
        const ev: GameEvent = { typ: 'einheit/erschienen', einheit: unit, quelle: q.name }
        out.push(ev)
        s = { ...s, einheiten: { ...s.einheiten, [unit.id]: unit } }
      }
    }
  }
  return out
}

/** Chance eines Zustands von `von` gegen `ziel` (E-95, mit Schutz aus Fähigkeiten und Auren). */
export function statusChanceOf(c: Content, gameState: GameState, from: string, target: string, status: Status, base: number): number | null {
  const a = combatUnit(c, gameState, from)
  const z = combatUnit(c, gameState, target)
  const protection = { minus: z.statusSchutz?.minus ?? 0, immun: [...(z.statusSchutz?.immun ?? [])] }
  let immovable = false
  for (const fx of z.effects ?? []) {
    if (fx.typ === 'zustandsschutz') {
      protection.minus += fx.minus ?? 0
      protection.immun.push(...(fx.immun ?? []))
    }
    if (fx.typ === 'regel' && fx.regel === 'unverrueckbar') immovable = true
  }
  return statusChance(a, z, { zustand: status, basis: base, fest: false }, protection, immovable)
}

function freeNeighbour(c: Content, gameState: GameState, q: UnitState, template: string): [number, number] | null {
  if (!gameState.karte) return null
  const grid = movementGrid(c, gameState.karte)
  const kind = enemyUnit(c, template, 1).movement
  const occupied = new Set(
    Object.values(gameState.einheiten)
      .filter((u) => u.aktiv)
      .map((u) => k(u.x, u.y)),
  )
  for (let r = 1; r <= 3; r++) {
    for (let dx = -r; dx <= r; dx++) {
      const dy = r - Math.abs(dx)
      for (const [x, y] of [
        [q.x + dx, q.y + dy],
        [q.x + dx, q.y - dy],
      ] as const) {
        if (x < 0 || y < 0 || x >= grid.width || y >= grid.height || occupied.has(k(x, y))) continue
        if (grid.costAt(x, y, kind) !== null) return [x, y]
      }
    }
  }
  return null
}

/** Neue Gegner-Einheit für Beschwörungen (wie in begegnungEinheiten). */
function summonedUnit(c: Content, gameState: GameState, template: string, level: number, x: number, y: number, side: Side): UnitState {
  const g = c.gegner.get(template)!
  const step = [...g.linie].reverse().find((l) => l.abStufe <= level) ?? g.linie[0]!
  const hp = enemyUnit(c, template, level).stats.hp
  const nr = Object.keys(gameState.einheiten).filter((id) => id.startsWith('r')).length + 1
  const same = Object.values(gameState.einheiten).filter((u) => u.quelle.kind === 'gegner' && u.quelle.vorlage === template).length + 1
  const durability: Record<string, number> = {}
  for (const wid of new Set(g.linie.map((l) => l.waffe))) durability[wid] = c.waffen.get(wid)?.hb ?? 0
  return {
    id: `r${nr}`,
    name: `${g.name} ${same}`,
    kuerzel: template.slice(0, 2).toUpperCase(),
    quelle: { kind: 'gegner', vorlage: template, stufe: level },
    seite: side,
    aktiv: true,
    x,
    y,
    hp,
    maxHp: hp,
    waffe: step.waffe,
    haltbarkeit: durability,
    erstarrung: 0,
    amBoden: null,
    aufgestandenGenutzt: false,
    hatBewegt: false,
    hatGehandelt: false,
    bewegt: 0,
    aktionen: [],
    spielerId: null,
    status: 'kampfbereit',
    verhalten: 'angreifen',
    start: [x, y],
  }
}

/**
 * Auren mit Chance („Regieanweisung“, E-123): zu Beginn der eigenen Phase würfelt jede Einheit der Seite einmal
 * mit der höchsten Chance ihrer Auren; gelingt der Wurf, wirken diese Auren bis zum nächsten Wurf.
 */
export function auraRolls(c: Content, gameState: GameState, side: Side, rng: Rng): GameEvent | null {
  const rolls: Extract<GameEvent, { typ: 'aura/gewuerfelt' }>['wuerfe'] = []
  for (const q of Object.values(gameState.einheiten)) {
    if (!q.aktiv || q.seite !== side) continue
    const u = combatUnit(c, gameState, q.id)
    let best: { chance: number; fx: SkillEffect } | null = null
    for (const fx of u.effects ?? []) {
      if (fx.typ !== 'aura' || !fx.chance) continue
      const chance = chanceOf(fx.chance, u.stats)
      if (!best || chance > best.chance) best = { chance, fx }
    }
    if (!best) continue
    if (q.amBoden) {
      if (q.auraAktiv) rolls.push({ id: q.id, faehigkeit: abilityWith(c, best.fx), wurf: 0, chance: 0, aktiv: false })
      continue
    }
    const roll = rollD100(rng)
    rolls.push({ id: q.id, faehigkeit: abilityWith(c, best.fx), wurf: roll, chance: best.chance, aktiv: roll <= best.chance })
  }
  return rolls.length ? { typ: 'aura/gewuerfelt', wuerfe: rolls } : null
}

/** Name der Fähigkeit, zu der ein Effekt gehört. */
const abilityWith = (c: Content, fx: SkillEffect): string =>
  [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Aura'
