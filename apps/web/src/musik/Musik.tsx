/** Musikleiste (alle) und Musik-Fenster (SL) – E-75 bis E-77. */
import { useRef, useEffect, useMemo, useState } from 'react'
import type { MusikAktion, MusikTitel, Wiederholen } from '@faden/game'
import { api } from '../api.ts'
import type { MusikDaten } from '../verbindung.ts'
import { mmss, useMusikWiedergabe } from './wiedergabe.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'

const VORSCHLAEGE = ['Kampf', 'Boss', 'Erkundung', 'Lager', 'Stimmung', 'Spannung']

interface Props {
  musik: MusikDaten | null
  uhrVersatz: number
  istSl: boolean
  musikBefehl: (a: MusikAktion) => Promise<string | null>
  meldung: (t: string | null) => void
}

export function MusikLeiste({ musik, uhrVersatz, istSl, musikBefehl, meldung }: Props) {
  const w = useMusikWiedergabe(musik, uhrVersatz)
  const [offen, setOffen] = useState(false)
  if (!musik) return null
  const z = musik.zustand
  const aus = async (a: MusikAktion) => meldung(await musikBefehl(a))
  return (
    <div className="musik-leiste" role="group" aria-label="Musik">
      {w.blockiert && w.laeuft && (
        <button className="ton-an" onClick={w.tonAn}>
          🔊 Ton an
        </button>
      )}
      <span className={`musik-titel ${w.laeuft ? 'laeuft' : ''}`} title={w.titel ? `${w.titel.name} (${w.titel.liste})` : 'Keine Musik'}>
        ♪ {w.titel ? w.titel.name : 'Stille'}
        {w.titel && !w.laeuft ? ' (Pause)' : ''}
      </span>
      {istSl && (
        <>
          <button
            className="symbol"
            aria-label={w.laeuft ? 'Pause' : 'Abspielen'}
            title={w.laeuft ? 'Pause' : 'Abspielen'}
            onClick={() => aus({ art: w.laeuft ? 'pause' : 'fortsetzen' })}
          >
            {w.laeuft ? '❚❚' : '▶'}
          </button>
          <button
            className="symbol"
            aria-label="Nächster Titel"
            title="Nächster Titel"
            onClick={() => aus({ art: 'naechster' })}
            disabled={musik.titel.length === 0}
          >
            ⏭
          </button>
        </>
      )}
      <button
        className="symbol"
        aria-label={w.stumm ? 'Ton einschalten' : 'Stumm schalten'}
        title={w.stumm ? 'Ton einschalten' : 'Stumm'}
        onClick={() => w.setStumm(!w.stumm)}
      >
        {w.stumm || w.lautstaerke === 0 ? '🔇' : '🔈'}
      </button>
      <input
        className="lautstaerke"
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={w.lautstaerke}
        onChange={(e) => {
          w.setLautstaerke(Number(e.target.value))
          if (w.stumm) w.setStumm(false)
        }}
        aria-label="Lautstärke (nur für dich)"
        title="Lautstärke (nur für dich)"
      />
      {istSl && (
        <button onClick={() => setOffen(true)} aria-haspopup="dialog">
          Musik …
        </button>
      )}
      {offen && istSl && (
        <MusikFenster
          musik={musik}
          zustandPosition={w.position}
          titel={w.titel}
          laeuft={w.laeuft}
          aus={aus}
          schliessen={() => setOffen(false)}
          wiederholen={z.wiederholen}
          zufall={z.zufall}
        />
      )}
    </div>
  )
}

