/** Workshop: prepare scenes and handouts (E-102). Stored in the database (E-141), images in daten/bilder/. */
import { VaultImageButton } from '../vault/VaultPicker.tsx'
import { Select } from '../../components/Select.tsx'
import { SaveBar } from './EditorToolbar.tsx'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { useImages } from '../../lib/gameContext.tsx'
import { useMemo, useState } from 'react'
import type { Scene } from '@faden/content'
import { api } from '../../lib/api.ts'
import { errorNotice, NoticeView, type Notice } from './Notice.tsx'
import { content, useContentVersion } from '../../lib/content.ts'
import { EditorWithList } from './EntryList.tsx'
import { useEntityDraft } from './useEntityDraft.ts'
import type { MusicData } from '../../lib/useGame.ts'
import { idFromName } from './maps/mapTools.ts'
import { SceneCard } from '../game/Scenes.tsx'
import { ScriptEditor } from './ScriptEditor.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Icon } from '../../components/Icon.tsx'

const empty = (): Scene => ({ id: '', title: '', text: '' })

export function ScenesEditor({ music }: { music: MusicData | null }) {
  useContentVersion()
  const images = useImages()
  // The content object is replaced as a whole when new content arrives (useContentVersion re-renders us)
  const current = content
  const ids = useMemo(() => [...current.scenes.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const {
    draft: s,
    setDraft: setS,
    changed,
    markSaved,
    discard,
    history,
  } = useEntityDraft<Scene>({
    id,
    isNew,
    stored: id ? content.scenes.get(id) : undefined,
    empty,
    clone: (x) => ({ ...x }),
  })
  const [message, setMessage] = useState<Notice>(null)

  const save = async () => {
    if (!s.title.trim()) return setMessage({ text: 'Bitte einen Titel eingeben.' })
    const sid = isNew ? idFromName(s.title, ids) : s.id
    try {
      const data = {
        ...s,
        id: sid,
        ...(s.music ? {} : { music: undefined }),
        ...(s.note ? {} : { note: undefined }),
        ...(s.script?.length ? {} : { script: undefined }),
        ...(s.support?.a && s.support.b && s.script?.length ? {} : { support: undefined }),
      }
      await api.saveContent([{ kind: 'scenes', id: sid, data }])
      setIsNew(false)
      setId(sid)
      markSaved(data)
      setMessage({ text: `Gespeichert: Szene „${sid}“`, good: true })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }

  const imageKey = `szene_${s.id}`
  return (
    <EditorWithList
      name="scenes"
      label="Szenen"
      entries={ids.map((x) => ({ id: x, title: content.scenes.get(x)?.title ?? x }))}
      selected={id}
      isNew={isNew}
      locked={changed}
      select={setId}
      empty="Noch keine Szene."
      create={<button onClick={() => (setIsNew(true), setS(empty()), setMessage(null))}>Neue Szene …</button>}
    >
      <main className="stage">
        <div className="scenes-preview">
          {s.title ? (
            <SceneCard scene={s} image={images[imageKey]} hint="Vorschau" />
          ) : (
            <EmptyState
              icon="eye"
              action={
                !changed && (
                  <button className="primary" onClick={() => (setIsNew(true), setS(empty()), setMessage(null))}>
                    <Icon name="plus" /> Neue Szene
                  </button>
                )
              }
            >
              Szenen sind Bilder mit Text, die du im Spiel allen zeigst. Links eine wählen oder eine neue anlegen.
            </EmptyState>
          )}
        </div>
        <aside className="side workshop-side">
          {(isNew || id) && (
            <section className="panel">
              <SaveBar
                history={history}
                changed={changed}
                save={save}
                discard={() => {
                  setIsNew(false)
                  discard()
                  setMessage(null)
                }}
              />
              <NoticeView notice={message} />
              <label>
                Titel
                <input value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} />
              </label>
              <label>
                Text für die Spieler (Absätze durch Leerzeilen)
                <textarea rows={8} value={s.text} onChange={(e) => setS({ ...s, text: e.target.value })} />
              </label>
              <label>
                Musik beim Zeigen
                <Select value={s.music ?? ''} onChange={(e) => setS({ ...s, music: e.target.value || undefined })}>
                  <option value="">keine (läuft weiter)</option>
                  {(music?.title ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.list} – {t.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Notiz (nur SL)
                <textarea rows={3} value={s.note ?? ''} onChange={(e) => setS({ ...s, note: e.target.value || undefined })} />
              </label>
              <fieldset className="statuses-choice">
                <legend>Unterstützungsgespräch (Bindung)</legend>
                <div className="raster-2">
                  {(['a', 'b'] as const).map((k) => (
                    <label key={k}>
                      {k === 'a' ? 'Figur' : 'und'}
                      <Select
                        value={s.support?.[k] ?? ''}
                        onChange={(e) => {
                          const next = { a: s.support?.a ?? '', b: s.support?.b ?? '', rank: s.support?.rank ?? ('C' as const), [k]: e.target.value }
                          setS({ ...s, support: next.a || next.b ? next : undefined })
                        }}
                      >
                        <option value="">keine</option>
                        {[...current.characters.values()].map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name.split(' ')[0]}
                          </option>
                        ))}
                      </Select>
                    </label>
                  ))}
                  <label>
                    Ab Rang
                    <Select
                      value={s.support?.rank ?? 'C'}
                      onChange={(e) => s.support && setS({ ...s, support: { ...s.support, rank: e.target.value as 'C' | 'B' | 'A' } })}
                    >
                      <option value="C">C</option>
                      <option value="B">B</option>
                      <option value="A">A</option>
                    </Select>
                  </label>
                </div>
                <p className="hint">
                  Mit einem Drehbuch wird die Szene zum Gespräch, das die SL im Bereich „Bindungen“ startet, sobald die beiden den Rang erreicht haben.
                </p>
              </fieldset>
              <ScriptEditor
                steps={s.script ?? []}
                set={(steps) => setS({ ...s, script: steps })}
                characters={[...current.characters.values()].map((f) => ({ id: f.id, name: f.name }))}
              />
              {isNew ? (
                <p className="muted">Bild nach dem ersten Speichern.</p>
              ) : (
                <div className="line-row">
                  <label className="button-file">
                    {images[imageKey] ? 'Bild ersetzen' : 'Bild hochladen'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={async (ev) => {
                        const file = ev.target.files?.[0]
                        ev.target.value = ''
                        if (!file) return
                        try {
                          await api.uploadImage(imageKey, file)
                        } catch (err) {
                          setMessage({ text: (err as Error).message })
                        }
                      }}
                    />
                  </label>
                  <VaultImageButton
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onFile={async (file) => {
                      try {
                        await api.uploadImage(imageKey, file)
                      } catch (err) {
                        setMessage({ text: (err as Error).message })
                      }
                    }}
                  />
                  {images[imageKey] && (
                    <button className="quiet" onClick={() => api.deleteImage(imageKey).catch((err: Error) => setMessage({ text: err.message }))}>
                      Bild entfernen
                    </button>
                  )}
                </div>
              )}
              {!isNew && (
                <ConfirmButton
                  onConfirm={async () => {
                    try {
                      await api.deleteScene(s.id)
                      setId(ids.find((x) => x !== s.id) ?? null)
                    } catch (err) {
                      setMessage({ text: (err as Error).message })
                    }
                  }}
                >
                  Szene löschen
                </ConfirmButton>
              )}
            </section>
          )}
        </aside>
      </main>
    </EditorWithList>
  )
}
