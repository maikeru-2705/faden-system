/**
 * Krit-Ausschnitt (E-107): Aus dem Porträt (oder einer eigenen Nahaufnahme) einen Kreis oder ein Quadrat
 * ausschneiden, auf den die Krit-Einblendung zoomt. Gespeichert wird nur der Ausschnitt im Spielstand.
 */
import { useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { Ausschnitt, Befehl, Spielstand } from '@faden/game'
import { api } from './api.ts'
import { Symbol } from './Symbol.tsx'
import { useKeyLayer } from './hooks/useKeyLayer.ts'
import { useDialogFocus } from './hooks/useDialogFocus.ts'

/** Hintergrund-Stil, der genau den Ausschnitt zeigt; ohne Ausschnitt: oberer Bildteil (Gesicht bei Ganzkörperbildern). */
export function ausschnittStil(url: string, a: Ausschnitt | null | undefined): CSSProperties {
  if (!a) return { backgroundImage: `url("${url}")`, backgroundSize: '260% auto', backgroundPosition: '50% 4%', backgroundRepeat: 'no-repeat' }
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${100 / a.w}% ${100 / a.h}%`,
    backgroundPosition: `${a.w < 1 ? (a.x / (1 - a.w)) * 100 : 0}% ${a.h < 1 ? (a.y / (1 - a.h)) * 100 : 0}%`,
    backgroundRepeat: 'no-repeat',
  }
}

/** Welches Bild nutzt die Krit-Einblendung? Nahaufnahme vor Porträt; dazu der Ausschnitt dieses Bildes. */
export function kritBild(basis: string, bilder: Record<string, number>, stand: Pick<Spielstand, 'ausschnitte'>) {
  const krit = `krit_${basis}`
  const schluessel = bilder[krit] ? krit : bilder[basis] ? basis : null
  if (!schluessel) return null
  return { schluessel, url: `/api/bilder/${schluessel}?v=${bilder[schluessel]}`, ausschnitt: stand.ausschnitte?.[schluessel] ?? null }
}

/**
 * Gesicht im Kampfgespräch (E-137): das Porträt wie auf der Marke, nicht die Krit-Nahaufnahme.
 * Eigener Ausschnitt unter `gespraech_<basis>`; ohne ihn der obere Bildteil. Ohne Porträt: die Nahaufnahme.
 */
export function gespraechBild(basis: string, bilder: Record<string, number>, stand: Pick<Spielstand, 'ausschnitte'>) {
  if (!bilder[basis]) {
    const k = kritBild(basis, bilder, stand)
    return k ? { ...k, ausschnittSchluessel: k.schluessel } : null
  }
  const ausschnittSchluessel = `gespraech_${basis}`
  return {
    schluessel: basis,
    url: `/api/bilder/${basis}?v=${bilder[basis]}`,
    ausschnitt: stand.ausschnitte?.[ausschnittSchluessel] ?? null,
    ausschnittSchluessel,
  }
}

/** Dialog: Rahmen ziehen, Größe ändern, Form wählen; rechts die Vorschau wie in der Einblendung. */
export function AusschnittWaehler({
  url,
  start,
  speichern,
  schliessen,
  titel = 'Krit-Ausschnitt',
}: {
  url: string
  start: Ausschnitt | null
  speichern: (a: Ausschnitt | null) => void
  schliessen: () => void
  titel?: string
}) {
  const bildRef = useRef<HTMLImageElement>(null)
  const [mass, setMass] = useState<{ w: number; h: number } | null>(null)
  const [form, setForm] = useState<Ausschnitt['form']>(start?.form ?? 'kreis')
  // Rahmen in Anzeige-Pixeln: Mittelpunkt und Kantenlänge
  const [r, setR] = useState<{ cx: number; cy: number; g: number } | null>(null)
  const ziehen = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null)

  const geladen = () => {
    const b = bildRef.current!
    const w = b.clientWidth
    const h = b.clientHeight
    setMass({ w, h })
    setR(
      start
        ? { cx: (start.x + start.w / 2) * w, cy: (start.y + start.h / 2) * h, g: start.w * w }
        : { cx: w / 2, cy: Math.min(h * 0.16, h / 2), g: Math.min(w, h) * 0.35 },
    )
  }
  const begrenzt = (x: { cx: number; cy: number; g: number }) => {
    if (!mass) return x
    const g = Math.max(24, Math.min(x.g, mass.w, mass.h))
    return { g, cx: Math.max(g / 2, Math.min(mass.w - g / 2, x.cx)), cy: Math.max(g / 2, Math.min(mass.h - g / 2, x.cy)) }
  }
  const ergebnis = (): Ausschnitt | null =>
    mass && r ? { x: (r.cx - r.g / 2) / mass.w, y: (r.cy - r.g / 2) / mass.h, w: r.g / mass.w, h: r.g / mass.h, form } : null

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      schliessen()
      return true
    },
    { level: 'dialog' },
  )

  const runter = (e: RPointerEvent<HTMLDivElement>) => {
    if (!r) return
    e.currentTarget.setPointerCapture(e.pointerId)
    ziehen.current = { x: e.clientX, y: e.clientY, cx: r.cx, cy: r.cy }
  }
  const bewegen = (e: RPointerEvent<HTMLDivElement>) => {
    const z = ziehen.current
    if (!z || !r) return
    setR(begrenzt({ ...r, cx: z.cx + e.clientX - z.x, cy: z.cy + e.clientY - z.y }))
  }

  const a = ergebnis()
  return (
    <div className="ausschnitt-hintergrund" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`${titel} wählen`} onClick={schliessen}>
      <div className="ausschnitt-fenster" onClick={(e) => e.stopPropagation()}>
        <header className="zeile">
          <h2 className="wachsen">{titel}</h2>
          <button className="leise symbol" onClick={schliessen} aria-label="Schließen">
            <Symbol name="schliessen" />
          </button>
        </header>
        <p className="hinweis">Rahmen auf das Gesicht ziehen; Größe mit dem Regler oder dem Mausrad. Die Einblendung zoomt genau hierauf.</p>
        <div className="ausschnitt-inhalt">
          <div className="ausschnitt-bild" onWheel={(e) => r && setR(begrenzt({ ...r, g: r.g * (e.deltaY > 0 ? 0.92 : 1.08) }))}>
            <div className="ausschnitt-flaeche">
              <img ref={bildRef} src={url} alt="" onLoad={geladen} draggable={false} />
              {r && (
                <div
                  className={`ausschnitt-rahmen ${form}`}
                  style={{ left: r.cx - r.g / 2, top: r.cy - r.g / 2, width: r.g, height: r.g }}
                  onPointerDown={runter}
                  onPointerMove={bewegen}
                  onPointerUp={() => (ziehen.current = null)}
                />
              )}
            </div>
          </div>
          <div className="ausschnitt-seite">
            <span className="hinweis">Vorschau</span>
            {a && <div className={`ausschnitt-vorschau ${form}`} style={ausschnittStil(url, a)} />}
            <div className="knopf-reihe" role="radiogroup" aria-label="Form">
              <button role="radio" aria-checked={form === 'kreis'} className={form === 'kreis' ? 'gewaehlt' : ''} onClick={() => setForm('kreis')}>
                Kreis
              </button>
              <button role="radio" aria-checked={form === 'quadrat'} className={form === 'quadrat' ? 'gewaehlt' : ''} onClick={() => setForm('quadrat')}>
                Quadrat
              </button>
            </div>
            {r && mass && (
              <label>
                Größe
                <input type="range" min={24} max={Math.min(mass.w, mass.h)} value={r.g} onChange={(e) => setR(begrenzt({ ...r, g: Number(e.target.value) }))} />
              </label>
            )}
          </div>
        </div>
        <div className="knopf-reihe">
          <button className="primaer" disabled={!a} onClick={() => a && speichern(a)}>
            Übernehmen
          </button>
          {start && (
            <button className="leise" onClick={() => speichern(null)}>
              Ausschnitt entfernen
            </button>
          )}
          <button className="leise" onClick={schliessen}>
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
export function KritBildVerwaltung({
  basis,
  bilder,
  stand,
  befehl,
  meldung,
}: {
  basis: string
  bilder: Record<string, number>
  stand: Spielstand
  befehl: (b: Befehl) => Promise<string | null>
  meldung: (t: string | null) => void
}) {
  const [offen, setOffen] = useState(false)
  const [gesichtOffen, setGesichtOffen] = useState(false)
  const k = kritBild(basis, bilder, stand)
  const nah = `krit_${basis}`
  // Gesicht im Kampfgespräch (E-137): nur mit Porträt einstellbar
  const g = bilder[basis] ? gespraechBild(basis, bilder, stand) : null
  return (
    <div className="krit-verwaltung">
      {k ? (
        <button
          className={`krit-ausschnitt-knopf ${k.ausschnitt?.form ?? 'kreis'}`}
          style={ausschnittStil(k.url, k.ausschnitt)}
          onClick={() => setOffen(true)}
          title="Krit-Ausschnitt wählen"
          aria-label="Krit-Ausschnitt wählen"
        />
      ) : null}
      <div className="krit-knoepfe">
        <span className="hinweis">Krit-Nahaufnahme{k ? (k.ausschnitt ? ' · Ausschnitt gesetzt' : ' · automatisch (oben im Bild)') : ''}</span>
        <div className="zeile">
          {k && (
            <button className="leise" onClick={() => setOffen(true)}>
              Ausschnitt …
            </button>
          )}
          <label className="knopf-datei" title="Eigenes Bild nur für die Einblendung (sonst das Porträt)">
            {bilder[nah] ? 'Nahaufnahme ersetzen' : 'Nahaufnahme hochladen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={async (ev) => {
                const datei = ev.target.files?.[0]
                ev.target.value = ''
                if (!datei) return
                try {
                  await api.bildHochladen(nah, datei)
                  meldung(null)
                } catch (err) {
                  meldung((err as Error).message)
                }
              }}
            />
          </label>
          {bilder[nah] && (
            <button className="leise" onClick={() => api.bildLoeschen(nah).catch((err: Error) => meldung(err.message))}>
              Nahaufnahme entfernen
            </button>
          )}
        </div>
      </div>
      {g && (
        <div className="krit-gesicht">
          <button
            className={`krit-ausschnitt-knopf ${g.ausschnitt?.form ?? 'quadrat'}`}
            style={ausschnittStil(g.url, g.ausschnitt)}
            onClick={() => setGesichtOffen(true)}
            title="Gesicht im Kampfgespräch wählen"
            aria-label="Gesicht im Kampfgespräch wählen"
          />
          <div className="krit-knoepfe">
            <span className="hinweis">
              Gesicht im Kampfgespräch (aus dem Porträt){g.ausschnitt ? ' · Ausschnitt gesetzt' : ' · automatisch (oben im Bild)'}
            </span>
            <div className="zeile">
              <button className="leise" onClick={() => setGesichtOffen(true)}>
                Ausschnitt …
              </button>
            </div>
          </div>
        </div>
      )}
      {gesichtOffen && g && (
        <AusschnittWaehler
          url={g.url}
          titel="Gesicht im Kampfgespräch"
          start={g.ausschnitt}
          schliessen={() => setGesichtOffen(false)}
          speichern={async (a) => {
            meldung(await befehl({ typ: 'bild_ausschnitt', schluessel: g.ausschnittSchluessel, ausschnitt: a }))
            setGesichtOffen(false)
          }}
        />
      )}
      {offen && k && (
        <AusschnittWaehler
          url={k.url}
          start={k.ausschnitt}
          schliessen={() => setOffen(false)}
          speichern={async (a) => {
            meldung(await befehl({ typ: 'bild_ausschnitt', schluessel: k.schluessel, ausschnitt: a }))
            setOffen(false)
          }}
        />
      )}
    </div>
  )
}
