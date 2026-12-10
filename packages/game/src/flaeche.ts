/**
 * Flächen (E-96, E-98): Gambit-Formen auf dem Raster, Kristallwolken als Kartenzonen mit Dauer,
 * Phasen-Wirkungen mit Zustandschance (Sog, Gewicht der Gewissheit) und Beschwörungen (Ruf der Leere).
 */
import { rollD100, type Rng } from '@faden/shared'
import { chanceVon, manhattan, statusChance, type SkillEffect, type Zustand } from '@faden/rules'
import { enemyUnit, movementGrid, type Content } from '@faden/content'
import { kampfEinheit } from './einheiten.ts'
import { anwenden, type Ereignis } from './events.ts'
import type { EinheitState, Seite, Spielstand } from './state.ts'
import { diesesPhasenende, mitZustand, type ZustandArt } from './zustaende.ts'

export type GambitEffekt = Extract<SkillEffect, { typ: 'gambit' }>
export type PhasenEffekt = Extract<SkillEffect, { typ: 'phase' }>

export interface Wolke {
  id: string
  felder: string[]
  /** Liegt bis zum Ende dieser Runde. */
  bisRunde: number
  /** Grund-Chance für Erstarrung +1 und Mag der Quelle (E-95). */
  basis: number
  quelleMag: number
  quelle: string
}

export const RICHTUNGEN = { n: [0, -1], o: [1, 0], s: [0, 1], w: [-1, 0] } as const
export const RICHTUNG_NAME: Record<keyof typeof RICHTUNGEN, string> = { n: 'Norden', o: 'Osten', s: 'Süden', w: 'Westen' }

const k = (x: number, y: number) => `${x},${y}`

/** Felder eines Gambits. `option`: Richtung (n/o/s/w) für Linie/Kegel, „x,y“ für Kreis/Quadrat um ein Ziel, sonst um sich. */
export function gambitFelder(g: GambitEffekt, von: { x: number; y: number }, option: string, breite: number, hoehe: number): string[] {
  const out: string[] = []
  const add = (x: number, y: number) => x >= 0 && y >= 0 && x < breite && y < hoehe && out.push(k(x, y))
  if (g.form === 'linie' || g.form === 'kegel') {
    const r = RICHTUNGEN[option as keyof typeof RICHTUNGEN]
    if (!r) return []
    const [dx, dy] = r
    for (let i = 1; i <= g.groesse; i++) {
      const breiteHier = g.form === 'kegel' ? i - 1 : 0
      for (let q = -breiteHier; q <= breiteHier; q++) add(von.x + dx * i + (dy !== 0 ? q : 0), von.y + dy * i + (dx !== 0 ? q : 0))
    }
    return out
  }
  const [cx, cy] = g.um === 'ziel' ? (option.split(',').map(Number) as [number, number]) : [von.x, von.y]
  for (let x = cx - g.groesse; x <= cx + g.groesse; x++) {
    for (let y = cy - g.groesse; y <= cy + g.groesse; y++) {
      const drin = g.form === 'quadrat' ? true : Math.abs(x - cx) + Math.abs(y - cy) <= g.groesse
      if (drin && !(g.um !== 'ziel' && x === von.x && y === von.y)) add(x, y)
    }
  }
  return out
}

/** Mögliche Optionen eines Gambits: Richtungen, Zielfelder (Einheiten in Reichweite) oder „hier“. */
export function gambitOptionen(stand: Spielstand, e: EinheitState, g: GambitEffekt): string[] {
  if (g.form === 'linie' || g.form === 'kegel') return Object.keys(RICHTUNGEN)
  if (g.um !== 'ziel') return ['hier']
  const r = g.reichweite ?? 1
  return Object.values(stand.einheiten)
    .filter((u) => u.aktiv && u.seite !== e.seite && !u.amBoden && manhattan(e, u) <= r)
    .map((u) => k(u.x, u.y))
}

/** Einheiten, die ein Gambit trifft. */
export function gambitZiele(stand: Spielstand, e: EinheitState, g: GambitEffekt, felder: string[]): EinheitState[] {
  const f = new Set(felder)
  return Object.values(stand.einheiten).filter(
    (u) => u.aktiv && !u.amBoden && u.id !== e.id && f.has(k(u.x, u.y)) && ((g.ziele ?? 'gegner') === 'alle' || u.seite !== e.seite),
  )
}

/** Liegt das Feld in einer Wolke? */
export const wolkeAuf = (stand: Spielstand, x: number, y: number): Wolke | undefined => stand.wolken?.find((w) => w.felder.includes(k(x, y)))

