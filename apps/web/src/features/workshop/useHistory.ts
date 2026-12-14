/** Undo/redo for the workshop. One brush stroke is one step (push + replace). */
import { useCallback, useState } from 'react'

const MAX = 200

interface Status<T> {
  before: T[]
  now: T
  afterwards: T[]
}

export function useHistory<T>(start: T) {
  const [z, setZ] = useState<Status<T>>({ before: [], now: start, afterwards: [] })

  /** New step. */
  const set = useCallback((f: (old: T) => T) => {
    setZ((z) => {
      const isNew = f(z.now)
      if (isNew === z.now) return z
      return { before: [...z.before, z.now].slice(-MAX), now: isNew, afterwards: [] }
    })
  }, [])
  /** Changes the current step without creating a new one (e.g. continued painting while dragging). */
  const replace = useCallback((f: (old: T) => T) => setZ((z) => ({ ...z, now: f(z.now) })), [])
  const undoStep = useCallback(
    () => setZ((z) => (z.before.length ? { before: z.before.slice(0, -1), now: z.before.at(-1)!, afterwards: [z.now, ...z.afterwards] } : z)),
    [],
  )
  const repeat = useCallback(
    () => setZ((z) => (z.afterwards.length ? { before: [...z.before, z.now], now: z.afterwards[0]!, afterwards: z.afterwards.slice(1) } : z)),
    [],
  )
  /** Fresh start without history (after loading or saving). */
  const reset = useCallback((value: T) => setZ({ before: [], now: value, afterwards: [] }), [])

  return {
    value: z.now,
    set,
    replace,
    undo: undoStep,
    repeat,
    reset,
    canUndo: z.before.length > 0,
    canRedo: z.afterwards.length > 0,
  }
}

/** Ctrl+Z (with Shift: redo) and Ctrl+Y for a key layer; true if the key was used. */
export function historyKey(ev: KeyboardEvent, history: { undo: () => void; repeat: () => void }): boolean {
  if (!(ev.ctrlKey || ev.metaKey)) return false
  const key = ev.key.toLowerCase()
  if (key === 'z') {
    if (ev.shiftKey) history.repeat()
    else history.undo()
    return true
  }
  if (key === 'y') {
    history.repeat()
    return true
  }
  return false
}
