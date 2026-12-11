/**
 * Vorschläge für die Gegnerphase (E-78, E-79): Zug und Ziel je Gegner nach seinem Verhalten.
 * Rein und deterministisch – dieselbe Funktion zeigt der Browser als Vorschau und führt der Server aus.
 */
import { manhattan, type Forecast } from '@faden/rules'
import type { Content } from '@faden/content'
import { apply } from './events.ts'
import { moveRange, weaponsOf } from './einheiten.ts'
import { canAct, type UnitState, type GameState } from './state.ts'
import { attackForecast } from './befehle.ts'
import { activeAbilities } from './faehigkeiten.ts'

export interface Suggestion {
  id: string
  /** Zielfeld (gleich dem aktuellen = stehen bleiben). */
  feld: [number, number]
  kosten: number
  angriff: { ziel: string; waffe: string; fc: Forecast } | null
  /** Statt anzugreifen: eine Fähigkeit einsetzen (E-98). */
  faehigkeit?: { id: string; ziel?: string }
  /** Kurze Begründung für die SL. */
  text: string
}

/** Radius um den Startpunkt für „bereich_bewachen“. */
export const GUARD_RANGE = 3

/** Erwarteter Schaden einer Seite (Treffer- und Krit-Chance eingerechnet). */
function expected(s: Forecast['attacker']): number {
  const perStrike = s.damage * (1 + (2 * s.crit) / 100)
  return (s.hit / 100) * perStrike * s.attacks * s.strikes
}

/** Die Gegner, die in dieser Phase noch handeln können (in fester Reihenfolge). */
export function openEnemies(gameState: GameState): UnitState[] {
  return Object.values(gameState.einheiten)
    .filter((e) => e.seite === 'gegner' && canAct(e) && !e.hatGehandelt)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

export function enemySuggestion(c: Content, gameState: GameState, id: string): Suggestion | null {
  const e = gameState.einheiten[id]
  if (!e || e.seite !== 'gegner' || !canAct(e) || e.hatGehandelt) return null
  const behavior = e.verhalten ?? 'angreifen'
  const here: [number, number] = [e.x, e.y]
  const stay: Suggestion = { id, feld: here, kosten: 0, angriff: null, text: 'wartet' }
  if (behavior === 'ignoriert') return { ...stay, text: 'greift nicht ein' }

  const start = e.start ?? here
  const inArea = ([x, y]: [number, number]) => manhattan({ x, y }, { x: start[0], y: start[1] }) <= GUARD_RANGE
  const area = behavior === 'halten' || e.hatBewegt ? new Map([[`${e.x},${e.y}`, 0]]) : moveRange(c, gameState, id)
  const tiles = [...area.entries()]
    .map(([k, cost]) => ({ feld: k.split(',').map(Number) as [number, number], kosten: cost }))
    .filter(({ feld: tile }) => behavior !== 'bereich_bewachen' || inArea(tile))
  const targets = Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite === 'spieler' && !u.amBoden)
  if (targets.length === 0) return { ...stay, text: 'kein Ziel' }

  // Alle Angriffe aus allen erreichbaren Feldern bewerten
  let bestOne: { wert: number; v: Suggestion } | null = null
  for (const { feld: tile, kosten: cost } of tiles) {
    const moved = tile[0] === e.x && tile[1] === e.y ? gameState : apply(gameState, { typ: 'einheit/bewegt', id, x: tile[0], y: tile[1], kosten: cost })
    for (const z of targets) {
      for (const w of weaponsOf(c, e)) {
        const fc = attackForecast(c, moved, id, z.id, w)
        if (typeof fc === 'string') continue
        const damage = expected(fc.attacker)
        const victory = fc.attacker.damage * fc.attacker.attacks * fc.attacker.strikes >= z.hp ? 50 * (fc.attacker.hit / 100) : 0
        const against = fc.defender ? expected(fc.defender) : 0
        const value = damage + victory - against / 2 - cost * 0.01
        if (!bestOne || value > bestOne.wert) {
          const kind = fc.attacker.attacks === 2 ? ' ×2' : ''
          bestOne = {
            wert: value,
            v: {
              id,
              feld: tile,
              kosten: cost,
              angriff: { ziel: z.id, waffe: w, fc },
              text: `greift ${z.name} an: ${fc.attacker.damage}${kind} Schaden, ${fc.attacker.hit} % Treffer${fc.attacker.crit ? `, ${fc.attacker.crit} % Krit` : ''}`,
            },
          }
        }
      }
    }
  }
  // Fähigkeiten (E-98): von jedem Feld aus bewerten; besser als der beste Angriff → einsetzen
  for (const { feld: tile, kosten: cost } of tiles) {
    const moved = tile[0] === e.x && tile[1] === e.y ? gameState : apply(gameState, { typ: 'einheit/bewegt', id, x: tile[0], y: tile[1], kosten: cost })
    for (const a of activeAbilities(c, moved, id)) {
      if (!a.automatisch || a.gesperrt) continue
      const options = a.ziele === 'selbst' ? [] : a.ziele
      for (const o of options) {
        const value = (o.wert ?? 0) - cost * 0.01
        if (value <= 0 || (bestOne && value <= bestOne.wert)) continue
        bestOne = { wert: value, v: { id, feld: tile, kosten: cost, angriff: null, faehigkeit: { id: a.id, ziel: o.id }, text: `${a.name}: ${o.text}` } }
      }
    }
  }
  if (bestOne) return bestOne.v
  if (behavior === 'halten') return { ...stay, text: 'hält die Stellung (niemand in Reichweite)' }

  // Kein Angriff möglich: auf das nächste Ziel zurücken (bei „bereich_bewachen“ nur, wenn es nahe am Bereich ist)
  const gap = ([x, y]: [number, number]) => Math.min(...targets.map((z) => manhattan({ x, y }, z)))
  if (behavior === 'bereich_bewachen' && Math.min(...targets.map((z) => manhattan(z, { x: start[0], y: start[1] }))) > GUARD_RANGE * 2) {
    return { ...stay, text: 'bewacht seinen Bereich' }
  }
  const target = tiles.reduce((a, b) => (gap(b.feld) < gap(a.feld) || (gap(b.feld) === gap(a.feld) && b.kosten < a.kosten) ? b : a))
  if (target.feld[0] === e.x && target.feld[1] === e.y) return { ...stay, text: 'kommt nicht näher heran' }
  const nextOf = targets.reduce((a, b) =>
    manhattan(b, { x: target.feld[0], y: target.feld[1] }) < manhattan(a, { x: target.feld[0], y: target.feld[1] }) ? b : a,
  )
  return { id, feld: target.feld, kosten: target.kosten, angriff: null, text: `rückt auf ${nextOf.name} vor` }
}
