import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { upcastJson } from '@faden/content/migrations'
import { detectImage, findMedia, IMAGE_FORMATS, receiveUpload, removeMedia, removeStaleUploads, type ImageExtension, type MediaFile } from './mediaStore.ts'
import { MAX_CRIT_IMAGE_BYTES, validateCritAnimations, type CritAnimations, type CritAnimationsResponse, type CritAnimationImage } from '@faden/shared'

const IMAGE_ID = /^[a-z0-9_-]{1,60}$/
const FILE = /^([a-z0-9_-]{1,60})\.(png|jpg|webp|gif)$/

export class CritAnimationService {
  private animations: CritAnimations = { types: {}, weapons: {} }

  constructor(
    readonly dir: string,
    private changed: () => void = () => {},
  ) {
    mkdirSync(dir, { recursive: true })
    removeStaleUploads(dir)
    const path = join(dir, 'presets.json')
    if (!existsSync(path)) return
    try {
      // Files saved before the English rename have German fields (typen, stil …); upcasting English ones changes nothing
      const check = validateCritAnimations(upcastJson(JSON.parse(readFileSync(path, 'utf8'))))
      if ('error' in check) throw new Error(check.error)
      this.animations = check.animations
    } catch (err) {
      throw new Error(`Kritische Animationen konnten nicht geladen werden: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  answer(): CritAnimationsResponse {
    return { ...this.animations, images: this.imageList() }
  }

  imageList(): CritAnimationImage[] {
    return readdirSync(this.dir)
      .map((file) => ({ file, hits: FILE.exec(file) }))
      .filter((x): x is { file: string; hits: RegExpExecArray } => !!x.hits)
      .map(({ file, hits }) => ({
        id: hits[1]!,
        v: Math.round(statSync(join(this.dir, file)).mtimeMs),
        mime: IMAGE_FORMATS[hits[2] as ImageExtension],
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  file(id: string): MediaFile | undefined {
    return IMAGE_ID.test(id) ? findMedia(this.dir, id, IMAGE_FORMATS) : undefined
  }

  async saveImage(id: string, stream: Readable): Promise<string | null> {
    if (!IMAGE_ID.test(id)) return 'Ungültige Bild-ID.'
    const r = await receiveUpload(stream, { dir: this.dir, name: id, maxBytes: MAX_CRIT_IMAGE_BYTES, formats: IMAGE_FORMATS, detect: detectImage })
    if (!r.ok)
      return r.reason === 'tooLarge'
        ? `Das Bild ist größer als ${MAX_CRIT_IMAGE_BYTES / 1024 / 1024} MB.`
        : r.reason === 'empty'
          ? 'Das Bild ist leer.'
          : 'Unterstützt werden PNG, JPEG, WebP und GIF.'
    this.changed()
    return null
  }

  deleteImage(id: string): string | null {
    if (!IMAGE_ID.test(id)) return 'Ungültige Bild-ID.'
    if ([...Object.values(this.animations.types), ...Object.values(this.animations.weapons)].some((preset) => preset?.imageId === id)) {
      return 'Das Bild wird noch in einer Animation verwendet. Entferne zuerst das Element oder ändere die Animation.'
    }
    if (!this.file(id)) return 'Bild nicht gefunden.'
    removeMedia(this.dir, id, IMAGE_FORMATS)
    this.changed()
    return null
  }

  async save(value: unknown): Promise<string | null> {
    const check = validateCritAnimations(value)
    if ('error' in check) return check.error
    for (const preset of [...Object.values(check.animations.types), ...Object.values(check.animations.weapons)]) {
      if (preset?.imageId && !this.file(preset.imageId)) return `Das Bild „${preset.imageId}“ ist nicht verfügbar.`
    }
    const path = join(this.dir, 'presets.json')
    const temp = `${path}.upload`
    try {
      await writeFile(temp, JSON.stringify(check.animations, null, 2), 'utf8')
      renameSync(temp, path)
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
    this.animations = check.animations
    this.changed()
    return null
  }
}
