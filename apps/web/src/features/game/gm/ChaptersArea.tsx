/** GM: chapters and the run sheet. Everything here is the GM's plan; players never see it. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import type { Chapter, Command, GameState, RunItem, RunItemKind } from '@faden/game'
import { contentFor } from '../../../lib/content.ts'

export const ITEM_KIND_LABEL: Record<RunItemKind, string> = { scene: 'Szene', encounter: 'Begegnung', conversation: 'Gespräch', note: 'Notiz' }

const newId = () => Math.random().toString(36).slice(2, 10)

export function ChaptersArea({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> }) {
  const chapters = gameState.chapters ?? []
  const [title, setTitle] = useState('')
  const save = (next: Chapter[]) => execute({ type: 'chapters_set', chapters: next })
  const patch = (id: string, p: Partial<Chapter>) => save(chapters.map((x) => (x.id === id ? { ...x, ...p } : x)))
  const move = (i: number, d: number) => {
    const next = [...chapters]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x!)
    return save(next)
  }
  return (
    <>
      <section className="panel">
        <h2>Neues Kapitel</h2>
        <div className="line-row">
          <input className="grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titel" maxLength={120} />
          <button
            className="primary"
            disabled={!title.trim()}
            onClick={async () => {
              await save([...chapters, { id: newId(), title: title.trim(), summary: '', items: [], done: false }])
              setTitle('')
            }}
          >
            Anlegen
          </button>
        </div>
      </section>
      {chapters.length === 0 && <p className="hint">Noch keine Kapitel. Lege eins an und trage ein, was als Nächstes dran ist.</p>}
      {chapters.map((ch, i) => (
        <ChapterCard
          key={ch.id}
          ch={ch}
          state={gameState}
          patch={(p) => patch(ch.id, p)}
          up={i > 0 ? () => move(i, -1) : null}
          down={i < chapters.length - 1 ? () => move(i, 1) : null}
          remove={() => save(chapters.filter((x) => x.id !== ch.id))}
          finish={() => execute({ type: 'chapter_finish', id: ch.id })}
        />
      ))}
    </>
  )
}

function ChapterCard(p: {
  ch: Chapter
  state: GameState
  patch: (x: Partial<Chapter>) => void
  up: (() => void) | null
  down: (() => void) | null
  remove: () => void
  finish: () => void
}) {
  const { ch } = p
  const c = contentFor(p.state)
  const [kind, setKind] = useState<RunItemKind>('scene')
  const [ref, setRef] = useState('')
  const [label, setLabel] = useState('')
  const options = kind === 'scene' ? [...c.scenes.values()] : kind === 'encounter' ? [...c.encounters.values()] : []
  const setItems = (items: RunItem[]) => p.patch({ items })
  const nameOf = (i: RunItem) =>
    i.ref ? (i.kind === 'scene' ? c.scenes.get(i.ref)?.title : i.kind === 'encounter' ? c.encounters.get(i.ref)?.name : undefined) : undefined
  return (
    <section className={`panel chapter${ch.done ? ' done' : ''}`}>
      <header className="line-row">
        <input className="grow" value={ch.title} onChange={(e) => p.patch({ title: e.target.value })} maxLength={120} aria-label="Titel" />
        {ch.done && <span className="badge">abgeschlossen</span>}
        <button className="quiet symbol" disabled={!p.up} onClick={() => p.up?.()} aria-label="Nach oben">
          ↑
        </button>
        <button className="quiet symbol" disabled={!p.down} onClick={() => p.down?.()} aria-label="Nach unten">
          ↓
        </button>
      </header>
      <textarea rows={2} value={ch.summary} onChange={(e) => p.patch({ summary: e.target.value })} placeholder="Worum geht es?" maxLength={2000} />
      <ul className="list small run-sheet">
        {ch.items.map((it) => (
          <li key={it.id} className="line-row">
            <input
              type="checkbox"
              checked={it.done}
              aria-label="erledigt"
              onChange={(e) => setItems(ch.items.map((x) => (x.id === it.id ? { ...x, done: e.target.checked } : x)))}
            />
            <span className={`grow${it.done ? ' muted' : ''}`}>
              <span className="badge">{ITEM_KIND_LABEL[it.kind]}</span> {it.label || nameOf(it) || it.ref}
            </span>
            <button className="quiet" onClick={() => setItems(ch.items.filter((x) => x.id !== it.id))}>
              Entfernen
            </button>
          </li>
        ))}
        {ch.items.length === 0 && <li className="hint">Noch nichts auf dem Ablaufplan.</li>}
      </ul>
      <div className="line-row">
        <Select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as RunItemKind)
            setRef('')
          }}
          aria-label="Art"
        >
          {(Object.keys(ITEM_KIND_LABEL) as RunItemKind[]).map((k) => (
            <option key={k} value={k}>
              {ITEM_KIND_LABEL[k]}
            </option>
          ))}
        </Select>
        {options.length > 0 && (
          <Select value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Auswahl">
            <option value="">— wählen —</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {'title' in o ? o.title : o.name}
              </option>
            ))}
          </Select>
        )}
        {(kind === 'note' || kind === 'conversation' || options.length === 0) && (
          <input className="grow" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Text" maxLength={160} />
        )}
        <button
          disabled={kind === 'scene' || kind === 'encounter' ? !ref : !label.trim()}
          onClick={() => {
            setItems([...ch.items, { id: newId(), kind, ...(ref ? { ref } : {}), label: label.trim(), done: false }])
            setRef('')
            setLabel('')
          }}
        >
          Hinzufügen
        </button>
      </div>
      <div className="button-row">
        {!ch.done && (
          <button className="primary" onClick={p.finish}>
            Kapitel abschließen
          </button>
        )}
        {ch.done && (
          <button className="quiet" onClick={() => p.patch({ done: false })}>
            Wieder öffnen
          </button>
        )}
        <button className="quiet" onClick={p.remove}>
          Löschen
        </button>
      </div>
    </section>
  )
}
