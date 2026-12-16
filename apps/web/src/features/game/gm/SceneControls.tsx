/** GM tools for scenes: show and end a scene. */
import type { GameState, Command, MusicAction } from '@faden/game'
import { Select } from '../../../components/Select.tsx'
import { useState } from 'react'
import { content } from '../../../lib/content.ts'
import type { Presence } from '../../../lib/useGame.ts'
import { EmptyState } from '../../../components/EmptyState.tsx'

/** Show scenes (E-102): choose a scene, to everyone or individual players, optionally with music. */
export function SceneControls({
  state: gameState,
  presence,
  execute,
  musicCommand,
}: {
  state: GameState
  presence: Presence
  execute: (b: Command) => Promise<void>
  musicCommand?: (a: MusicAction) => Promise<string | null>
}) {
  const ids = [...content.scenes.keys()]
  const [scene, setScene] = useState(gameState.scene?.id ?? ids[0] ?? '')
  const [an, setAn] = useState<string[]>([])
  const s = content.scenes.get(scene)
  if (ids.length === 0) return <EmptyState icon="eye">Noch keine Szenen. In der Werkstatt unter „Szenen“ anlegen.</EmptyState>
  return (
    <section className="panel">
      <h2>Szene zeigen</h2>
      {gameState.scene && (
        <div className="victory">
          <p>
            Gezeigt: <strong>{content.scenes.get(gameState.scene.id)?.title ?? gameState.scene.id}</strong>
            {gameState.scene.on ? ` (nur ${gameState.scene.on.map((x) => presence.player.find((p) => p.id === x)?.name ?? x).join(', ')})` : ' (alle)'}
          </p>
          <div className="button-row">
            <button onClick={() => execute({ type: 'end_scene' })}>Szene beenden</button>
          </div>
        </div>
      )}
      <label>
        Szene
        <Select value={scene} onChange={(e) => setScene(e.target.value)}>
          {ids.map((x) => (
            <option key={x} value={x}>
              {content.scenes.get(x)?.title ?? x}
            </option>
          ))}
        </Select>
      </label>
      {s?.note && <p className="hint">Notiz: {s.note}</p>}
      <fieldset className="statuses-choice">
        <legend>An wen? (keiner angekreuzt = alle)</legend>
        {presence.player
          .filter((p) => !p.revoked)
          .map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={an.includes(p.id)} onChange={(e) => setAn(e.target.checked ? [...an, p.id] : an.filter((x) => x !== p.id))} />
              {p.name}
            </label>
          ))}
      </fieldset>
      <div className="button-row">
        <button
          className="primary"
          onClick={async () => {
            await execute({ type: 'show_scene', scene, ...(an.length ? { on: an } : {}) })
            if (s?.music && musicCommand) await musicCommand({ kind: 'play', title: s.music })
          }}
        >
          Zeigen{s?.music ? ' (mit Musik)' : ''}
        </button>
      </div>
    </section>
  )
}
