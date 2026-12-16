/**
 * Row of tabs (role=tablist), controlled by the caller. Arrow keys, Home and End move between the tabs
 * (the chosen one is the only one in the Tab order); the panel below is the caller's business.
 */
import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export interface TabItem<T extends string> {
  id: T
  label: ReactNode
  title?: string
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: Array<TabItem<T>>
  value: T
  onChange: (id: T) => void
  /** Accessible name of the whole row. */
  label?: string
  /** Extra class on the row, for its own layout. */
  className?: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const move = (e: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
    const index = items.findIndex((t) => t.id === value)
    let next: number
    if (e.key in keys) next = (index + keys[e.key]! + items.length) % items.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = items.length - 1
    else return
    e.preventDefault()
    onChange(items[next]!.id)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }
  return (
    <div role="tablist" className={`tab${className ? ` ${className}` : ''}`} aria-label={label} ref={list} onKeyDown={move}>
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          title={t.title}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
