/**
 * Custom sound files (E-92): files in `daten/klaenge/` replace the synthetic sound effects.
 * The GM can upload sound files via settings; existing files in the data folder stay compatible.
 */
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { SOUND_NAMES, soundName } from '@faden/shared'
import { AUDIO_FORMATS, detectAudio, receiveUpload, removeStaleUploads, type AudioExtension, type MediaFile } from './mediaStore.ts'

const PATTERN = /^([a-z]+(?:_[a-z]+)*)(?:-(\d+))?\.(ogg|mp3|wav|m4a|flac|webm)$/
export const MAX_SOUND_BYTES = 10 * 1024 * 1024
export { SOUND_NAMES, type SoundName } from '@faden/shared'

export interface SoundFile {
  file: string
  sound: string
  /** Modification time, so the browser reloads after the replacement. */
  v: number
}

export class SoundService {
  constructor(
    private dir: string,
    private changed: () => void = () => {},
  ) {
    mkdirSync(dir, { recursive: true })
    removeStaleUploads(dir)
  }

  list(): SoundFile[] {
    if (!existsSync(this.dir)) return []
    return (
      readdirSync(this.dir)
        .map((file) => ({ file, sound: soundName(PATTERN.exec(file.toLowerCase())?.[1] ?? '') }))
        // Files named before the English rename (`treffer.ogg`) count for the renamed sound (`hit`)
        .filter((x): x is { file: string; sound: NonNullable<typeof x.sound> } => !!x.sound)
        .map(({ file, sound }) => ({ file, sound, v: Math.round(statSync(join(this.dir, file)).mtimeMs) }))
        .sort((a, b) => a.file.localeCompare(b.file))
    )
  }

  /** Only files from the list (no path from outside). */
  file(name: string): MediaFile | undefined {
    const entry = this.list().find((k) => k.file === name)
    if (!entry) return undefined
    const path = join(this.dir, entry.file)
    return { path, mime: AUDIO_FORMATS[entry.file.split('.').pop()!.toLowerCase() as AudioExtension], size: statSync(path).size }
  }

  async save(sound: string, stream: Readable): Promise<string | null> {
    if (!(SOUND_NAMES as readonly string[]).includes(sound)) return 'Unbekannter Klang.'
    // The old file of this sound may be a variant or an old German name, so the list decides what goes
    const r = await receiveUpload(stream, {
      dir: this.dir,
      name: sound,
      maxBytes: MAX_SOUND_BYTES,
      formats: AUDIO_FORMATS,
      detect: detectAudio,
      removeOld: () => this.removeQuietly(sound),
    })
    if (!r.ok)
      return r.reason === 'tooLarge'
        ? `Die Datei ist größer als ${MAX_SOUND_BYTES / 1024 / 1024} MB.`
        : r.reason === 'empty'
          ? 'Die Datei ist leer.'
          : 'Das ist keine unterstützte Audiodatei (MP3, OGG, WAV, M4A, FLAC, WebM).'
    this.changed()
    return null
  }

  remove(sound: string): boolean {
    if (!(SOUND_NAMES as readonly string[]).includes(sound)) return false
    const existing = this.list().some((k) => k.sound === sound)
    if (!existing) return false
    this.removeQuietly(sound)
    this.changed()
    return true
  }

  private removeQuietly(sound: string) {
    for (const { file } of this.list().filter((k) => k.sound === sound)) unlinkSync(join(this.dir, file))
  }
}
