import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { MAX_CRIT_IMAGE_BYTES, validateCritAnimations, type CritAnimations, type CritAnimationsResponse, type CritAnimationImage } from '@faden/shared'

const FORMATE = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as const
type Extension = keyof typeof FORMATE
const IMAGE_ID = /^[a-z0-9_-]{1,60}$/
const FILE = /^([a-z0-9_-]{1,60})\.(png|jpg|webp|gif)$/

export function detectCritImage(data: Buffer): Extension | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg'
  if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  if (data.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif'
  return null
}

export class CritAnimationService {
  private animations: CritAnimations = { typen: {}, waffen: {} }

  constructor(
    readonly dir: string,
    private changed: () => void = () => {},
  ) {
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'presets.json')
    if (!existsSync(path)) return
    try {
      const check = validateCritAnimations(JSON.parse(readFileSync(path, 'utf8')))
      if ('fehler' in check) throw new Error(check.fehler)
      this.animations = check.animationen
    } catch (err) {
      throw new Error(`Kritische Animationen konnten nicht geladen werden: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  answer(): CritAnimationsResponse {
    return { ...this.animations, bilder: this.imageList() }
  }

  imageList(): CritAnimationImage[] {
    return readdirSync(this.dir)
      .map((file) => ({ datei: file, treffer: FILE.exec(file) }))
      .filter((x): x is { datei: string; treffer: RegExpExecArray } => !!x.treffer)
      .map(({ datei: file, treffer: hits }) => ({
        id: hits[1]!,
        v: Math.round(statSync(join(this.dir, file)).mtimeMs),
        mime: FORMATE[hits[2] as Extension],
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  file(id: string): { pfad: string; mime: string; groesse: number } | undefined {
    if (!IMAGE_ID.test(id)) return undefined
    for (const [extension, mime] of Object.entries(FORMATE) as Array<[Extension, string]>) {
      const path = join(this.dir, `${id}.${extension}`)
      if (existsSync(path)) return { pfad: path, mime, groesse: statSync(path).size }
    }
    return undefined
  }

  stream(path: string) {
    return createReadStream(path)
  }

  async saveImage(id: string, stream: Readable): Promise<string | null> {
    if (!IMAGE_ID.test(id)) return 'Ungültige Bild-ID.'
    const parts: Buffer[] = []
    let size = 0
    for await (const part of stream) {
      const buffer = Buffer.isBuffer(part) ? part : Buffer.from(part)
      size += buffer.length
      if (size > MAX_CRIT_IMAGE_BYTES) return `Das Bild ist größer als ${MAX_CRIT_IMAGE_BYTES / 1024 / 1024} MB.`
      parts.push(buffer)
    }
    if (size === 0) return 'Das Bild ist leer.'
    const data = Buffer.concat(parts)
    const extension = detectCritImage(data)
    if (!extension) return 'Unterstützt werden PNG, JPEG, WebP und GIF.'
    const target = join(this.dir, `${id}.${extension}`)
    const temp = `${target}.upload`
    try {
      await new Promise<void>((resolve, reject) => {
        const off = createWriteStream(temp)
        off.on('error', reject)
        off.on('finish', resolve)
        off.end(data)
      })
      this.deleteImageQuietly(id)
      renameSync(temp, target)
      this.changed()
      return null
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
  }

  deleteImage(id: string): string | null {
    if (!IMAGE_ID.test(id)) return 'Ungültige Bild-ID.'
    if ([...Object.values(this.animations.typen), ...Object.values(this.animations.waffen)].some((preset) => preset?.bildId === id)) {
      return 'Das Bild wird noch in einer Animation verwendet. Entferne zuerst das Element oder ändere die Animation.'
    }
    if (!this.file(id)) return 'Bild nicht gefunden.'
    this.deleteImageQuietly(id)
    this.changed()
    return null
  }

  async save(value: unknown): Promise<string | null> {
    const check = validateCritAnimations(value)
    if ('fehler' in check) return check.fehler
    for (const preset of [...Object.values(check.animationen.typen), ...Object.values(check.animationen.waffen)]) {
      if (preset?.bildId && !this.file(preset.bildId)) return `Das Bild „${preset.bildId}“ ist nicht verfügbar.`
    }
    const path = join(this.dir, 'presets.json')
    const temp = `${path}.upload`
    try {
      await writeFile(temp, JSON.stringify(check.animationen, null, 2), 'utf8')
      renameSync(temp, path)
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
    this.animations = check.animationen
    this.changed()
    return null
  }

  private deleteImageQuietly(id: string) {
    for (const extension of Object.keys(FORMATE) as Extension[]) {
      const path = join(this.dir, `${id}.${extension}`)
      if (existsSync(path)) unlinkSync(path)
    }
  }
}
