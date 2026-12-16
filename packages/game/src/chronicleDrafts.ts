/** Suggested chronicle entries (drafts) the game writes for the GM to edit. */
import type { Content } from '@faden/content'
import type { GameEvent } from './events.ts'
import type { GameState } from './state.ts'

/** After an encounter with a decided outcome: "<name>: gewonnen/verloren" with the reason as text. */
export function encounterDraft(c: Content, gameState: GameState): GameEvent[] {
  const outcome = gameState.outcome
  if (!gameState.encounter || !outcome) return []
  const name = c.encounters.get(gameState.encounter)?.name ?? 'Begegnung'
  return [
    {
      type: 'chronicle/drafted',
      draft: {
        id: `cd${gameState.seq}`,
        kind: 'event',
        title: `${name}: ${outcome.kind === 'victory' ? 'gewonnen' : 'verloren'}`,
        text: outcome.reason ?? '',
        when: '',
      },
    },
  ]
}
