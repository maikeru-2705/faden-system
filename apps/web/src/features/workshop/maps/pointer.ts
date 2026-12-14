/** Map tile under the pointer, in the map's SVG coordinates (works while zoomed and panned). */
import type { PointerEvent as RPointerEvent } from 'react'
import { Z } from '../../game/map/MapGraphics.tsx'
import type { Tile } from './mapTools.ts'

export function tileAt(ev: RPointerEvent<SVGSVGElement>): Tile {
  const svg = ev.currentTarget
  const pt = svg.createSVGPoint()
  pt.x = ev.clientX
  pt.y = ev.clientY
  const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
  return [Math.floor(p.x / Z), Math.floor(p.y / Z)]
}
