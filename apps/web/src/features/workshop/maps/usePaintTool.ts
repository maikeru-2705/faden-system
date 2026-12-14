/** Pointer input of the map editor: paints, fills, draws rectangles and zones, places objects, picks terrain; also the hovered tile. */
import { useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { GameMap } from '@faden/content'
import type { useMapView } from '../../game/map/useMapView.ts'
import { fillTiles, terrainAt, onField, paint, toggleObject, rectTiles, toggleZoneTile, type Tile } from './mapTools.ts'
import { ERASER, type Tool } from './model.ts'
import { objectFrom, type ObjectTemplate } from './ObjectTool.tsx'
import { tileAt } from './pointer.ts'

export function usePaintTool({
  map,
  view,
  tool,
  setTool,
  terrain,
  setTerrain,
  activeZone,
  objectTemplate,
  change,
  fail,
}: {
  map: GameMap | null
  view: ReturnType<typeof useMapView>
  tool: Tool
  setTool: (t: Tool) => void
  terrain: string
  setTerrain: (id: string) => void
  activeZone: string | null
  objectTemplate: ObjectTemplate
  /** step = false: continue the current undo step (dragging) */
  change: (f: (k: GameMap) => GameMap, step?: boolean) => void
  fail: (text: string) => void
}) {
  const [hover, setHover] = useState<Tile | null>(null)
  const drag = useRef<{ start: Tile; zoneIn?: boolean } | null>(null)

  const setZone = (k: GameMap, f: Tile, inward: boolean) => {
    const z = k.zones.find((z) => z.id === activeZone)
    if (!z) return k
    const inside = z.tiles.some(([x, y]) => x === f[0] && y === f[1])
    return inside === inward ? k : toggleZoneTile(k, z.id, f)
  }

  const down = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerDown(ev)
    // Second finger: zoom instead of paint
    if (view.pointerCount() > 1) {
      drag.current = null
      return
    }
    if (!map || ev.button !== 0) return
    const f = tileAt(ev)
    if (!onField(map, f)) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    switch (tool) {
      case 'brush':
      case 'eraser':
        drag.current = { start: f }
        change((k) => paint(k, [f], tool === 'eraser' ? ERASER : terrain))
        break
      case 'rectangle':
        drag.current = { start: f }
        break
      case 'fill':
        change((k) => paint(k, fillTiles(k, f), terrain))
        break
      case 'eyedropper': {
        const g = terrainAt(map, f)
        if (g) setTerrain(g)
        setTool('brush')
        break
      }
      case 'zone': {
        const z = map.zones.find((z) => z.id === activeZone)
        if (!z) return fail('Erst eine Zone anlegen oder auswählen.')
        const inward = !z.tiles.some(([x, y]) => x === f[0] && y === f[1])
        drag.current = { start: f, zoneIn: inward }
        change((k) => setZone(k, f, inward))
        break
      }
      case 'object':
        change((k) => toggleObject(k, f, objectFrom(objectTemplate)))
        break
    }
  }
  const move = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerMove(ev)
    if (!map || view.pointerCount() > 1) return
    const f = tileAt(ev)
    setHover(onField(map, f) ? f : null)
    const z = drag.current
    if (!z || !onField(map, f)) return
    if (tool === 'brush' || tool === 'eraser') change((k) => paint(k, [f], tool === 'eraser' ? ERASER : terrain), false)
    if (tool === 'zone' && z.zoneIn !== undefined) change((k) => setZone(k, f, z.zoneIn!), false)
  }
  const up = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerUp(ev)
    const z = drag.current
    drag.current = null
    if (!map || !z || tool !== 'rectangle') return
    const f = tileAt(ev)
    change((k) =>
      paint(
        k,
        rectTiles(z.start, f).filter((x) => onField(k, x)),
        terrain,
      ),
    )
  }

  return { hover, setHover, down, move, up }
}
