/**
 * Images for the battle scene (E-81): one image per character or enemy template in data/images/.
 * Keys: "figur_<id>", "gegner_<vorlage>", "karte_<id>" (map image, E-105) or "szene_<id>" (E-102)
 * – also the file name, hence only a–z, 0–9, _.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { IMAGE_SIZES, UPLOAD_KEY, type ImageSize } from '@faden/shared'
import sharp from 'sharp'
import { detectImage, findMedia, IMAGE_FORMATS, receiveUpload, removeMedia, removeStaleUploads, type MediaFile } from './mediaStore.ts'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const IMAGE_KEY = UPLOAD_KEY

/** Smaller versions live in this subfolder as <key>.<size>.webp, made on first request. */
const SIZES_DIR = 'sizes'

export class ImageService {
  /** Versions being made right now, so two requests at once share one conversion. */
  private making = new Map<string, Promise<MediaFile | undefined>>()

  constructor(
    readonly dir: string,
    private changed: () => void,
  ) {
    mkdirSync(dir, { recursive: true })
    removeStaleUploads(dir)
    if (existsSync(join(dir, SIZES_DIR))) removeStaleUploads(join(dir, SIZES_DIR))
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

  /**
   * A smaller version (WebP, longest side at most IMAGE_SIZES[size], never enlarged). Made on first request
   * and kept until the original changes. Falls back to the original for GIFs (they may be animated) and for
   * files that cannot be decoded.
   */
  async sized(key: string, size: ImageSize): Promise<MediaFile | undefined> {
    const original = this.file(key)
    if (!original || original.mime === 'image/gif') return original
    const dir = join(this.dir, SIZES_DIR)
    const path = join(dir, `${key}.${size}.webp`)
    if (existsSync(path) && statSync(path).mtimeMs >= statSync(original.path).mtimeMs) return { path, mime: 'image/webp', size: statSync(path).size }
    let job = this.making.get(path)
    if (!job) {
      job = (async () => {
        try {
          mkdirSync(dir, { recursive: true })
          const temp = `${path}.${randomBytes(6).toString('hex')}.upload`
          const box = IMAGE_SIZES[size]
          await sharp(original.path).rotate().resize({ width: box, height: box, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(temp)
          renameSync(temp, path)
          return { path, mime: 'image/webp', size: statSync(path).size }
        } catch {
          return original
        } finally {
          this.making.delete(path)
        }
      })()
      this.making.set(path, job)
    }
    return job
  }

  private removeSizes(key: string) {
    const dir = join(this.dir, SIZES_DIR)
    if (!existsSync(dir)) return
    for (const f of readdirSync(dir)) if (f.startsWith(`${key}.`)) rmSync(join(dir, f), { force: true })
  }

  async save(key: string, stream: Readable): Promise<string | null> {
    if (!IMAGE_KEY.test(key)) return 'Ungültiger Schlüssel.'
    const r = await receiveUpload(stream, { dir: this.dir, name: key, maxBytes: MAX_IMAGE_BYTES, formats: IMAGE_FORMATS, detect: detectImage })
    if (!r.ok)
      return r.reason === 'tooLarge'
        ? `Das Bild ist größer als ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`
        : 'Das ist kein unterstütztes Bild (PNG, JPEG, WebP, GIF).'
    this.removeSizes(key)
    this.changed()
    return null
  }

  remove(key: string): boolean {
    if (!this.file(key)) return false
    removeMedia(this.dir, key, IMAGE_FORMATS)
    this.removeSizes(key)
    this.changed()
    return true
  }
}
