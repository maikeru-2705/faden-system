/**
 * Choosing a note or an image from the vault: a dialog with search. Buttons that use it (link a note, take an
 * image from the vault) show only while a vault is connected.
 */
import { useMemo, useRef, useState } from 'react'
import { Icon } from '../../components/Icon.tsx'
import { useDialogFocus } from '../../hooks/useDialogFocus.ts'
import { useKeyLayer } from '../../hooks/useKeyLayer.ts'
import { accepts, noteTitle, vaultFile, type VaultEntry } from './vaultFs.ts'
import { noteLinkOf, setNoteLink, useNoteLinks, useVault, vault, type LinkKind } from './vaultStore.ts'

const SHOWN = 200

/** Entries matching a search: every word must occur in the path (case ignored). */
export function search(entries: readonly VaultEntry[], query: string): VaultEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter((e) => words.every((w) => e.path.toLowerCase().includes(w)))
}

export function VaultPicker({
  title,
  filter,
  choose,
  close,
}: {
  title: string
  filter: (e: VaultEntry) => boolean
  choose: (e: VaultEntry) => void
  close: () => void
}) {
  const { entries } = useVault()
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLElement>(null)
  useDialogFocus(ref)
  useKeyLayer(
    (ev) => {
      if (ev.key !== 'Escape') return false
      close()
      return true
    },
    { level: 'dialog' },
  )
  const fitting = useMemo(() => entries.filter(filter), [entries, filter])
  const hits = search(fitting, query)
  return (
    <div className="details-backdrop" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <section className="vault-picker panel" ref={ref} role="dialog" aria-modal="true" aria-label={title}>
        <header className="line-row">
          <h2 className="grow">{title}</h2>
          <button className="quiet symbol" onClick={close} aria-label="Schließen">
            <Icon name="close" />
          </button>
        </header>
        <input type="search" autoFocus placeholder="Suchen …" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Suchen" />
        <ul className="vault-list">
          {hits.slice(0, SHOWN).map((e) => (
            <li key={e.path}>
              <button className="quiet" onClick={() => choose(e)}>
                <span>{e.kind === 'note' ? noteTitle(e.path) : e.name}</span>
                <span className="muted small">{e.path}</span>
              </button>
            </li>
          ))}
        </ul>
        {hits.length === 0 && <p className="muted">Nichts gefunden.</p>}
        {hits.length > SHOWN && <p className="muted small">{hits.length - SHOWN} weitere – genauer suchen.</p>}
      </section>
    </div>
  )
}

/** "Aus dem Vault": takes an image from the vault for an upload that expects a file. */
export function VaultImageButton({
  accept,
  onFile,
  label = 'Aus dem Vault',
}: {
  accept: string
  onFile: (file: File, path: string) => void | Promise<void>
  label?: string
}) {
  const { status } = useVault()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const filter = useMemo(() => (e: VaultEntry) => e.kind === 'image' && accepts(accept, e.name), [accept])
  if (status !== 'ready') return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
      {error && (
        <span className="warn small" role="alert">
          {error}
        </span>
      )}
      {open && (
        <VaultPicker
          title="Bild aus dem Vault"
          filter={filter}
          close={() => setOpen(false)}
          choose={async (e) => {
            setOpen(false)
            setError(null)
            const root = vault.root()
            if (!root) return
            try {
              await onFile(await vaultFile(root, e.path), e.path)
            } catch (err) {
              setError((err as Error).message)
            }
          }}
        />
      )}
    </>
  )
}

const isNote = (e: VaultEntry) => e.kind === 'note'

/**
 * The note linked to a game thing (encounter, character …): opens it, or links one. The link is kept in this
 * browser, since everyone's vault is their own.
 */
export function NoteLinkButton({ kind, id, name }: { kind: LinkKind; id: string; name: string }) {
  const { status, entries } = useVault()
  useNoteLinks()
  const [picking, setPicking] = useState(false)
  if (status !== 'ready' || !id) return null
  const linked = noteLinkOf(kind, id)
  const missing = linked && !entries.some((e) => e.path === linked)
  return (
    <span className="note-link-button">
      {linked ? (
        <>
          <button type="button" onClick={() => vault.open(linked)} title={missing ? `${linked} fehlt im Vault` : linked} disabled={!!missing}>
            <Icon name="book" /> {missing ? 'Notiz fehlt' : noteTitle(linked)}
          </button>
          <button
            type="button"
            className="quiet symbol"
            onClick={() => setNoteLink(kind, id, null)}
            aria-label={`Verknüpfung mit ${noteTitle(linked)} lösen`}
            title="Verknüpfung lösen"
          >
            <Icon name="close" />
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setPicking(true)} title={`Eine Notiz aus dem Vault mit ${name} verknüpfen`}>
          <Icon name="book" /> Notiz verknüpfen
        </button>
      )}
      {picking && (
        <VaultPicker
          title={`Notiz zu ${name}`}
          filter={isNote}
          close={() => setPicking(false)}
          choose={(e) => {
            setNoteLink(kind, id, e.path)
            setPicking(false)
          }}
        />
      )}
    </span>
  )
}
