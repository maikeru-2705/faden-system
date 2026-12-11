/** Small forms of the map editor: new map, resize, template sliders, delete. */
import type { GameMap } from '@faden/content'
import { useState } from 'react'
import { api } from '../../../lib/api.ts'
import { content } from '../../../lib/content.ts'
import { idFromName, emptyMap, type Edges } from './mapTools.ts'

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
        onCreate(emptyMap(id, name.trim() || 'Neue Karte', Math.max(1, Math.min(80, width)), Math.max(1, Math.min(80, height)), reason))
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
        <p className="hint">
          Positiv = Reihen/Spalten anfügen, negativ = abschneiden. Zonen, Objekte und die Gegner der Begegnungen auf dieser Karte wandern mit.
        </p>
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
