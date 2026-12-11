/** Werkstatt: Szenen und Handouts vorbereiten (E-102). Gespeichert in der Datenbank (E-141), Bilder in daten/bilder/. */
import { useEffect, useMemo, useState } from 'react'
import type { Scene } from '@faden/content'
import { api, ApiError } from '../api.ts'
import { content } from '../inhalt.ts'
import type { MusicData } from '../verbindung.ts'
import { idFromName } from './werkzeuge.ts'
import { SceneCard } from '../Szenen.tsx'

const empty = (): Scene => ({ id: '', titel: '', text: '' })

export function ScenesEditor({
  inhaltVersion: contentVersion,
  bilder: images,
  musik: music,
}: {
  inhaltVersion: number
  bilder: Record<string, number>
  musik: MusicData | null
}) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const current = content
  const ids = useMemo(() => [...current.szenen.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const [s, setS] = useState<Scene>(empty())
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<{ text: string; probleme?: string[]; gut?: boolean } | null>(null)
  const changed = isNew || JSON.stringify(s) !== saved

  useEffect(() => {
    if (isNew) return
    const x = id ? content.szenen.get(id) : undefined
    const copy = x ? { ...x } : empty()
    setS(copy)
    setSaved(JSON.stringify(copy))
  }, [id, isNew, contentVersion])

  const save = async () => {
    if (!s.titel.trim()) return setMessage({ text: 'Bitte einen Titel eingeben.' })
    const sid = isNew ? idFromName(s.titel, ids) : s.id
    try {
      const data = { ...s, id: sid, ...(s.musik ? {} : { musik: undefined }), ...(s.notiz ? {} : { notiz: undefined }) }
      await api.inhalteSpeichern([{ art: 'szenen', id: sid, daten: data }])
      setIsNew(false)
      setId(sid)
      setS(data)
      setSaved(JSON.stringify(data))
      setMessage({ text: `Gespeichert: Szene „${sid}“`, gut: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }

  const imageKey = `szene_${s.id}`
  return (
    <main className="buehne">
      <div className="szenen-vorschau">
        {s.titel ? <SceneCard szene={s} bild={images[imageKey]} hinweis="Vorschau" /> : <p className="hinweis">Rechts eine Szene wählen oder anlegen.</p>}
      </div>
      <aside className="seite werkstatt-seite">
        <section className="panel">
          <label>
            Szene
            <select value={isNew ? '' : (id ?? '')} disabled={changed && !isNew ? true : isNew} onChange={(e) => setId(e.target.value)}>
              {isNew && <option value="">(neu, ungespeichert)</option>}
              {ids.map((x) => (
                <option key={x} value={x}>
                  {content.szenen.get(x)?.titel ?? x}
                </option>
              ))}
            </select>
          </label>
          {!changed && <button onClick={() => (setIsNew(true), setS(empty()), setMessage(null))}>Neue Szene …</button>}
        </section>
        {(isNew || id) && (
          <section className="panel">
            <div className="knopf-reihe">
              <button className="primaer" onClick={save} disabled={!changed}>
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
              {changed && <span className="abzeichen gold">ungespeichert</span>}
            </div>
            {message && (
              <div className={message.gut ? 'hinweis' : 'warn'} role="status">
                {message.text}
                {message.probleme?.length ? (
                  <ul className="regeln">
                    {message.probleme.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            <label>
              Titel
              <input value={s.titel} onChange={(e) => setS({ ...s, titel: e.target.value })} />
            </label>
            <label>
              Text für die Spieler (Absätze durch Leerzeilen)
              <textarea rows={8} value={s.text} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </label>
            <label>
              Musik beim Zeigen
              <select value={s.musik ?? ''} onChange={(e) => setS({ ...s, musik: e.target.value || undefined })}>
                <option value="">keine (läuft weiter)</option>
                {(music?.titel ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.liste} – {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Notiz (nur SL)
              <textarea rows={3} value={s.notiz ?? ''} onChange={(e) => setS({ ...s, notiz: e.target.value || undefined })} />
            </label>
            {isNew ? (
              <p className="hinweis">Bild nach dem ersten Speichern.</p>
            ) : (
              <div className="zeile">
                <label className="knopf-datei">
                  {images[imageKey] ? 'Bild ersetzen' : 'Bild hochladen'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={async (ev) => {
                      const file = ev.target.files?.[0]
                      ev.target.value = ''
                      if (!file) return
                      try {
                        await api.bildHochladen(imageKey, file)
                      } catch (err) {
                        setMessage({ text: (err as Error).message })
                      }
                    }}
                  />
                </label>
                {images[imageKey] && (
                  <button className="leise" onClick={() => api.bildLoeschen(imageKey).catch((err: Error) => setMessage({ text: err.message }))}>
                    Bild entfernen
                  </button>
                )}
              </div>
            )}
            {!isNew && (
              <button
                className="leise gefahr"
                onClick={async () => {
                  try {
                    await api.szeneLoeschen(s.id)
                    setId(ids.find((x) => x !== s.id) ?? null)
                  } catch (err) {
                    setMessage({ text: (err as Error).message })
                  }
                }}
              >
                Szene löschen
              </button>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}
