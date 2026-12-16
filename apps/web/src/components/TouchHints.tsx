import { useEffect, useState } from 'react'

const HOLD_MS = 500

/**
 * Hover hints (`title`) do not exist on touch screens. Holding a finger on something with a title shows the text
 * in a bubble for a few seconds, and the tap that would follow is swallowed.
 */
export function TouchHints() {
  const [hint, setHint] = useState<{ text: string; x: number; y: number } | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let shownAt = 0
    let start = { x: 0, y: 0 }
    const cancel = () => clearTimeout(timer)
    const down = (ev: PointerEvent) => {
      if (ev.pointerType === 'mouse') return
      const el = (ev.target as Element | null)?.closest?.('[title]')
      const text = el?.getAttribute('title')
      if (!el || !text) return
      start = { x: ev.clientX, y: ev.clientY }
      cancel()
      timer = setTimeout(() => {
        shownAt = Date.now()
        setHint({ text, x: Math.min(start.x, window.innerWidth - 220), y: Math.max(start.y - 60, 8) })
      }, HOLD_MS)
    }
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 10) cancel()
    }
    const click = (ev: MouseEvent) => {
      // The click that ends a long press is not meant as a tap
      if (Date.now() - shownAt < 700) {
        ev.preventDefault()
        ev.stopPropagation()
      }
    }
    addEventListener('pointerdown', down, true)
    addEventListener('pointermove', move, true)
    addEventListener('pointerup', cancel, true)
    addEventListener('pointercancel', cancel, true)
    addEventListener('click', click, true)
    return () => {
      cancel()
      removeEventListener('pointerdown', down, true)
      removeEventListener('pointermove', move, true)
      removeEventListener('pointerup', cancel, true)
      removeEventListener('pointercancel', cancel, true)
      removeEventListener('click', click, true)
    }
  }, [])
  useEffect(() => {
    if (!hint) return
    const t = setTimeout(() => setHint(null), 4000)
    return () => clearTimeout(t)
  }, [hint])
  if (!hint) return null
  return (
    <div className="touch-hint" role="tooltip" style={{ left: hint.x, top: hint.y }}>
      {hint.text}
    </div>
  )
}
