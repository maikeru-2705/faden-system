import { useEffect, useRef, useState } from 'react'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'
import {
  CRIT_IMAGE_PLACEMENT_LIMITS,
  CRIT_IMAGE_PLACEMENT_DEFAULT,
  CRIT_DEFAULTS,
  CRIT_STYLES,
  type CritAnimations,
  type CritAnimationImage,
  type CritImagePlacement,
  type CritPreset,
  type CritStyle,
} from '@faden/shared'
import { api } from '../api.ts'
import { content } from '../inhalt.ts'
import { WEAPON_TYPE_NAME } from '../figuren/bogen.ts'
import { CritPreview, isThrown } from './KritAnimationEffekt.tsx'

const STYLE_NAME: Record<CritStyle, string> = {
  schlag: 'Schlag / Klingenschwung',
  stoss: 'Stoß / Lanzenhieb',
  schnell: 'Schnellserie',
  projektil: 'Magie-Projektil',
  strahl: 'Magie-Strahl',
  explosion: 'Magie-Explosion',
  pfeil: 'Pfeilschuss',
  faustschlag: 'Faustschlag',
}

const PLACEMENT_NAME: Record<keyof CritImagePlacement, [string, string]> = {
  drehung: ['Drehung', '°'],
  x: ['Vor / zurück', '%'],
  y: ['Runter / hoch', '%'],
  groesse: ['Größe', '%'],
}

const EMPTY: CritAnimations = { typen: {}, waffen: {} }
const fileId = () => `waffe-${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`

