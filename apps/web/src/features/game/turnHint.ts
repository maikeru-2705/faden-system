/** The sentence at the top of the map that tells a player what is going on and what to do next. */
import type { UnitState } from '@faden/game'

export interface TurnHintInput {
  encounterRunning: boolean
  decided: boolean
  phase: 'player' | 'enemy'
  /** The player's own units on the map. */
  mine: UnitState[]
  /** Which of them can still act (alive, not stunned, not done). */
  canStillAct: (u: UnitState) => boolean
  selected: UnitState | null
}

export interface TurnHintResult {
  text: string
  /** Louder styling while it is the player's turn to act. */
  yourTurn: boolean
}

export function turnHint(i: TurnHintInput): TurnHintResult | null {
  if (!i.encounterRunning || i.decided || i.mine.length === 0) return null
  if (i.phase === 'enemy') return { text: 'Gegnerphase: die Gegner sind am Zug. Du musst nichts tun.', yourTurn: false }
  const ready = i.mine.filter((u) => !u.hasActed && i.canStillAct(u))
  if (ready.length === 0) return { text: 'Alle deine Figuren haben gehandelt. Warte, bis die Runde weitergeht.', yourTurn: false }
  const s = i.selected && ready.some((u) => u.id === i.selected!.id) ? i.selected : null
  const first = (u: UnitState) => u.name.split(' ')[0]
  if (s) {
    return s.hasMoved
      ? { text: `${first(s)} hat sich bewegt. Wähle eine Aktion im Menü, oder „Warten“.`, yourTurn: true }
      : { text: `Du bist dran: ziehe ${first(s)} auf ein blaues Feld, oder öffne das Menü mit einem Klick auf die Figur.`, yourTurn: true }
  }
  return {
    text: `Du bist dran: wähle eine deiner Figuren (${ready.length} ${ready.length === 1 ? 'kann' : 'können'} noch handeln).`,
    yourTurn: true,
  }
}
