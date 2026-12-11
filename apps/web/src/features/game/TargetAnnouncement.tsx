/**
 * Target announcement at the start of combat (E-125): victory and defeat for everyone,
 * as soon as deployment is over. Whoever closes it closes it for everyone; then the encounter music starts.
 */
import { useCommand } from '../../lib/gameContext.tsx'
import { useRef, useState } from 'react'
import { victoryState, type GameState } from '@faden/game'
import { contentFor } from '../../lib/content.ts'
import { useKeyLayer } from '../../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../../hooks/useDialogFocus.ts'

const DEFEAT_DEFAULT = 'Alle eure Figuren fallen.'

export function TargetAnnouncement({ state: gameState }: { state: GameState }) {
  const command = useCommand()
  const c = contentFor(gameState)
  const enc = gameState.encounter ? c.encounters.get(gameState.encounter) : undefined
  const victory = victoryState(c, gameState)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = async () => {
    if (waiting) return
    setWaiting(true)
    const f = await command({ type: 'close_target_announcement' })
    // If someone else has already closed it, that is not an error
    if (f && !f.startsWith('Gerade gibt es keine')) setError(f)
    setWaiting(false)
  }

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, !!enc)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return false
      void close()
      return true
    },
    { level: 'scene', active: !!enc },
  )

  if (!enc) return null
  const defeat = enc.defeat.length ? enc.defeat : [DEFEAT_DEFAULT]

  return (
    <div className="target-announcement-backdrop">
      <div className="target-announcement" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="target-announcement-title">
        <p className="target-announcement-place">{enc.place}</p>
        <h2 id="target-announcement-title">{enc.name}</h2>
        <div className="target-announcement-line-row victory">
          <span className="target-announcement-marker">Sieg</span>
          <ul>
            {!victory || victory.gmOnly ? (
              <li>Die Spielleitung sagt das Ziel an.</li>
            ) : (
              victory.rows.map((z, i) => (
                <li key={i}>
                  {i > 0 && <span className="or">oder </span>}
                  {z.text}
                </li>
              ))
            )}
          </ul>
        </div>
        <div className="target-announcement-line-row defeat">
          <span className="target-announcement-marker">Niederlage</span>
          <ul>
            {defeat.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
        {error && <p className="warn">{error}</p>}
        <button className="primary" autoFocus disabled={waiting} onClick={() => void close()}>
          Los!
        </button>
      </div>
    </div>
  )
}