/** Chance der Wolke gegen eine Einheit (Erstarrung +1; Schutz aus Fähigkeiten und Auren). */
export function wolkenChance(c: Content, stand: Spielstand, w: Wolke, ziel: string): number | null {
  const z = kampfEinheit(c, stand, ziel)
  const schutz = { minus: z.statusSchutz?.minus ?? 0, immun: [...(z.statusSchutz?.immun ?? [])] }
  for (const fx of z.effects ?? []) {
    if (fx.typ !== 'zustandsschutz') continue
    schutz.minus += fx.minus ?? 0
    schutz.immun.push(...(fx.immun ?? []))
  }
  return statusChance({ stats: { mag: w.quelleMag } }, z, { zustand: 'erstarrung', basis: w.basis, fest: false }, schutz, false)
}

/** Erstarrungswurf einer Wolke gegen eine Einheit; Ereignis nur bei Erfolg. */
export function wolkenWurf(c: Content, stand: Spielstand, w: Wolke, e: EinheitState, rng: Rng, anlass: string): Ereignis[] {
  if (e.erstarrung >= 4) return []
  const chance = wolkenChance(c, stand, w, e.id) ?? 0
  const wurf = rollD100(rng)
  if (wurf > chance) return []
  return [
    {
      typ: 'einheit/zustand',
      id: e.id,
      zustaende: e.zustaende ?? [],
      erstarrung: e.erstarrung + 1,
      grund: `Kristallwolke (${w.quelle}, ${anlass}: ${wurf} gegen ${chance} %)`,
    },
  ]
}

/**
 * Zu Beginn einer Phase (E-98): Wolken-Würfe für die Einheiten der beginnenden Seite in Wolken,
 * Phasen-Wirkungen mit Zustand (eigene oder gegnerische Phase) und Beschwörungen.
 */
export function phasenBeginn(c: Content, stand: Spielstand, seite: Seite, rng: Rng): Ereignis[] {
  const out: Ereignis[] = []
  let s = stand
  // Auren mit Chance (E-123)
  const auren = aurenWuerfe(c, s, seite, rng)
  if (auren) {
    out.push(auren)
    s = anwenden(s, auren)
  }
  // Wolken
  for (const e of Object.values(s.einheiten)) {
    if (!e.aktiv || e.amBoden || e.seite !== seite) continue
    const w = wolkeAuf(s, e.x, e.y)
    if (w) out.push(...wolkenWurf(c, s, w, e, rng, 'Phasenbeginn'))
  }
  // Phasen-Wirkungen mit Zustand
  const bisher = new Map<string, EinheitState>()
  const aktuell = (u: EinheitState) => bisher.get(u.id) ?? u
  for (const q of Object.values(s.einheiten)) {
    if (!q.aktiv || q.amBoden) continue
    for (const fx of (kampfEinheit(c, s, q.id).effects ?? []) as PhasenEffekt[]) {
      if (fx.typ !== 'phase' || !fx.zustand) continue
      const wann = fx.wann ?? 'eigene'
      if ((wann === 'eigene') !== (q.seite === seite)) continue
      const zielSeite = (fx.ziel ?? 'gegner') === 'gegner' ? (q.seite === 'spieler' ? 'gegner' : 'spieler') : q.seite
      for (const z0 of Object.values(s.einheiten)) {
        const z = aktuell(z0)
        if (!z.aktiv || z.amBoden || z.seite !== zielSeite || manhattan(q, z) > (fx.radius ?? 1)) continue
        const chance = zustandsChance(c, s, q.id, z.id, fx.zustand.zustand, fx.zustand.basis)
        if (chance === null) continue
        const wurf = rollD100(rng)
        if (wurf > chance) continue
        const neu: EinheitState =
          fx.zustand.zustand === 'erstarrung'
            ? { ...z, erstarrung: Math.min(4, z.erstarrung + (fx.zustand.stufen ?? 1)) }
            : { ...z, zustaende: mitZustand(z.zustaende, { art: fx.zustand.zustand as ZustandArt, bis: diesesPhasenende(s), quelle: q.name }) }
        bisher.set(z.id, neu)
        const name = [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Phasen-Wirkung'
        out.push({
          typ: 'einheit/zustand',
          id: z.id,
          zustaende: neu.zustaende ?? [],
          erstarrung: neu.erstarrung,
          grund: `${name} (${q.name}, ${wurf} gegen ${chance} %)`,
        })
      }
    }
  }
  // Beschwörungen (nur zu Beginn der eigenen Phase)
  for (const q of Object.values(s.einheiten)) {
    if (!q.aktiv || q.amBoden || q.seite !== seite) continue
    for (const fx of (kampfEinheit(c, s, q.id).effects ?? []) as PhasenEffekt[]) {
      if (fx.typ !== 'phase' || !fx.beschwoeren || !c.gegner.has(fx.beschwoeren.vorlage)) continue
      const anzahl = s.runde % 2 === 0 && fx.beschwoeren.anzahlGerade ? fx.beschwoeren.anzahlGerade : fx.beschwoeren.anzahl
      for (let i = 0; i < anzahl; i++) {
        const feld = freiesNachbarfeld(c, s, q, fx.beschwoeren.vorlage)
        if (!feld) break
        const stufe = q.quelle.kind === 'gegner' ? Math.max(1, q.quelle.stufe - 8) : 10
        const einheit = gerufeneEinheit(c, s, fx.beschwoeren.vorlage, stufe, feld[0], feld[1], q.seite)
        const ev: Ereignis = { typ: 'einheit/erschienen', einheit, quelle: q.name }
        out.push(ev)
        s = { ...s, einheiten: { ...s.einheiten, [einheit.id]: einheit } }
      }
    }
  }
  return out
}

/** Chance eines Zustands von `von` gegen `ziel` (E-95, mit Schutz aus Fähigkeiten und Auren). */
export function zustandsChance(c: Content, stand: Spielstand, von: string, ziel: string, zustand: Zustand, basis: number): number | null {
  const a = kampfEinheit(c, stand, von)
  const z = kampfEinheit(c, stand, ziel)
  const schutz = { minus: z.statusSchutz?.minus ?? 0, immun: [...(z.statusSchutz?.immun ?? [])] }
  let unverrueckbar = false
  for (const fx of z.effects ?? []) {
    if (fx.typ === 'zustandsschutz') {
      schutz.minus += fx.minus ?? 0
      schutz.immun.push(...(fx.immun ?? []))
    }
    if (fx.typ === 'regel' && fx.regel === 'unverrueckbar') unverrueckbar = true
  }
  return statusChance(a, z, { zustand, basis, fest: false }, schutz, unverrueckbar)
}

function freiesNachbarfeld(c: Content, stand: Spielstand, q: EinheitState, vorlage: string): [number, number] | null {
  if (!stand.karte) return null
  const grid = movementGrid(c, stand.karte)
  const art = enemyUnit(c, vorlage, 1).movement
  const belegt = new Set(
    Object.values(stand.einheiten)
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
        if (x < 0 || y < 0 || x >= grid.width || y >= grid.height || belegt.has(k(x, y))) continue
        if (grid.costAt(x, y, art) !== null) return [x, y]
      }
    }
  }
  return null
}

