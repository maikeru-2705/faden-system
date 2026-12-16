/** Workshop: prepare scenes and handouts (E-102). Stored in the database (E-141), images in daten/bilder/. */
import { VaultImageButton } from '../vault/VaultPicker.tsx'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { useImages } from '../../lib/gameContext.tsx'
import { useEffect, useMemo, useState } from 'react'
import type { Scene } from '@faden/content'
import { api } from '../../lib/api.ts'
import { errorNotice, NoticeView, type Notice } from './Notice.tsx'
import { content, useContentVersion } from '../../lib/content.ts'
import type { MusicData } from '../../lib/useGame.ts'
import { idFromName } from './maps/mapTools.ts'
import { SceneCard } from '../game/Scenes.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Icon } from '../../components/Icon.tsx'

const empty = (): Scene => ({ id: '', title: '', text: '' })

export function ScenesEditor({ music }: { music: MusicData | null }) {
  const contentVersion = useContentVersion()
  const images = useImages()
  // The content object is replaced as a whole when new content arrives (useContentVersion re-renders us)
  const current = content
  const ids = useMemo(() => [...current.scenes.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const [s, setS] = useState<Scene>(empty())
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)
  const changed = isNew || JSON.stringify(s) !== saved

  useEffect(() => {
    if (isNew) return
    const x = id ? content.scenes.get(id) : undefined
    const copy = x ? { ...x } : empty()
    setS(copy)
    setSaved(JSON.stringify(copy))
  }, [id, isNew, contentVersion])

  const save = async () => {
    if (!s.title.trim()) return setMessage({ text: 'Bitte einen Titel eingeben.' })
    const sid = isNew ? idFromName(s.title, ids) : s.id
    try {
      const data = { ...s, id: sid, ...(s.music ? {} : { music: undefined }), ...(s.note ? {} : { note: undefined }) }
      await api.saveContent([{ kind: 'scenes', id: sid, data }])
      setIsNew(false)
      setId(sid)
      setS(data)
      setSaved(JSON.stringify(data))
      setMessage({ text: `Gespeichert: Szene „${sid}“`, good: true })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }

  const imageKey = `szene_${s.id}`
  return (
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
            Szenen sind Bilder mit Text, die du im Spiel allen zeigst. Rechts eine wählen oder eine neue anlegen.
          </EmptyState>
        )}
      </div>
      <aside className="side workshop-side">
        <section className="panel">
          <label>
            Szene
            <select value={isNew ? '' : (id ?? '')} disabled={changed && !isNew ? true : isNew} onChange={(e) => setId(e.target.value)}>
              {isNew && <option value="">(neu, ungespeichert)</option>}
              {ids.map((x) => (
                <option key={x} value={x}>
                  {content.scenes.get(x)?.title ?? x}
                </option>
              ))}
            </select>
          </label>
          {!changed && <button onClick={() => (setIsNew(true), setS(empty()), setMessage(null))}>Neue Szene …</button>}
        </section>
        {(isNew || id) && (
          <section className="panel">
            <div className="button-row">
              <button className="primary" onClick={save} disabled={!changed}>
                Speichern
              </button>
              <button
                onClick={() => {
                  setIsNew(false)
                  setS(JSON.parse(saved || JSON.stringify(empty())))
                  setMessage(null)
                }}
                disabled={!changed}
              >
                Verwerfen
              </button>
              {changed && <span className="badge gold">ungespeichert</span>}
            </div>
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
              <select value={s.music ?? ''} onChange={(e) => setS({ ...s, music: e.target.value || undefined })}>
                <option value="">keine (läuft weiter)</option>
                {(music?.title ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.list} – {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Notiz (nur SL)
              <textarea rows={3} value={s.note ?? ''} onChange={(e) => setS({ ...s, note: e.target.value || undefined })} />
            </label>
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
  )
}
