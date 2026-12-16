/**
 * Shared shell of the editors for the GM's own weapons and items: the list (built-in entries can be read and copied,
 * own ones changed or deleted), the draft with undo, saving and the form of the entry beside it.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { OWN_PREFIX } from '@faden/content'
import { api } from '../../../lib/api.ts'
import { useContentVersion } from '../../../lib/content.ts'
import { ConfirmButton } from '../../../components/ConfirmButton.tsx'
import { EditorWithList } from '../EntryList.tsx'
import { SaveBar } from '../EditorToolbar.tsx'
import { errorNotice, NoticeView, type Notice } from '../Notice.tsx'
import { useEntityDraft } from '../useEntityDraft.ts'
import { idFromName } from '../maps/mapTools.ts'

interface Entry {
  id: string
  name: string
}

export function OwnEntryEditor<T extends Entry>({
  kind,
  label,
  noun,
  entries,
  empty,
  form,
  problem,
}: {
  kind: 'weapons' | 'items'
  /** Heading of the list, e.g. "Waffen". */
  label: string
  /** For sentences, e.g. "Waffe". */
  noun: string
  entries: ReadonlyMap<string, T>
  empty: () => T
  /** The form; read-only for built-in entries. */
  form: (draft: T, set: (x: T) => void, readOnly: boolean) => ReactNode
  /** What is missing in a draft, or null when it can be saved. */
  problem: (draft: T) => string | null
}) {
  useContentVersion()
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [message, setMessage] = useState<Notice>(null)
  const ids = useMemo(() => [...entries.keys()], [entries])
  const { draft, setDraft, changed, markSaved, discard, history } = useEntityDraft<T>({
    id,
    isNew,
    stored: id ? entries.get(id) : undefined,
    empty,
  })
  const builtIn = !!id && !isNew && !id.startsWith(OWN_PREFIX)

  const start = (from?: T) => {
    setIsNew(true)
    setDraft(from ? { ...from, name: `${from.name} (Kopie)` } : empty())
    setMessage(null)
  }
  const save = async () => {
    const missing = problem(draft)
    if (missing) return setMessage({ text: missing })
    const newId = isNew ? idFromName(`${OWN_PREFIX}${draft.name}`, ids) : draft.id
    try {
      const data = { ...draft, id: newId }
      await api.saveContent([{ kind, id: newId, data }])
      setIsNew(false)
      setId(newId)
      markSaved(data)
      setMessage({ text: `Gespeichert: ${noun} „${draft.name}“`, good: true })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }
  const remove = async () => {
    if (!id) return
    try {
      await api.saveContent([{ kind, id, data: null }])
      setId(null)
      setMessage(null)
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }

  return (
    <EditorWithList
      name={kind}
      label={label}
      entries={ids.map((x) => ({ id: x, title: entries.get(x)!.name, hint: x.startsWith(OWN_PREFIX) ? 'eigen' : 'eingebaut' }))}
      selected={id}
      isNew={isNew}
      locked={changed}
      select={(x) => (setIsNew(false), setId(x), setMessage(null))}
      empty={`Noch keine ${noun}.`}
      create={<button onClick={() => start()}>{`Neue ${noun} …`}</button>}
    >
      <main className="stage gear-editor">
        {isNew || id ? (
          <section className="panel">
            {builtIn ? (
              <>
                <p className="hint">Eingebaut: lässt sich nicht ändern, aber als Vorlage für einen eigenen Eintrag kopieren.</p>
                <button onClick={() => start(draft)}>Als eigene Kopie</button>
              </>
            ) : (
              <SaveBar
                history={history}
                changed={changed}
                save={save}
                discard={() => {
                  setIsNew(false)
                  discard()
                  setMessage(null)
                }}
              >
                {!isNew && id && !changed && <ConfirmButton onConfirm={remove}>Löschen</ConfirmButton>}
              </SaveBar>
            )}
            <NoticeView notice={message} />
            {form(draft, setDraft, builtIn)}
          </section>
        ) : (
          <p className="hint gear-hint">Links einen Eintrag wählen oder einen neuen anlegen.</p>
        )}
      </main>
    </EditorWithList>
  )
}
