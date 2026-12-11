/**
 * Siegbedingungen (E-84): für alle sichtbarer Text mit Fortschritt, automatisch geprüft.
 * Eine erfüllte Bedingung genügt („oder“). Ist eine erfüllt, steht der Sieg fest (E-138, `ausgangPruefen`);
 * abschließen bleibt Sache der SL (E-80).
 */
import type { Content, Victory } from '@faden/content'
import { SPONTANEOUS, type Outcome, type UnitState, type GameState } from './state.ts'

export interface VictoryRow {
  text: string
  fortschritt: string
  erfuellt: boolean
}

export interface VictoryState {
  zeilen: VictoryRow[]
  erfuellt: boolean
  /** Keine automatische Bedingung: die SL sagt das Ziel an. */
  nurSl: boolean
}

/** Besiegt = vom Feld (gefallen/zurückgezogen) oder ganz erstarrt; wartende Verstärkung zählt als noch nicht besiegt. */
export const defeated = (e: UnitState) => (!e.aktiv && e.status !== 'wartet_auf_einsatz') || e.erstarrung >= 4

export function victoryState(c: Content, gameState: GameState): VictoryState | null {
  const b = gameState.begegnung ? c.begegnungen.get(gameState.begegnung) : undefined
  if (!b) return null
  const map = c.karten.get(b.karte)
  const enemy = Object.values(gameState.einheiten).filter((e) => e.seite === 'gegner')
  const player = Object.values(gameState.einheiten).filter((e) => e.seite === 'spieler' && e.aktiv)
  const line = (s: Victory): VictoryRow => {
    switch (s.art) {
      case 'alle_besiegen': {
        const away = enemy.filter(defeated).length
        return { text: 'Alle Gegner besiegen', fortschritt: `${away}/${enemy.length} besiegt`, erfuellt: enemy.length > 0 && away === enemy.length }
      }
      case 'besiegen': {
        const targets = enemy.filter((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === s.vorlage)
        const name = c.gegner.get(s.vorlage)?.name ?? s.vorlage
        const away = targets.filter(defeated).length
        return {
          text: `${name} besiegen`,
          fortschritt: targets.length > 1 ? `${away}/${targets.length} besiegt` : away ? 'besiegt' : 'steht noch',
          erfuellt: targets.length > 0 && away === targets.length,
        }
      }
      case 'feld_erreichen': {
        const zone = map?.zonen.find((z) => z.id === s.zone)
        const tiles = new Set(zone?.felder.map(([x, y]) => `${x},${y}`) ?? [])
        const inside = player.filter((e) => !e.amBoden && tiles.has(`${e.x},${e.y}`)).length
        const deadline = s.bisRunde ? ` bis zum Ende von Runde ${s.bisRunde}` : ''
        const who = s.wer === 'alle' ? 'Alle Figuren' : 'Eine Figur'
        const timeUp = s.bisRunde !== undefined && gameState.runde > s.bisRunde
        // Erst nach der Barriere (E-124: die Naht öffnet sich, wenn Omnis' Kreise gebrochen sind)
        const b = s.nachBarriere
          ? Object.values(gameState.einheiten).find((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === s.nachBarriere && e.barriere)
          : undefined
        const open = !s.nachBarriere || (b?.barriere?.kreise ?? 0) <= 0
        const bName = s.nachBarriere ? (c.gegner.get(s.nachBarriere)?.name ?? s.nachBarriere) : ''
        return {
          text: `${who}: ${zone?.name ?? s.zone} erreichen${deadline}${s.nachBarriere ? `, sobald die Kreise von ${bName} gebrochen sind` : ''}`,
          fortschritt: `${inside}/${player.length} dort${s.bisRunde ? ` · Runde ${Math.min(gameState.runde, s.bisRunde)}/${s.bisRunde}` : ''}${b?.barriere ? ` · Kreise ${b.barriere.kreise} übrig` : ''}`,
          erfuellt: open && !timeUp && (s.wer === 'alle' ? player.length > 0 && inside === player.length : inside > 0),
        }
      }
      case 'ueberleben': {
        // Erfüllt, sobald Runde n vorbei ist (also ab der Spielerphase von Runde n + 1)
        const achieved = gameState.runde > s.runden
        return {
          text: `Bis zum Ende von Runde ${s.runden} durchhalten`,
          fortschritt: `Runde ${Math.min(gameState.runde, s.runden)}/${s.runden}`,
          erfuellt: achieved,
        }
      }
    }
  }
  const lines = b.sieg.map(line)
  return { zeilen: lines, erfuellt: lines.some((z) => z.erfuellt), nurSl: lines.length === 0 }
}

/**
 * Steht der Ausgang fest (E-138)? Sieg: eine Siegbedingung ist erfüllt (spontaner Kampf: alle Gegner besiegt).
 * Niederlage: kein Held steht mehr (alle gefallen, am Boden, zurückgezogen oder ganz erstarrt).
 * Nicht während der Aufstellung, nicht wenn die SL zurückgenommen hat.
 */
export function checkOutcome(c: Content, gameState: GameState): Outcome | null {
  if (!gameState.begegnung || gameState.ausgang || gameState.ausgangAus || gameState.aufstellung) return null
  const units = Object.values(gameState.einheiten)
  const heroes = units.filter((e) => e.seite === 'spieler' && e.status !== 'wartet_auf_einsatz')
  if (heroes.length > 0 && heroes.every((e) => !e.aktiv || e.amBoden !== null || e.erstarrung >= 4))
    return { art: 'niederlage', grund: 'Keiner der Helden steht mehr.', auto: true }
  const s = victoryState(c, gameState)
  if (s?.erfuellt)
    return {
      art: 'sieg',
      grund: s.zeilen
        .filter((z) => z.erfuellt)
        .map((z) => z.text)
        .join(' · '),
      auto: true,
    }
  if (!s && gameState.begegnung === SPONTANEOUS) {
    const enemy = units.filter((e) => e.seite === 'gegner')
    if (enemy.length > 0 && enemy.every(defeated)) return { art: 'sieg', grund: 'Alle Gegner besiegt', auto: true }
  }
  return null
}
