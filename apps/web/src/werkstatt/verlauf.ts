/** Rückgängig/Wiederholen für die Werkstatt. Ein Pinselstrich ist ein Schritt (setzen + ersetzen). */
import { useCallback, useState } from 'react'

const MAX = 200

interface Status<T> {
  before: T[]
  now: T
  afterwards: T[]
}

export function useHistory<T>(start: T) {
  const [z, setZ] = useState<Status<T>>({ before: [], now: start, afterwards: [] })

  /** Neuer Schritt. */
  const set = useCallback((f: (old: T) => T) => {
    setZ((z) => {
      const isNew = f(z.now)
      if (isNew === z.now) return z
      return { before: [...z.before, z.now].slice(-MAX), now: isNew, afterwards: [] }
    })
  }, [])
  /** Ändert den aktuellen Schritt, ohne einen neuen anzulegen (z. B. weitermalen beim Ziehen). */
  const replace = useCallback((f: (old: T) => T) => setZ((z) => ({ ...z, now: f(z.now) })), [])
  const undoStep = useCallback(
    () => setZ((z) => (z.before.length ? { before: z.before.slice(0, -1), now: z.before.at(-1)!, afterwards: [z.now, ...z.afterwards] } : z)),
    [],
  )
  const repeat = useCallback(
    () => setZ((z) => (z.afterwards.length ? { before: [...z.before, z.now], now: z.afterwards[0]!, afterwards: z.afterwards.slice(1) } : z)),
    [],
  )
  /** Neuer Anfang ohne Verlauf (nach Laden oder Speichern). */
  const reset = useCallback((value: T) => setZ({ before: [], now: value, afterwards: [] }), [])

  return {
    value: z.now,
    set: set,
    replace: replace,
    undo: undoStep,
    repeat: repeat,
    reset: reset,
    canUndo: z.before.length > 0,
    canRedo: z.afterwards.length > 0,
  }
}
