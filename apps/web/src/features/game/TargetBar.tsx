import { victoryState } from '@faden/game'
import { contentFor } from '../../lib/content.ts'
import { Icon } from '../../components/Icon.tsx'
import type { Game as GameStatus } from '../../lib/useGame.ts'

/** Objective of the encounter for everyone, with progress (E-84). The GM text with spoilers stays in the GM tab. */
export function TargetBar({ state: gameState }: { state: GameStatus['state'] }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s) return null
  return (
    <div className="target-strip" role="status" aria-label="Ziel der Begegnung">
      <strong>Ziel</strong>
      {s.gmOnly ? (
        <span className="muted">sagt die Spielleitung an</span>
      ) : (
        s.rows.map((z, i) => (
          <span key={i} className={`target ${z.fulfilled ? 'met' : ''}`}>
            {i > 0 && <span className="or">oder</span>}
            {z.fulfilled && <Icon name="check" size={14} />}
            {z.text}
            <span className="progress">({z.progress})</span>
          </span>
        ))
      )}
    </div>
  )
}
