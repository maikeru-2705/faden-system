/** Small forms of the encounter editor: new encounter and delete. */
import type { Encounter } from '@faden/content'
import { useState } from 'react'
import { api } from '../../../lib/api.ts'
import { content } from '../../../lib/content.ts'
import { idFromName } from '../maps/mapTools.ts'
import { emptyEncounter } from './model.ts'

export function NewEncounter({ ids, onCreate }: { ids: string[]; onCreate: (b: Encounter) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [map, setMap] = useState(() => [...content.maps.keys()][0] ?? '')
  if (!open) return <button onClick={() => setOpen(true)}>Neue Begegnung …</button>
  const id = idFromName(name || 'neue begegnung', ids)
  return (
    <form
      className="actions"
      onSubmit={(e) => {
        e.preventDefault()
        onCreate(emptyEncounter(id, name.trim() || 'Neue Begegnung', map))
        setOpen(false)
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <p className="hint">
        ID: <code>{id}</code>
      </p>
      <label>
        Karte
        <select value={map} onChange={(e) => setMap(e.target.value)}>
          {[...content.maps.values()].map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <div className="button-row">
        <button className="primary" type="submit" disabled={!map}>
          Anlegen
        </button>
        <button type="button" className="quiet" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}
export function EncounterDelete({ id, onDeleted, setMessage }: { id: string; onDeleted: () => void; setMessage: (m: { text: string }) => void }) {
  const [secure, setSecure] = useState(false)
  if (!secure)
    return (
      <button className="quiet" onClick={() => setSecure(true)}>
        Begegnung löschen …
      </button>
    )
  return (
    <div className="button-row">
      <span className="warn">Begegnung „{id}“ löschen? (Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren.)</span>
      <button
        onClick={async () => {
          try {
            await api.deleteEncounter(id)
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
