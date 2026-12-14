/** A titled block: heading, optional help and actions on the right, then the content. */
import type { ReactNode } from 'react'
import { Help } from './Help.tsx'

export function Section({
  title,
  help,
  actions,
  children,
  className = 'panel',
}: {
  title: ReactNode
  help?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section className={`section ${className}`}>
      <header className="section-head">
        <h2>{title}</h2>
        {help && <Help>{help}</Help>}
        {actions && <div className="section-actions">{actions}</div>}
      </header>
      {children}
    </section>
  )
}
