/** GM: all bonds at a glance, award points, and start support talks that are ready. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import { bondKey, bondPair, bondPoints, bondRank, readyTalks, type Command, type GameState } from '@faden/game'
import { contentFor } from '../../../lib/content.ts'
import { EmptyState } from '../../../components/EmptyState.tsx'

export function BondsArea({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> }) {
  const c = contentFor(gameState)
  const people = [...c.characters.values()]
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const name = (id: string) => c.characters.get(id)?.name.split(' ')[0] ?? id
  const keys = new Set(Object.keys(gameState.bonds ?? {}))
  if (a && b && a !== b) keys.add(bondKey(a, b))
  const talks = readyTalks(c, gameState)
  if (people.length < 2) return <EmptyState icon="characters">Bindungen brauchen mindestens zwei Figuren.</EmptyState>
  return (
    <section className="panel">
      <h2>Bindungen</h2>
      {talks.map((t) => (
        <div key={t.scene} className="victory">
          <p>
            Unterstützungsgespräch bereit: <strong>{c.scenes.get(t.scene)?.title ?? t.scene}</strong> ({name(t.pair[0])} und {name(t.pair[1])}, Rang {t.rank})
          </p>
          <div className="button-row">
            <button
              className="primary"
              disabled={!!gameState.conversation || !!gameState.encounter}
              title={gameState.conversation ? 'Erst das laufende Gespräch beenden' : undefined}
              onClick={() =>
                execute({
                  type: 'open_conversation',
                  title: c.scenes.get(t.scene)?.title ?? 'Unterstützungsgespräch',
                  backdrop: t.scene,
                  participants: [...t.pair],
                  script: true,
                })
              }
            >
              Gespräch beginnen
            </button>
          </div>
        </div>
      ))}
      <div className="raster-2">
        <label>
          Figur
          <Select value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">–</option>
            {people.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name.split(' ')[0]}
              </option>
            ))}
          </Select>
        </label>
        <label>
          und
          <Select value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">–</option>
            {people.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name.split(' ')[0]}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <ul className="list small">
        {[...keys].map((key) => {
          const [p, q] = bondPair(key)
          const points = bondPoints(gameState, p, q)
          const rank = bondRank(points)
          return (
            <li key={key} className="line-row">
              <span className="grow">
                {name(p)} &amp; {name(q)}
              </span>
              <strong>{rank ? `♥ ${rank}` : '–'}</strong>
              <span className="hint">{points}</span>
              {[-5, -1, 1, 5].map((d) => (
                <button key={d} className="quiet" onClick={() => execute({ type: 'award_bond', pair: [p, q], points: d })}>
                  {d > 0 ? `+${d}` : d}
                </button>
              ))}
            </li>
          )
        })}
      </ul>
      {keys.size === 0 && <p className="hint">Noch keine Bindungen. Zwei Figuren oben wählen, um Punkte zu vergeben. Im Kampf wachsen sie von selbst.</p>}
    </section>
  )
}
