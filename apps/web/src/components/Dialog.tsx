/**
 * Modal dialog: backdrop, title, close button. Focus moves in and returns afterwards (useDialogFocus), Esc closes
 * it through the key layers (so keys never reach the screen underneath), a click on the backdrop closes it too.
 * Render it only while it is open.
 * `bare` (a backdrop class) keeps only the behaviour: the content brings its own box, header and look.
 */
import { useId, useRef, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'

export type DialogSize = 'small' | 'medium' | 'large'

export function Dialog({
  title,
  onClose,
  children,
  size = 'medium',
  className,
  closeLabel = 'Schließen',
  bare,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  size?: DialogSize
  /** Extra class on the dialog box, for the content's own layout. */
  className?: string
  closeLabel?: string
  bare?: string
}) {
  const ref = useRef<HTMLElement>(null)
  const titleId = useId()
  useDialogFocus(ref)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      onClose()
      return true
    },
    { level: 'dialog' },
  )
  if (bare) {
    return (
      <div className={bare} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <section className={className} ref={ref} role="dialog" aria-modal="true" aria-label={title}>
          {children}
        </section>
      </div>
    )
  }
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className={`dialog ${size}${className ? ` ${className}` : ''}`} ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="quiet symbol" onClick={onClose} aria-label={closeLabel} title={`${closeLabel} (Esc)`}>
            <Icon name="close" />
          </button>
        </header>
        <div className="dialog-body">{children}</div>
      </section>
    </div>
  )
}
