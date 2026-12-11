/**
 * Music at the table (E-75 to E-77): files in daten/musik, track list in the database,
 * shared playback state with automatic next track.
 */
import { createReadStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { musicPosition, nextTrack, silentMusic, type MusicAction, type MusicTrack, type MusicState } from '@faden/game'
import { CONFIG, type Database } from '../db/index.ts'
import { shortId } from '../security.ts'
import { streamToFile } from './upload.ts'

export const MAX_MUSIC_BYTES = 60 * 1024 * 1024
const ID = /^[A-Za-z0-9_-]{6,40}$/

/** Detect the format from the start of the file (not from the extension or content type). */
export function detectFormat(k: Buffer): { mime: string; extension: string } | null {
  const s = (a: number, b: number) => k.subarray(a, b).toString('latin1')
  if (s(0, 3) === 'ID3' || (k[0] === 0xff && (k[1]! & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', extension: 'mp3' }
  if (s(0, 4) === 'OggS') return { mime: 'audio/ogg', extension: 'ogg' }
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return { mime: 'audio/wav', extension: 'wav' }
  if (s(4, 8) === 'ftyp') return { mime: 'audio/mp4', extension: 'm4a' }
  if (s(0, 4) === 'fLaC') return { mime: 'audio/flac', extension: 'flac' }
  return null
}

/** Music before a fight on the exploration map (E-132). */
interface PreCombat {
  title: string
  position: number
  playing: boolean
  repeat: MusicState['repeat']
}

export class MusicService {
  status: MusicState
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private db: Database,
    readonly dir: string,
    /** Called after every change (send to everyone). */
    private changed: () => void,
    private now: () => number = Date.now,
    private random: () => number = Math.random,
  ) {
    mkdirSync(dir, { recursive: true })
    const saved = db.config(CONFIG.musicState)
    this.status = saved ? { ...silentMusic(), ...(JSON.parse(saved) as MusicState) } : silentMusic()
    if (this.status.title && !this.trackTitle().some((t) => t.id === this.status.title))
      this.status = { ...silentMusic(), repeat: this.status.repeat, random: this.status.random }
    this.plan()
  }

  trackTitle(): MusicTrack[] {
    return this.db.musicList()
  }

  /** File of a track (or undefined). */
  file(id: string): { path: string; mime: string; size: number } | undefined {
    if (!ID.test(id)) return undefined
    const t = this.trackTitle().find((x) => x.id === id)
    if (!t) return undefined
    const path = join(this.dir, `${id}.${detectExtension(t.mime)}`)
    return existsSync(path) ? { path: path, mime: t.mime, size: statSync(path).size } : undefined
  }

  /** Upload: stream into a temp file, limit the size, check the format, then accept. */
  async upload(stream: Readable, meta: { name: string; list: string; duration: number }): Promise<MusicTrack | string> {
    const id = shortId() + shortId()
    const tmp = join(this.dir, `${id}.upload`)
    const { size: size, tooLarge } = await streamToFile(stream, tmp, MAX_MUSIC_BYTES)
    const away = () => existsSync(tmp) && unlinkSync(tmp)
    if (tooLarge) return `Die Datei ist größer als ${MAX_MUSIC_BYTES / 1024 / 1024} MB.`
    if (size === 0) return (away(), 'Die Datei ist leer.')
    const fh = await open(tmp, 'r')
    const head = Buffer.alloc(16)
    await fh.read(head, 0, 16, 0)
    await fh.close()
    const format = detectFormat(head)
    if (!format) return (away(), 'Das ist keine unterstützte Audiodatei (MP3, OGG/Opus, M4A, WAV, FLAC).')
    renameSync(tmp, join(this.dir, `${id}.${format.extension}`))
    const list = meta.list.trim().slice(0, 40) || 'Allgemein'
    const pos = this.trackTitle().filter((t) => t.list === list).length
    const t: MusicTrack = {
      id,
      name: meta.name.trim().slice(0, 80) || 'Ohne Titel',
      list: list,
      duration: Number.isFinite(meta.duration) && meta.duration > 0 && meta.duration < 24 * 3600 ? meta.duration : 0,
      pos,
      mime: format.mime,
      size: size,
    }
    this.db.createMusic(t)
    this.changed()
    return t
  }

  change(id: string, p: { name?: unknown; list?: unknown; pos?: unknown }): string | null {
    const patch: Partial<Pick<MusicTrack, 'name' | 'list' | 'pos'>> = {}
    if (typeof p.name === 'string' && p.name.trim()) patch.name = p.name.trim().slice(0, 80)
    if (typeof p.list === 'string' && p.list.trim()) patch.list = p.list.trim().slice(0, 40)
    if (typeof p.pos === 'number' && Number.isInteger(p.pos)) patch.pos = p.pos
    if (!this.db.changeMusic(id, patch)) return 'Diesen Titel gibt es nicht.'
    this.changed()
    return null
  }

  remove(id: string): boolean {
    const d = this.file(id)
    if (!this.db.deleteMusic(id)) return false
    if (d) unlinkSync(d.path)
    if (this.status.title === id) this.set({ ...this.status, title: null, start: null, position: 0 })
    else this.changed()
    return true
  }

  /**
   * Start the music of an encounter (E-125): fixed track on loop, otherwise the list
   * (first track, or any track in shuffle mode) with the list repeating. Error text or null.
   */
  startEncounter(m: { title?: string | undefined; list?: string | undefined }): string | null {
    const all = this.trackTitle()
    const now = this.now()
    if (m.title && all.some((t) => t.id === m.title)) return this.set({ ...this.status, title: m.title, start: now, position: 0, repeat: 'title' })
    const list = all.filter((t) => t.list === m.list).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))
    if (!list.length) return 'Die Musik dieser Begegnung gibt es nicht (mehr).'
    const t = this.status.random ? list[Math.min(list.length - 1, Math.floor(this.random() * list.length))]! : list[0]!
    return this.set({ ...this.status, title: t.id, start: now, position: 0, repeat: 'list' })
  }

  /**
   * Exploration (E-132): remember what was playing before the fight (track, position, was it playing?), so it
   * continues after the fight. Survives a restart (configuration).
   */
  rememberPreCombat() {
    const z = this.status
    const v: PreCombat | null = z.title
      ? { title: z.title, position: z.start === null ? z.position : musicPosition(z, this.now()), playing: z.start !== null, repeat: z.repeat }
      : null
    this.db.setConfig(CONFIG.musicBeforeCombat, JSON.stringify(v))
  }

  /** After the fight in exploration: continue the remembered music where it was (without remembered music: silence). */
  resumePreCombat(): string | null {
    const raw = this.db.config(CONFIG.musicBeforeCombat)
    this.db.setConfig(CONFIG.musicBeforeCombat, 'null')
    const v = raw ? (JSON.parse(raw) as PreCombat | null) : null
    if (!v || !this.trackTitle().some((t) => t.id === v.title)) return this.action({ kind: 'stop' })
    const now = this.now()
    return this.set({
      ...this.status,
      title: v.title,
      repeat: v.repeat,
      start: v.playing ? now - v.position * 1000 : null,
      position: v.playing ? 0 : v.position,
    })
  }

  /** Control by the GM. Returns an error text or null. */
  action(a: MusicAction): string | null {
    const z = this.status
    const list = this.trackTitle()
    const now = this.now()
    switch (a?.kind) {
      case 'play':
        if (!list.some((t) => t.id === a.title)) return 'Diesen Titel gibt es nicht.'
        return this.set({ ...z, title: a.title, start: now, position: 0 })
      case 'pause':
        if (!z.title || z.start === null) return null
        return this.set({ ...z, start: null, position: musicPosition(z, now) })
      case 'resume':
        if (!z.title) {
          const firstOne = list[0]
          return firstOne ? this.set({ ...z, title: firstOne.id, start: now, position: 0 }) : 'Noch keine Musik hochgeladen.'
        }
        if (z.start !== null) return null
        return this.set({ ...z, start: now - z.position * 1000 })
      case 'next': {
        const act = list.find((t) => t.id === z.title)
        const n = act ? nextTrack(list, act, z, this.random(), false) : list[0]
        return n ? this.set({ ...z, title: n.id, start: now, position: 0 }) : 'Noch keine Musik hochgeladen.'
      }
      case 'stop':
        return this.set({ ...z, title: null, start: null, position: 0 })
      case 'jump': {
        if (!z.title || !Number.isFinite(a.position) || a.position < 0) return 'Ungültige Position.'
        return this.set(z.start === null ? { ...z, position: a.position } : { ...z, start: now - a.position * 1000 })
      }
      case 'repeat':
        if (!['list', 'title', 'off'].includes(a.mode)) return 'Unbekannter Modus.'
        return this.set({ ...z, repeat: a.mode })
      case 'shuffle':
        return this.set({ ...z, random: !!a.on })
      default:
        return 'Unbekannte Musik-Aktion.'
    }
  }

  /** Take over the new state, save it, send it to everyone, schedule the next track. */
  private set(z: MusicState): null {
    this.status = z
    this.db.setConfig(CONFIG.musicState, JSON.stringify(z))
    this.plan()
    this.changed()
    return null
  }

  /** Automatically continue at the end of the track (E-77). */
  private plan() {
    clearTimeout(this.timer)
    const z = this.status
    if (!z.title || z.start === null) return
    const t = this.trackTitle().find((x) => x.id === z.title)
    if (!t || t.duration <= 0) return
    const rest = z.start + t.duration * 1000 - this.now()
    this.timer = setTimeout(() => this.trackEnd(), Math.max(0, rest))
    this.timer.unref?.()
  }

  private trackEnd() {
    const z = this.status
    const list = this.trackTitle()
    const act = list.find((t) => t.id === z.title)
    if (!act) return
    const n = nextTrack(list, act, z, this.random(), true)
    this.set(n ? { ...z, title: n.id, start: this.now(), position: 0 } : { ...z, title: null, start: null, position: 0 })
  }

  end() {
    clearTimeout(this.timer)
  }

  /** File (whole or a range) as a stream, for range requests. */
  stream(path: string, area?: { start: number; end: number }) {
    return createReadStream(path, area)
  }
}

const detectExtension = (mime: string) =>
  ({ 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'audio/flac': 'flac' })[mime] ?? 'bin'