/** Neue Gegner-Einheit für Beschwörungen (wie in begegnungEinheiten). */
function gerufeneEinheit(c: Content, stand: Spielstand, vorlage: string, stufe: number, x: number, y: number, seite: Seite): EinheitState {
  const g = c.gegner.get(vorlage)!
  const step = [...g.linie].reverse().find((l) => l.abStufe <= stufe) ?? g.linie[0]!
  const hp = enemyUnit(c, vorlage, stufe).stats.hp
  const nr = Object.keys(stand.einheiten).filter((id) => id.startsWith('r')).length + 1
  const gleiche = Object.values(stand.einheiten).filter((u) => u.quelle.kind === 'gegner' && u.quelle.vorlage === vorlage).length + 1
  const haltbarkeit: Record<string, number> = {}
  for (const wid of new Set(g.linie.map((l) => l.waffe))) haltbarkeit[wid] = c.waffen.get(wid)?.hb ?? 0
  return {
    id: `r${nr}`,
    name: `${g.name} ${gleiche}`,
    kuerzel: vorlage.slice(0, 2).toUpperCase(),
    quelle: { kind: 'gegner', vorlage, stufe },
    seite,
    aktiv: true,
    x,
    y,
    hp,
    maxHp: hp,
    waffe: step.waffe,
    haltbarkeit,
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
export function aurenWuerfe(c: Content, stand: Spielstand, seite: Seite, rng: Rng): Ereignis | null {
  const wuerfe: Extract<Ereignis, { typ: 'aura/gewuerfelt' }>['wuerfe'] = []
  for (const q of Object.values(stand.einheiten)) {
    if (!q.aktiv || q.seite !== seite) continue
    const u = kampfEinheit(c, stand, q.id)
    let beste: { chance: number; fx: SkillEffect } | null = null
    for (const fx of u.effects ?? []) {
      if (fx.typ !== 'aura' || !fx.chance) continue
      const chance = chanceVon(fx.chance, u.stats)
      if (!beste || chance > beste.chance) beste = { chance, fx }
    }
    if (!beste) continue
    if (q.amBoden) {
      if (q.auraAktiv) wuerfe.push({ id: q.id, faehigkeit: faehigkeitMit(c, beste.fx), wurf: 0, chance: 0, aktiv: false })
      continue
    }
    const wurf = rollD100(rng)
    wuerfe.push({ id: q.id, faehigkeit: faehigkeitMit(c, beste.fx), wurf, chance: beste.chance, aktiv: wurf <= beste.chance })
  }
  return wuerfe.length ? { typ: 'aura/gewuerfelt', wuerfe } : null
}

/** Name der Fähigkeit, zu der ein Effekt gehört. */
const faehigkeitMit = (c: Content, fx: SkillEffect): string =>
  [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Aura'
