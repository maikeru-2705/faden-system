import { useEffect, useRef, useState } from 'react'
import { api } from './api.ts'
import { SOUND_CHOICES, sfx, setSfx, useSfxSetting } from './klang/sfx.ts'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { WEAPON_TYPE_NAME } from './figuren/bogen.ts'
import { setCombatSceneSettings, resetCombatSceneSettings, useCombatSceneSettings, type AttackEffect } from './kampf/kampfszeneEinstellungen.ts'
import { CritAnimationsEditor } from './kampf/KritAnimationenEditor.tsx'
import { Symbol } from './Symbol.tsx'
import { useKeyLayer } from './hooks/useKeyLayer.ts'
import { useDialogFocus } from './hooks/useDialogFocus.ts'

type SoundSelect = (typeof SOUND_CHOICES)[number]
type SoundFile = { datei: string; klang: string; v: number }

const soundName = (name: string) => (name === 'schlag' ? 'Waffenschwung (allgemein)' : name.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()))

export function Settings({ offen: open, istSl: isGm, schliessen: close }: { offen: boolean; istSl: boolean; schliessen: () => void }) {
  const [setting, setSetting] = useState<SoundFile[]>([])
  const [sound, setSound] = useState<SoundSelect>('treffer')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const sfxEinstellung = useSfxSetting()
  const combatSettings = useCombatSceneSettings()
  const animationChanged =
    combatSettings.angriffTempo !== 1 ||
    combatSettings.kritTempo !== 1 ||
    WEAPON_TYPES.some((kind) => combatSettings.angriffseffekte[kind] !== 'waffenart') ||
    Object.values(combatSettings.kritTeile).some((an) => !an)
  const existingFile = setting.some((x) => x.klang === sound)

  useEffect(() => {
    if (!open) return
    let active = true
    void api
      .klaenge()
      .then((files) => {
        if (active) setSetting(files)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Klangeffekte konnten nicht geladen werden.')
      })
    return () => {
      active = false
    }
  }, [open])
  const dialogRef = useRef<HTMLElement>(null)
  useDialogFocus(dialogRef, open)
  useKeyLayer(
    (ev) => {
      if (ev.key !== 'Escape') return false
      close()
      return true
    },
    { level: 'dialog', active: open },
  )

  if (!open) return null

  const refresh = async () => {
    const files = await api.klaenge()
    setSetting(files)
  }
  const upload = async (file?: File) => {
    if (!file) return
    setLoading(true)
    setError(null)
    setMessage(null)
    try {
      await api.klangHochladen(sound, file)
      await refresh()
      setMessage(`${soundName(sound)} gespeichert. Der neue Klang ist jetzt aktiv.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Klang konnte nicht hochgeladen werden.')
    } finally {
      setLoading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const remove = async () => {
    setLoading(true)
    setError(null)
    setMessage(null)
    try {
      await api.klangLoeschen(sound)
      await refresh()
      setMessage(`${soundName(sound)} wird wieder synthetisch erzeugt.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Klang konnte nicht entfernt werden.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="details-hintergrund einstellungen-hintergrund" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <section className="einstellungen" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="einstellungen-titel">
        <header className="einstellungen-kopf">
          <div>
            <h2 id="einstellungen-titel">Einstellungen</h2>
            <p className="hinweis">Persönliche Wiedergabe und Klangeffekte</p>
          </div>
          <button className="symbol leise" onClick={close} aria-label="Einstellungen schließen">
            <Symbol name="schliessen" />
          </button>
        </header>

        {(message || error) && (
          <p className={error ? 'meldung-einstellung fehler' : 'meldung-einstellung'} role={error ? 'alert' : 'status'}>
            {error ?? message}
          </p>
        )}

        <section className="einstellungen-abschnitt">
          <h3>Gesamtlautstärke</h3>
          <div className="zeile">
            <button
              className="symbol leise"
              aria-label={sfxEinstellung.stumm ? 'Klangeffekte an' : 'Klangeffekte aus'}
              title={sfxEinstellung.stumm ? 'Klangeffekte an' : 'Klangeffekte aus'}
              onClick={() => setSfx({ stumm: !sfxEinstellung.stumm })}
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
              onChange={(ev) => setSfx({ laut: Number(ev.target.value), stumm: false })}
              onPointerUp={() => sfx('treffer')}
            />
            <span className="hinweis">{Math.round(sfxEinstellung.laut * 100)}%</span>
          </div>
          <p className="hinweis klein">Regelt alle Klangeffekte gemeinsam. Stummschaltung und Lautstärke gelten nur für diesen Browser.</p>
        </section>

        <section className="einstellungen-abschnitt">
          <h3>Kampfanimationen</h3>
          <h4>Angriffseffekt je Waffenart</h4>
          <div className="waffen-effekte">
            {WEAPON_TYPES.map((kind: WeaponType) => (
              <label className="waffen-effekt" key={kind}>
                <span>{WEAPON_TYPE_NAME[kind]}</span>
                <select
                  value={combatSettings.angriffseffekte[kind]}
                  aria-label={`${WEAPON_TYPE_NAME[kind]} Angriffseffekt`}
                  onChange={(ev) => setCombatSceneSettings({ angriffseffekte: { [kind]: ev.target.value as AttackEffect } })}
                >
                  <option value="waffenart">Waffenstandard</option>
                  <option value="schnitt">Schnitt</option>
                  <option value="stich">Stich</option>
                  <option value="pfeil">Pfeil</option>
                  <option value="magie">Magie</option>
                  <option value="impuls">Impuls</option>
                  <option value="aus">Aus</option>
                </select>
              </label>
            ))}
          </div>
          <h4>Kritische Treffer</h4>
          <div className="krit-optionen">
            <label>
              <input
                type="checkbox"
                checked={combatSettings.kritTeile.cutin}
                onChange={(ev) => setCombatSceneSettings({ kritTeile: { cutin: ev.target.checked } })}
              />
              Portrait-Einblendung
            </label>
            <label>
              <input
                type="checkbox"
                checked={combatSettings.kritTeile.aufladen}
                onChange={(ev) => setCombatSceneSettings({ kritTeile: { aufladen: ev.target.checked } })}
              />
              Aufladen und Aura
            </label>
            <label>
              <input
                type="checkbox"
                checked={combatSettings.kritTeile.einschlag}
                onChange={(ev) => setCombatSceneSettings({ kritTeile: { einschlag: ev.target.checked } })}
              />
              Einschlagseffekte
            </label>
          </div>
          <label className="animation-tempo">
            <span>Angriffe</span>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={combatSettings.angriffTempo}
              aria-label="Tempo der Angriffsanimationen"
              onChange={(ev) => setCombatSceneSettings({ angriffTempo: Number(ev.target.value) })}
            />
            <span className="hinweis">{combatSettings.angriffTempo.toFixed(1)}×</span>
          </label>
          <label className="animation-tempo">
            <span>Kritische Treffer</span>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={combatSettings.kritTempo}
              aria-label="Tempo der Krit-Animationen"
              onChange={(ev) => setCombatSceneSettings({ kritTempo: Number(ev.target.value) })}
            />
            <span className="hinweis">{combatSettings.kritTempo.toFixed(1)}×</span>
          </label>
          <div className="zeile">
            <span className="hinweis klein">Standard-Effekte und Tempo gelten nur in diesem Browser; eigene Krit-Animationen werden geteilt.</span>
            {animationChanged && (
              <button className="leise" onClick={resetCombatSceneSettings}>
                Animationen zurücksetzen
              </button>
            )}
          </div>
          {isGm ? (
            <CritAnimationsEditor />
          ) : (
            <p className="hinweis klein">Eigene kritische Animationen für Waffenarten werden von der Spielleitung gestaltet und für alle geteilt.</p>
          )}
        </section>

        <section className="einstellungen-abschnitt">
          <h3>Einzellautstärke</h3>
          <ul className="klang-lautstaerken">
            {SOUND_CHOICES.map((name) => {
              const volume = sfxEinstellung.einzel[name] ?? 1
              return (
                <li key={name}>
                  <label className="einzel-klang">
                    <span>{soundName(name)}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={volume}
                      aria-label={`${soundName(name)} Lautstärke`}
                      onChange={(ev) => setSfx({ einzel: { ...sfxEinstellung.einzel, [name]: Number(ev.target.value) } })}
                      onPointerUp={() => sfx(name)}
                    />
                    <span className="hinweis">{Math.round(volume * 100)}%</span>
                  </label>
                  <button className="symbol leise" aria-label={`${soundName(name)} probehören`} title="Probehören" onClick={() => sfx(name)}>
                    <Symbol name="abspielen" groesse={14} />
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="hinweis klein">
            Jeder Regler ist unabhängig; 100 % entspricht der ursprünglichen Klanglautstärke. Werte werden lokal im Browser gespeichert.
          </p>
        </section>

        <section className="einstellungen-abschnitt">
          <h3>Eigene Klangeffekte</h3>
          {isGm ? (
            <>
              <label className="einstellung-feld">
                <span>Klang zum Ersetzen</span>
                <select value={sound} onChange={(ev) => setSound(ev.target.value as SoundSelect)}>
                  {SOUND_CHOICES.map((name) => (
                    <option key={name} value={name}>
                      {soundName(name)}
                      {setting.some((x) => x.klang === name) ? ' · eigene Datei' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <div className="zeile einstellung-aktionen">
                <label className="primaer datei-auswaehlen">
                  {loading ? 'Wird gespeichert …' : existingFile ? 'Datei ersetzen' : 'Datei hochladen'}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac,.webm"
                    disabled={loading}
                    onChange={(ev) => void upload(ev.target.files?.[0])}
                  />
                </label>
                <button className="leise" disabled={loading || !existingFile} onClick={() => void remove()}>
                  Zur Synthese zurück
                </button>
                <button className="leise" disabled={loading} onClick={() => sfx(sound)}>
                  Probehören
                </button>
              </div>
              <p className="hinweis klein">
                MP3, OGG, WAV, M4A, FLAC oder WebM · max. 10 MB. Hochgeladene Klänge werden von allen Spielern verwendet; ohne Datei bleibt der synthetische
                Klang aktiv.
              </p>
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
