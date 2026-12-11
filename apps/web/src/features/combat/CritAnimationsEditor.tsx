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
import { api } from '../../lib/api.ts'
import { content } from '../../lib/content.ts'
import { WEAPON_TYPE_NAME } from '../characters/sheetData.ts'
import { CritPreview, isThrown } from './CritAnimation.tsx'

const STYLE_NAME: Record<CritStyle, string> = {
  slash: 'Schlag / Klingenschwung',
  thrust: 'Stoß / Lanzenhieb',
  quick: 'Schnellserie',
  projectile: 'Magie-Projektil',
  beam: 'Magie-Strahl',
  explosion: 'Magie-Explosion',
  arrow: 'Pfeilschuss',
  punch: 'Faustschlag',
}

const PLACEMENT_NAME: Record<keyof CritImagePlacement, [string, string]> = {
  rotation: ['Drehung', '°'],
  x: ['Vor / zurück', '%'],
  y: ['Runter / hoch', '%'],
  size: ['Größe', '%'],
}

const EMPTY: CritAnimations = { types: {}, weapons: {} }
const fileId = () => `waffe-${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`

export function CritAnimationsEditor() {
  const [data, setData] = useState<CritAnimations>(EMPTY)
  const [images, setImages] = useState<CritAnimationImage[]>([])
  const [weaponType, setWeaponType] = useState<WeaponType>('sword')
  const [weaponIdOf, setWeaponIdOf] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadTarget, setUploadTarget] = useState<'type' | 'weapon'>('type')
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Preview always shows the preset currently being edited (position live); id > 0 plays strike and crit
  const [preview, setPreview] = useState<{ target: 'type' | 'weapon'; id: number }>({ target: 'type', id: 0 })
  const [throwPreview, setThrowPreview] = useState(false)
  const typeFile = useRef<HTMLInputElement>(null)
  const weaponFile = useRef<HTMLInputElement>(null)

  const weapons = [...content.weapons.values()].filter((weapon) => weapon.kind === weaponType).sort((a, b) => a.name.localeCompare(b.name))
  const typePreset = data.types[weaponType] ?? CRIT_DEFAULTS[weaponType]!
  const weaponPreset = weaponIdOf ? data.weapons[weaponIdOf] : undefined
  const previewPreset = preview.target === 'weapon' ? (weaponPreset ?? typePreset) : typePreset

  useEffect(() => {
    let active = true
    void api
      .critAnimations()
      .then((answer) => {
        if (!active) return
        setData({ types: answer.types ?? {}, weapons: answer.weapons ?? {} })
        setImages(answer.images)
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

  const setPreset = (target: 'type' | 'weapon', preset: CritPreset) => {
    setData((old) => {
      if (target === 'type') return { ...old, types: { ...old.types, [weaponType]: preset } }
      if (!weaponIdOf) return old
      return { ...old, weapons: { ...old.weapons, [weaponIdOf]: preset } }
    })
    setPreview((v) => (v.target === target ? v : { target: target, id: 0 }))
    setError(null)
  }

  const resetWeaponPreset = () => {
    if (!weaponIdOf) return
    setData((old) => {
      const weapons = { ...old.weapons }
      delete weapons[weaponIdOf]
      return { ...old, weapons: weapons }
    })
  }

  const uploadImage = async (file?: File) => {
    if (!file) return
    setError(null)
    setMessage('')
    setLoading(true)
    const id = fileId()
    try {
      await api.uploadCritAnimationImage(id, file)
      const answer = await api.critAnimations()
      setImages(answer.images)
      const active = uploadTarget === 'type' ? typePreset : (weaponPreset ?? typePreset)
      setPreset(uploadTarget, { ...active, imageId: id })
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
      await api.saveCritAnimations(data)
      setMessage('Krit-Presets gespeichert und an alle Spieler verteilt.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Krit-Presets konnten nicht gespeichert werden.')
    } finally {
      setSaving(false)
    }
  }

  const presetChoice = (preset: CritPreset, target: 'type' | 'weapon') => (
    <label className="krit-preset-feld">
      Krit-Move
      <select value={preset.style} onChange={(ev) => setPreset(target, { ...preset, style: ev.target.value as CritStyle })}>
        {CRIT_STYLES.map((style) => (
          <option key={style} value={style}>
            {STYLE_NAME[style]}
          </option>
        ))}
      </select>
    </label>
  )

  const imageAction = (preset: CritPreset, target: 'type' | 'weapon') => (
    <div className="krit-bild-aktion">
      {preset.imageId ? (
        <span className="hinweis klein">{images.find((image) => image.id === preset.imageId) ? 'Eigenes Waffenbild aktiv' : 'Waffenbild wird geladen …'}</span>
      ) : (
        <span className="hinweis klein">Ohne Waffenbild (nur die Bewegung)</span>
      )}
      <button
        type="button"
        className="leise"
        disabled={loading}
        onClick={() => {
          setUploadTarget(target)
          ;(target === 'type' ? typeFile : weaponFile).current?.click()
        }}
      >
        {preset.imageId ? 'Waffenbild ersetzen' : 'Waffenbild hochladen'}
      </button>
      {preset.imageId && (
        <button
          type="button"
          className="leise"
          onClick={() => {
            const { imageId: _imageId, imagePlacement: _placement, ...withoutImage } = preset
            setPreset(target, withoutImage)
          }}
        >
          Eingebaute Waffe verwenden
        </button>
      )}
      {preset.imageId && placementSliders(preset, target)}
    </div>
  )

  // Position of the weapon image in the hand: rotate and shift so that the handle sits on the pivot and the blade points up
  const placementSliders = (preset: CritPreset, target: 'type' | 'weapon') => {
    const placement = { ...CRIT_IMAGE_PLACEMENT_DEFAULT, ...preset.imagePlacement }
    return (
      <fieldset className="krit-lage" onFocus={() => setPreview((v) => (v.target === target ? v : { target: target, id: 0 }))}>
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
              step={k === 'rotation' ? 5 : 1}
              value={k === 'y' ? -placement.y : placement[k]}
              onChange={(ev) =>
                setPreset(target, { ...preset, imagePlacement: { ...placement, [k]: k === 'y' ? -Number(ev.target.value) : Number(ev.target.value) } })
              }
            />
            <span className="hinweis klein">
              {k === 'y' ? -placement.y : placement[k]}
              {PLACEMENT_NAME[k][1]}
            </span>
          </label>
        ))}
        <button type="button" className="leise" onClick={() => setPreset(target, { ...preset, imagePlacement: { ...CRIT_IMAGE_PLACEMENT_DEFAULT } })}>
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
        <p className="meldung-einstellung error" role="alert">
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
                setPreview({ target: 'type', id: 0 })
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
              {presetChoice(typePreset, 'type')}
              {imageAction(typePreset, 'type')}
            </div>
            <button type="button" className="leise" onClick={() => setPreview({ target: 'type', id: Date.now() })}>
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
                      setPreview({ target: 'weapon', id: 0 })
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
                  {weaponPreset ? 'Diese Waffe hat einen eigenen Krit-Move.' : `Verwendet den Standard: ${STYLE_NAME[typePreset.style]}.`}
                </p>
                <div className="krit-preset-zeile">
                  {presetChoice(weaponPreset ?? typePreset, 'weapon')}
                  {imageAction(weaponPreset ?? typePreset, 'weapon')}
                </div>
                <div className="zeile">
                  <button type="button" className="leise" onClick={() => setPreview({ target: 'weapon', id: Date.now() })}>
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
              {preview.target === 'weapon' && weaponIdOf ? (content.weapons.get(weaponIdOf)?.name ?? weaponIdOf) : `Standard ${WEAPON_TYPE_NAME[weaponType]}`} ·{' '}
              {STYLE_NAME[previewPreset.style]}
            </span>
            <CritPreview preset={previewPreset} kind={weaponType} images={images} start={preview.id} roll={throwPreview} />
            {isThrown(previewPreset.style, 2) && (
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
