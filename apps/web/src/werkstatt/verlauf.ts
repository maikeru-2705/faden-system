/** Rückgängig/Wiederholen für die Werkstatt. Ein Pinselstrich ist ein Schritt (setzen + ersetzen). */
import { useCallback, useState } from 'react'

const MAX = 200

interface Status<T> {
  vorher: T[]
  jetzt: T
  nachher: T[]
}

export function useHistory<T>(start: T) {
  const [z, setZ] = useState<Status<T>>({ vorher: [], jetzt: start, nachher: [] })

  /** Neuer Schritt. */
  const set = useCallback((f: (old: T) => T) => {
    setZ((z) => {
      const isNew = f(z.jetzt)
      if (isNew === z.jetzt) return z
      return { vorher: [...z.vorher, z.jetzt].slice(-MAX), jetzt: isNew, nachher: [] }
    })
  }, [])
  /** Ändert den aktuellen Schritt, ohne einen neuen anzulegen (z. B. weitermalen beim Ziehen). */
  const replace = useCallback((f: (old: T) => T) => setZ((z) => ({ ...z, jetzt: f(z.jetzt) })), [])
  const undoStep = useCallback(
    () => setZ((z) => (z.vorher.length ? { vorher: z.vorher.slice(0, -1), jetzt: z.vorher.at(-1)!, nachher: [z.jetzt, ...z.nachher] } : z)),
    [],
  )
  const repeat = useCallback(
    () => setZ((z) => (z.nachher.length ? { vorher: [...z.vorher, z.jetzt], jetzt: z.nachher[0]!, nachher: z.nachher.slice(1) } : z)),
    [],
  )
  /** Neuer Anfang ohne Verlauf (nach Laden oder Speichern). */
  const reset = useCallback((value: T) => setZ({ vorher: [], jetzt: value, nachher: [] }), [])

  return {
    wert: z.jetzt,
    setzen: set,
    ersetzen: replace,
    rueckgaengig: undoStep,
    wiederholen: repeat,
    zuruecksetzen: reset,
    kannZurueck: z.vorher.length > 0,
    kannVor: z.nachher.length > 0,
  }
}
