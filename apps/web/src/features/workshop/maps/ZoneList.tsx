/** Zones of a map: the colored layer on the map and the list to edit them. */
import type { GameMap } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { useState } from 'react'
import { Z } from '../../game/map/MapGraphics.tsx'
import { type Zone, idFromName } from './mapTools.ts'
import { FADEN_ZONE_KINDS, ZONE_COLOR, ZONE_KINDS } from './model.ts'
import { content } from '../../../lib/content.ts'

export function ZoneLayer({ map, active }: { map: GameMap; active: string | null }) {
  return (
    <g pointerEvents="none">
      {map.zones.map((z) => (
        <g key={z.id} className={`zone ${z.id === active ? 'active' : ''}`} style={{ color: ZONE_COLOR[z.kind] }}>
          {z.tiles.map(([x, y]) => (
            <rect key={`${x},${y}`} x={x * Z + 3} y={y * Z + 3} width={Z - 6} height={Z - 6} className="zone-tile" />
          ))}
          {z.tiles[0] && (
            <text x={z.tiles[0][0] * Z + 4} y={z.tiles[0][1] * Z + 13} className="zone-text">
              {z.name.length > 15 ? `${z.name.slice(0, 14)}…` : z.name}
            </text>
          )}
        </g>
      ))}
    </g>
  )
}
export function ZoneList({
  map,
  active,
  setActive,
  change,
}: {
  map: GameMap
  active: string | null
  setActive: (id: string | null) => void
  change: (f: (k: GameMap) => GameMap) => void
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<Zone['kind']>('start')
  const z = map.zones.find((z) => z.id === active)
  return (
    <div className="actions">
      <p className="hint">Zone wählen, dann Felder anklicken oder überstreichen (an/aus).</p>
      <ul className="list small" role="radiogroup" aria-label="Zonen">
        {map.zones.map((zz) => (
          <li key={zz.id}>
            <button
              role="radio"
              aria-checked={zz.id === active}
              className={`zones-button ${zz.id === active ? 'selected' : ''}`}
              onClick={() => setActive(zz.id)}
            >
              <span className="color-sample" style={{ background: ZONE_COLOR[zz.kind] }} />
              {zz.name}{' '}
              <span className="muted">
                ({ZONE_KINDS.find(([a]) => a === zz.kind)?.[1]}, {zz.tiles.length} Felder)
              </span>
            </button>
          </li>
        ))}
      </ul>
      {z && (
        <div className="raster-2">
          <label>
            Name
            <input
              value={z.name}
              onChange={(e) => change((k) => ({ ...k, zones: k.zones.map((x) => (x.id === z.id ? { ...x, name: e.target.value } : x)) }))}
            />
          </label>
          <label>
            Art
            <Select
              value={z.kind}
              onChange={(e) => change((k) => ({ ...k, zones: k.zones.map((x) => (x.id === z.id ? { ...x, kind: e.target.value as Zone['kind'] } : x)) }))}
            >
              {ZONE_KINDS.filter(([a]) => a === z.kind || !FADEN_ZONE_KINDS.has(a) || content.packs.includes('faden')).map(([a, n]) => (
                <option key={a} value={a}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
          <button
            className="quiet"
            onClick={() => {
              change((k) => ({ ...k, zones: k.zones.filter((x) => x.id !== z.id) }))
              setActive(null)
            }}
          >
            Zone löschen
          </button>
        </div>
      )}
      <form
        className="line-row"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const id = idFromName(
            name,
            map.zones.map((z) => z.id),
          )
          change((k) => ({ ...k, zones: [...k.zones, { id, name: name.trim(), kind, tiles: [] }] }))
          setActive(id)
          setName('')
        }}
      >
        <input placeholder="Neue Zone" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der neuen Zone" />
        <Select value={kind} onChange={(e) => setKind(e.target.value as Zone['kind'])} aria-label="Art der neuen Zone">
          {ZONE_KINDS.map(([a, n]) => (
            <option key={a} value={a}>
              {n}
            </option>
          ))}
        </Select>
        <button type="submit">Anlegen</button>
      </form>
      {map.zones.some((z) => z.tiles.length === 0) && <p className="warn">Zonen ohne Felder lassen sich nicht speichern.</p>}
    </div>
  )
}
