/**
 * Musik am Tisch (E-75 bis E-77): gemeinsamer Abspielzustand. Kein Spielstand – steht nicht im Protokoll.
 */

export interface MusicTrack {
  id: string
  name: string
  /** Liste, z. B. „Kampf“, „Boss“, „Erkundung“. */
  liste: string
  /** Länge in Sekunden (beim Hochladen im Browser gemessen; 0 = unbekannt). */
  dauer: number
  /** Reihenfolge innerhalb der Liste. */
  pos: number
  mime: string
  groesse: number
}

export type Repeat = 'liste' | 'titel' | 'aus'

export interface MusicState {
  /** Laufender oder pausierter Titel. */
  titel: string | null
  /** Serverzeit in ms, zu der der Titel bei Position 0 gestartet wäre. null = pausiert/gestoppt. */
  start: number | null
  /** Position in Sekunden, solange pausiert. */
  position: number
  wiederholen: Repeat
  zufall: boolean
}

export const silentMusic = (): MusicState => ({ titel: null, start: null, position: 0, wiederholen: 'liste', zufall: false })

/** Position in Sekunden zur Serverzeit `jetzt` (ms). */
export function musicPosition(z: MusicState, now: number): number {
  return z.start === null ? z.position : Math.max(0, (now - z.start) / 1000)
}

export type MusicAction =
  | { art: 'spielen'; titel: string }
  | { art: 'pause' }
  | { art: 'fortsetzen' }
  | { art: 'naechster' }
  | { art: 'stopp' }
  | { art: 'springen'; position: number }
  | { art: 'wiederholen'; modus: Repeat }
  | { art: 'zufall'; an: boolean }

/** Was nach dem Ende eines Titels kommt (null = Schluss). `zufall` bekommt eine Zahl 0–1 von außen. */
export function nextTrack(
  list: MusicTrack[],
  current: MusicTrack,
  z: Pick<MusicState, 'wiederholen' | 'zufall'>,
  randomValue: number,
  end: boolean,
): MusicTrack | null {
  if (end && z.wiederholen === 'titel') return current
  const same = list.filter((t) => t.liste === current.liste).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))
  if (z.zufall && same.length > 1) {
    const others = same.filter((t) => t.id !== current.id)
    return others[Math.min(others.length - 1, Math.floor(randomValue * others.length))]!
  }
  const i = same.findIndex((t) => t.id === current.id)
  const next = same[i + 1]
  if (next) return next
  return z.wiederholen === 'aus' && end ? null : (same[0] ?? null)
}
