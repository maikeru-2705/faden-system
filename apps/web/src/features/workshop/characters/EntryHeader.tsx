/** Head of an entry in the characters view: kind, name, save/discard/copy/delete, section tabs; and the live validation list. */
import type { CSSProperties } from 'react'
import type { Category, Character, Enemy } from '@faden/content'
import { Kind, Section, sectionOfProblem } from './model.ts'

export function EntryHeader({
  kind,
  current,
  category,
  isNew,
  changed,
  problemList,
  sections,
  shown,
  setCurrentSection,
  discard,
  copyItem,
  remove,
  save,
}: {
  kind: Kind
  current: Character | Enemy
  category: Category | undefined
  isNew: boolean
  changed: boolean
  problemList: string[]
  sections: ReadonlyArray<{ id: Section; name: string }>
  shown: Section
  setCurrentSection: (s: Section) => void
  discard: () => void
  copyItem: () => void
  remove: () => void
  save: () => void
}) {
  const problemSections = new Set(problemList.map((p) => sectionOfProblem(kind, p)))
  return (
    <header className="workshop-header">
      <div>
        <span className="hint small workshop-header-kind">
          {category && (
            <span className="category-marker" style={{ '--category': category.color } as CSSProperties}>
              {category.name}
            </span>
          )}
          {kind === 'characters' ? 'Figur' : 'Gegnervorlage'}
          {isNew ? ' · neu' : ` · ${current.id}`}
        </span>
        <h2>{current.name || 'Ohne Namen'}</h2>
      </div>
      <div className="button-row">
        {changed && <span className="badge gold">ungespeichert</span>}
        <button onClick={discard} disabled={!changed}>
          Verwerfen
        </button>
        {!isNew && (
          <button onClick={copyItem} disabled={changed} title="Als neuen Eintrag in derselben Kategorie kopieren">
            Kopieren
          </button>
        )}
        {!isNew && (
          <button className="danger" onClick={remove} disabled={changed} title="Löschen (nicht, solange eine Begegnung sie nutzt oder ein Spieler sie spielt)">
            Löschen
          </button>
        )}
        <button
          className="primary"
          onClick={save}
          disabled={!changed}
          title={problemList.length ? 'Die Prüfung meldet noch Probleme; der Server lehnt sie ab.' : undefined}
        >
          Speichern
        </button>
      </div>
      <div role="tablist" className="tab section-tab" aria-label="Abschnitte">
        {sections.map((a) => (
          <button key={a.id} role="tab" aria-selected={shown === a.id} onClick={() => setCurrentSection(a.id)}>
            {a.name}
            {problemSections.has(a.id) && (
              <span className="problem-dot" title="Hier passt noch etwas nicht" aria-label="Problem">
                !
              </span>
            )}
          </button>
        ))}
      </div>
    </header>
  )
}

/** Problems of the draft, with the same rules as on save; a click opens the section the problem belongs to. */
export function ValidationList({ kind, problemList, setCurrentSection }: { kind: Kind; problemList: string[]; setCurrentSection: (s: Section) => void }) {
  if (problemList.length === 0) return null
  return (
    <details className="validation warn" open={problemList.length <= 3}>
      <summary>
        {problemList.length === 1 ? 'Eine Sache passt noch nicht' : `${problemList.length} Dinge passen noch nicht`} – so würde der Server nicht speichern.
      </summary>
      <ul className="rules">
        {problemList.map((p) => (
          <li key={p}>
            <button className="quiet reference" onClick={() => setCurrentSection(sectionOfProblem(kind, p))}>
              {p.replace(/^Figur [^:]+: |^Gegner [^:]+: /, '')}
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
