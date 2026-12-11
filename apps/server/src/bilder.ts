/**
 * Bilder für die Kampfszene (E-81): je Figur bzw. Gegnervorlage ein Bild in daten/bilder/.
 * Schlüssel: „figur_<id>“, „gegner_<vorlage>“, „karte_<id>“ (Kartenbild, E-105) oder „szene_<id>“ (E-102)
 * – zugleich Dateiname, daher nur a–z, 0–9, _.
 */
import { createReadStream, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { randomBytes } from 'node:crypto'
import { streamToFile } from './upload.ts'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const IMAGE_KEY = /^(krit_figur|krit_gegner|figur|gegner|karte|szene)_[a-z0-9_]{1,60}$/

const FORMATE = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as const
type Extension = keyof typeof FORMATE

/** Format am Dateianfang (SVG bewusst nicht: könnte Skripte enthalten). */
export function detectImage(k: Buffer): Extension | null {
  if (k.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (k[0] === 0xff && k[1] === 0xd8 && k[2] === 0xff) return 'jpg'
  if (k.subarray(0, 4).toString('latin1') === 'RIFF' && k.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  if (k.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif'
  return null
}

export class ImageService {
  constructor(
    readonly dir: string,
    private changed: () => void,
  ) {
    mkdirSync(dir, { recursive: true })
  }

  /** Schlüssel → Version (Änderungszeit), damit Browser ein neues Bild neu laden. */
  list(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const f of readdirSync(this.dir)) {
      const m = /^(.+)\.(png|jpg|webp|gif)$/.exec(f)
      if (m && IMAGE_KEY.test(m[1]!)) out[m[1]!] = Math.round(statSync(join(this.dir, f)).mtimeMs)
    }
    return out
  }

  file(key: string): { pfad: string; mime: string; groesse: number } | undefined {
    if (!IMAGE_KEY.test(key)) return undefined
    for (const e of Object.keys(FORMATE) as Extension[]) {
      const path = join(this.dir, `${key}.${e}`)
      if (existsSync(path)) return { pfad: path, mime: FORMATE[e], groesse: statSync(path).size }
    }
    return undefined
  }

  async save(key: string, stream: Readable): Promise<string | null> {
    if (!IMAGE_KEY.test(key)) return 'Ungültiger Schlüssel.'
    // Random suffix: two simultaneous uploads for the same key must not share a temp file.
    const tmp = join(this.dir, `${key}.${randomBytes(6).toString('hex')}.upload`)
    const { tooLarge } = await streamToFile(stream, tmp, MAX_IMAGE_BYTES)
    const away = () => existsSync(tmp) && unlinkSync(tmp)
    if (tooLarge) return `Das Bild ist größer als ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`
    const fh = await open(tmp, 'r')
    const head = Buffer.alloc(16)
    await fh.read(head, 0, 16, 0)
    await fh.close()
    const extension = detectImage(head)
    if (!extension) return (away(), 'Das ist kein unterstütztes Bild (PNG, JPEG, WebP, GIF).')
    this.removeQuietly(key)
    renameSync(tmp, join(this.dir, `${key}.${extension}`))
    this.changed()
    return null
  }

  private removeQuietly(key: string) {
    for (const e of Object.keys(FORMATE)) {
      const p = join(this.dir, `${key}.${e}`)
      if (existsSync(p)) unlinkSync(p)
    }
  }

  remove(key: string): boolean {
    if (!this.file(key)) return false
    this.removeQuietly(key)
    this.changed()
    return true
  }

  stream(path: string) {
    return createReadStream(path)
  }
}
