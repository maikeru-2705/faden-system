/**
 * Musik am Tisch (E-75 bis E-77): gemeinsamer Abspielzustand. Kein Spielstand – steht nicht im Protokoll.
 */

export interface MusicTrack {
  id: string
  name: string
  /** Liste, z. B. „Kampf“, „Boss“, „Erkundung“. */
  list: string
  /** Länge in Sekunden (beim Hochladen im Browser gemessen; 0 = unbekannt). */
  duration: number
  /** Reihenfolge innerhalb der Liste. */
  pos: number
  mime: string
  size: number
}

export type Repeat = 'list' | 'title' | 'off'

export interface MusicState {
  /** Laufender oder pausierter Titel. */
  title: string | null
  /** Serverzeit in ms, zu der der Titel bei Position 0 gestartet wäre. null = pausiert/gestoppt. */
  start: number | null
  /** Position in Sekunden, solange pausiert. */
  position: number
  repeat: Repeat
  random: boolean
}

export const silentMusic = (): MusicState => ({ title: null, start: null, position: 0, repeat: 'list', random: false })

/** Position in Sekunden zur Serverzeit `jetzt` (ms). */
export function musicPosition(z: MusicState, now: number): number {
  return z.start === null ? z.position : Math.max(0, (now - z.start) / 1000)
}

export type MusicAction =
  | { kind: 'play'; title: string }
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'next' }
  | { kind: 'stop' }
  | { kind: 'jump'; position: number }
  | { kind: 'repeat'; mode: Repeat }
  | { kind: 'shuffle'; on: boolean }

/** Was nach dem Ende eines Titels kommt (null = Schluss). `zufall` bekommt eine Zahl 0–1 von außen. */
export function nextTrack(
  list: MusicTrack[],
  current: MusicTrack,
  z: Pick<MusicState, 'repeat' | 'random'>,
  randomValue: number,
  end: boolean,
): MusicTrack | null {
  if (end && z.repeat === 'title') return current
  const same = list.filter((t) => t.list === current.list).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))
  if (z.random && same.length > 1) {
    const others = same.filter((t) => t.id !== current.id)
    return others[Math.min(others.length - 1, Math.floor(randomValue * others.length))]!
  }
  const i = same.findIndex((t) => t.id === current.id)
  const next = same[i + 1]
  if (next) return next
  return z.repeat === 'off' && end ? null : (same[0] ?? null)
}
