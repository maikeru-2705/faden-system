/**
 * Zooming and panning an SVG map via the viewBox (E-89): mouse wheel zooms around the pointer,
 * dragging pans (mouse or one finger), two fingers zoom. A click after dragging is swallowed,
 * so that dragging does not accidentally move a unit.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface ViewOptions {
  /** Which mouse button pans: 'links' (game map) or 'mitte' (editor, left paints). Touch always pans. */
  dragWith?: 'left' | 'middle'
  /** Smallest visible width in SVG units (strongest zoom). */
  minWidth?: number
  /** Does a single finger pan the map? In the editor it paints instead; then only two fingers pan. */
  oneFingerDrag?: boolean
}

export function useMapView(width: number, height: number, opt: ViewOptions = {}) {
  const full: Box = { x: 0, y: 0, w: width, h: height }
  const [box, setBox] = useState<Box>(full)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const start = useRef<{ box: Box; x: number; y: number; gap?: number; middle?: { x: number; y: number } } | null>(null)
  const moved = useRef(false)
  const minBreite = opt.minWidth ?? Math.min(width, 240)

  // New map → show it whole
  useEffect(() => setBox({ x: 0, y: 0, w: width, h: height }), [width, height])

  /** SVG units per screen pixel (with "meet" the larger of the two axes). */
  const scale = useCallback((b: Box) => {
    const r = svgRef.current?.getBoundingClientRect()
    if (!r || r.width === 0) return 1
    return Math.max(b.w / r.width, b.h / r.height)
  }, [])

  const limit = useCallback(
    (b: Box): Box => {
      const w = Math.max(minBreite, Math.min(width * 1.25, b.w))
      const h = (w * height) / width
      // At least a quarter of the map stays visible
      const x = Math.max(-w * 0.75, Math.min(width - w * 0.25, b.x))
      const y = Math.max(-h * 0.75, Math.min(height - h * 0.25, b.y))
      return { x, y, w, h }
    },
    [width, height, minBreite],
  )

  /** Screen point → SVG coordinate. */
  const svgPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const p = svg.createSVGPoint()
    p.x = clientX
    p.y = clientY
    const m = svg.getScreenCTM()
    return m ? p.matrixTransform(m.inverse()) : { x: 0, y: 0 }
  }, [])

  const zoom = useCallback(
    (factor: number, around?: { x: number; y: number }) =>
      setBox((b) => {
        const middle = around ?? { x: b.x + b.w / 2, y: b.y + b.h / 2 }
        return limit({ x: middle.x - (middle.x - b.x) * factor, y: middle.y - (middle.y - b.y) * factor, w: b.w * factor, h: b.h * factor })
      }),
    [limit],
  )

  // Mouse wheel: not passive, so the page does not scroll
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const rad = (e: WheelEvent) => {
      e.preventDefault()
      zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, svgPoint(e.clientX, e.clientY))
    }
    svg.addEventListener('wheel', rad, { passive: false })
    return () => svg.removeEventListener('wheel', rad)
  }, [zoom, svgPoint])

  const handler = {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
      const touch = e.pointerType === 'touch'
      const key = opt.dragWith === 'middle' ? 1 : 0
      if (!touch && e.button !== key) return
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      moved.current = false
      const points = [...pointers.current.values()]
      if (points.length === 2) {
        const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }]
        start.current = { box, x: 0, y: 0, gap: Math.hypot(a.x - b.x, a.y - b.y), middle: svgPoint((a.x + b.x) / 2, (a.y + b.y) / 2) }
      } else start.current = { box, x: e.clientX, y: e.clientY }
      if (opt.dragWith === 'middle' && !touch) e.preventDefault()
    },
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => {
      if (!pointers.current.has(e.pointerId) || !start.current) return
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const points = [...pointers.current.values()]
      const s = start.current
      if (points.length === 2 && s.gap) {
        const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }]
        const factor = s.gap / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
        const m = s.middle!
        moved.current = true
        setBox(limit({ x: m.x - (m.x - s.box.x) * factor, y: m.y - (m.y - s.box.y) * factor, w: s.box.w * factor, h: s.box.h * factor }))
        return
      }
      if (e.pointerType === 'touch' && opt.oneFingerDrag === false) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      if (!moved.current && Math.hypot(dx, dy) < 6) return
      if (!moved.current) e.currentTarget.setPointerCapture(e.pointerId)
      moved.current = true
      const k = scale(s.box)
      setBox(limit({ ...s.box, x: s.box.x - dx * k, y: s.box.y - dy * k }))
    },
    onPointerUp: (e: RPointerEvent<SVGSVGElement>) => {
      pointers.current.delete(e.pointerId)
      const rest = [...pointers.current.values()]
      if (rest.length === 0) start.current = null
      // Pinch → one finger left: pan on from here (the pinch start has no finger position and would jump)
      else if (rest.length === 1) start.current = { box, x: rest[0]!.x, y: rest[0]!.y }
    },
    onPointerCancel: (e: RPointerEvent<SVGSVGElement>) => {
      pointers.current.delete(e.pointerId)
      start.current = null
    },
    /** Do not trigger a click after dragging. */
    onClickCapture: (e: React.MouseEvent) => {
      if (moved.current) {
        e.stopPropagation()
        e.preventDefault()
        moved.current = false
      }
    },
  }

  return {
    svgRef,
    viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`,
    zoomed: box.w < width - 1 || box.x !== 0 || box.y !== 0,
    zoomIn: () => zoom(1 / 1.3),
    zoomOut: () => zoom(1.3),
    fit: () => setBox({ x: 0, y: 0, w: width, h: height }),
    svgPoint: svgPoint,
    handler,
    /** How many pointers are currently pressed (two fingers = zoom, not paint). */
    pointerCount: () => pointers.current.size,
  }
}
