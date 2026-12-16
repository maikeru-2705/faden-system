/** A label with a small gold count next to it (nothing when the count is 0). */
import type { ReactNode } from 'react'
import type { GameState } from '@faden/game'

export function WithBadge({ count, children }: { count: number; children: ReactNode }) {
  return (
    <>
      {children}
      {count > 0 && (
        <span className="badge gold" title={`${count} wartet auf Freigabe`} aria-label={`${count} wartet auf Freigabe`}>
          {count}
        </span>
      )}
    </>
  )
}

/** Player characters the GM has not released yet. */
export const waitingForApproval = (state: Pick<GameState, 'characters'>) => Object.values(state.characters).filter((f) => f.status === 'submitted').length
