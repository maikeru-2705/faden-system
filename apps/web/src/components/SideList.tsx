/**
 * A list column at the left edge that can be collapsed to a narrow strip and widened or narrowed by dragging its
 * right edge (or with the arrow keys on that edge). Width and state are remembered per list in this browser.
 */
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'

const MIN = 200
const MAX = 560
const STEP = 24

interface Stored {
  width: number
  collapsed: boolean
}

const storageKey = (name: string) => `faden_list_${name}`
function load(name: string, width: number): Stored {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey(name)) ?? 'null') as Partial<Stored> | null
    return { width: typeof s?.width === 'number' ? clamp(s.width) : width, collapsed: s?.collapsed === true }
  } catch {
    return { width, collapsed: false }
  }
}
const clamp = (w: number) => Math.round(Math.min(MAX, Math.max(MIN, w)))

export function SideList({
  name,
  label,
  defaultWidth = 280,
  children,
}: {
  /** Key under which width and state are stored. */
  name: string
  /** What the list is, for the buttons ("Figurenliste"). */
  label: string
  defaultWidth?: number
  /** The list; gets the button that collapses it, to place in its top row. */
  children: (collapseButton: ReactNode) => ReactNode
}) {
  const [state, setState] = useState(() => load(name, defaultWidth))
  const drag = useRef<{ x: number; width: number } | null>(null)
  const update = (next: Stored) => {
    setState(next)
    try {
      localStorage.setItem(storageKey(name), JSON.stringify(next))
    } catch {
      /* private window: only for this visit */
    }
  }

  if (state.collapsed)
    return (
      <div className="side-list collapsed">
        <button
          className="side-list-expand quiet"
          onClick={() => update({ ...state, collapsed: false })}
          aria-label={`${label} einblenden`}
          title={`${label} einblenden`}
        >
          <Icon name="right" />
          <span className="side-list-expand-label">{label}</span>
        </button>
      </div>
    )

  const collapseButton = (
    <button className="quiet symbol" onClick={() => update({ ...state, collapsed: true })} aria-label={`${label} einklappen`} title={`${label} einklappen`}>
      <Icon name="left" />
    </button>
  )
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, width: state.width }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setState((s) => ({ ...s, width: clamp(drag.current!.width + e.clientX - drag.current!.x) }))
  }
  const onPointerUp = () => {
    if (!drag.current) return
    drag.current = null
    update(state)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      update({ ...state, width: clamp(state.width + (e.key === 'ArrowRight' ? STEP : -STEP)) })
    }
  }
  return (
    <div className="side-list" style={{ '--side-width': `${state.width}px` } as CSSProperties}>
      {children(collapseButton)}
      <div
        className="side-list-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={`Breite der ${label}`}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={state.width}
        tabIndex={0}
        title="Ziehen, um die Breite zu ändern"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        onDoubleClick={() => update({ ...state, width: defaultWidth })}
      />
    </div>
  )
}