function MusikFenster({
  musik,
  zustandPosition,
  titel,
  laeuft,
  aus,
  schliessen,
  wiederholen,
  zufall,
}: {
  musik: MusikDaten
  zustandPosition: () => number
  titel: MusikTitel | undefined
  laeuft: boolean
  aus: (a: MusikAktion) => void
  schliessen: () => void
  wiederholen: Wiederholen
  zufall: boolean
}) {
  const [liste, setListe] = useState('Kampf')
  const [status, setStatus] = useState<string[]>([])
  const [position, setPosition] = useState(0)
  const [loeschen, setLoeschen] = useState<string | null>(null)
  /** Während des Ziehens nur lokal anzeigen; gesprungen wird beim Loslassen (sonst ein Befehl pro Zwischenwert). */
  const [ziehen, setZiehen] = useState<number | null>(null)
  const loslassen = () => {
    if (ziehen === null) return
    aus({ art: 'springen', position: ziehen })
    setZiehen(null)
  }

  useEffect(() => {
    const t = setInterval(() => setPosition(zustandPosition()), 500)
    return () => clearInterval(t)
  }, [zustandPosition])
  const dialogRef = useRef<HTMLElement>(null)
  useDialogFocus(dialogRef)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      schliessen()
      return true
    },
    { level: 'dialog' },
  )

  const listen = useMemo(() => {
    const m = new Map<string, MusikTitel[]>()
    for (const t of musik.titel) m.set(t.liste, [...(m.get(t.liste) ?? []), t])
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [musik.titel])
  const alleListen = [...new Set([...listen.map(([l]) => l), ...VORSCHLAEGE])]

  const hochladen = async (dateien: FileList) => {
    for (const d of Array.from(dateien)) {
      const name = d.name.replace(/\.[^.]+$/, '')
      setStatus((s) => [...s, `${name}: lädt …`])
      const dauer = await laenge(d)
      try {
        await api.musikHochladen(d, name, liste, dauer)
        setStatus((s) => s.map((x) => (x === `${name}: lädt …` ? `${name}: fertig (${mmss(dauer)})` : x)))
      } catch (err) {
        setStatus((s) => s.map((x) => (x === `${name}: lädt …` ? `${name}: ${(err as Error).message}` : x)))
      }
    }
  }

  return (
    <div className="musik-hintergrund" onClick={schliessen}>
      <aside className="musik-fenster" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="musik-titel" onClick={(e) => e.stopPropagation()}>
        <header className="musik-kopf">
          <h2 id="musik-titel">Musik</h2>
          <button className="leise" onClick={schliessen} aria-label="Schließen">
            ✕
          </button>
        </header>

        <section className="panel">
          <p className="musik-jetzt">
            {titel ? (
              <>
                <strong>{titel.name}</strong> <span className="hinweis">· {titel.liste}</span>
              </>
            ) : (
              <span className="hinweis">Es läuft nichts.</span>
            )}
          </p>
          {titel && (
            <label>
              <span>
                {mmss(ziehen ?? position)} / {mmss(titel.dauer)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, titel.dauer)}
                step={1}
                value={ziehen ?? Math.min(position, titel.dauer || position)}
                onChange={(e) => setZiehen(Number(e.target.value))}
                onPointerUp={loslassen}
                onKeyUp={loslassen}
                onBlur={loslassen}
                aria-label="Position"
              />
            </label>
          )}
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => aus({ art: laeuft ? 'pause' : 'fortsetzen' })} disabled={musik.titel.length === 0}>
              {laeuft ? '❚❚ Pause' : '▶ Abspielen'}
            </button>
            <button onClick={() => aus({ art: 'naechster' })} disabled={musik.titel.length === 0}>
              ⏭ Nächster
            </button>
            <button onClick={() => aus({ art: 'stopp' })} disabled={!titel}>
              ⏹ Stopp
            </button>
          </div>
          <div className="zeile">
            <label className="check">
              <input type="checkbox" checked={zufall} onChange={(e) => aus({ art: 'zufall', an: e.target.checked })} /> Zufall
            </label>
            <select value={wiederholen} onChange={(e) => aus({ art: 'wiederholen', modus: e.target.value as Wiederholen })} aria-label="Wiederholen">
              <option value="liste">Liste wiederholen</option>
              <option value="titel">Titel wiederholen</option>
              <option value="aus">Nicht wiederholen</option>
            </select>
          </div>
        </section>

        <section className="panel">
          <h2>Hochladen</h2>
          <label>
            In die Liste
            <input list="musik-listen" value={liste} onChange={(e) => setListe(e.target.value)} />
            <datalist id="musik-listen">
              {alleListen.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </label>
          <input
            type="file"
            accept="audio/*,.mp3,.ogg,.opus,.m4a,.wav,.flac"
            multiple
            aria-label="Musikdateien wählen"
            onChange={(e) => e.target.files && hochladen(e.target.files)}
          />
          <p className="hinweis">
            MP3, OGG/Opus, M4A, WAV oder FLAC, je bis 60 MB. Die Dateien liegen auf deinem PC in daten/musik/ und gehen nur an angemeldete Spieler.
          </p>
          {status.length > 0 && (
            <ul className="liste klein">
              {status.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </section>

        {listen.length === 0 ? (
          <section className="panel">
            <p className="hinweis">Noch keine Musik. Oben Dateien wählen.</p>
          </section>
        ) : (
          listen.map(([name, titelListe]) => (
            <section className="panel" key={name}>
              <h2>
                {name} <span className="hinweis">({titelListe.length})</span>
              </h2>
              <ul className="liste musik-titelliste">
                {titelListe.map((t) => (
                  <li key={t.id} className={t.id === titel?.id ? 'aktiv' : ''}>
                    <button className="symbol" onClick={() => aus({ art: 'spielen', titel: t.id })} aria-label={`${t.name} abspielen`} title="Abspielen">
                      ▶
                    </button>
                    <input
                      defaultValue={t.name}
                      aria-label="Name"
                      onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && api.musikAendern(t.id, { name: e.target.value })}
                    />
                    <select value={t.liste} onChange={(e) => api.musikAendern(t.id, { liste: e.target.value })} aria-label="Liste">
                      {alleListen.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <span className="hinweis zahl">{mmss(t.dauer)}</span>
                    {loeschen === t.id ? (
                      <button onClick={() => api.musikLoeschen(t.id).finally(() => setLoeschen(null))}>Löschen?</button>
                    ) : (
                      <button className="leise symbol" onClick={() => setLoeschen(t.id)} aria-label={`${t.name} löschen`} title="Löschen">
                        ✕
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </aside>
    </div>
  )
}

/** Länge einer Audiodatei im Browser messen (für den automatischen nächsten Titel). */
function laenge(datei: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(datei)
    const a = new Audio()
    const fertig = (v: number) => {
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(v) ? v : 0)
    }
    a.preload = 'metadata'
    a.onloadedmetadata = () => fertig(a.duration)
    a.onerror = () => fertig(0)
    setTimeout(() => fertig(0), 8000)
    a.src = url
  })
}
