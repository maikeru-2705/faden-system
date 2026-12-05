import { useEffect, useRef, useState } from 'react'
import { api } from './api.ts'
import { KLANG_AUSWAHL, sfx, setzeSfx, useSfxEinstellung } from './klang/sfx.ts'
import { Symbol } from './Symbol.tsx'

type KlangAuswahl = (typeof KLANG_AUSWAHL)[number]
type KlangDatei = { datei: string; klang: string; v: number }

const klangName = (name: string) => name === 'schlag' ? 'Waffenschwung (allgemein)' : name.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())

export function Einstellungen({ offen, istSl, schliessen }: { offen: boolean; istSl: boolean; schliessen: () => void }) {
  const [einstellung, setEinstellung] = useState<KlangDatei[]>([])
  const [klang, setKlang] = useState<KlangAuswahl>('treffer')
  const [meldung, setMeldung] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)
  const dateiRef = useRef<HTMLInputElement>(null)
  const sfxEinstellung = useSfxEinstellung()
  const vorhandeneDatei = einstellung.some((x) => x.klang === klang)

  useEffect(() => {
    if (!offen) return
    let aktiv = true
    void api.klaenge().then((dateien) => {
      if (aktiv) setEinstellung(dateien)
    }).catch((err: unknown) => {
      if (aktiv) setFehler(err instanceof Error ? err.message : 'Klangeffekte konnten nicht geladen werden.')
    })
    const taste = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') schliessen()
    }
    window.addEventListener('keydown', taste)
    return () => {
      aktiv = false
      window.removeEventListener('keydown', taste)
    }
  }, [offen, schliessen])

  if (!offen) return null

  const aktualisieren = async () => {
    const dateien = await api.klaenge()
    setEinstellung(dateien)
  }
  const hochladen = async (datei?: File) => {
    if (!datei) return
    setLaedt(true)
    setFehler(null)
    setMeldung(null)
    try {
      await api.klangHochladen(klang, datei)
      await aktualisieren()
      setMeldung(`${klangName(klang)} gespeichert. Der neue Klang ist jetzt aktiv.`)
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Der Klang konnte nicht hochgeladen werden.')
    } finally {
      setLaedt(false)
      if (dateiRef.current) dateiRef.current.value = ''
    }
  }
  const entfernen = async () => {
    setLaedt(true)
    setFehler(null)
    setMeldung(null)
    try {
      await api.klangLoeschen(klang)
      await aktualisieren()
      setMeldung(`${klangName(klang)} wird wieder synthetisch erzeugt.`)
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Der Klang konnte nicht entfernt werden.')
    } finally {
      setLaedt(false)
    }
  }

  return (
    <div className="details-hintergrund einstellungen-hintergrund" onMouseDown={(ev) => ev.target === ev.currentTarget && schliessen()}>
      <section className="einstellungen" role="dialog" aria-modal="true" aria-labelledby="einstellungen-titel">
        <header className="einstellungen-kopf">
          <div>
            <h2 id="einstellungen-titel">Einstellungen</h2>
            <p className="hinweis">Persönliche Wiedergabe und Klangeffekte</p>
          </div>
          <button className="symbol leise" onClick={schliessen} aria-label="Einstellungen schließen"><Symbol name="schliessen" /></button>
        </header>

        {(meldung || fehler) && <p className={fehler ? 'meldung-einstellung fehler' : 'meldung-einstellung'} role={fehler ? 'alert' : 'status'}>{fehler ?? meldung}</p>}

        <section className="einstellungen-abschnitt">
          <h3>Gesamtlautstärke</h3>
          <div className="zeile">
            <button
              className="symbol leise"
              aria-label={sfxEinstellung.stumm ? 'Klangeffekte an' : 'Klangeffekte aus'}
              title={sfxEinstellung.stumm ? 'Klangeffekte an' : 'Klangeffekte aus'}
              onClick={() => setzeSfx({ stumm: !sfxEinstellung.stumm })}
            >
              <Symbol name={sfxEinstellung.stumm ? 'stumm' : 'laut'} />
            </button>
            <input
              className="lautstaerke"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sfxEinstellung.laut}
              aria-label="Lautstärke der Klangeffekte"
              onChange={(ev) => setzeSfx({ laut: Number(ev.target.value), stumm: false })}
              onPointerUp={() => sfx('treffer')}
            />
            <span className="hinweis">{Math.round(sfxEinstellung.laut * 100)}%</span>
          </div>
          <p className="hinweis klein">Regelt alle Klangeffekte gemeinsam. Stummschaltung und Lautstärke gelten nur für diesen Browser.</p>
        </section>

        <section className="einstellungen-abschnitt">
          <h3>Einzellautstärke</h3>
          <ul className="klang-lautstaerken">
            {KLANG_AUSWAHL.map((name) => {
              const laut = sfxEinstellung.einzel[name] ?? 1
              return (
                <li key={name}>
                  <label className="einzel-klang">
                    <span>{klangName(name)}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={laut}
                      aria-label={`${klangName(name)} Lautstärke`}
                      onChange={(ev) => setzeSfx({ einzel: { ...sfxEinstellung.einzel, [name]: Number(ev.target.value) } })}
                      onPointerUp={() => sfx(name)}
                    />
                    <span className="hinweis">{Math.round(laut * 100)}%</span>
                  </label>
                  <button className="symbol leise" aria-label={`${klangName(name)} probehören`} title="Probehören" onClick={() => sfx(name)}>
                    <Symbol name="abspielen" groesse={14} />
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="hinweis klein">Jeder Regler ist unabhängig; 100 % entspricht der ursprünglichen Klanglautstärke. Werte werden lokal im Browser gespeichert.</p>
        </section>

        <section className="einstellungen-abschnitt">
          <h3>Eigene Klangeffekte</h3>
          {istSl ? (
            <>
              <label className="einstellung-feld">
                <span>Klang zum Ersetzen</span>
                <select value={klang} onChange={(ev) => setKlang(ev.target.value as KlangAuswahl)}>
                  {KLANG_AUSWAHL.map((name) => <option key={name} value={name}>{klangName(name)}{einstellung.some((x) => x.klang === name) ? ' · eigene Datei' : ''}</option>)}
                </select>
              </label>
              <div className="zeile einstellung-aktionen">
                <label className="primaer datei-auswaehlen">
                  {laedt ? 'Wird gespeichert …' : vorhandeneDatei ? 'Datei ersetzen' : 'Datei hochladen'}
                  <input
                    ref={dateiRef}
                    type="file"
                    accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac,.webm"
                    disabled={laedt}
                    onChange={(ev) => void hochladen(ev.target.files?.[0])}
                  />
                </label>
                <button className="leise" disabled={laedt || !vorhandeneDatei} onClick={() => void entfernen()}>Zur Synthese zurück</button>
                <button className="leise" disabled={laedt} onClick={() => sfx(klang)}>Probehören</button>
              </div>
              <p className="hinweis klein">MP3, OGG, WAV, M4A, FLAC oder WebM · max. 10 MB. Hochgeladene Klänge werden von allen Spielern verwendet; ohne Datei bleibt der synthetische Klang aktiv.</p>
            </>
          ) : (
            <p className="hinweis">Eigene Klänge werden von der Spielleitung verwaltet und gelten für alle. Du kannst hier deine Lautstärke einstellen.</p>
          )}
        </section>

        <section className="einstellungen-abschnitt">
          <h3>Weitere Optionen</h3>
          <p className="hinweis">Weitere persönliche Einstellungen werden hier ergänzt, sobald sie verfügbar sind.</p>
        </section>
      </section>
    </div>
  )
}
