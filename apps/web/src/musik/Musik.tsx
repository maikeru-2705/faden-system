/** Musikleiste (alle) und Musik-Fenster (SL) – E-75 bis E-77. */
import { useRef, useEffect, useMemo, useState } from 'react'
import type { MusicAction, MusicTrack, Repeat } from '@faden/game'
import { api } from '../api.ts'
import type { MusicData } from '../verbindung.ts'
import { mmss, useMusicPlayback } from './wiedergabe.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'

const SUGGESTIONS = ['Kampf', 'Boss', 'Erkundung', 'Lager', 'Stimmung', 'Spannung']

interface Props {
  musik: MusicData | null
  uhrVersatz: number
  istSl: boolean
  musikBefehl: (a: MusicAction) => Promise<string | null>
  meldung: (t: string | null) => void
}

export function MusicBar({ musik: music, uhrVersatz: clockOffset, istSl: isGm, musikBefehl: musicCommand, meldung: message }: Props) {
  const w = useMusicPlayback(music, clockOffset)
  const [open, setOpen] = useState(false)
  if (!music) return null
  const z = music.zustand
  const off = async (a: MusicAction) => message(await musicCommand(a))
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
      {isGm && (
        <>
          <button
            className="symbol"
            aria-label={w.laeuft ? 'Pause' : 'Abspielen'}
            title={w.laeuft ? 'Pause' : 'Abspielen'}
            onClick={() => off({ art: w.laeuft ? 'pause' : 'fortsetzen' })}
          >
            {w.laeuft ? '❚❚' : '▶'}
          </button>
          <button
            className="symbol"
            aria-label="Nächster Titel"
            title="Nächster Titel"
            onClick={() => off({ art: 'naechster' })}
            disabled={music.titel.length === 0}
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
      {isGm && (
        <button onClick={() => setOpen(true)} aria-haspopup="dialog">
          Musik …
        </button>
      )}
      {open && isGm && (
        <MusicWindow
          musik={music}
          zustandPosition={w.position}
          titel={w.titel}
          laeuft={w.laeuft}
          aus={off}
          schliessen={() => setOpen(false)}
          wiederholen={z.wiederholen}
          zufall={z.zufall}
        />
      )}
    </div>
  )
}

function MusicWindow({
  musik: music,
  zustandPosition: statusPosition,
  titel: trackTitle,
  laeuft: running,
  aus: off,
  schliessen: close,
  wiederholen: repeat,
  zufall: random,
}: {
  musik: MusicData
  zustandPosition: () => number
  titel: MusicTrack | undefined
  laeuft: boolean
  aus: (a: MusicAction) => void
  schliessen: () => void
  wiederholen: Repeat
  zufall: boolean
}) {
  const [list, setList] = useState('Kampf')
  const [status, setStatus] = useState<string[]>([])
  const [position, setPosition] = useState(0)
  const [remove, setRemove] = useState<string | null>(null)
  /** Während des Ziehens nur lokal anzeigen; gesprungen wird beim Loslassen (sonst ein Befehl pro Zwischenwert). */
  const [drag, setDrag] = useState<number | null>(null)
  const release = () => {
    if (drag === null) return
    off({ art: 'springen', position: drag })
    setDrag(null)
  }

  useEffect(() => {
    const t = setInterval(() => setPosition(statusPosition()), 500)
    return () => clearInterval(t)
  }, [statusPosition])
  const dialogRef = useRef<HTMLElement>(null)
  useDialogFocus(dialogRef)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      close()
      return true
    },
    { level: 'dialog' },
  )

  const listen = useMemo(() => {
    const m = new Map<string, MusicTrack[]>()
    for (const t of music.titel) m.set(t.liste, [...(m.get(t.liste) ?? []), t])
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [music.titel])
  const allLists = [...new Set([...listen.map(([l]) => l), ...SUGGESTIONS])]

  const upload = async (files: FileList) => {
    for (const d of Array.from(files)) {
      const name = d.name.replace(/\.[^.]+$/, '')
      setStatus((s) => [...s, `${name}: lädt …`])
      const duration = await length(d)
      try {
        await api.musikHochladen(d, name, list, duration)
        setStatus((s) => s.map((x) => (x === `${name}: lädt …` ? `${name}: fertig (${mmss(duration)})` : x)))
      } catch (err) {
        setStatus((s) => s.map((x) => (x === `${name}: lädt …` ? `${name}: ${(err as Error).message}` : x)))
      }
    }
  }

  return (
    <div className="musik-hintergrund" onClick={close}>
      <aside className="musik-fenster" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="musik-titel" onClick={(e) => e.stopPropagation()}>
        <header className="musik-kopf">
          <h2 id="musik-titel">Musik</h2>
          <button className="leise" onClick={close} aria-label="Schließen">
            ✕
          </button>
        </header>

        <section className="panel">
          <p className="musik-jetzt">
            {trackTitle ? (
              <>
                <strong>{trackTitle.name}</strong> <span className="hinweis">· {trackTitle.liste}</span>
              </>
            ) : (
              <span className="hinweis">Es läuft nichts.</span>
            )}
          </p>
          {trackTitle && (
            <label>
              <span>
                {mmss(drag ?? position)} / {mmss(trackTitle.dauer)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, trackTitle.dauer)}
                step={1}
                value={drag ?? Math.min(position, trackTitle.dauer || position)}
                onChange={(e) => setDrag(Number(e.target.value))}
                onPointerUp={release}
                onKeyUp={release}
                onBlur={release}
                aria-label="Position"
              />
            </label>
          )}
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => off({ art: running ? 'pause' : 'fortsetzen' })} disabled={music.titel.length === 0}>
              {running ? '❚❚ Pause' : '▶ Abspielen'}
            </button>
            <button onClick={() => off({ art: 'naechster' })} disabled={music.titel.length === 0}>
              ⏭ Nächster
            </button>
            <button onClick={() => off({ art: 'stopp' })} disabled={!trackTitle}>
              ⏹ Stopp
            </button>
          </div>
          <div className="zeile">
            <label className="check">
              <input type="checkbox" checked={random} onChange={(e) => off({ art: 'zufall', an: e.target.checked })} /> Zufall
            </label>
            <select value={repeat} onChange={(e) => off({ art: 'wiederholen', modus: e.target.value as Repeat })} aria-label="Wiederholen">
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
            <input list="musik-listen" value={list} onChange={(e) => setList(e.target.value)} />
            <datalist id="musik-listen">
              {allLists.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </label>
          <input
            type="file"
            accept="audio/*,.mp3,.ogg,.opus,.m4a,.wav,.flac"
            multiple
            aria-label="Musikdateien wählen"
            onChange={(e) => e.target.files && upload(e.target.files)}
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
          listen.map(([name, trackList]) => (
            <section className="panel" key={name}>
              <h2>
                {name} <span className="hinweis">({trackList.length})</span>
              </h2>
              <ul className="liste musik-titelliste">
                {trackList.map((t) => (
                  <li key={t.id} className={t.id === trackTitle?.id ? 'aktiv' : ''}>
                    <button className="symbol" onClick={() => off({ art: 'spielen', titel: t.id })} aria-label={`${t.name} abspielen`} title="Abspielen">
                      ▶
                    </button>
                    <input
                      defaultValue={t.name}
                      aria-label="Name"
                      onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && api.musikAendern(t.id, { name: e.target.value })}
                    />
                    <select value={t.liste} onChange={(e) => api.musikAendern(t.id, { liste: e.target.value })} aria-label="Liste">
                      {allLists.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <span className="hinweis zahl">{mmss(t.dauer)}</span>
                    {remove === t.id ? (
                      <button onClick={() => api.musikLoeschen(t.id).finally(() => setRemove(null))}>Löschen?</button>
                    ) : (
                      <button className="leise symbol" onClick={() => setRemove(t.id)} aria-label={`${t.name} löschen`} title="Löschen">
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
function length(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const a = new Audio()
    const done = (v: number) => {
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(v) ? v : 0)
    }
    a.preload = 'metadata'
    a.onloadedmetadata = () => done(a.duration)
    a.onerror = () => done(0)
    setTimeout(() => done(0), 8000)
    a.src = url
  })
}
