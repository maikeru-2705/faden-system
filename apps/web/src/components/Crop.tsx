/**
 * Image crops (E-107, E-137): cut a circle or a square out of an image, e.g. the face in the combat
 * dialogue, or the face the crit bar zooms to. Only the crop is stored in the game state.
 */
import { useCommand, useImages } from '../lib/gameContext.tsx'
import { useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { Crop, GameState } from '@faden/game'
import { api, inCampaign } from '../lib/api.ts'
import { Icon } from './Icon.tsx'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'
import { critImageKey, dialogueCropKey } from '@faden/shared'

/** Background style that shows exactly the crop; without a crop: upper part of the image (the face on full-body images). */
export function cropStyle(url: string, a: Crop | null | undefined): CSSProperties {
  if (!a) return { backgroundImage: `url("${url}")`, backgroundSize: '260% auto', backgroundPosition: '50% 4%', backgroundRepeat: 'no-repeat' }
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${100 / a.w}% ${100 / a.h}%`,
    backgroundPosition: `${a.w < 1 ? (a.x / (1 - a.w)) * 100 : 0}% ${a.h < 1 ? (a.y / (1 - a.h)) * 100 : 0}%`,
    backgroundRepeat: 'no-repeat',
  }
}

/** Image for the crit bar (E-107): the own crit image before the portrait, plus the crop of the face in it. */
export function critImage(base: string, images: Record<string, number>, gameState: Pick<GameState, 'crops'>) {
  const crit = `krit_${base}`
  const key = images[crit] ? crit : images[base] ? base : null
  if (!key) return null
  return { key, url: inCampaign(`/images/${key}?v=${images[key]}`), crop: gameState.crops?.[key] ?? null }
}

/**
 * Face in the combat dialogue (E-137): the portrait as on the marker, not the crit close-up.
 * Own crop under `gespraech_<basis>`; without it the upper part of the image. Without a portrait: the close-up.
 */
export function dialogueImage(base: string, images: Record<string, number>, gameState: Pick<GameState, 'crops'>) {
  if (!images[base]) {
    const k = critImage(base, images, gameState)
    return k ? { ...k, cropKey: k.key } : null
  }
  const cropKey = dialogueCropKey(base)
  return {
    key: base,
    url: inCampaign(`/images/${base}?v=${images[base]}`),
    crop: gameState.crops?.[cropKey] ?? null,
    cropKey,
  }
}

/** Dialog: drag the frame, resize it, pick the shape; on the right the preview as in the overlay. */
export function CropPicker({
  url,
  start,
  save,
  close,
  title: trackTitle = 'Krit-Ausschnitt',
  band = false,
}: {
  url: string
  start: Crop | null
  save: (a: Crop | null) => void
  close: () => void
  title?: string
  /** Preview as the crit bar shows it: a wide strip with the face, not the circle or square. */
  band?: boolean
}) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [measure, setMeasure] = useState<{ w: number; h: number } | null>(null)
  const [form, setForm] = useState<Crop['form']>(start?.form ?? 'circle')
  // Frame in display pixels: center and edge length
  const [r, setR] = useState<{ cx: number; cy: number; g: number } | null>(null)
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null)

  const loaded = () => {
    const b = imageRef.current!
    const w = b.clientWidth
    const h = b.clientHeight
    setMeasure({ w, h })
    setR(
      start
        ? { cx: (start.x + start.w / 2) * w, cy: (start.y + start.h / 2) * h, g: start.w * w }
        : { cx: w / 2, cy: Math.min(h * 0.16, h / 2), g: Math.min(w, h) * 0.35 },
    )
  }
  const limited = (x: { cx: number; cy: number; g: number }) => {
    if (!measure) return x
    const g = Math.max(24, Math.min(x.g, measure.w, measure.h))
    return { g, cx: Math.max(g / 2, Math.min(measure.w - g / 2, x.cx)), cy: Math.max(g / 2, Math.min(measure.h - g / 2, x.cy)) }
  }
  const result = (): Crop | null =>
    measure && r ? { x: (r.cx - r.g / 2) / measure.w, y: (r.cy - r.g / 2) / measure.h, w: r.g / measure.w, h: r.g / measure.h, form } : null

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      close()
      return true
    },
    { level: 'dialog' },
  )

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (!r) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, cx: r.cx, cy: r.cy }
  }
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const z = drag.current
    if (!z || !r) return
    setR(limited({ ...r, cx: z.cx + e.clientX - z.x, cy: z.cy + e.clientY - z.y }))
  }

  const a = result()
  return (
    <div className="crop-backdrop" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`${trackTitle} wählen`} onClick={close}>
      <div className="crop-window" onClick={(e) => e.stopPropagation()}>
        <header className="line-row">
          <h2 className="grow">{trackTitle}</h2>
          <button className="quiet symbol" onClick={close} aria-label="Schließen">
            <Icon name="close" />
          </button>
        </header>
        <p className="hint">
          {band
            ? 'Rahmen auf das Gesicht (Augen bis Kinn) ziehen; Größe mit dem Regler oder dem Mausrad. Der Krit-Balken zoomt genau hierauf.'
            : 'Rahmen auf das Gesicht ziehen; Größe mit dem Regler oder dem Mausrad.'}
        </p>
        <div className="crop-content">
          <div className="crop-image" onWheel={(e) => r && setR(limited({ ...r, g: r.g * (e.deltaY > 0 ? 0.92 : 1.08) }))}>
            <div className="crop-surface">
              <img ref={imageRef} src={url} alt="" onLoad={loaded} draggable={false} />
              {r && (
                <div
                  className={`crop-frame ${band ? 'square' : form}`}
                  style={{ left: r.cx - r.g / 2, top: r.cy - r.g / 2, width: r.g, height: r.g }}
                  onPointerDown={down}
                  onPointerMove={move}
                  onPointerUp={() => (drag.current = null)}
                />
              )}
            </div>
          </div>
          <div className="crop-side">
            <span className="muted">Vorschau</span>
            {a && band && <BandPreview url={url} crop={a} />}
            {a && !band && <div className={`crop-preview ${form}`} style={cropStyle(url, a)} />}
            {!band && (
              <div className="button-row" role="radiogroup" aria-label="Form">
                <button role="radio" aria-checked={form === 'circle'} className={form === 'circle' ? 'selected' : ''} onClick={() => setForm('circle')}>
                  Kreis
                </button>
                <button role="radio" aria-checked={form === 'square'} className={form === 'square' ? 'selected' : ''} onClick={() => setForm('square')}>
                  Quadrat
                </button>
              </div>
            )}
            {r && measure && (
              <label>
                Größe
                <input
                  type="range"
                  min={24}
                  max={Math.min(measure.w, measure.h)}
                  value={r.g}
                  onChange={(e) => setR(limited({ ...r, g: Number(e.target.value) }))}
                />
              </label>
            )}
          </div>
        </div>
        <div className="button-row">
          <button className="primary" disabled={!a} onClick={() => a && save(a)}>
            Übernehmen
          </button>
          {start && (
            <button className="quiet" onClick={() => save(null)}>
              Ausschnitt entfernen
            </button>
          )}
          <button className="quiet" onClick={close}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  )
}

/** Small strip like the crit bar: the face as tall as about 1.5 band heights, a third in from the left. */
function BandPreview({ url, crop }: { url: string; crop: Crop }) {
  const style = { '--cx': crop.x + crop.w / 2, '--cy': crop.y + crop.h / 2, '--ch': crop.h } as CSSProperties
  return (
    <div className="crop-band-preview" style={style}>
      <img src={url} alt="" draggable={false} />
    </div>
  )
}

/**
 * Management for a character or enemy template (workshop and sheet): upload/remove the crit image shown
 * whole in the crit bar, choose the face in the combat dialogue. `base` is the portrait key ("figur_ysolde").
 */
export function CritImageManager({ base, state: gameState, message }: { base: string; state: GameState; message: (t: string | null) => void }) {
  const images = useImages()
  const command = useCommand()
  const [open, setOpen] = useState(false)
  const [faceOpen, setFaceOpen] = useState(false)
  const k = critImage(base, images, gameState)
  const near = critImageKey(base)
  // Face in the combat dialogue (E-137): only adjustable with a portrait
  const g = images[base] ? dialogueImage(base, images, gameState) : null
  return (
    <div className="crit-management">
      {k ? (
        <button
          className="crit-crop-button square"
          style={cropStyle(k.url, k.crop)}
          onClick={() => setOpen(true)}
          title="Gesicht im Krit-Balken wählen"
          aria-label="Gesicht im Krit-Balken wählen"
        />
      ) : null}
      <div className="crit-buttons">
        <span className="muted">
          Krit-Balken{k ? (images[near] ? ' · eigenes Krit-Bild' : ' · aus dem Porträt') : ''}
          {k ? (k.crop ? ' · Gesicht gewählt' : ' · Gesicht automatisch (oben im Bild)') : ''}
        </span>
        <div className="line-row">
          {k && (
            <button className="quiet" onClick={() => setOpen(true)}>
              Ausschnitt …
            </button>
          )}
          <label className="button-file" title="Eigenes Bild nur für den Krit-Balken (sonst das Porträt)">
            {images[near] ? 'Krit-Bild ersetzen' : 'Krit-Bild hochladen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={async (ev) => {
                const file = ev.target.files?.[0]
                ev.target.value = ''
                if (!file) return
                try {
                  await api.uploadImage(near, file)
                  message(null)
                } catch (err) {
                  message((err as Error).message)
                }
              }}
            />
          </label>
          {images[near] && (
            <button className="quiet" onClick={() => api.deleteImage(near).catch((err: Error) => message(err.message))}>
              Krit-Bild entfernen
            </button>
          )}
        </div>
      </div>
      {g && (
        <div className="crit-face">
          <button
            className={`crit-crop-button ${g.crop?.form ?? 'square'}`}
            style={cropStyle(g.url, g.crop)}
            onClick={() => setFaceOpen(true)}
            title="Gesicht im Kampfgespräch wählen"
            aria-label="Gesicht im Kampfgespräch wählen"
          />
          <div className="crit-buttons">
            <span className="muted">Gesicht im Kampfgespräch (aus dem Porträt){g.crop ? ' · Ausschnitt gesetzt' : ' · automatisch (oben im Bild)'}</span>
            <div className="line-row">
              <button className="quiet" onClick={() => setFaceOpen(true)}>
                Ausschnitt …
              </button>
            </div>
          </div>
        </div>
      )}
      {open && k && (
        <CropPicker
          url={k.url}
          title="Gesicht im Krit-Balken"
          band
          start={k.crop}
          close={() => setOpen(false)}
          save={async (a) => {
            message(await command({ type: 'image_crop', key: k.key, crop: a }))
            setOpen(false)
          }}
        />
      )}
      {faceOpen && g && (
        <CropPicker
          url={g.url}
          title="Gesicht im Kampfgespräch"
          start={g.crop}
          close={() => setFaceOpen(false)}
          save={async (a) => {
            message(await command({ type: 'image_crop', key: g.cropKey, crop: a }))
            setFaceOpen(false)
          }}
        />
      )}
    </div>
  )
}
