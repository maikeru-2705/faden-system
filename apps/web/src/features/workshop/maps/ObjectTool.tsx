/** Object tool of the map editor: what the next click places (door, chest, lever …), and the markers on the map. */
import type { GameMap } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { content } from '../../../lib/content.ts'
import { Z } from '../../game/map/MapGraphics.tsx'
import { OBJECT_KINDS } from './model.ts'

type MapObject = GameMap['objects'][number]

export interface ObjectTemplate {
  name: string
  kind: MapObject['kind']
  closed: boolean
  locked: boolean
  content: string
}

export const DEFAULT_OBJECT: ObjectTemplate = { name: 'Tür', kind: 'door', closed: true, locked: false, content: '' }

/** The object a click places; only the fields that fit its kind. */
export function objectFrom(t: ObjectTemplate): Omit<MapObject, 'tile'> {
  return {
    name: t.name.trim() || 'Objekt',
    kind: t.kind,
    ...(t.kind === 'door' && t.closed ? { closed: true } : {}),
    ...((t.kind === 'door' || t.kind === 'chest') && t.locked ? { locked: true } : {}),
    ...(t.kind === 'chest' && t.content ? { content: t.content } : {}),
  }
}

export function ObjectToolPanel({ map, template, setTemplate }: { map: GameMap; template: ObjectTemplate; setTemplate: (t: ObjectTemplate) => void }) {
  const set = (patch: Partial<ObjectTemplate>) => setTemplate({ ...template, ...patch })
  return (
    <>
      <div className="raster-2">
        <label>
          Name
          <input value={template.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label>
          Art
          <Select value={template.kind} onChange={(e) => set({ kind: e.target.value as ObjectTemplate['kind'] })}>
            {OBJECT_KINDS.map(([a, n]) => (
              <option key={a} value={a}>
                {n}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {template.kind === 'door' && (
        <label className="check">
          <input type="checkbox" checked={template.closed} onChange={(e) => set({ closed: e.target.checked })} /> geschlossen (sperrt das Feld, bis jemand sie
          öffnet)
        </label>
      )}
      {(template.kind === 'door' || template.kind === 'chest') && (
        <label className="check">
          <input type="checkbox" checked={template.locked} onChange={(e) => set({ locked: e.target.checked })} /> verschlossen (Schlüssel, Dietrich oder
          „Schlösser öffnen“)
        </label>
      )}
      {template.kind === 'chest' && (
        <label>
          Inhalt
          <Select value={template.content} onChange={(e) => set({ content: e.target.value })}>
            <option value="">leer</option>
            <optgroup label="Gegenstände">
              {[...content.items.values()].map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Waffen">
              {[...content.weapons.values()]
                .filter((w) => !w.natural)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </optgroup>
          </Select>
        </label>
      )}
      {template.kind === 'lever' && <p className="hint">Spieler können den Hebel umlegen; was er bewirkt, bestimmst du am Tisch.</p>}
      <p className="hint">Feld anklicken setzt das Objekt; ein Klick auf ein vorhandenes Objekt entfernt es.</p>
      {map.objects.length > 0 && (
        <ul className="list small">
          {map.objects.map((o) => (
            <li key={`${o.tile}`}>
              {o.name} [{o.tile[0]}, {o.tile[1]}]{o.closed ? ' · geschlossen' : ''}
              {o.locked ? ' · verschlossen' : ''}
              {o.content ? ` · enthält ${content.items.get(o.content)?.name ?? content.weapons.get(o.content)?.name ?? o.content}` : ''}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Diamonds with the first letter of the object's name. */
export function ObjectMarkers({ map }: { map: GameMap }) {
  return map.objects.map((o) => (
    <g key={`${o.tile[0]},${o.tile[1]}`} pointerEvents="none">
      <rect
        x={o.tile[0] * Z + 10}
        y={o.tile[1] * Z + 10}
        width={Z - 20}
        height={Z - 20}
        transform={`rotate(45 ${o.tile[0] * Z + Z / 2} ${o.tile[1] * Z + Z / 2})`}
        className="object-marker"
      />
      <text x={o.tile[0] * Z + Z / 2} y={o.tile[1] * Z + Z / 2 + 1} className="object-text">
        {o.name.slice(0, 1)}
      </text>
      <title>{o.name}</title>
    </g>
  ))
}
