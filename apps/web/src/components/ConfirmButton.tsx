/**
 * Two-step button for destructive actions: the first click turns it into "Wirklich …?" with a confirm and a cancel
 * button; nothing happens until the second click. It falls back by itself after a few seconds or when focus leaves.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'

export const CONFIRM_TIMEOUT_MS = 5000

export function ConfirmButton({
  children,
  confirmLabel = 'Wirklich löschen?',
  onConfirm,
  className = 'quiet danger',
  disabled,
  title,
  note,
}: {
  /** Label of the button in its normal state. */
  children: ReactNode
  /** The question once armed; the button that confirms carries this text. */
  confirmLabel?: string
  onConfirm: () => void
  /** Class of the button in its normal state, “quiet danger” unless told otherwise. */
  className?: string
  disabled?: boolean
  title?: string
  /** Extra sentence while armed (what cannot be undone, what to do first). */
  note?: ReactNode
}) {
  const [armed, setArmed] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)

  useEffect(() => {
    if (!armed) return
    confirmRef.current?.focus()
    const timer = setTimeout(() => setArmed(false), CONFIRM_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [armed])
  // After cancelling, keyboard users land on the button they came from
  useEffect(() => {
    if (!armed && refocus.current) {
      refocus.current = false
      first.current?.focus()
    }
  }, [armed])

  const cancel = () => {
    refocus.current = true
    setArmed(false)
  }

  if (!armed)
    return (
      <span className="confirm-button" ref={box}>
        <button type="button" className={className} disabled={disabled} title={title} onClick={() => setArmed(true)} ref={first}>
          {children}
        </button>
      </span>
    )
  return (
    <span
      className="confirm-button"
      ref={box}
      role="group"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setArmed(false)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        cancel()
      }}
    >
      <button
        type="button"
        className="danger"
        ref={confirmRef}
        onClick={() => {
          setArmed(false)
          onConfirm()
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="quiet" onClick={cancel}>
        Abbrechen
      </button>
      {note && <span className="warn">{note}</span>}
    </span>
  )
}
