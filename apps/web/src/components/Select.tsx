/**
 * Drop-in replacement for <select>: same props and <option>/<optgroup> children, but the list is drawn by the app,
 * so it matches the theme (the browser's own list cannot be styled). onChange gets { target: { value } } like before.
 */
import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon.tsx'

export interface SelectChange {
  target: { value: string; name: string }
  currentTarget: { value: string; name: string }
}

type NativeProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value' | 'defaultValue' | 'multiple' | 'size' | 'children'>
export interface SelectProps extends NativeProps {
  value?: string | number
  defaultValue?: string | number
  onChange?: (e: SelectChange) => void
  children?: ReactNode
}

interface Opt {
  value: string
  label: string
  disabled: boolean
  group: string | null
}

const textOf = (n: ReactNode): string =>
  Children.toArray(n)
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : isValidElement(c) ? textOf((c.props as { children?: ReactNode }).children) : ''))
    .join('')

function collect(children: ReactNode, group: string | null, out: Opt[]) {
  for (const c of Children.toArray(children)) {
    if (!isValidElement(c)) continue
    const p = c.props as { value?: string | number; disabled?: boolean; label?: string; children?: ReactNode }
    if (c.type === 'option') {
      const label = textOf(p.children)
      out.push({ value: p.value !== undefined ? String(p.value) : label, label, disabled: !!p.disabled, group })
    } else if (c.type === 'optgroup') collect(p.children, p.label ?? null, out)
    else collect(p.children, group, out)
  }
}

export function Select({ value, defaultValue, onChange, children, className, disabled, name, id, title, ...rest }: SelectProps) {
  const options = useMemo(() => {
    const o: Opt[] = []
    collect(children, null, o)
    return o
  }, [children])
  const [own, setOwn] = useState(defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? ''))
  const current = value !== undefined ? String(value) : own
  const selected = options.find((o) => o.value === current)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [box, setBox] = useState<{ left: number; top: number; width: number; above: boolean } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()

  const choose = useCallback(
    (v: string) => {
      if (value === undefined) setOwn(v)
      setOpen(false)
      if (v !== current) onChange?.({ target: { value: v, name: name ?? '' }, currentTarget: { value: v, name: name ?? '' } })
    },
    [value, current, onChange, name],
  )

  const openList = () => {
    if (disabled) return
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === current),
      ),
    )
    setOpen(true)
  }

  // Position next to the trigger; above it when there is no room below
  useLayoutEffect(() => {
    if (!open || !trigger.current) return setBox(null)
    const r = trigger.current.getBoundingClientRect()
    const room = window.innerHeight - r.bottom
    setBox({ left: r.left, top: room < 260 && r.top > room ? r.top : r.bottom, width: r.width, above: room < 260 && r.top > room })
  }, [open])

  // Close on outside click, resize and scrolling outside the list
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) setOpen(false)
    }
    const close = (e?: Event) => {
      if (e && list.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', away)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  useEffect(() => {
    if (open) list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active])

  const move = (from: number, step: number) => {
    for (let i = from + step; i >= 0 && i < options.length; i += step) if (!options[i]!.disabled) return i
    return from
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        openList()
      }
      return
    }
    if (e.key === 'ArrowDown') setActive((a) => move(a, 1))
    else if (e.key === 'ArrowUp') setActive((a) => move(a, -1))
    else if (e.key === 'Home') setActive(move(-1, 1))
    else if (e.key === 'End') setActive(move(options.length, -1))
    else if (e.key === 'Enter' || e.key === ' ') {
      const o = options[active]
      if (o && !o.disabled) choose(o.value)
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false)
      return
    } else if (e.key.length === 1) {
      // Type-ahead: jump to the next entry that starts with the letter
      const ch = e.key.toLowerCase()
      const from = options.findIndex((o, i) => i > active && !o.disabled && o.label.toLowerCase().startsWith(ch))
      const first = from >= 0 ? from : options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(ch))
      if (first >= 0) setActive(first)
      return
    } else return
    e.preventDefault()
  }

  let lastGroup: string | null = null
  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        id={id}
        title={title}
        disabled={disabled}
        className={`select${className ? ` ${className}` : ''}${open ? ' open' : ''}`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        {...(rest as Record<string, unknown>)}
      >
        <span className="select-value">{selected?.label ?? ''}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open &&
        box &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            className="select-list"
            style={{ left: box.left, minWidth: box.width, ...(box.above ? { bottom: window.innerHeight - box.top + 4 } : { top: box.top + 4 }) }}
          >
            {options.map((o, i) => {
              const header = o.group !== lastGroup && o.group ? o.group : null
              lastGroup = o.group
              return (
                <li key={`${o.value}-${i}`} role="presentation">
                  {header && <div className="select-group">{header}</div>}
                  <div
                    role="option"
                    aria-selected={o.value === current}
                    aria-disabled={o.disabled || undefined}
                    data-active={i === active}
                    className={`select-option${o.value === current ? ' chosen' : ''}${o.disabled ? ' disabled' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => !o.disabled && setActive(i)}
                    onClick={() => !o.disabled && choose(o.value)}
                  >
                    {o.label}
                  </div>
                </li>
              )
            })}
          </ul>,
          document.body,
        )}
    </>
  )
}
