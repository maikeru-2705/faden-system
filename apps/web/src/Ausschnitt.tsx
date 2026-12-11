/**
 * Krit-Ausschnitt (E-107): Aus dem Porträt (oder einer eigenen Nahaufnahme) einen Kreis oder ein Quadrat
 * ausschneiden, auf den die Krit-Einblendung zoomt. Gespeichert wird nur der Ausschnitt im Spielstand.
 */
import { useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { Crop, Command, GameState } from '@faden/game'
import { api } from './api.ts'
import { Symbol } from './Symbol.tsx'
import { useKeyLayer } from './hooks/useKeyLayer.ts'
import { useDialogFocus } from './hooks/useDialogFocus.ts'

/** Hintergrund-Stil, der genau den Ausschnitt zeigt; ohne Ausschnitt: oberer Bildteil (Gesicht bei Ganzkörperbildern). */
export function cropStyle(url: string, a: Crop | null | undefined): CSSProperties {
  if (!a) return { backgroundImage: `url("${url}")`, backgroundSize: '260% auto', backgroundPosition: '50% 4%', backgroundRepeat: 'no-repeat' }
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${100 / a.w}% ${100 / a.h}%`,
    backgroundPosition: `${a.w < 1 ? (a.x / (1 - a.w)) * 100 : 0}% ${a.h < 1 ? (a.y / (1 - a.h)) * 100 : 0}%`,
    backgroundRepeat: 'no-repeat',
  }
}

/** Welches Bild nutzt die Krit-Einblendung? Nahaufnahme vor Porträt; dazu der Ausschnitt dieses Bildes. */
export function critImage(base: string, images: Record<string, number>, gameState: Pick<GameState, 'ausschnitte'>) {
  const crit = `krit_${base}`
  const key = images[crit] ? crit : images[base] ? base : null
  if (!key) return null
  return { schluessel: key, url: `/api/bilder/${key}?v=${images[key]}`, ausschnitt: gameState.ausschnitte?.[key] ?? null }
}

/**
 * Gesicht im Kampfgespräch (E-137): das Porträt wie auf der Marke, nicht die Krit-Nahaufnahme.
 * Eigener Ausschnitt unter `gespraech_<basis>`; ohne ihn der obere Bildteil. Ohne Porträt: die Nahaufnahme.
 */
export function dialogueImage(base: string, images: Record<string, number>, gameState: Pick<GameState, 'ausschnitte'>) {
  if (!images[base]) {
    const k = critImage(base, images, gameState)
    return k ? { ...k, ausschnittSchluessel: k.schluessel } : null
  }
  const cropKey = `gespraech_${base}`
  return {
    schluessel: base,
    url: `/api/bilder/${base}?v=${images[base]}`,
    ausschnitt: gameState.ausschnitte?.[cropKey] ?? null,
    ausschnittSchluessel: cropKey,
  }
}

/** Dialog: Rahmen ziehen, Größe ändern, Form wählen; rechts die Vorschau wie in der Einblendung. */
export function CropPicker({
  url,
  start,
  speichern: save,
  schliessen: close,
  titel: trackTitle = 'Krit-Ausschnitt',
}: {
  url: string
  start: Crop | null
  speichern: (a: Crop | null) => void
  schliessen: () => void
  titel?: string
}) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [measure, setMeasure] = useState<{ w: number; h: number } | null>(null)
  const [form, setForm] = useState<Crop['form']>(start?.form ?? 'kreis')
  // Rahmen in Anzeige-Pixeln: Mittelpunkt und Kantenlänge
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
    <div className="ausschnitt-hintergrund" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`${trackTitle} wählen`} onClick={close}>
      <div className="ausschnitt-fenster" onClick={(e) => e.stopPropagation()}>
        <header className="zeile">
          <h2 className="wachsen">{trackTitle}</h2>
          <button className="leise symbol" onClick={close} aria-label="Schließen">
            <Symbol name="schliessen" />
          </button>
        </header>
        <p className="hinweis">Rahmen auf das Gesicht ziehen; Größe mit dem Regler oder dem Mausrad. Die Einblendung zoomt genau hierauf.</p>
        <div className="ausschnitt-inhalt">
          <div className="ausschnitt-bild" onWheel={(e) => r && setR(limited({ ...r, g: r.g * (e.deltaY > 0 ? 0.92 : 1.08) }))}>
            <div className="ausschnitt-flaeche">
              <img ref={imageRef} src={url} alt="" onLoad={loaded} draggable={false} />
              {r && (
                <div
                  className={`ausschnitt-rahmen ${form}`}
                  style={{ left: r.cx - r.g / 2, top: r.cy - r.g / 2, width: r.g, height: r.g }}
                  onPointerDown={down}
                  onPointerMove={move}
                  onPointerUp={() => (drag.current = null)}
                />
              )}
            </div>
          </div>
          <div className="ausschnitt-seite">
            <span className="hinweis">Vorschau</span>
            {a && <div className={`ausschnitt-vorschau ${form}`} style={cropStyle(url, a)} />}
            <div className="knopf-reihe" role="radiogroup" aria-label="Form">
              <button role="radio" aria-checked={form === 'kreis'} className={form === 'kreis' ? 'gewaehlt' : ''} onClick={() => setForm('kreis')}>
                Kreis
              </button>
              <button role="radio" aria-checked={form === 'quadrat'} className={form === 'quadrat' ? 'gewaehlt' : ''} onClick={() => setForm('quadrat')}>
                Quadrat
              </button>
            </div>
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
        <div className="knopf-reihe">
          <button className="primaer" disabled={!a} onClick={() => a && save(a)}>
            Übernehmen
          </button>
          {start && (
            <button className="leise" onClick={() => save(null)}>
              Ausschnitt entfernen
            </button>
          )}
          <button className="leise" onClick={close}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Verwaltung für eine Figur bzw. Gegnervorlage (Werkstatt und Bogen): Nahaufnahme hochladen/entfernen,
 * Ausschnitt wählen. `basis` ist der Porträt-Schlüssel („figur_ysolde“, „gegner_soldat“).
 */
export function CritImageManager({
  basis: base,
  bilder: images,
  stand: gameState,
  befehl: command,
  meldung: message,
}: {
  basis: string
  bilder: Record<string, number>
  stand: GameState
  befehl: (b: Command) => Promise<string | null>
  meldung: (t: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [faceOpen, setFaceOpen] = useState(false)
  const k = critImage(base, images, gameState)
  const near = `krit_${base}`
  // Gesicht im Kampfgespräch (E-137): nur mit Porträt einstellbar
  const g = images[base] ? dialogueImage(base, images, gameState) : null
  return (
    <div className="krit-verwaltung">
      {k ? (
        <button
          className={`krit-ausschnitt-knopf ${k.ausschnitt?.form ?? 'kreis'}`}
          style={cropStyle(k.url, k.ausschnitt)}
          onClick={() => setOpen(true)}
          title="Krit-Ausschnitt wählen"
          aria-label="Krit-Ausschnitt wählen"
        />
      ) : null}
      <div className="krit-knoepfe">
        <span className="hinweis">Krit-Nahaufnahme{k ? (k.ausschnitt ? ' · Ausschnitt gesetzt' : ' · automatisch (oben im Bild)') : ''}</span>
        <div className="zeile">
          {k && (
            <button className="leise" onClick={() => setOpen(true)}>
              Ausschnitt …
            </button>
          )}
          <label className="knopf-datei" title="Eigenes Bild nur für die Einblendung (sonst das Porträt)">
            {images[near] ? 'Nahaufnahme ersetzen' : 'Nahaufnahme hochladen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={async (ev) => {
                const file = ev.target.files?.[0]
                ev.target.value = ''
                if (!file) return
                try {
                  await api.bildHochladen(near, file)
                  message(null)
                } catch (err) {
                  message((err as Error).message)
                }
              }}
            />
          </label>
          {images[near] && (
            <button className="leise" onClick={() => api.bildLoeschen(near).catch((err: Error) => message(err.message))}>
              Nahaufnahme entfernen
            </button>
          )}
        </div>
      </div>
      {g && (
        <div className="krit-gesicht">
          <button
            className={`krit-ausschnitt-knopf ${g.ausschnitt?.form ?? 'quadrat'}`}
            style={cropStyle(g.url, g.ausschnitt)}
            onClick={() => setFaceOpen(true)}
            title="Gesicht im Kampfgespräch wählen"
            aria-label="Gesicht im Kampfgespräch wählen"
          />
          <div className="krit-knoepfe">
            <span className="hinweis">
              Gesicht im Kampfgespräch (aus dem Porträt){g.ausschnitt ? ' · Ausschnitt gesetzt' : ' · automatisch (oben im Bild)'}
            </span>
            <div className="zeile">
              <button className="leise" onClick={() => setFaceOpen(true)}>
                Ausschnitt …
              </button>
            </div>
          </div>
        </div>
      )}
      {faceOpen && g && (
        <CropPicker
          url={g.url}
          titel="Gesicht im Kampfgespräch"
          start={g.ausschnitt}
          schliessen={() => setFaceOpen(false)}
          speichern={async (a) => {
            message(await command({ typ: 'bild_ausschnitt', schluessel: g.ausschnittSchluessel, ausschnitt: a }))
            setFaceOpen(false)
          }}
        />
      )}
      {open && k && (
        <CropPicker
          url={k.url}
          start={k.ausschnitt}
          schliessen={() => setOpen(false)}
          speichern={async (a) => {
            message(await command({ typ: 'bild_ausschnitt', schluessel: k.schluessel, ausschnitt: a }))
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}
