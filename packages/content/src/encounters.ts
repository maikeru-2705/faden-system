/**
 * Karten und Begegnungen: Bewegungsraster für den Regelkern, Begegnungsbudget (08 §5).
 */
import type { MovementGrid, MovementType } from '@faden/rules'
import type { Content } from './registry.ts'
import type { Begegnung, Gelaende, Karte } from './schemas.ts'

const get = <T>(map: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = map.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/** Gelände eines Felds. */
export function terrainAt(c: Content, k: Karte, x: number, y: number): Gelaende | undefined {
  const ch = k.zeilen[y]?.[x]
  if (ch === undefined) return undefined
  return c.gelaende.get(k.legende[ch]!)
}

/** Bewegungsraster einer Karte für `reachableCells` (01 §4.2). */
export function movementGrid(c: Content, karteId: string): MovementGrid {
  const k = get(c.karten, karteId, 'Karte')
  return {
    width: k.zeilen[0]!.length,
    height: k.zeilen.length,
    costAt: (x: number, y: number, movement: MovementType) => terrainAt(c, k, x, y)?.kosten[movement] ?? null,
  }
}

/** Rollenfaktor für die Kampfkraft (08 §5). */
export const ROLLEN_FAKTOR = { fussvolk: 0.7, standard: 1, elite: 1.5, boss: 3 } as const

/** Richtwerte des Verhältnisses Gegnerkraft / Gruppenkraft (08 §5). */
export const SCHWIERIGKEIT_ZIEL = { leicht: 0.8, mittel: 1.2, schwer: 1.6, boss: 2.0 } as const

/**
 * Begegnungsbudget: Summe (Stufe × Rollenfaktor) aller Gegner inkl. Verstärkung
 * geteilt durch die Summe der Heldenstufen (Begleiter zählen halb).
 */
export function begegnungsBudget(c: Content, begegnungId: string, heldenStufen: number[], begleiterStufen: number[] = []) {
  return budgetVon(c, get(c.begegnungen, begegnungId, 'Begegnung'), heldenStufen, begleiterStufen)
}

/** Wie `begegnungsBudget`, aber für eine (noch nicht gespeicherte) Begegnung. Unbekannte Vorlagen zählen 0. */
export function budgetVon(
  c: Content,
  b: Pick<Begegnung, 'gegner' | 'verstaerkung'>,
  heldenStufen: number[],
  begleiterStufen: number[] = [],
) {
  const kraft = (vorlage: string, stufe: number, anzahl = 1) => {
    const g = c.gegner.get(vorlage)
    return g ? stufe * ROLLEN_FAKTOR[g.rolle] * anzahl : 0
  }
  const gegner =
    b.gegner.reduce((s, e) => s + kraft(e.vorlage, e.stufe), 0) +
    b.verstaerkung.reduce((s, v) => s + kraft(v.vorlage, v.stufe, v.anzahl), 0)
  const gruppe = heldenStufen.reduce((s, l) => s + l, 0) + begleiterStufen.reduce((s, l) => s + l / 2, 0)
  return { gegnerkraft: gegner, gruppenkraft: gruppe, verhaeltnis: gruppe > 0 ? gegner / gruppe : Infinity }
}
