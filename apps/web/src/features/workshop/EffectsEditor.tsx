/**
 * Workshop › Klang & Effekte: what the GM sets for everyone — custom sound files that replace the synthesized
 * sounds, and the crit presets per weapon type and weapon. (Personal volume and speed stay in the settings.)
 */
import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api.ts'
import { SOUND_CHOICES, sfx } from '../audio/sfx.ts'
import { CritAnimationsEditor } from '../combat/CritAnimationsEditor.tsx'
import { soundLabel } from '../settings/SoundSettings.tsx'
import { Section } from '../../components/Section.tsx'
import { Icon } from '../../components/Icon.tsx'
import { errorNotice, NoticeView, type Notice } from './Notice.tsx'

type SoundFile = { file: string; sound: string; v: number }

export function EffectsEditor() {
  return (
    <main className="characters-content effects-editor">
      <SoundsSection />
      <Section
        title="Kritische Treffer"
        help="Ein Move je Waffenart; einzelne Waffen können ihn überschreiben. Der Kämpfer führt den Move selbst aus (Bogen und Magie schießen ein Geschoss), beim Krit fällt er größer aus. Ohne eigenes Bild zeigt die Szene eine eingebaute Waffe; ein hochgeladenes Bild lässt sich drehen, verschieben und skalieren. Gespeicherte Presets sehen alle Spieler."
      >
        <CritAnimationsEditor />
      </Section>
    </main>
  )
}

function SoundsSection() {
  const [files, setFiles] = useState<SoundFile[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string>('')

  useEffect(() => {
    let active = true
    api
      .sounds()
      .then((f) => active && setFiles(f))
      .catch((err: unknown) => active && setNotice(errorNotice(err)))
    return () => {
      active = false
    }
  }, [])

  const run = async (sound: string, task: () => Promise<unknown>, done: string) => {
    setBusy(sound)
    setNotice(null)
    try {
      await task()
      setFiles(await api.sounds())
      setNotice({ text: done, good: true })
    } catch (err) {
      setNotice(errorNotice(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section
      title="Klangeffekte"
      help="Eine eigene Datei (MP3, OGG, WAV, M4A, FLAC oder WebM, bis 10 MB) ersetzt den synthetischen Klang für alle Spieler. Entfernen stellt die Synthese wieder her."
    >
      <NoticeView notice={notice} />
      <input
        ref={input}
        type="file"
        hidden
        accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac,.webm"
        onChange={(ev) => {
          const file = ev.target.files?.[0]
          const sound = target.current
          ev.target.value = ''
          if (file && sound) void run(sound, () => api.uploadSound(sound, file), `${soundLabel(sound)}: eigene Datei aktiv.`)
        }}
      />
      <ul className="effects-sounds">
        {SOUND_CHOICES.map((name) => {
          const own = files.some((x) => x.sound === name)
          return (
            <li key={name}>
              <button className="symbol quiet" aria-label={`${soundLabel(name)} probehören`} title="Probehören" onClick={() => sfx(name)}>
                <Icon name="play" size={14} />
              </button>
              <span>{soundLabel(name)}</span>
              <span className="muted">{own ? 'eigene Datei' : 'synthetisch'}</span>
              <button
                className="quiet"
                disabled={busy !== null}
                onClick={() => {
                  target.current = name
                  input.current?.click()
                }}
              >
                {busy === name ? 'Wird gespeichert …' : own ? 'Ersetzen' : 'Hochladen'}
              </button>
              {own && (
                <button
                  className="symbol quiet"
                  disabled={busy !== null}
                  aria-label={`${soundLabel(name)}: eigene Datei entfernen`}
                  title="Eigene Datei entfernen"
                  onClick={() => void run(name, () => api.deleteSound(name), `${soundLabel(name)} wird wieder synthetisch erzeugt.`)}
                >
                  <Icon name="delete" size={16} />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
