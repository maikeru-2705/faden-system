/**
 * Music at the table (E-75 to E-77): shared playback state. Not game state – not in the log.
 */

export interface MusicTrack {
  id: string
  name: string
  /** Playlist, e.g. "Kampf" (combat), "Boss", "Erkundung" (exploration). */
  list: string
  /** Length in seconds (measured in the browser on upload; 0 = unknown). */
  duration: number
  /** Order within the playlist. */
  pos: number
  mime: string
  size: number
}

export type Repeat = 'list' | 'title' | 'off'

export interface MusicState {
  /** Currently playing or paused track. */
  title: string | null
  /** Server time in ms at which the track would have started at position 0. null = paused/stopped. */
  start: number | null
  /** Position in seconds while paused. */
  position: number
  repeat: Repeat
  random: boolean
}

export const silentMusic = (): MusicState => ({ title: null, start: null, position: 0, repeat: 'list', random: false })

/** Position in seconds at server time `jetzt` (ms). */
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

/** What comes after a track ends (null = stop). `zufall` receives a number 0–1 from outside. */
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
