/** Small forms of the map editor: new map, resize, properties, tracing template, delete. */
import { VaultImageButton } from '../../vault/VaultPicker.tsx'
import type { GameMap } from '@faden/content'
import { useState } from 'react'
import { api } from '../../../lib/api.ts'
import { content } from '../../../lib/content.ts'
import { idFromName, emptyMap, widthOf, heightOf, type Edges } from './mapTools.ts'
import { Help } from '../../../components/Help.tsx'

const TEMPLATE_TYPES = 'image/svg+xml,image/png,image/jpeg,image/webp'

export function NewMap({ ids, onCreate }: { ids: string[]; onCreate: (k: GameMap) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [width, setWidth] = useState(20)
  const [height, setHeight] = useState(15)
  const [reason, setReason] = useState('ebene')
  if (!open) return <button onClick={() => setOpen(true)}>Neue Karte …</button>
  const id = idFromName(name || 'neue karte', ids)
  return (
    <form
      className="actions"
      onSubmit={(e) => {
        e.preventDefault()
        onCreate(emptyMap(id, name.trim() || 'Neue Karte', Math.max(1, Math.min(80, width)), Math.max(1, Math.min(80, height)), reason, content.terrain))
        setOpen(false)
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <p className="hint">
        ID: <code>{id}</code> (Dateiname, später nicht änderbar)
      </p>
      <div className="raster-2">
        <label>
          Breite (Felder)
          <input type="number" min={1} max={80} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        <label>
          Höhe (Felder)
          <input type="number" min={1} max={80} value={height} onChange={(e) => setHeight(Number(e.target.value))} />
        </label>
      </div>
      <label>
        Grundgelände
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {[...content.terrain.values()].map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div className="button-row">
        <button className="primary" type="submit">
          Anlegen
        </button>
        <button type="button" className="quiet" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}
export function Resize({ onApply }: { onApply: (r: Edges, fill: string) => void }) {
  const [r, setR] = useState<Edges>({ top: 0, bottom: 0, left: 0, right: 0 })
  const [fill, setFill] = useState('abgrund')
  const tile = (k: keyof Edges, label: string) => (
    <label>
      {label}
      <input type="number" min={-40} max={40} value={r[k]} onChange={(e) => setR({ ...r, [k]: Number(e.target.value) || 0 })} />
    </label>
  )
  return (
    <details className="panel fold">
      <summary>Größe ändern</summary>
      <div className="actions">
        <Help align="start">
          Positiv = Reihen/Spalten anfügen, negativ = abschneiden. Zonen, Objekte und die Gegner der Begegnungen auf dieser Karte wandern mit.
        </Help>
        <div className="raster-2">
          {tile('top', 'Oben')}
          {tile('bottom', 'Unten')}
          {tile('left', 'Links')}
          {tile('right', 'Rechts')}
        </div>
        <label>
          Neue Felder
          <select value={fill} onChange={(e) => setFill(e.target.value)}>
            {[...content.terrain.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!r.top && !r.bottom && !r.left && !r.right}
          onClick={() => {
            onApply(r, fill)
            setR({ top: 0, bottom: 0, left: 0, right: 0 })
          }}
        >
          Anwenden
        </button>
      </div>
    </details>
  )
}
export function TemplateSliders({
  a,
  set,
  fit,
}: {
  a: NonNullable<GameMap['templateAlignment']>
  set: (a: NonNullable<GameMap['templateAlignment']>) => void
  fit: () => void
}) {
  const num = (k: 'x' | 'y' | 'width', label: string, step: number) => (
    <label>
      {label}
      <input
        type="number"
        step={step}
        value={Math.round(a[k] * 100) / 100}
        onChange={(e) => set({ ...a, [k]: k === 'width' ? Math.max(0.5, Number(e.target.value)) : Number(e.target.value) })}
      />
    </label>
  )
  return (
    <div className="actions">
      <div className="raster-2">
        {num('x', 'Versatz x (Felder)', 0.25)}
        {num('y', 'Versatz y (Felder)', 0.25)}
        {num('width', 'Breite (Felder)', 0.25)}
        <label>
          Deckkraft
          <input type="range" min={0} max={1} step={0.05} value={a.opacity} onChange={(e) => set({ ...a, opacity: Number(e.target.value) })} />
        </label>
      </div>
      <button onClick={fit}>Auf Kartenbreite einpassen</button>
    </div>
  )
}
export function MapDelete({ id, onDeleted, setMessage }: { id: string; onDeleted: () => void; setMessage: (m: { text: string }) => void }) {
  const [secure, setSecure] = useState(false)
  if (!secure)
    return (
      <button className="quiet" onClick={() => setSecure(true)}>
        Karte löschen …
      </button>
    )
  return (
    <div className="button-row">
      <span className="warn">Karte „{id}“ löschen? (Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren.)</span>
      <button
        onClick={async () => {
          try {
            await api.deleteMap(id)
            onDeleted()
          } catch (err) {
            setMessage({ text: (err as Error).message })
          }
          setSecure(false)
        }}
      >
        Ja, löschen
      </button>
      <button className="quiet" onClick={() => setSecure(false)}>
        Abbrechen
      </button>
    </div>
  )
}

/** Name, kind and size of the map. */
export function MapProperties({ map, change }: { map: GameMap; change: (f: (k: GameMap) => GameMap, step?: boolean) => void }) {
  return (
    <>
      <label>
        Name
        <input value={map.name} onChange={(e) => change((k) => ({ ...k, name: e.target.value }), false)} />
      </label>
      <label title="Kampfkarte: nur für Begegnungen. Erkundungskarte: die Gruppe zieht frei, die SL deckt Bereiche auf und beginnt Kämpfe auf der Karte (E-132).">
        Art
        <select value={map.kind ?? 'combat'} onChange={(e) => change((k) => ({ ...k, kind: e.target.value as 'combat' | 'exploration' }), false)}>
          <option value="combat">Kampfkarte</option>
          <option value="exploration">Erkundungskarte</option>
        </select>
      </label>
      {map.kind === 'exploration' && (
        <Help align="start">
          Erkundung: eine Startzone und Zonen der Art „Bereich“ für alles, was die Spieler erst sehen, wenn du es aufdeckst. Begegnungen auf dieser Karte
          startest du im Spiel mit „Kampf hier beginnen“.
        </Help>
      )}
      <p className="hint">
        ID <code>{map.id}</code> · {widthOf(map)} × {heightOf(map)} Felder ({widthOf(map) * 3} × {heightOf(map) * 3} m)
      </p>
    </>
  )
}

/** Tracing template: an image that stays in the browser; only its alignment is saved with the map. */
export function TracingTemplate({
  map,
  change,
  url,
  onLoaded,
}: {
  map: GameMap
  change: (f: (k: GameMap) => GameMap, step?: boolean) => void
  url: string | null
  onLoaded: (url: string, aspectRatio: number) => void
}) {
  /** Shows a template image; `name` is remembered as a hint which image belongs to the map. */
  const load = (file: File, name: string) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      onLoaded(objectUrl, image.naturalHeight / image.naturalWidth || 1)
      if (!map.templateAlignment) change((k) => ({ ...k, templateAlignment: { x: 0, y: 0, width: widthOf(k), opacity: 0.5 } }))
      if (!map.template) change((k) => ({ ...k, template: name }), false)
    }
    image.src = objectUrl
  }

  return (
    <details className="panel fold" open={!!url || undefined}>
      <summary>
        Vorlagebild (zum Abpausen){' '}
        <Help>
          Ein Bild zum Abpausen, z. B. das SVG aus dem Vault{map.template ? ` (${map.template})` : ''}. Es bleibt in deinem Browser; gespeichert wird nur die
          Ausrichtung.
        </Help>
      </summary>
      <div className="line-row">
        <input
          type="file"
          accept={TEMPLATE_TYPES}
          aria-label="Vorlagebild wählen"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) load(file, `Art/Karten/Kampfkarten/${file.name}`)
          }}
        />
        <VaultImageButton accept={TEMPLATE_TYPES} onFile={(file, path) => load(file, path)} />
      </div>
      {map.templateAlignment && (
        <TemplateSliders
          a={map.templateAlignment}
          set={(a) => change((k) => ({ ...k, templateAlignment: a }), false)}
          fit={() => change((k) => ({ ...k, templateAlignment: { ...k.templateAlignment!, x: 0, y: 0, width: widthOf(k) } }))}
        />
      )}
    </details>
  )
}
