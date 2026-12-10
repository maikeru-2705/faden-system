/**
 * Zoomen und Verschieben einer SVG-Karte über die viewBox (E-89): Mausrad zoomt um den Zeiger,
 * Ziehen verschiebt (Maus oder ein Finger), zwei Finger zoomen. Ein Klick nach dem Ziehen wird verschluckt,
 * damit Ziehen nicht aus Versehen eine Einheit bewegt.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface AnsichtOptionen {
  /** Welche Maustaste verschiebt: 'links' (Spielkarte) oder 'mitte' (Editor, links malt). Touch verschiebt immer. */
  ziehenMit?: 'links' | 'mitte'
  /** Kleinste sichtbare Breite in SVG-Einheiten (stärkster Zoom). */
  minBreite?: number
  /** Verschiebt ein einzelner Finger die Karte? Im Editor malt er stattdessen; dann verschieben nur zwei Finger. */
  einFingerZiehen?: boolean
}

export function useKartenAnsicht(breite: number, hoehe: number, opt: AnsichtOptionen = {}) {
  const voll: Box = { x: 0, y: 0, w: breite, h: hoehe }
  const [box, setBox] = useState<Box>(voll)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const zeiger = useRef(new Map<number, { x: number; y: number }>())
  const start = useRef<{ box: Box; x: number; y: number; abstand?: number; mitte?: { x: number; y: number } } | null>(null)
  const gezogen = useRef(false)
  const minBreite = opt.minBreite ?? Math.min(breite, 240)

  // Neue Karte → ganz zeigen
  useEffect(() => setBox({ x: 0, y: 0, w: breite, h: hoehe }), [breite, hoehe])

  /** SVG-Einheiten pro Bildschirmpixel (bei „meet“ die größere der beiden Achsen). */
  const massstab = useCallback((b: Box) => {
    const r = svgRef.current?.getBoundingClientRect()
    if (!r || r.width === 0) return 1
    return Math.max(b.w / r.width, b.h / r.height)
  }, [])

  const begrenzen = useCallback(
    (b: Box): Box => {
      const w = Math.max(minBreite, Math.min(breite * 1.25, b.w))
      const h = (w * hoehe) / breite
      // Mindestens ein Viertel der Karte bleibt sichtbar
      const x = Math.max(-w * 0.75, Math.min(breite - w * 0.25, b.x))
      const y = Math.max(-h * 0.75, Math.min(hoehe - h * 0.25, b.y))
      return { x, y, w, h }
    },
    [breite, hoehe, minBreite],
  )

  /** Bildschirmpunkt → SVG-Koordinate. */
  const svgPunkt = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const p = svg.createSVGPoint()
    p.x = clientX
    p.y = clientY
    const m = svg.getScreenCTM()
    return m ? p.matrixTransform(m.inverse()) : { x: 0, y: 0 }
  }, [])

  const zoomen = useCallback(
    (faktor: number, um?: { x: number; y: number }) =>
      setBox((b) => {
        const mitte = um ?? { x: b.x + b.w / 2, y: b.y + b.h / 2 }
        return begrenzen({ x: mitte.x - (mitte.x - b.x) * faktor, y: mitte.y - (mitte.y - b.y) * faktor, w: b.w * faktor, h: b.h * faktor })
      }),
    [begrenzen],
  )

  // Mausrad: nicht passiv, damit die Seite nicht scrollt
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const rad = (e: WheelEvent) => {
      e.preventDefault()
      zoomen(e.deltaY > 0 ? 1.15 : 1 / 1.15, svgPunkt(e.clientX, e.clientY))
    }
    svg.addEventListener('wheel', rad, { passive: false })
    return () => svg.removeEventListener('wheel', rad)
  }, [zoomen, svgPunkt])

  const handler = {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
      const touch = e.pointerType === 'touch'
      const taste = opt.ziehenMit === 'mitte' ? 1 : 0
      if (!touch && e.button !== taste) return
      zeiger.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      gezogen.current = false
      const punkte = [...zeiger.current.values()]
      if (punkte.length === 2) {
        const [a, b] = punkte as [{ x: number; y: number }, { x: number; y: number }]
        start.current = { box, x: 0, y: 0, abstand: Math.hypot(a.x - b.x, a.y - b.y), mitte: svgPunkt((a.x + b.x) / 2, (a.y + b.y) / 2) }
      } else start.current = { box, x: e.clientX, y: e.clientY }
      if (opt.ziehenMit === 'mitte' && !touch) e.preventDefault()
    },
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => {
      if (!zeiger.current.has(e.pointerId) || !start.current) return
      zeiger.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const punkte = [...zeiger.current.values()]
      const s = start.current
      if (punkte.length === 2 && s.abstand) {
        const [a, b] = punkte as [{ x: number; y: number }, { x: number; y: number }]
        const faktor = s.abstand / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
        const m = s.mitte!
        gezogen.current = true
        setBox(begrenzen({ x: m.x - (m.x - s.box.x) * faktor, y: m.y - (m.y - s.box.y) * faktor, w: s.box.w * faktor, h: s.box.h * faktor }))
        return
      }
      if (e.pointerType === 'touch' && opt.einFingerZiehen === false) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      if (!gezogen.current && Math.hypot(dx, dy) < 6) return
      if (!gezogen.current) e.currentTarget.setPointerCapture(e.pointerId)
      gezogen.current = true
      const k = massstab(s.box)
      setBox(begrenzen({ ...s.box, x: s.box.x - dx * k, y: s.box.y - dy * k }))
    },
    onPointerUp: (e: RPointerEvent<SVGSVGElement>) => {
      zeiger.current.delete(e.pointerId)
      const rest = [...zeiger.current.values()]
      if (rest.length === 0) start.current = null
      // Pinch → one finger left: pan on from here (the pinch start has no finger position and would jump)
      else if (rest.length === 1) start.current = { box, x: rest[0]!.x, y: rest[0]!.y }
    },
    onPointerCancel: (e: RPointerEvent<SVGSVGElement>) => {
      zeiger.current.delete(e.pointerId)
      start.current = null
    },
    /** Nach dem Ziehen keinen Klick auslösen. */
    onClickCapture: (e: React.MouseEvent) => {
      if (gezogen.current) {
        e.stopPropagation()
        e.preventDefault()
        gezogen.current = false
      }
    },
  }

  return {
    svgRef,
    viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`,
    gezoomt: box.w < breite - 1 || box.x !== 0 || box.y !== 0,
    zoomRein: () => zoomen(1 / 1.3),
    zoomRaus: () => zoomen(1.3),
    einpassen: () => setBox({ x: 0, y: 0, w: breite, h: hoehe }),
    svgPunkt,
    handler,
    /** Wie viele Zeiger gerade drücken (zwei Finger = Zoomen, nicht malen). */
    zeigerAnzahl: () => zeiger.current.size,
  }
}
