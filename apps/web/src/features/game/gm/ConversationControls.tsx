/** GM tools for a conversation on stage: open one with the people in it, or see and end the running one. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import type { Command, GameState } from '@faden/game'
import { CONVERSATION_MAX_PARTICIPANTS } from '@faden/game'
import { content, contentFor } from '../../../lib/content.ts'
import { EmptyState } from '../../../components/EmptyState.tsx'

export function ConversationControls({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> }) {
  const c = contentFor(gameState)
  const people = [...c.characters.values()]
  const scenes = [...content.scenes.values()]
  const [title, setTitle] = useState('')
  const [backdrop, setBackdrop] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [withScript, setWithScript] = useState(false)
  const script = backdrop ? (content.scenes.get(backdrop)?.script ?? []) : []
  const scriptPeople = [...new Set(script.map((x) => x.who).filter((w): w is string => !!w))]
  // The people of the script have to be on stage: choose them along (up to the limit)
  const pickScript = (on: boolean, scene = backdrop) => {
    setWithScript(on)
    const need = on ? [...new Set((content.scenes.get(scene)?.script ?? []).map((x) => x.who).filter((w): w is string => !!w))] : []
    setChosen((cur) => [...new Set([...cur, ...need])].slice(0, CONVERSATION_MAX_PARTICIPANTS))
  }
  const running = gameState.conversation
  if (running)
    return (
      <section className="panel">
        <h2>Gespräch läuft</h2>
        <p>
          <strong>{running.title}</strong>: {running.participants.map((p) => c.characters.get(p)?.name ?? p).join(', ')}
        </p>
        <p className="hint">Gesprochen wird unten auf der Bühne. Dort stellst du auch ein, ob Spieler sprechen dürfen, und beendest das Gespräch.</p>
        <div className="button-row">
          <button onClick={() => execute({ type: 'close_conversation' })}>Gespräch beenden</button>
        </div>
      </section>
    )
  if (gameState.encounter)
    return <EmptyState icon="characters">Während einer Begegnung gibt es kein Gespräch auf der Bühne. Beende zuerst die Begegnung.</EmptyState>
  if (people.length === 0) return <EmptyState icon="characters">Noch keine Figuren. Lege unter „Figuren“ Personen an, die sprechen können.</EmptyState>
  return (
    <section className="panel">
      <h2>Gespräch beginnen</h2>
      <label>
        Titel
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Am Stadttor" maxLength={120} />
      </label>
      <label>
        Hintergrund (eine Szene mit Bild)
        <Select
          value={backdrop}
          onChange={(e) => {
            setBackdrop(e.target.value)
            if (!(content.scenes.get(e.target.value)?.script ?? []).length) setWithScript(false)
            else if (withScript) pickScript(true, e.target.value)
          }}
        >
          <option value="">keiner</option>
          {scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </Select>
      </label>
      {script.length > 0 && (
        <label className="check">
          <input type="checkbox" checked={withScript} onChange={(e) => pickScript(e.target.checked)} />
          Drehbuch dieser Szene abspielen ({script.length} Schritte, {scriptPeople.length} Figuren)
        </label>
      )}
      <fieldset className="statuses-choice">
        <legend>
          Wer spricht mit? ({chosen.length}/{CONVERSATION_MAX_PARTICIPANTS})
        </legend>
        {people.map((f) => (
          <label key={f.id} className="check">
            <input
              type="checkbox"
              checked={chosen.includes(f.id)}
              disabled={!chosen.includes(f.id) && chosen.length >= CONVERSATION_MAX_PARTICIPANTS}
              onChange={(e) => setChosen(e.target.checked ? [...chosen, f.id] : chosen.filter((x) => x !== f.id))}
            />
            {f.name}
          </label>
        ))}
      </fieldset>
      <div className="button-row">
        <button
          className="primary"
          disabled={!title.trim() || chosen.length === 0}
          onClick={() =>
            execute({
              type: 'open_conversation',
              title: title.trim(),
              participants: chosen,
              ...(backdrop ? { backdrop } : {}),
              ...(withScript ? { script: true } : {}),
            })
          }
        >
          Gespräch beginnen
        </button>
      </div>
    </section>
  )
}
