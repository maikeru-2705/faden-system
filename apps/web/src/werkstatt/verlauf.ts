/** Rückgängig/Wiederholen für die Werkstatt. Ein Pinselstrich ist ein Schritt (setzen + ersetzen). */
import { useCallback, useState } from 'react'

const MAX = 200

interface Zustand<T> {
  vorher: T[]
  jetzt: T
  nachher: T[]
}

export function useVerlauf<T>(start: T) {
  const [z, setZ] = useState<Zustand<T>>({ vorher: [], jetzt: start, nachher: [] })

  /** Neuer Schritt. */
  const setzen = useCallback((f: (alt: T) => T) => {
    setZ((z) => {
      const neu = f(z.jetzt)
      if (neu === z.jetzt) return z
      return { vorher: [...z.vorher, z.jetzt].slice(-MAX), jetzt: neu, nachher: [] }
    })
  }, [])
  /** Ändert den aktuellen Schritt, ohne einen neuen anzulegen (z. B. weitermalen beim Ziehen). */
  const ersetzen = useCallback((f: (alt: T) => T) => setZ((z) => ({ ...z, jetzt: f(z.jetzt) })), [])
  const rueckgaengig = useCallback(
    () => setZ((z) => (z.vorher.length ? { vorher: z.vorher.slice(0, -1), jetzt: z.vorher.at(-1)!, nachher: [z.jetzt, ...z.nachher] } : z)),
    [],
  )
  const wiederholen = useCallback(
    () => setZ((z) => (z.nachher.length ? { vorher: [...z.vorher, z.jetzt], jetzt: z.nachher[0]!, nachher: z.nachher.slice(1) } : z)),
    [],
  )
  /** Neuer Anfang ohne Verlauf (nach Laden oder Speichern). */
  const zuruecksetzen = useCallback((wert: T) => setZ({ vorher: [], jetzt: wert, nachher: [] }), [])

  return {
    wert: z.jetzt,
    setzen,
    ersetzen,
    rueckgaengig,
    wiederholen,
    zuruecksetzen,
    kannZurueck: z.vorher.length > 0,
    kannVor: z.nachher.length > 0,
  }
}
