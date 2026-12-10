/** Werkstatt: Szenen und Handouts vorbereiten (E-102). Gespeichert in der Datenbank (E-141), Bilder in daten/bilder/. */
import { useEffect, useMemo, useState } from 'react'
import type { Szene } from '@faden/content'
import { api, ApiFehler } from '../api.ts'
import { content } from '../inhalt.ts'
import type { MusikDaten } from '../verbindung.ts'
import { idAusName } from './werkzeuge.ts'
import { SzenenKarte } from '../Szenen.tsx'

const leer = (): Szene => ({ id: '', titel: '', text: '' })

export function SzenenEditor({ inhaltVersion, bilder, musik }: { inhaltVersion: number; bilder: Record<string, number>; musik: MusikDaten | null }) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const aktuell = content
  const ids = useMemo(() => [...aktuell.szenen.keys()], [aktuell])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [neu, setNeu] = useState(false)
  const [s, setS] = useState<Szene>(leer())
  const [gespeichert, setGespeichert] = useState('')
  const [meldung, setMeldung] = useState<{ text: string; probleme?: string[]; gut?: boolean } | null>(null)
  const geaendert = neu || JSON.stringify(s) !== gespeichert

  useEffect(() => {
    if (neu) return
    const x = id ? content.szenen.get(id) : undefined
    const kopie = x ? { ...x } : leer()
    setS(kopie)
    setGespeichert(JSON.stringify(kopie))
  }, [id, neu, inhaltVersion])

  const speichern = async () => {
    if (!s.titel.trim()) return setMeldung({ text: 'Bitte einen Titel eingeben.' })
    const sid = neu ? idAusName(s.titel, ids) : s.id
    try {
      const daten = { ...s, id: sid, ...(s.musik ? {} : { musik: undefined }), ...(s.notiz ? {} : { notiz: undefined }) }
      await api.inhalteSpeichern([{ art: 'szenen', id: sid, daten }])
      setNeu(false)
      setId(sid)
      setS(daten)
      setGespeichert(JSON.stringify(daten))
      setMeldung({ text: `Gespeichert: Szene „${sid}“`, gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }

  const bildSchluessel = `szene_${s.id}`
  return (
    <main className="buehne">
      <div className="szenen-vorschau">
        {s.titel ? (
          <SzenenKarte szene={s} bild={bilder[bildSchluessel]} hinweis="Vorschau" />
        ) : (
          <p className="hinweis">Rechts eine Szene wählen oder anlegen.</p>
        )}
      </div>
      <aside className="seite werkstatt-seite">
        <section className="panel">
          <label>
            Szene
            <select value={neu ? '' : (id ?? '')} disabled={geaendert && !neu ? true : neu} onChange={(e) => setId(e.target.value)}>
              {neu && <option value="">(neu, ungespeichert)</option>}
              {ids.map((x) => (
                <option key={x} value={x}>
                  {content.szenen.get(x)?.titel ?? x}
                </option>
              ))}
            </select>
          </label>
          {!geaendert && <button onClick={() => (setNeu(true), setS(leer()), setMeldung(null))}>Neue Szene …</button>}
        </section>
        {(neu || id) && (
          <section className="panel">
            <div className="knopf-reihe">
              <button className="primaer" onClick={speichern} disabled={!geaendert}>
                Speichern
              </button>
              <button
                onClick={() => {
                  setNeu(false)
                  setS(JSON.parse(gespeichert || JSON.stringify(leer())))
                  setMeldung(null)
                }}
                disabled={!geaendert}
              >
                Verwerfen
              </button>
              {geaendert && <span className="abzeichen gold">ungespeichert</span>}
            </div>
            {meldung && (
              <div className={meldung.gut ? 'hinweis' : 'warn'} role="status">
                {meldung.text}
                {meldung.probleme?.length ? (
                  <ul className="regeln">
                    {meldung.probleme.map((p) => (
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
                {(musik?.titel ?? []).map((t) => (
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
            {neu ? (
              <p className="hinweis">Bild nach dem ersten Speichern.</p>
            ) : (
              <div className="zeile">
                <label className="knopf-datei">
                  {bilder[bildSchluessel] ? 'Bild ersetzen' : 'Bild hochladen'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={async (ev) => {
                      const datei = ev.target.files?.[0]
                      ev.target.value = ''
                      if (!datei) return
                      try {
                        await api.bildHochladen(bildSchluessel, datei)
                      } catch (err) {
                        setMeldung({ text: (err as Error).message })
                      }
                    }}
                  />
                </label>
                {bilder[bildSchluessel] && (
                  <button className="leise" onClick={() => api.bildLoeschen(bildSchluessel).catch((err: Error) => setMeldung({ text: err.message }))}>
                    Bild entfernen
                  </button>
                )}
              </div>
            )}
            {!neu && (
              <button
                className="leise gefahr"
                onClick={async () => {
                  try {
                    await api.szeneLoeschen(s.id)
                    setId(ids.find((x) => x !== s.id) ?? null)
                  } catch (err) {
                    setMeldung({ text: (err as Error).message })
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
