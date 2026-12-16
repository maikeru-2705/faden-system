/** The GM's "Erste Schritte": what a campaign needs before the first fight, computed from the content and the game state. */
import type { GameState } from '@faden/game'

export interface ChecklistInput {
  maps: number
  enemies: number
  encounters: number
  invited: number
  state: Pick<GameState, 'characters' | 'encounter'>
}

export type StepTarget = 'maps' | 'enemies' | 'encounters' | 'players' | 'characters' | 'fight'

export interface Step {
  id: StepTarget
  title: string
  hint: string
  done: boolean
}

export function checklist(i: ChecklistInput): Step[] {
  const released = Object.values(i.state.characters).some((f) => f.status === 'released')
  return [
    { id: 'maps', title: 'Eine Karte zeichnen', hint: 'Im Kartenwerkzeug malst du Gelände und legst Startfelder fest.', done: i.maps > 0 },
    { id: 'enemies', title: 'Gegner anlegen', hint: 'Eine Gegnervorlage bestimmt Werte, Klassen und Fähigkeiten.', done: i.enemies > 0 },
    { id: 'encounters', title: 'Eine Begegnung bauen', hint: 'Karte, Gegner und Startfelder zu einem Kampf verbinden.', done: i.encounters > 0 },
    { id: 'players', title: 'Spieler einladen', hint: 'Jeder bekommt einen eigenen Link.', done: i.invited > 0 },
    { id: 'characters', title: 'Figuren freigeben', hint: 'Spieler erschaffen ihre Figur, du gibst sie frei.', done: released },
    { id: 'fight', title: 'Den ersten Kampf starten', hint: 'Wähle in der Spielleitung eine Begegnung und starte sie.', done: !!i.state.encounter },
  ]
}

/** The first step that is not done yet (null when all are). */
export const nextStep = (steps: readonly Step[]) => steps.find((s) => !s.done) ?? null