export function CritAnimationsEditor() {
  const [data, setData] = useState<CritAnimations>(EMPTY)
  const [images, setImages] = useState<CritAnimationImage[]>([])
  const [weaponType, setWeaponType] = useState<WeaponType>('schwert')
  const [weaponIdOf, setWeaponIdOf] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadTarget, setUploadTarget] = useState<'typ' | 'waffe'>('typ')
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Vorschau zeigt immer das gerade bearbeitete Preset (Lage live); id > 0 spielt Schlag und Krit ab
  const [preview, setPreview] = useState<{ ziel: 'typ' | 'waffe'; id: number }>({ ziel: 'typ', id: 0 })
  const [throwPreview, setThrowPreview] = useState(false)
  const typeFile = useRef<HTMLInputElement>(null)
  const weaponFile = useRef<HTMLInputElement>(null)

  const weapons = [...content.waffen.values()].filter((weapon) => weapon.art === weaponType).sort((a, b) => a.name.localeCompare(b.name))
  const typePreset = data.typen[weaponType] ?? CRIT_DEFAULTS[weaponType]!
  const weaponPreset = weaponIdOf ? data.waffen[weaponIdOf] : undefined
  const previewPreset = preview.ziel === 'waffe' ? (weaponPreset ?? typePreset) : typePreset

  useEffect(() => {
    let active = true
    void api
      .kritAnimationen()
      .then((answer) => {
        if (!active) return
        setData({ typen: answer.typen ?? {}, waffen: answer.waffen ?? {} })
        setImages(answer.bilder)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Krit-Presets konnten nicht geladen werden.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (weapons.length && !weapons.some((w) => w.id === weaponIdOf)) setWeaponIdOf(weapons[0]!.id)
    if (!weapons.length) setWeaponIdOf('')
  }, [weaponType, weaponIdOf, weapons])

  const setPreset = (target: 'typ' | 'waffe', preset: CritPreset) => {
    setData((old) => {
      if (target === 'typ') return { ...old, typen: { ...old.typen, [weaponType]: preset } }
      if (!weaponIdOf) return old
      return { ...old, waffen: { ...old.waffen, [weaponIdOf]: preset } }
    })
    setPreview((v) => (v.ziel === target ? v : { ziel: target, id: 0 }))
    setError(null)
  }

  const resetWeaponPreset = () => {
    if (!weaponIdOf) return
    setData((old) => {
      const weapons = { ...old.waffen }
      delete weapons[weaponIdOf]
      return { ...old, waffen: weapons }
    })
  }

  const uploadImage = async (file?: File) => {
    if (!file) return
    setError(null)
    setMessage('')
    setLoading(true)
    const id = fileId()
    try {
      await api.kritAnimationsBildHochladen(id, file)
      const answer = await api.kritAnimationen()
      setImages(answer.bilder)
      const active = uploadTarget === 'typ' ? typePreset : (weaponPreset ?? typePreset)
      setPreset(uploadTarget, { ...active, bildId: id })
      setMessage(
        file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)
          ? 'JPEG hochgeladen. JPEG unterstützt keine Transparenz; ein Schachbrettmuster bleibt sichtbar. Für Transparenz ein PNG/WebP/GIF mit Alphakanal verwenden.'
          : 'Waffenbild hochgeladen. Speichere die Presets, um es zu veröffentlichen.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Waffenbild konnte nicht hochgeladen werden.')
    } finally {
      setLoading(false)
      if (typeFile.current) typeFile.current.value = ''
      if (weaponFile.current) weaponFile.current.value = ''
    }
  }

  const save = async () => {
    setError(null)
    setMessage('')
    setSaving(true)
    try {
      await api.kritAnimationenSpeichern(data)
      setMessage('Krit-Presets gespeichert und an alle Spieler verteilt.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Krit-Presets konnten nicht gespeichert werden.')
    } finally {
      setSaving(false)
    }
  }

  const presetChoice = (preset: CritPreset, target: 'typ' | 'waffe') => (
    <label className="krit-preset-feld">
      Krit-Move
      <select value={preset.stil} onChange={(ev) => setPreset(target, { ...preset, stil: ev.target.value as CritStyle })}>
        {CRIT_STYLES.map((style) => (
          <option key={style} value={style}>
            {STYLE_NAME[style]}
          </option>
        ))}
      </select>
    </label>
  )

  const imageAction = (preset: CritPreset, target: 'typ' | 'waffe') => (
    <div className="krit-bild-aktion">
      {preset.bildId ? (
        <span className="hinweis klein">{images.find((image) => image.id === preset.bildId) ? 'Eigenes Waffenbild aktiv' : 'Waffenbild wird geladen …'}</span>
      ) : (
        <span className="hinweis klein">Ohne Waffenbild (nur die Bewegung)</span>
      )}
      <button
        type="button"
        className="leise"
        disabled={loading}
        onClick={() => {
          setUploadTarget(target)
          ;(target === 'typ' ? typeFile : weaponFile).current?.click()
        }}
      >
        {preset.bildId ? 'Waffenbild ersetzen' : 'Waffenbild hochladen'}
      </button>
      {preset.bildId && (
        <button
          type="button"
          className="leise"
          onClick={() => {
            const { bildId: _imageId, bildLage: _placement, ...withoutImage } = preset
            setPreset(target, withoutImage)
          }}
        >
          Eingebaute Waffe verwenden
        </button>
      )}
      {preset.bildId && placementSliders(preset, target)}
    </div>
  )

  // Lage des Waffenbilds in der Hand: so drehen und schieben, dass der Griff am Drehpunkt liegt und die Klinge nach oben zeigt
  const placementSliders = (preset: CritPreset, target: 'typ' | 'waffe') => {
    const placement = { ...CRIT_IMAGE_PLACEMENT_DEFAULT, ...preset.bildLage }
    return (
      <fieldset className="krit-lage" onFocus={() => setPreview((v) => (v.ziel === target ? v : { ziel: target, id: 0 }))}>
        <legend>
          Lage in der Hand <span className="hinweis klein">(Griff auf den pinken Drehpunkt legen, Klinge nach oben)</span>
        </legend>
        {(Object.keys(PLACEMENT_NAME) as Array<keyof CritImagePlacement>).map((k) => (
          <label key={k} className="krit-lage-regler">
            <span>{PLACEMENT_NAME[k][0]}</span>
            <input
              type="range"
              min={CRIT_IMAGE_PLACEMENT_LIMITS[k][0]}
              max={CRIT_IMAGE_PLACEMENT_LIMITS[k][1]}
              step={k === 'drehung' ? 5 : 1}
              value={k === 'y' ? -placement.y : placement[k]}
              onChange={(ev) =>
                setPreset(target, { ...preset, bildLage: { ...placement, [k]: k === 'y' ? -Number(ev.target.value) : Number(ev.target.value) } })
              }
            />
            <span className="hinweis klein">
              {k === 'y' ? -placement.y : placement[k]}
              {PLACEMENT_NAME[k][1]}
            </span>
          </label>
        ))}
        <button type="button" className="leise" onClick={() => setPreset(target, { ...preset, bildLage: { ...CRIT_IMAGE_PLACEMENT_DEFAULT } })}>
          Lage zurücksetzen
        </button>
      </fieldset>
    )
  }

  return (
    <section className="krit-animation-editor" aria-label="Krit-Presets für Waffen">
      <div>
        <h4>Waffen-Moves je Waffenart und Waffe</h4>
        <p className="hinweis klein">
          Wähle einen fertigen Move je Waffenart. Einzelne Waffen können diesen Stil überschreiben. Der Kämpfer führt den Move selbst aus (Bogen und Magie
          schießen ein Geschoss); der Einschlag fällt genau auf den kritischen Treffer. Der Move gilt für jeden Schlag; beim Krit fällt er größer aus. Ohne
          eigenes Bild zeigt die Szene eine eingebaute Waffe; ein hochgeladenes Bild lässt sich unten drehen, verschieben und skalieren.
        </p>
      </div>

      {message && (
        <p className="meldung-einstellung" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="meldung-einstellung fehler" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="hinweis">Krit-Presets werden geladen …</p>
      ) : (
        <>
          <label className="krit-waffenwahl">
            Waffenart
            <select
              value={weaponType}
              onChange={(ev) => {
                setWeaponType(ev.target.value as WeaponType)
                setPreview({ ziel: 'typ', id: 0 })
              }}
            >
              {WEAPON_TYPES.map((kind) => (
                <option key={kind} value={kind}>
                  {WEAPON_TYPE_NAME[kind]}
                </option>
              ))}
            </select>
          </label>

          <div className="krit-preset-karte">
            <strong>Standard: {WEAPON_TYPE_NAME[weaponType]}</strong>
            <div className="krit-preset-zeile">
              {presetChoice(typePreset, 'typ')}
              {imageAction(typePreset, 'typ')}
            </div>
            <button type="button" className="leise" onClick={() => setPreview({ ziel: 'typ', id: Date.now() })}>
              Standard abspielen (Schlag, dann Krit)
            </button>
          </div>

          <div className="krit-preset-karte">
            <strong>Ausnahme für einzelne Waffe</strong>
            {weapons.length ? (
              <>
                <label className="krit-preset-feld">
                  Waffe
                  <select
                    value={weaponIdOf}
                    onChange={(ev) => {
                      setWeaponIdOf(ev.target.value)
                      setPreview({ ziel: 'waffe', id: 0 })
                    }}
                  >
                    {weapons.map((weapon) => (
                      <option key={weapon.id} value={weapon.id}>
                        {weapon.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="hinweis klein">
                  {weaponPreset ? 'Diese Waffe hat einen eigenen Krit-Move.' : `Verwendet den Standard: ${STYLE_NAME[typePreset.stil]}.`}
                </p>
                <div className="krit-preset-zeile">
                  {presetChoice(weaponPreset ?? typePreset, 'waffe')}
                  {imageAction(weaponPreset ?? typePreset, 'waffe')}
                </div>
                <div className="zeile">
                  <button type="button" className="leise" onClick={() => setPreview({ ziel: 'waffe', id: Date.now() })}>
                    Waffe abspielen (Schlag, dann Krit)
                  </button>
                  {weaponPreset && (
                    <button type="button" className="leise" onClick={resetWeaponPreset}>
                      Standard verwenden
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="hinweis klein">Für diese Waffenart sind keine einzelnen Waffen eingetragen.</p>
            )}
          </div>

          <input
            ref={typeFile}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={loading}
            onChange={(ev) => void uploadImage(ev.target.files?.[0])}
          />
          <input
            ref={weaponFile}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={loading}
            onChange={(ev) => void uploadImage(ev.target.files?.[0])}
          />

          <div className="krit-animation-vorschau">
            <span>
              Vorschau ·{' '}
              {preview.ziel === 'waffe' && weaponIdOf ? (content.waffen.get(weaponIdOf)?.name ?? weaponIdOf) : `Standard ${WEAPON_TYPE_NAME[weaponType]}`} ·{' '}
              {STYLE_NAME[previewPreset.stil]}
            </span>
            <CritPreview preset={previewPreset} art={weaponType} bilder={images} start={preview.id} wurf={throwPreview} />
            {isThrown(previewPreset.stil, 2) && (
              <label className="zeile klein">
                <input type="checkbox" checked={throwPreview} onChange={(ev) => setThrowPreview(ev.target.checked)} />
                Auf Abstand (2 Felder): Waffe wird geworfen
              </label>
            )}
          </div>

          <button type="button" className="primaer" disabled={saving || loading} onClick={() => void save()}>
            {saving ? 'Wird veröffentlicht …' : 'Krit-Presets für alle speichern'}
          </button>
          <p className="hinweis klein">Waffenbilder: PNG/JPEG/WebP/GIF, bis 8 MB. JPEG enthält keine Transparenz; Schachbrettmuster sind Teil des Bilds.</p>
        </>
      )}
    </section>
  )
}
