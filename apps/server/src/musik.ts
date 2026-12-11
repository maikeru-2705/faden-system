/**
 * Musik am Tisch (E-75 bis E-77): Dateien in daten/musik, Titelliste in der Datenbank,
 * gemeinsamer Abspielzustand mit automatischem nächstem Titel.
 */
import { createReadStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { musicPosition, nextTrack, silentMusic, type MusicAction, type MusicTrack, type MusicState } from '@faden/game'
import type { Database } from './db.ts'
import { shortId } from './sicherheit.ts'
import { streamToFile } from './upload.ts'

export const MAX_MUSIC_BYTES = 60 * 1024 * 1024
const ID = /^[A-Za-z0-9_-]{6,40}$/

/** Format am Dateianfang erkennen (nicht an Endung oder Content-Type). */
export function detectFormat(k: Buffer): { mime: string; endung: string } | null {
  const s = (a: number, b: number) => k.subarray(a, b).toString('latin1')
  if (s(0, 3) === 'ID3' || (k[0] === 0xff && (k[1]! & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', endung: 'mp3' }
  if (s(0, 4) === 'OggS') return { mime: 'audio/ogg', endung: 'ogg' }
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return { mime: 'audio/wav', endung: 'wav' }
  if (s(4, 8) === 'ftyp') return { mime: 'audio/mp4', endung: 'm4a' }
  if (s(0, 4) === 'fLaC') return { mime: 'audio/flac', endung: 'flac' }
  return null
}

/** Musik vor einem Kampf auf der Erkundungskarte (E-132). */
interface PreCombat {
  titel: string
  position: number
  lief: boolean
  wiederholen: MusicState['wiederholen']
}

export class MusicService {
  status: MusicState
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private db: Database,
    readonly dir: string,
    /** Wird nach jeder Änderung aufgerufen (an alle senden). */
    private changed: () => void,
    private now: () => number = Date.now,
    private random: () => number = Math.random,
  ) {
    mkdirSync(dir, { recursive: true })
    const saved = db.config('musik_zustand')
    this.status = saved ? { ...silentMusic(), ...(JSON.parse(saved) as MusicState) } : silentMusic()
    if (this.status.titel && !this.trackTitle().some((t) => t.id === this.status.titel))
      this.status = { ...silentMusic(), wiederholen: this.status.wiederholen, zufall: this.status.zufall }
    this.plan()
  }

  trackTitle(): MusicTrack[] {
    return this.db.musicList()
  }

  /** Datei eines Titels (oder undefined). */
  file(id: string): { pfad: string; mime: string; groesse: number } | undefined {
    if (!ID.test(id)) return undefined
    const t = this.trackTitle().find((x) => x.id === id)
    if (!t) return undefined
    const path = join(this.dir, `${id}.${detectExtension(t.mime)}`)
    return existsSync(path) ? { pfad: path, mime: t.mime, groesse: statSync(path).size } : undefined
  }

  /** Hochladen: Strom in eine Hilfsdatei, Größe begrenzen, Format prüfen, dann übernehmen. */
  async upload(stream: Readable, meta: { name: string; liste: string; dauer: number }): Promise<MusicTrack | string> {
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
    renameSync(tmp, join(this.dir, `${id}.${format.endung}`))
    const list = meta.liste.trim().slice(0, 40) || 'Allgemein'
    const pos = this.trackTitle().filter((t) => t.liste === list).length
    const t: MusicTrack = {
      id,
      name: meta.name.trim().slice(0, 80) || 'Ohne Titel',
      liste: list,
      dauer: Number.isFinite(meta.dauer) && meta.dauer > 0 && meta.dauer < 24 * 3600 ? meta.dauer : 0,
      pos,
      mime: format.mime,
      groesse: size,
    }
    this.db.createMusic(t)
    this.changed()
    return t
  }

  change(id: string, p: { name?: unknown; liste?: unknown; pos?: unknown }): string | null {
    const patch: Partial<Pick<MusicTrack, 'name' | 'liste' | 'pos'>> = {}
    if (typeof p.name === 'string' && p.name.trim()) patch.name = p.name.trim().slice(0, 80)
    if (typeof p.liste === 'string' && p.liste.trim()) patch.liste = p.liste.trim().slice(0, 40)
    if (typeof p.pos === 'number' && Number.isInteger(p.pos)) patch.pos = p.pos
    if (!this.db.changeMusic(id, patch)) return 'Diesen Titel gibt es nicht.'
    this.changed()
    return null
  }

  remove(id: string): boolean {
    const d = this.file(id)
    if (!this.db.deleteMusic(id)) return false
    if (d) unlinkSync(d.pfad)
    if (this.status.titel === id) this.set({ ...this.status, titel: null, start: null, position: 0 })
    else this.changed()
    return true
  }

  /**
   * Musik einer Begegnung starten (E-125): fester Titel in Schleife, sonst die Liste
   * (erster Titel, bei Zufall ein beliebiger) mit Wiederholen der Liste. Fehlertext oder null.
   */
  startEncounter(m: { titel?: string | undefined; liste?: string | undefined }): string | null {
    const all = this.trackTitle()
    const now = this.now()
    if (m.titel && all.some((t) => t.id === m.titel)) return this.set({ ...this.status, titel: m.titel, start: now, position: 0, wiederholen: 'titel' })
    const list = all.filter((t) => t.liste === m.liste).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))
    if (!list.length) return 'Die Musik dieser Begegnung gibt es nicht (mehr).'
    const t = this.status.zufall ? list[Math.min(list.length - 1, Math.floor(this.random() * list.length))]! : list[0]!
    return this.set({ ...this.status, titel: t.id, start: now, position: 0, wiederholen: 'liste' })
  }

  /**
   * Erkundung (E-132): Was vor dem Kampf lief, merken (Titel, Position, lief es?), damit es nach dem Kampf
   * weitergeht. Übersteht einen Neustart (Konfiguration).
   */
  rememberPreCombat() {
    const z = this.status
    const v: PreCombat | null = z.titel
      ? { titel: z.titel, position: z.start === null ? z.position : musicPosition(z, this.now()), lief: z.start !== null, wiederholen: z.wiederholen }
      : null
    this.db.setConfig('musik_vor_kampf', JSON.stringify(v))
  }

  /** Nach dem Kampf in der Erkundung: die gemerkte Musik dort fortsetzen, wo sie war (ohne gemerkte Musik: Stille). */
  resumePreCombat(): string | null {
    const raw = this.db.config('musik_vor_kampf')
    this.db.setConfig('musik_vor_kampf', 'null')
    const v = raw ? (JSON.parse(raw) as PreCombat | null) : null
    if (!v || !this.trackTitle().some((t) => t.id === v.titel)) return this.action({ art: 'stopp' })
    const now = this.now()
    return this.set({
      ...this.status,
      titel: v.titel,
      wiederholen: v.wiederholen,
      start: v.lief ? now - v.position * 1000 : null,
      position: v.lief ? 0 : v.position,
    })
  }

  /** Steuerung durch die SL. Gibt einen Fehlertext zurück oder null. */
  action(a: MusicAction): string | null {
    const z = this.status
    const list = this.trackTitle()
    const now = this.now()
    switch (a?.art) {
      case 'spielen':
        if (!list.some((t) => t.id === a.titel)) return 'Diesen Titel gibt es nicht.'
        return this.set({ ...z, titel: a.titel, start: now, position: 0 })
      case 'pause':
        if (!z.titel || z.start === null) return null
        return this.set({ ...z, start: null, position: musicPosition(z, now) })
      case 'fortsetzen':
        if (!z.titel) {
          const firstOne = list[0]
          return firstOne ? this.set({ ...z, titel: firstOne.id, start: now, position: 0 }) : 'Noch keine Musik hochgeladen.'
        }
        if (z.start !== null) return null
        return this.set({ ...z, start: now - z.position * 1000 })
      case 'naechster': {
        const act = list.find((t) => t.id === z.titel)
        const n = act ? nextTrack(list, act, z, this.random(), false) : list[0]
        return n ? this.set({ ...z, titel: n.id, start: now, position: 0 }) : 'Noch keine Musik hochgeladen.'
      }
      case 'stopp':
        return this.set({ ...z, titel: null, start: null, position: 0 })
      case 'springen': {
        if (!z.titel || !Number.isFinite(a.position) || a.position < 0) return 'Ungültige Position.'
        return this.set(z.start === null ? { ...z, position: a.position } : { ...z, start: now - a.position * 1000 })
      }
      case 'wiederholen':
        if (!['liste', 'titel', 'aus'].includes(a.modus)) return 'Unbekannter Modus.'
        return this.set({ ...z, wiederholen: a.modus })
      case 'zufall':
        return this.set({ ...z, zufall: !!a.an })
      default:
        return 'Unbekannte Musik-Aktion.'
    }
  }

  /** Neuen Zustand übernehmen, speichern, an alle senden, nächsten Titel planen. */
  private set(z: MusicState): null {
    this.status = z
    this.db.setConfig('musik_zustand', JSON.stringify(z))
    this.plan()
    this.changed()
    return null
  }

  /** Am Ende des Titels automatisch weiter (E-77). */
  private plan() {
    clearTimeout(this.timer)
    const z = this.status
    if (!z.titel || z.start === null) return
    const t = this.trackTitle().find((x) => x.id === z.titel)
    if (!t || t.dauer <= 0) return
    const rest = z.start + t.dauer * 1000 - this.now()
    this.timer = setTimeout(() => this.trackEnd(), Math.max(0, rest))
    this.timer.unref?.()
  }

  private trackEnd() {
    const z = this.status
    const list = this.trackTitle()
    const act = list.find((t) => t.id === z.titel)
    if (!act) return
    const n = nextTrack(list, act, z, this.random(), true)
    this.set(n ? { ...z, titel: n.id, start: this.now(), position: 0 } : { ...z, titel: null, start: null, position: 0 })
  }

  end() {
    clearTimeout(this.timer)
  }

  /** Datei (ganz oder Bereich) als Strom, für Range-Anfragen. */
  stream(path: string, area?: { start: number; end: number }) {
    return createReadStream(path, area)
  }
}

const detectExtension = (mime: string) =>
  ({ 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'audio/flac': 'flac' })[mime] ?? 'bin'
