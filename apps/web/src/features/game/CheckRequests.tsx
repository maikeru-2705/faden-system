/** Requested checks (E-103): the player sees the chance and rolls themselves. */
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { controllerOf, requestedCheck, type GameState } from '@faden/game'
import type { Me } from '../../lib/api.ts'
import { contentFor } from '../../lib/content.ts'
import { Icon } from '../../components/Icon.tsx'
import { CHECK_DIFFICULTY_LABEL } from '@faden/content'

export function CheckRequests({ state: gameState, me }: { state: GameState; me: Me }) {
  const command = useCommand()
  const message = useNotify()
  const mine = (gameState.checkRequests ?? []).filter((a) => me.role !== 'gm' && a.player === me.id)
  const c = contentFor(gameState)
  // Open checks of others that one of my characters could help with (not the one rolling)
  const helpable = (gameState.checkRequests ?? []).filter((a) => me.role !== 'gm' && a.player !== me.id && a.player !== null)
  const myCharacters = Object.values(gameState.characters)
    .filter((f) => controllerOf(gameState, f.id) === me.id)
    .map((f) => f.id)
  if (mine.length === 0 && (helpable.length === 0 || myCharacters.length === 0)) return null
  const first = (id: string) => c.characters.get(id)?.name.split(' ')[0] ?? id
  return (
    <div className="check-requests" role="alert">
      {helpable.map((a) => {
        const helping = myCharacters.find((id) => a.helpers?.includes(id))
        const free = myCharacters.find((id) => id !== a.character && !a.helpers?.includes(id))
        return (
          <div key={a.id} className="check-request">
            <p>
              <strong>{first(a.character)}</strong> würfelt eine Probe.
              {helping ? ` ${first(helping)} hilft (+10 %).` : ''}
            </p>
            {helping ? (
              <button className="quiet" onClick={async () => message(await command({ type: 'help_check', request: a.id, helper: helping, remove: true }))}>
                Doch nicht helfen
              </button>
            ) : (
              free && (
                <button onClick={async () => message(await command({ type: 'help_check', request: a.id, helper: free }))}>
                  Ich helfe ({first(free)}, +10 %)
                </button>
              )
            )}
          </div>
        )
      })}
      {mine.map((a) => {
        const p = requestedCheck(c, gameState, a)
        return (
          <div key={a.id} className="check-request">
            <p className="command-title">Die Spielleitung fordert eine Probe</p>
            <p>
              <strong>{p.who}</strong> – {p.statName} ({p.number}), {CHECK_DIFFICULTY_LABEL[a.difficulty]}
              {p.note ? ` · ${p.note}` : ''}
            </p>
            {p.helpers > 0 && (
              <p>
                Hilfe von {a.helpers!.map(first).join(', ')} (+{p.helpers * 10} %)
              </p>
            )}
            <p className="check-chance">Chance {p.chance} %</p>
            <button
              className="primary"
              onClick={async () =>
                message(await command({ type: 'check', request: a.id, who: p.who, value: p.statName, number: p.number, difficulty: a.difficulty }))
              }
            >
              <Icon name="star" /> W100 würfeln
            </button>
          </div>
        )
      })}
    </div>
  )
}
