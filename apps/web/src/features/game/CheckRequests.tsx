/** Requested checks (E-103): the player sees the chance and rolls themselves. */
import { requestedCheck, type Command, type GameState } from '@faden/game'
import type { Me } from '../../lib/api.ts'
import { contentFor } from '../../lib/content.ts'
import { Symbol } from '../../components/Symbol.tsx'
import { CHECK_DIFFICULTY_LABEL } from '@faden/content'

export function CheckRequests({
  state: gameState,
  me: me,
  command: command,
  message: message,
}: {
  state: GameState
  me: Me
  command: (b: Command) => Promise<string | null>
  message: (t: string | null) => void
}) {
  const open = (gameState.checkRequests ?? []).filter((a) => me.role !== 'gm' && a.player === me.id)
  if (open.length === 0) return null
  const c = contentFor(gameState)
  return (
    <div className="check-requests" role="alert">
      {open.map((a) => {
        const p = requestedCheck(c, gameState, a)
        return (
          <div key={a.id} className="check-request">
            <p className="command-title">Die SL fordert eine Probe</p>
            <p>
              <strong>{p.who}</strong> – {p.statName} ({p.number}), {CHECK_DIFFICULTY_LABEL[a.difficulty]}
              {p.note ? ` · ${p.note}` : ''}
            </p>
            <p className="check-chance">Chance {p.chance} %</p>
            <button
              className="primary"
              onClick={async () =>
                message(await command({ type: 'check', request: a.id, who: p.who, value: p.statName, number: p.number, difficulty: a.difficulty }))
              }
            >
              <Symbol name="star" /> W100 würfeln
            </button>
          </div>
        )
      })}
    </div>
  )
}
