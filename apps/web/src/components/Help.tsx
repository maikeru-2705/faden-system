/**
 * Help behind a small "?" button: instructions that used to stand as paragraphs on every screen.
 * Opens a popover next to the button; Esc, a click outside or the button close it again.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'

export function Help({ children, label = 'Hilfe', align = 'end' }: { children: ReactNode; label?: string; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const box = useRef<HTMLSpanElement>(null)

  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      setOpen(false)
      return true
    },
    { level: 'panel', active: open },
  )
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    <span className="help" ref={box}>
      <button type="button" className="help-button" aria-label={label} aria-expanded={open} aria-controls={id} title={label} onClick={() => setOpen((o) => !o)}>
        <Icon name="help" size={16} />
      </button>
      {open && (
        <span id={id} role="note" className={`help-popover ${align}`}>
          {children}
        </span>
      )}
    </span>
  )
}
