/**
 * Images for the battle scene (E-81): one image per character or enemy template in data/images/.
 * Keys: "figur_<id>", "gegner_<vorlage>", "karte_<id>" (map image, E-105) or "szene_<id>" (E-102)
 * – also the file name, hence only a–z, 0–9, _.
 */
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { UPLOAD_KEY } from '@faden/shared'
import { detectImage, findMedia, IMAGE_FORMATS, receiveUpload, removeMedia, removeStaleUploads, type MediaFile } from './mediaStore.ts'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const IMAGE_KEY = UPLOAD_KEY

export class ImageService {
  constructor(
    readonly dir: string,
    private changed: () => void,
  ) {
    mkdirSync(dir, { recursive: true })
    removeStaleUploads(dir)
  }

  /** Key → version (modification time), so browsers reload a new image. */
  list(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const f of readdirSync(this.dir)) {
      const m = /^(.+)\.(png|jpg|webp|gif)$/.exec(f)
      if (m && IMAGE_KEY.test(m[1]!)) out[m[1]!] = Math.round(statSync(join(this.dir, f)).mtimeMs)
    }
    return out
  }

  file(key: string): MediaFile | undefined {
    return IMAGE_KEY.test(key) ? findMedia(this.dir, key, IMAGE_FORMATS) : undefined
  }

  async save(key: string, stream: Readable): Promise<string | null> {
    if (!IMAGE_KEY.test(key)) return 'Ungültiger Schlüssel.'
    const r = await receiveUpload(stream, { dir: this.dir, name: key, maxBytes: MAX_IMAGE_BYTES, formats: IMAGE_FORMATS, detect: detectImage })
    if (!r.ok)
      return r.reason === 'tooLarge'
        ? `Das Bild ist größer als ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`
        : 'Das ist kein unterstütztes Bild (PNG, JPEG, WebP, GIF).'
    this.changed()
    return null
  }

  remove(key: string): boolean {
    if (!this.file(key)) return false
    removeMedia(this.dir, key, IMAGE_FORMATS)
    this.changed()
    return true
  }
}
