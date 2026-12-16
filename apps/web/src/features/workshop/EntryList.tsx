/**
 * The list on the left of the map, encounter and scene editors: one row per entry (instead of a dropdown), a search
 * when there are many, and the control for a new entry below. While the open entry has unsaved changes the others
 * cannot be chosen (save or discard first).
 */
import { useState, type ReactNode } from 'react'
import { SideList } from '../../components/SideList.tsx'

export interface Entry {
  id: string
  title: string
  /** Small second line (size, place, …). */
  hint?: string
}

interface Props {
  /** Key under which the list's width is stored. */
  name: string
  /** What the list is ("Kartenliste"). */
  label: string
  entries: Entry[]
  /** The open entry; null for none. */
  selected: string | null
  /** The open entry is new and not stored yet: shown first. */
  isNew: boolean
  /** Unsaved changes: the other entries are locked. */
  locked: boolean
  select: (id: string) => void
  /** The control that starts a new entry (shown while nothing is locked). */
  create: ReactNode
  /** Shown when there are no entries yet. */
  empty: string
  children: ReactNode
}

const SEARCH_FROM = 8

/** The list column together with the editor beside it. */
export function EditorWithList({ name, label, entries, selected, isNew, locked, select, create, empty, children }: Props) {
  const [search, setSearch] = useState('')
  const shown = entries.filter((x) => !search || `${x.title} ${x.hint ?? ''}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="editor-with-list">
      <SideList name={name} label={label} defaultWidth={240}>
        {(collapseButton) => (
          <section className="panel entry-list">
            <div className="side-list-top">
              {entries.length >= SEARCH_FROM ? (
                <input type="search" placeholder="Suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
              ) : (
                <strong className="grow">{label}</strong>
              )}
              {collapseButton}
            </div>
            {locked ? <p className="hint">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p> : create}
            <ul className="workshop-entries">
              {isNew && (
                <li>
                  <button className="entry" aria-current="true" disabled>
                    <span>(neu, ungespeichert)</span>
                  </button>
                </li>
              )}
              {shown.map((x) => (
                <li key={x.id}>
                  <button
                    className="entry"
                    aria-current={!isNew && x.id === selected ? 'true' : undefined}
                    disabled={locked && x.id !== selected}
                    onClick={() => select(x.id)}
                  >
                    <span>{x.title}</span>
                    {x.hint && <small className="muted">{x.hint}</small>}
                  </button>
                </li>
              ))}
            </ul>
            {entries.length === 0 && !isNew && <p className="hint">{empty}</p>}
            {entries.length > 0 && shown.length === 0 && <p className="hint">Nichts gefunden.</p>}
          </section>
        )}
      </SideList>
      {children}
    </div>
  )
}
