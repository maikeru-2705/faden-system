/**
 * Eigene Klangdateien (E-92): Dateien in `daten/klaenge/` ersetzen die synthetischen Klangeffekte.
 * Die SL kann Klangdateien über Einstellungen hochladen; bestehende Dateien im Datenordner bleiben kompatibel.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable } from 'node:stream'

const MIME: Record<string, string> = { ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', webm: 'audio/webm' }
const PATTERN = /^([a-z]+(?:_[a-z]+)*)(?:-(\d+))?\.(ogg|mp3|wav|m4a|flac|webm)$/
export const MAX_SOUND_BYTES = 10 * 1024 * 1024
export const SOUND_NAMES = [
  'kampf_start',
  'zielansage',
  'schlag',
  'schlag_schwert',
  'schlag_lanze',
  'schlag_axt',
  'schlag_bogen',
  'schlag_faust',
  'schlag_wunschmagie',
  'schlag_willensmagie',
  'schlag_stab',
  'treffer',
  'krit',
  'krit_ansage',
  'krit_aufladen',
  'verfehlt',
  'faellt',
  'phase_spieler',
  'phase_gegner',
  'menue',
  'waehlen',
  'zurueck',
  'schritt',
  'heilen',
  'tuer',
  'verstaerkung',
  'hinweis',
  'aufstieg',
  'sieg',
  'niederlage',
] as const
export type SoundName = (typeof SOUND_NAMES)[number]

export interface SoundFile {
  datei: string
  klang: string
  /** Änderungszeit, damit der Browser nach dem Austausch neu lädt. */
  v: number
}

export class SoundService {
  constructor(
    private dir: string,
    private changed: () => void = () => {},
  ) {
    mkdirSync(dir, { recursive: true })
  }

  list(): SoundFile[] {
    if (!existsSync(this.dir)) return []
    return readdirSync(this.dir)
      .map((file) => ({ datei: file, m: PATTERN.exec(file.toLowerCase()) }))
      .filter((x): x is { datei: string; m: RegExpExecArray } => !!x.m)
      .map(({ datei: file, m }) => ({ datei: file, klang: m[1]!, v: Math.round(statSync(join(this.dir, file)).mtimeMs) }))
      .sort((a, b) => a.datei.localeCompare(b.datei))
  }

  /** Nur Dateien aus der Liste (kein Pfad von außen). */
  file(name: string): { pfad: string; mime: string; groesse: number } | undefined {
    const entry = this.list().find((k) => k.datei === name)
    if (!entry) return undefined
    const path = join(this.dir, entry.datei)
    return { pfad: path, mime: MIME[entry.datei.split('.').pop()!.toLowerCase()]!, groesse: statSync(path).size }
  }

  stream(path: string) {
    return createReadStream(path)
  }

  async save(sound: string, stream: Readable): Promise<string | null> {
    if (!(SOUND_NAMES as readonly string[]).includes(sound)) return 'Unbekannter Klang.'
    const parts: Buffer[] = []
    let size = 0
    for await (const part of stream) {
      const buffer = Buffer.isBuffer(part) ? part : Buffer.from(part)
      size += buffer.length
      if (size > MAX_SOUND_BYTES) return `Die Datei ist größer als ${MAX_SOUND_BYTES / 1024 / 1024} MB.`
      parts.push(buffer)
    }
    if (!size) return 'Die Datei ist leer.'
    const data = Buffer.concat(parts)
    const format = detectSoundFormat(data)
    if (!format) return 'Das ist keine unterstützte Audiodatei (MP3, OGG, WAV, M4A, FLAC, WebM).'
    const target = join(this.dir, `${sound}.${format.endung}`)
    const temp = `${target}.upload`
    try {
      await new Promise<void>((resolve, reject) => {
        const off = createWriteStream(temp)
        off.on('error', reject)
        off.on('finish', resolve)
        off.end(data)
      })
      this.removeQuietly(sound)
      renameSync(temp, target)
      this.changed()
      return null
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
  }

  remove(sound: string): boolean {
    if (!(SOUND_NAMES as readonly string[]).includes(sound)) return false
    const existing = this.list().some((k) => k.klang === sound)
    if (!existing) return false
    this.removeQuietly(sound)
    this.changed()
    return true
  }

  private removeQuietly(sound: string) {
    for (const { datei: file } of this.list().filter((k) => k.klang === sound)) unlinkSync(join(this.dir, file))
  }
}

function detectSoundFormat(data: Buffer): { mime: string; endung: string } | null {
  const s = (a: number, b: number) => data.subarray(a, b).toString('latin1')
  if (s(0, 3) === 'ID3' || (data[0] === 0xff && (data[1]! & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', endung: 'mp3' }
  if (s(0, 4) === 'OggS') return { mime: 'audio/ogg', endung: 'ogg' }
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return { mime: 'audio/wav', endung: 'wav' }
  if (s(4, 8) === 'ftyp') return { mime: 'audio/mp4', endung: 'm4a' }
  if (s(0, 4) === 'fLaC') return { mime: 'audio/flac', endung: 'flac' }
  if (data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { mime: 'audio/webm', endung: 'webm' }
  return null
}
