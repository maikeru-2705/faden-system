/**
 * "Notizen": the person's own vault (a local Obsidian folder) in the platform: search, read, edit, new notes.
 * Nothing goes to the server. `compact`: the panel beside the map, showing either the list or one note.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../components/Icon.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Help } from '../../components/Help.tsx'
import { SideList } from '../../components/SideList.tsx'
import { NoteView } from './NoteView.tsx'
import { cachedTexts, readTexts, resetTexts, searchNotes, wordsOf } from './contentSearch.ts'
import { buildTree, foldersAbove, type TreeFolder } from './vaultTree.ts'
import { freePath, modifiedAt, noteTitle, pathParts, readNote, safeName, writeFile, INDEX_LIMIT } from './vaultFs.ts'
import { useVault, vault } from './vaultStore.ts'
import { useDirty } from '../../lib/dirty.ts'

const CodeEditor = lazy(() => import('../workshop/plugins/CodeEditor.tsx'))
const SHOWN = 300

interface Open {
  path: string
  text: string
  /** The file's time when it was read or last saved here. */
  modified: number
  /** Edited text (null: not editing). */
  draft: string | null
}

export function NotesView({ compact = false }: { compact?: boolean }) {
  const v = useVault()
  const [query, setQuery] = useState('')
  const [note, setNote] = useState<Open | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** The file changed outside since it was read: saving would overwrite that. */
  const [conflict, setConflict] = useState(false)
  const [creating, setCreating] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  /** Counts finished chunks of reading note texts for the search (re-runs the search). */
  const [read, setRead] = useState(0)
  const [scanning, setScanning] = useState(false)
  const noteRef = useRef(note)
  noteRef.current = note

  const dirty = !!note && note.draft !== null && note.draft !== note.text
  useDirty(dirty)

  const save = useCallback(async (force = false): Promise<boolean> => {
    const n = noteRef.current
    const root = vault.root()
    if (!n || n.draft === null || n.draft === n.text || !root) return true
    try {
      if (!force && (await modifiedAt(root, n.path)) !== n.modified) {
        setConflict(true)
        return false
      }
      await writeFile(root, n.path, n.draft)
      resetTexts(undefined, n.path)
      const after = (await modifiedAt(root, n.path)) ?? Date.now()
      setNote({ ...n, text: n.draft, modified: after })
      setConflict(false)
      setError(null)
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    }
  }, [])

  const open = useCallback(
    /** `discard`: drop unsaved changes of the open note instead of saving them first. */
    async (path: string, create = false, discard = false) => {
      const root = vault.root()
      if (!root) return
      if (!discard && !(await save())) return
      setError(null)
      setConflict(false)
      try {
        if (create) {
          const target = await freePath(root, /\.md$/i.test(path) ? path : `${path}.md`)
          await writeFile(root, target, `# ${noteTitle(target)}\n\n`)
          await vault.refresh()
          const { text, modified } = await readNote(root, target)
          setNote({ path: target, text, modified, draft: text })
          return
        }
        const { text, modified } = await readNote(root, path)
        setNote({ path, text, modified, draft: null })
      } catch (err) {
        setError(`${path}: ${(err as Error).message}`)
      }
    },
    [save],
  )

  // A note asked for from elsewhere (a linked encounter, a saved sheet)
  useEffect(() => {
    if (v.status === 'ready' && v.wanted) {
      void open(v.wanted)
      vault.open(null)
    }
  }, [v.status, v.wanted, open])

  // Leaving with unsaved changes: save them (unless changed outside meanwhile)
  useEffect(() => () => void save(), [save])

  // Ctrl+S while editing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && noteRef.current?.draft != null) {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  const notes = useMemo(() => v.entries.filter((e) => e.kind === 'note'), [v.entries])
  const searching = wordsOf(query).length > 0
  const tree = useMemo(() => buildTree(notes), [notes])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hits = useMemo(() => searchNotes(notes, query, cachedTexts()), [notes, query, read])

  // Searching reads the notes' texts once (kept in memory until the vault is read again)
  useEffect(() => {
    const root = vault.root()
    resetTexts(v.entries)
    if (!searching || !root) return setScanning(false)
    let stop = false
    setScanning(true)
    void readTexts(
      root,
      notes,
      () => stop,
      () => setRead((n) => n + 1),
    ).then(() => !stop && setScanning(false))
    return () => {
      stop = true
    }
  }, [searching, notes, v.entries])

  // The folders above the open note are shown open
  const openPath = note?.path
  useEffect(() => {
    if (openPath) setExpanded((cur) => new Set([...cur, ...foldersAbove(openPath)]))
  }, [openPath])

  const toggle = (path: string) =>
    setExpanded((cur) => {
      const next = new Set(cur)
      if (!next.delete(path)) next.add(path)
      return next
    })

  if (v.status !== 'ready') return <Connect compact={compact} />

  const list = (collapse?: ReactNode) => (
    <div className="notes-list">
      <div className="line-row">
        {collapse}
        <strong className="grow" title={v.name ?? ''}>
          {v.name}
        </strong>
        <button className="quiet symbol" onClick={() => setCreating('')} aria-label="Neue Notiz" title="Neue Notiz">
          <Icon name="plus" />
        </button>
        <button className="quiet symbol" onClick={() => vault.refresh()} aria-label="Neu einlesen" title="Neu einlesen (nach Änderungen in Obsidian)">
          <Icon name="undo" />
        </button>
      </div>
      <input type="search" placeholder="Notizen suchen …" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Notizen suchen" />
      {creating !== null && (
        <form
          className="line-row"
          onSubmit={(e) => {
            e.preventDefault()
            const folder = note?.path.includes('/') ? note.path.slice(0, note.path.lastIndexOf('/') + 1) : ''
            const name = creating.includes('/') ? creating : folder + safeName(creating)
            if (!pathParts(name)) return setError('Ungültiger Name.')
            setCreating(null)
            void open(name, true)
          }}
        >
          <input
            autoFocus
            className="grow"
            value={creating}
            onChange={(e) => setCreating(e.target.value)}
            placeholder="Name der Notiz"
            aria-label="Name der neuen Notiz"
          />
          <button className="primary">Anlegen</button>
          <button type="button" className="quiet" onClick={() => setCreating(null)}>
            Abbrechen
          </button>
        </form>
      )}
      {searching ? (
        <ul className="vault-list">
          {hits.slice(0, SHOWN).map(({ entry: e, snippet }) => (
            <li key={e.path}>
              <button className="quiet" aria-current={note?.path === e.path ? 'page' : undefined} onClick={() => void open(e.path)}>
                <span>{noteTitle(e.path)}</span>
                {e.path.includes('/') && <span className="muted small">{e.path.slice(0, e.path.lastIndexOf('/'))}</span>}
                {snippet && <span className="muted small vault-snippet">{snippet}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <FolderTree folder={tree} expanded={expanded} toggle={toggle} current={note?.path} open={(path) => void open(path)} root />
      )}
      {searching && scanning && <p className="muted small">Durchsuche die Texte …</p>}
      {searching && !scanning && hits.length === 0 && <p className="muted">Nichts gefunden.</p>}
      {!notes.length && <p className="muted">Im Vault sind noch keine Notizen.</p>}
      {searching && hits.length > SHOWN && <p className="muted small">{hits.length - SHOWN} weitere – genauer suchen.</p>}
      {v.limited && <p className="muted small">Der Vault ist sehr groß; eingelesen sind die ersten {INDEX_LIMIT} Dateien.</p>}
      {!compact && (
        <button className="quiet small" onClick={() => void vault.disconnect()} title="Die Plattform vergisst den Ordner; die Dateien bleiben, wie sie sind.">
          Vault trennen
        </button>
      )}
    </div>
  )

  const detail = note ? (
    <article className="note">
      <header className="line-row note-header">
        {compact && (
          <button className="quiet symbol" onClick={async () => (await save()) && setNote(null)} aria-label="Zurück zur Liste">
            <Icon name="left" />
          </button>
        )}
        <div className="grow">
          <h2>
            {noteTitle(note.path)}
            {dirty && <span className="muted"> •</span>}
          </h2>
          {!compact && <span className="muted small">{note.path}</span>}
        </div>
        {note.draft === null ? (
          <button onClick={() => setNote({ ...note, draft: note.text })}>Bearbeiten</button>
        ) : (
          <>
            <button className="primary" disabled={!dirty} onClick={() => void save()} title="Strg+S">
              Speichern
            </button>
            <button className="quiet" onClick={async () => (await save()) && setNote((n) => n && { ...n, draft: null })}>
              Lesen
            </button>
          </>
        )}
      </header>
      {conflict && (
        <div className="warn line-row" role="alert">
          <span className="grow">Die Notiz wurde außerhalb geändert (z. B. in Obsidian).</span>
          <button className="danger" onClick={() => void save(true)}>
            Trotzdem speichern
          </button>
          <button onClick={() => void open(note.path, false, true)}>Neu laden (eigene Änderungen verwerfen)</button>
        </div>
      )}
      {note.draft === null ? (
        <NoteView text={note.text} path={note.path} entries={v.entries} open={(p, c) => void open(p, c)} />
      ) : (
        <Suspense fallback={<p className="muted">Editor lädt …</p>}>
          <CodeEditor
            value={note.draft}
            onChange={(d) => setNote((n) => n && { ...n, draft: d })}
            language="markdown"
            label={`Notiz ${noteTitle(note.path)}`}
          />
        </Suspense>
      )}
    </article>
  ) : (
    !compact && <EmptyState icon="book">Links eine Notiz wählen oder mit + eine neue anlegen.</EmptyState>
  )

  const messages = (
    <>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {v.error && (
        <p className="warn" role="alert">
          {v.error}
        </p>
      )}
    </>
  )

  if (compact)
    return (
      <div className="notes compact">
        {messages}
        {note ? detail : list()}
      </div>
    )
  return (
    <main className="notes">
      <SideList name="notes" label="Notizliste">
        {(collapse) => <section className="panel notes-side">{list(collapse)}</section>}
      </SideList>
      <section className="panel notes-detail">
        {messages}
        {detail}
      </section>
    </main>
  )
}

/** The notes by folder; folders open and close, the ones above the open note are open. */
function FolderTree({
  folder,
  expanded,
  toggle,
  current,
  open,
  root = false,
}: {
  folder: TreeFolder
  expanded: ReadonlySet<string>
  toggle: (path: string) => void
  current: string | undefined
  open: (path: string) => void
  root?: boolean
}) {
  return (
    <ul className={root ? 'vault-list vault-tree' : 'vault-tree-children'} role={root ? 'tree' : 'group'}>
      {folder.folders.map((f) => {
        const isOpen = expanded.has(f.path)
        return (
          <li key={f.path} role="treeitem" aria-expanded={isOpen}>
            <button className="quiet vault-folder" onClick={() => toggle(f.path)}>
              <span>
                <span className={isOpen ? 'vault-arrow open' : 'vault-arrow'}>
                  <Icon name="right" />
                </span>{' '}
                {f.name} <span className="muted small">{f.count}</span>
              </span>
            </button>
            {isOpen && <FolderTree folder={f} expanded={expanded} toggle={toggle} current={current} open={open} />}
          </li>
        )
      })}
      {folder.notes.map((e) => (
        <li key={e.path} role="treeitem">
          <button className="quiet" aria-current={current === e.path ? 'page' : undefined} onClick={() => open(e.path)}>
            <span>{noteTitle(e.path)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** No vault yet, access to ask for again, or a browser without folder access. */
function Connect({ compact }: { compact: boolean }) {
  const v = useVault()
  const help = (
    <Help label="Was ist der Vault?">
      <p>
        Der Vault ist ein Ordner auf deinem Rechner, z. B. dein Obsidian-Vault. Die Plattform liest und schreibt die Dateien direkt in deinem Browser; zum
        Server geht nichts. Jede Person verbindet ihren eigenen Ordner, je Kampagne.
      </p>
      <p>Verknüpfungen von Begegnungen, Figuren und Karten mit Notizen merkt sich nur dein Browser.</p>
    </Help>
  )
  const body =
    v.status === 'unsupported' ? (
      <EmptyState icon="book">
        Einen Vault verbinden geht nur in Chrome oder Edge auf dem Computer, nicht auf Handy oder Tablet und nicht in Firefox oder Safari. Alles andere in der
        Plattform geht trotzdem.
      </EmptyState>
    ) : v.status === 'permission' ? (
      <EmptyState
        icon="book"
        action={
          <div className="line-row">
            <button className="primary" onClick={() => void vault.reconnect()}>
              Vault „{v.name}“ wieder verbinden
            </button>
            <button className="quiet" onClick={() => void vault.disconnect()}>
              Anderen Ordner wählen
            </button>
          </div>
        }
      >
        Nach dem Neuladen fragt der Browser, ob die Plattform den Ordner wieder lesen darf.
      </EmptyState>
    ) : (
      <EmptyState
        icon="book"
        action={
          <button className="primary" onClick={() => void vault.connect()}>
            Vault verbinden
          </button>
        }
      >
        Verbinde einen Ordner mit deinen Notizen, z. B. deinen Obsidian-Vault. Die Dateien bleiben auf deinem Rechner.
      </EmptyState>
    )
  return (
    <main className={compact ? 'notes compact' : 'notes notes-connect'}>
      {body}
      {help}
      {v.error && (
        <p className="warn" role="alert">
          {v.error}
        </p>
      )}
    </main>
  )
}
