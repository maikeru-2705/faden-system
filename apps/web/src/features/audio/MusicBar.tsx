/** Music bar (everyone) and music window (GM) – E-75 to E-77. */
import { useNotify } from '../../lib/gameContext.tsx'
import { Select } from '../../components/Select.tsx'
import { useRef, useEffect, useMemo, useState } from 'react'
import type { MusicAction, MusicTrack, Repeat } from '@faden/game'
import { api } from '../../lib/api.ts'
import type { MusicData } from '../../lib/useGame.ts'
import { mmss, useMusicPlayback } from './useMusicPlayback.ts'
import { useKeyLayer } from '../../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../../hooks/useDialogFocus.ts'
import { Icon } from '../../components/Icon.tsx'
import { Help } from '../../components/Help.tsx'

const SUGGESTIONS = ['Kampf', 'Boss', 'Erkundung', 'Lager', 'Stimmung', 'Spannung']

interface Props {
  music: MusicData | null
  clockOffset: number
  isGm: boolean
  musicCommand: (a: MusicAction) => Promise<string | null>
}

export function MusicBar({ music, clockOffset, isGm, musicCommand }: Props) {
  const message = useNotify()
  const w = useMusicPlayback(music, clockOffset)
  const [open, setOpen] = useState(false)
  if (!music) return null
  const z = music.status
  const off = async (a: MusicAction) => message(await musicCommand(a))
  return (
    <div className="music-strip" role="group" aria-label="Musik">
      {w.blocked && w.running && (
        <button className="tone-on" onClick={w.tonAn}>
          <Icon name="volume" size={16} /> Ton an
        </button>
      )}
      {isGm && (
        <button
          className="symbol"
          aria-label={w.running ? 'Pause' : 'Abspielen'}
          title={w.running ? 'Pause' : 'Abspielen'}
          onClick={() => off({ kind: w.running ? 'pause' : 'resume' })}
        >
          <Icon name={w.running ? 'pause' : 'play'} size={16} />
        </button>
      )}
      {isGm ? (
        <button
          className={`music-title ${w.running ? 'running' : ''}`}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          title={w.title ? `${w.title.name} (${w.title.list}) – Musik verwalten` : 'Musik verwalten'}
        >
          <Icon name="music" size={14} /> {w.title ? w.title.name : 'Stille'}
          {w.title && !w.running ? ' (Pause)' : ''}
        </button>
      ) : (
        <span className={`music-title ${w.running ? 'running' : ''}`} title={w.title ? `${w.title.name} (${w.title.list})` : 'Keine Musik'}>
          <Icon name="music" size={14} /> {w.title ? w.title.name : 'Stille'}
        </span>
      )}
      <VolumePopover
        muted={w.muted || w.volume === 0}
        volume={w.volume}
        setMuted={w.setMuted}
        setVolume={(v) => {
          w.setVolume(v)
          if (w.muted) w.setMuted(false)
        }}
        next={isGm && music.title.length > 0 ? () => off({ kind: 'next' }) : null}
      />
      {open && isGm && (
        <MusicWindow
          music={music}
          statusPosition={w.position}
          title={w.title}
          running={w.running}
          off={off}
          close={() => setOpen(false)}
          repeat={z.repeat}
          random={z.random}
        />
      )}
    </div>
  )
}

