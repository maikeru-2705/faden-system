/**
 * Siegbedingungen (E-84): für alle sichtbarer Text mit Fortschritt, automatisch geprüft.
 * Eine erfüllte Bedingung genügt („oder“). Ist eine erfüllt, steht der Sieg fest (E-138, `ausgangPruefen`);
 * abschließen bleibt Sache der SL (E-80).
 */
import type { Content, Victory } from '@faden/content'
import { SPONTANEOUS, type Outcome, type UnitState, type GameState } from '../state.ts'

export interface VictoryRow {
  text: string
  progress: string
  fulfilled: boolean
}

export interface VictoryState {
  rows: VictoryRow[]
  fulfilled: boolean
  /** Keine automatische Bedingung: die SL sagt das Ziel an. */
  gmOnly: boolean
}

/** Besiegt = vom Feld (gefallen/zurückgezogen) oder ganz erstarrt; wartende Verstärkung zählt als noch nicht besiegt. */
export const defeated = (e: UnitState) => (!e.active && e.status !== 'awaiting_deployment') || e.torpor >= 4

export function victoryState(c: Content, gameState: GameState): VictoryState | null {
  const b = gameState.encounter ? c.encounters.get(gameState.encounter) : undefined
  if (!b) return null
  const map = c.maps.get(b.map)
  const enemy = Object.values(gameState.units).filter((e) => e.side === 'enemy')
  const player = Object.values(gameState.units).filter((e) => e.side === 'player' && e.active)
  const line = (s: Victory): VictoryRow => {
    switch (s.kind) {
      case 'defeat_all': {
        const away = enemy.filter(defeated).length
        return { text: 'Alle Gegner besiegen', progress: `${away}/${enemy.length} besiegt`, fulfilled: enemy.length > 0 && away === enemy.length }
      }
      case 'defeat_target': {
        const targets = enemy.filter((e) => e.source.kind === 'enemy' && e.source.template === s.template)
        const name = c.enemies.get(s.template)?.name ?? s.template
        const away = targets.filter(defeated).length
        return {
          text: `${name} besiegen`,
          progress: targets.length > 1 ? `${away}/${targets.length} besiegt` : away ? 'besiegt' : 'steht noch',
          fulfilled: targets.length > 0 && away === targets.length,
        }
      }
      case 'reach_tile': {
        const zone = map?.zones.find((z) => z.id === s.zone)
        const tiles = new Set(zone?.tiles.map(([x, y]) => `${x},${y}`) ?? [])
        const inside = player.filter((e) => !e.downed && tiles.has(`${e.x},${e.y}`)).length
        const deadline = s.untilRound ? ` bis zum Ende von Runde ${s.untilRound}` : ''
        const who = s.who === 'all' ? 'Alle Figuren' : 'Eine Figur'
        const timeUp = s.untilRound !== undefined && gameState.round > s.untilRound
        // Erst nach der Barriere (E-124: die Naht öffnet sich, wenn Omnis' Kreise gebrochen sind)
        const b = s.afterBarrier
          ? Object.values(gameState.units).find((e) => e.source.kind === 'enemy' && e.source.template === s.afterBarrier && e.barrier)
          : undefined
        const open = !s.afterBarrier || (b?.barrier?.circles ?? 0) <= 0
        const bName = s.afterBarrier ? (c.enemies.get(s.afterBarrier)?.name ?? s.afterBarrier) : ''
        return {
          text: `${who}: ${zone?.name ?? s.zone} erreichen${deadline}${s.afterBarrier ? `, sobald die Kreise von ${bName} gebrochen sind` : ''}`,
          progress: `${inside}/${player.length} dort${s.untilRound ? ` · Runde ${Math.min(gameState.round, s.untilRound)}/${s.untilRound}` : ''}${b?.barrier ? ` · Kreise ${b.barrier.circles} übrig` : ''}`,
          fulfilled: open && !timeUp && (s.who === 'all' ? player.length > 0 && inside === player.length : inside > 0),
        }
      }
      case 'survive': {
        // Erfüllt, sobald Runde n vorbei ist (also ab der Spielerphase von Runde n + 1)
        const achieved = gameState.round > s.rounds
        return {
          text: `Bis zum Ende von Runde ${s.rounds} durchhalten`,
          progress: `Runde ${Math.min(gameState.round, s.rounds)}/${s.rounds}`,
          fulfilled: achieved,
        }
      }
    }
  }
  const lines = b.victory.map(line)
  return { rows: lines, fulfilled: lines.some((z) => z.fulfilled), gmOnly: lines.length === 0 }
}

/**
 * Steht der Ausgang fest (E-138)? Sieg: eine Siegbedingung ist erfüllt (spontaner Kampf: alle Gegner besiegt).
 * Niederlage: kein Held steht mehr (alle gefallen, am Boden, zurückgezogen oder ganz erstarrt).
 * Nicht während der Aufstellung, nicht wenn die SL zurückgenommen hat.
 */
export function checkOutcome(c: Content, gameState: GameState): Outcome | null {
  if (!gameState.encounter || gameState.outcome || gameState.outcomeOff || gameState.deployment) return null
  const units = Object.values(gameState.units)
  const heroes = units.filter((e) => e.side === 'player' && e.status !== 'awaiting_deployment')
  if (heroes.length > 0 && heroes.every((e) => !e.active || e.downed !== null || e.torpor >= 4))
    return { kind: 'defeat', reason: 'Keiner der Helden steht mehr.', auto: true }
  const s = victoryState(c, gameState)
  if (s?.fulfilled)
    return {
      kind: 'victory',
      reason: s.rows
        .filter((z) => z.fulfilled)
        .map((z) => z.text)
        .join(' · '),
      auto: true,
    }
  if (!s && gameState.encounter === SPONTANEOUS) {
    const enemy = units.filter((e) => e.side === 'enemy')
    if (enemy.length > 0 && enemy.every(defeated)) return { kind: 'victory', reason: 'Alle Gegner besiegt', auto: true }
  }
  return null
}
