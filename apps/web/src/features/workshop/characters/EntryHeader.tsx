/** Head of an entry in the characters view: kind, name, save/discard/copy/delete, section tabs; and the live validation list. */
import { NoteLinkButton } from '../../vault/VaultPicker.tsx'
import { ConfirmButton } from '../../../components/ConfirmButton.tsx'
import { Tabs } from '../../../components/Tabs.tsx'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ENEMY_ROLE_LABEL, type Category, type Character, type Enemy } from '@faden/content'
import { content } from '../../../lib/content.ts'
import { inCampaign } from '../../../lib/api.ts'
import { characterImageKey } from '@faden/shared'
import { Icon } from '../../../components/Icon.tsx'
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
  image,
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
  /** Version of the portrait image (heirs only). */
  image?: number | undefined
  discard: () => void
  copyItem: () => void
  remove: () => void
  save: () => void
}) {
  const problemSections = new Set(problemList.map((p) => sectionOfProblem(kind, p)))
  const summary =
    'title' in current
      ? [current.title, `Stufe ${current.level}`, content.classes.get(current.path.at(-1) ?? '')?.name]
      : [ENEMY_ROLE_LABEL[current.role], current.line.map((l) => content.classes.get(l.classId)?.name ?? l.classId).join(' → ')]
  return (
    <header className="workshop-header entry-header">
      <div className="entry-avatar" style={{ '--category': category?.color ?? 'var(--line-strong)' } as CSSProperties} aria-hidden="true">
        {kind === 'characters' && image ? (
          <img src={inCampaign(`/images/${characterImageKey(current.id)}?v=${image}`)} alt="" />
        ) : (
          <span>{(current.name || '?')[0]}</span>
        )}
      </div>
      <div className="entry-header-identity">
        <h2>{current.name || 'Ohne Namen'}</h2>
        <p className="entry-header-summary">{summary.filter(Boolean).join(' · ')}</p>
        <div className="entry-header-meta">
          {category && (
            <span className="category-marker" style={{ '--category': category.color } as CSSProperties}>
              {category.name}
            </span>
          )}
          <span className="muted small">
            {kind === 'characters' ? 'Figur' : 'Gegnervorlage'}
            {isNew ? ', neu' : `, ${current.id}`}
          </span>
        </div>
      </div>
      <div className="entry-header-actions">
        {changed && <span className="badge gold">ungespeichert</span>}
        <div className="entry-header-buttons">
          {changed && <button onClick={discard}>Verwerfen</button>}
          <button
            className="primary"
            onClick={save}
            disabled={!changed}
            title={problemList.length ? 'Die Prüfung meldet noch Probleme; der Server lehnt sie ab.' : undefined}
          >
            Speichern
          </button>
          {!isNew && <NoteLinkButton kind={kind} id={current.id} name={current.name} />}
          {!isNew && <EntryMenu disabled={changed} copyItem={copyItem} remove={remove} />}
        </div>
      </div>
      <Tabs
        className="section-tab"
        label="Abschnitte"
        items={sections.map((a) => ({
          id: a.id,
          label: (
            <>
              {a.name}
              {problemSections.has(a.id) && (
                <span className="problem-dot" title="Hier passt noch etwas nicht" aria-label="Problem">
                  !
                </span>
              )}
            </>
          ),
        }))}
        value={shown}
        onChange={setCurrentSection}
      />
    </header>
  )
}

/** Copy and delete behind "…": rare actions, kept away from Save. */
function EntryMenu({ disabled, copyItem, remove }: { disabled: boolean; copyItem: () => void; remove: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className="entry-menu" ref={ref}>
      <button
        className="symbol"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Weitere Aktionen"
        title={disabled ? 'Erst speichern oder verwerfen' : 'Weitere Aktionen'}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div className="collapsible" role="menu">
          <button
            role="menuitem"
            className="quiet"
            title="Als neuen Eintrag in derselben Kategorie kopieren"
            onClick={() => {
              setOpen(false)
              copyItem()
            }}
          >
            Kopieren
          </button>
          <ConfirmButton
            title="Nicht, solange eine Begegnung sie nutzt oder ein Spieler sie spielt"
            onConfirm={() => {
              setOpen(false)
              remove()
            }}
          >
            <Icon name="delete" /> Löschen
          </ConfirmButton>
        </div>
      )}
    </div>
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
