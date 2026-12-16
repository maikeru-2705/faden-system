/** GM: write the chronicle, handle the suggested drafts, set quest states, hide and reveal. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import type { ChronicleDraft, ChronicleEntry, ChronicleKind, ChroniclePatch, Command, GameState } from '@faden/game'
import { KIND_LABEL, QUEST_LABEL } from '../../chronicle/ChronicleBook.tsx'

const KINDS: ChronicleKind[] = ['event', 'quest', 'place', 'person']

export function ChronicleArea({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> }) {
  const drafts = gameState.chronicleDrafts ?? []
  const entries = [...(gameState.chronicle ?? [])].reverse()
  const [kind, setKind] = useState<ChronicleKind>('event')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [when, setWhen] = useState('')
  const [hidden, setHidden] = useState(false)
  return (
    <>
      {drafts.length > 0 && (
        <section className="panel">
          <h2>Vorschläge ({drafts.length})</h2>
          <p className="hint">Das Spiel schlägt Einträge vor. Nichts davon sehen die Spieler, bis du es veröffentlichst.</p>
          {drafts.map((d) => (
            <DraftCard key={d.id} d={d} execute={execute} />
          ))}
        </section>
      )}
      <section className="panel">
        <h2>Neuer Eintrag</h2>
        <div className="raster-2">
          <label>
            Art
            <Select value={kind} onChange={(e) => setKind(e.target.value as ChronicleKind)}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Wann
            <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="z. B. Kapitel 2" maxLength={60} />
          </label>
        </div>
        <label>
          Titel
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </label>
        <label>
          Text
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} />
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Erst einmal verstecken (nur die Spielleitung sieht es)
        </label>
        <button
          className="primary"
          disabled={!title.trim()}
          onClick={async () => {
            await execute({ type: 'chronicle_add', kind, title: title.trim(), text, when, hidden })
            setTitle('')
            setText('')
          }}
        >
          Aufschreiben
        </button>
      </section>
      <section className="panel">
        <h2>Einträge ({entries.length})</h2>
        {entries.length === 0 && <p className="hint">Noch keine Einträge.</p>}
        {entries.map((e) => (
          <EntryCard key={e.id} e={e} execute={execute} />
        ))}
      </section>
    </>
  )
}

function DraftCard({ d, execute }: { d: ChronicleDraft; execute: (b: Command) => Promise<void> }) {
  const [title, setTitle] = useState(d.title)
  const [text, setText] = useState(d.text)
  const [when, setWhen] = useState(d.when)
  return (
    <fieldset className="dialogue-card">
      <legend>Vorschlag</legend>
      <label>
        Titel
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>
      <label>
        Wann
        <input value={when} onChange={(e) => setWhen(e.target.value)} maxLength={60} />
      </label>
      <label>
        Text
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} />
      </label>
      <div className="button-row">
        <button className="primary" disabled={!title.trim()} onClick={() => execute({ type: 'chronicle_publish', draft: d.id, title, text, when })}>
          Veröffentlichen
        </button>
        <button className="quiet" onClick={() => execute({ type: 'chronicle_publish', draft: d.id, title, text, when, hidden: true })}>
          Versteckt aufschreiben
        </button>
        <button className="quiet" onClick={() => execute({ type: 'chronicle_discard', draft: d.id })}>
          Verwerfen
        </button>
      </div>
    </fieldset>
  )
}

function EntryCard({ e, execute }: { e: ChronicleEntry; execute: (b: Command) => Promise<void> }) {
  const [edit, setEdit] = useState(false)
  const [title, setTitle] = useState(e.title)
  const [text, setText] = useState(e.text)
  const [when, setWhen] = useState(e.when)
  const patch = (p: ChroniclePatch) => execute({ type: 'chronicle_edit', id: e.id, patch: p })
  return (
    <article className="chronicle-entry">
      <header className="line-row">
        <strong className="grow">{e.title}</strong>
        <span className="badge">{KIND_LABEL[e.kind]}</span>
        {e.hidden && <span className="badge enemy">versteckt</span>}
      </header>
      {e.when && <p className="muted small">{e.when}</p>}
      {!edit && e.text && <p className="chronicle-text">{e.text}</p>}
      {edit && (
        <>
          <label>
            Titel
            <input value={title} onChange={(ev) => setTitle(ev.target.value)} maxLength={120} />
          </label>
          <label>
            Wann
            <input value={when} onChange={(ev) => setWhen(ev.target.value)} maxLength={60} />
          </label>
          <label>
            Text
            <textarea rows={3} value={text} onChange={(ev) => setText(ev.target.value)} maxLength={4000} />
          </label>
          <button
            className="primary"
            disabled={!title.trim()}
            onClick={async () => {
              await patch({ title: title.trim(), text, when })
              setEdit(false)
            }}
          >
            Speichern
          </button>
        </>
      )}
      <div className="button-row">
        {e.kind === 'quest' &&
          (['open', 'done', 'failed'] as const).map((q) => (
            <button key={q} className="quiet" aria-pressed={e.quest === q} onClick={() => patch({ quest: q })}>
              {QUEST_LABEL[q]}
            </button>
          ))}
        <button className="quiet" onClick={() => patch({ hidden: !e.hidden })}>
          {e.hidden ? 'Zeigen' : 'Verstecken'}
        </button>
        <button className="quiet" onClick={() => setEdit(!edit)}>
          {edit ? 'Abbrechen' : 'Bearbeiten'}
        </button>
        <button className="quiet" onClick={() => execute({ type: 'chronicle_remove', id: e.id })}>
          Löschen
        </button>
      </div>
    </article>
  )
}