/** Volume (only for this browser) and, for the GM, the next track – behind one button to keep the header calm. */
function VolumePopover({
  muted,
  volume,
  setMuted,
  setVolume,
  next,
}: {
  muted: boolean
  volume: number
  setMuted: (m: boolean) => void
  setVolume: (v: number) => void
  next: (() => void) | null
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      setOpen(false)
      return true
    },
    { level: 'panel', active: open },
  )
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  return (
    <div className="music-volume" ref={box}>
      <button className="symbol" aria-label="Lautstärke" title="Lautstärke" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={muted ? 'mute' : 'volume'} size={16} />
      </button>
      {open && (
        <div className="music-volume-popover" role="group" aria-label="Lautstärke">
          <button className="symbol quiet" aria-label={muted ? 'Ton einschalten' : 'Stumm schalten'} onClick={() => setMuted(!muted)}>
            <Icon name={muted ? 'mute' : 'volume'} size={16} />
          </button>
          <input
            className="volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Musiklautstärke (nur für dich)"
          />
          {next && (
            <button className="symbol quiet" aria-label="Nächster Titel" title="Nächster Titel" onClick={next}>
              <Icon name="skip" size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function MusicWindow({
  music,
  statusPosition,
  title: trackTitle,
  running,
  off,
  close,
  repeat,
  random,
}: {
  music: MusicData
  statusPosition: () => number
  title: MusicTrack | undefined
  running: boolean
  off: (a: MusicAction) => void
  close: () => void
  repeat: Repeat
  random: boolean
}) {
  const [list, setList] = useState('Kampf')
  const [status, setStatus] = useState<string[]>([])
  const [position, setPosition] = useState(0)
  const [remove, setRemove] = useState<string | null>(null)
  /** While dragging only show locally; the jump happens on release (otherwise one command per intermediate value). */
  const [drag, setDrag] = useState<number | null>(null)
  const release = () => {
    if (drag === null) return
    off({ kind: 'jump', position: drag })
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
    for (const t of music.title) m.set(t.list, [...(m.get(t.list) ?? []), t])
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [music.title])
  const allLists = [...new Set([...listen.map(([l]) => l), ...SUGGESTIONS])]

  const upload = async (files: FileList) => {
    for (const d of Array.from(files)) {
      const name = d.name.replace(/\.[^.]+$/, '')
      setStatus((s) => [...s, `${name}: lädt …`])
      const duration = await length(d)
      try {
        await api.uploadMusic(d, name, list, duration)
        setStatus((s) => s.map((x) => (x === `${name}: lädt …` ? `${name}: fertig (${mmss(duration)})` : x)))
      } catch (err) {
        setStatus((s) => s.map((x) => (x === `${name}: lädt …` ? `${name}: ${(err as Error).message}` : x)))
      }
    }
  }

  return (
    <div className="music-backdrop" onClick={close}>
      <aside className="music-window" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="music-title" onClick={(e) => e.stopPropagation()}>
        <header className="music-header">
          <h2 id="music-title">Musik</h2>
          <button className="quiet" onClick={close} aria-label="Schließen">
            ✕
          </button>
        </header>

        <section className="panel">
          <p className="music-now">
            {trackTitle ? (
              <>
                <strong>{trackTitle.name}</strong> <span className="muted">· {trackTitle.list}</span>
              </>
            ) : (
              <span className="muted">Es läuft nichts.</span>
            )}
          </p>
          {trackTitle && (
            <label>
              <span>
                {mmss(drag ?? position)} / {mmss(trackTitle.duration)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, trackTitle.duration)}
                step={1}
                value={drag ?? Math.min(position, trackTitle.duration || position)}
                onChange={(e) => setDrag(Number(e.target.value))}
                onPointerUp={release}
                onKeyUp={release}
                onBlur={release}
                aria-label="Position"
              />
            </label>
          )}
          <div className="button-row">
            <button className="primary" onClick={() => off({ kind: running ? 'pause' : 'resume' })} disabled={music.title.length === 0}>
              {running ? '❚❚ Pause' : '▶ Abspielen'}
            </button>
            <button onClick={() => off({ kind: 'next' })} disabled={music.title.length === 0}>
              ⏭ Nächster
            </button>
            <button onClick={() => off({ kind: 'stop' })} disabled={!trackTitle}>
              ⏹ Stopp
            </button>
          </div>
          <div className="line-row">
            <label className="check">
              <input type="checkbox" checked={random} onChange={(e) => off({ kind: 'shuffle', on: e.target.checked })} /> Zufall
            </label>
            <Select value={repeat} onChange={(e) => off({ kind: 'repeat', mode: e.target.value as Repeat })} aria-label="Wiederholen">
              <option value="list">Liste wiederholen</option>
              <option value="title">Titel wiederholen</option>
              <option value="off">Nicht wiederholen</option>
            </Select>
          </div>
        </section>

        <section className="panel">
          <h2>Hochladen</h2>
          <label>
            In die Liste
            <input list="music-lists" value={list} onChange={(e) => setList(e.target.value)} />
            <datalist id="music-lists">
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
          <Help align="start">
            MP3, OGG/Opus, M4A, WAV oder FLAC, je bis 60 MB. Die Dateien liegen auf dem Rechner der Spielleitung und gehen nur an angemeldete Spieler.
          </Help>
          {status.length > 0 && (
            <ul className="list small">
              {status.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </section>

        {listen.length === 0 ? (
          <section className="panel">
            <p className="hint">Noch keine Musik. Oben Dateien wählen.</p>
          </section>
        ) : (
          listen.map(([name, trackList]) => (
            <section className="panel" key={name}>
              <h2>
                {name} <span className="muted">({trackList.length})</span>
              </h2>
              <ul className="list music-title-list">
                {trackList.map((t) => (
                  <li key={t.id} className={t.id === trackTitle?.id ? 'active' : ''}>
                    <button className="symbol" onClick={() => off({ kind: 'play', title: t.id })} aria-label={`${t.name} abspielen`} title="Abspielen">
                      ▶
                    </button>
                    <input
                      defaultValue={t.name}
                      aria-label="Name"
                      onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && api.changeMusic(t.id, { name: e.target.value })}
                    />
                    <Select value={t.list} onChange={(e) => api.changeMusic(t.id, { list: e.target.value })} aria-label="Liste">
                      {allLists.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </Select>
                    <span className="hint number">{mmss(t.duration)}</span>
                    {remove === t.id ? (
                      <button onClick={() => api.deleteMusic(t.id).finally(() => setRemove(null))}>Löschen?</button>
                    ) : (
                      <button className="quiet symbol" onClick={() => setRemove(t.id)} aria-label={`${t.name} löschen`} title="Löschen">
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

/** Measure the length of an audio file in the browser (for the automatic next track). */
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
