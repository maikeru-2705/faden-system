/**
 * Shared file handling for uploaded media (images, sounds, music, crit images): format detection from the
 * first bytes, streaming an upload into a temp file with a size limit, and swapping it in under its final name.
 */
import { createWriteStream, existsSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import { open, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { Readable } from 'node:stream'

/** Image formats by file extension. Deliberately no SVG: it could contain scripts. */
export const IMAGE_FORMATS = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as const
export type ImageExtension = keyof typeof IMAGE_FORMATS
/** Audio formats by file extension. */
export const AUDIO_FORMATS = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', webm: 'audio/webm' } as const
export type AudioExtension = keyof typeof AUDIO_FORMATS

/** Image format from the start of the file (not from the name or the content type). */
export function detectImage(head: Buffer): ImageExtension | null {
  const s = (a: number, b: number) => head.subarray(a, b).toString('latin1')
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg'
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return 'webp'
  if (s(0, 4) === 'GIF8') return 'gif'
  return null
}

/** Audio format from the start of the file. */
export function detectAudio(head: Buffer): AudioExtension | null {
  const s = (a: number, b: number) => head.subarray(a, b).toString('latin1')
  if (s(0, 3) === 'ID3' || (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0)) return 'mp3'
  if (s(0, 4) === 'OggS') return 'ogg'
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return 'wav'
  if (s(4, 8) === 'ftyp') return 'm4a'
  if (s(0, 4) === 'fLaC') return 'flac'
  if (head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'webm'
  return null
}

export interface MediaFile {
  path: string
  mime: string
  size: number
}

/** The stored file `<dir>/<name>.<extension>` in one of the given formats, if there is one. */
export function findMedia(dir: string, name: string, formats: Readonly<Record<string, string>>): MediaFile | undefined {
  for (const [extension, mime] of Object.entries(formats)) {
    const path = join(dir, `${name}.${extension}`)
    if (existsSync(path)) return { path, mime, size: statSync(path).size }
  }
  return undefined
}

/** Removes `<dir>/<name>.<extension>` in every given format. */
export function removeMedia(dir: string, name: string, formats: Readonly<Record<string, string>>): void {
  for (const extension of Object.keys(formats)) {
    const path = join(dir, `${name}.${extension}`)
    if (existsSync(path)) unlinkSync(path)
  }
}

/**
 * Removes temp files that an interrupted upload left behind. Only call this at startup, when no upload is
 * running.
 */
export function removeStaleUploads(dir: string): void {
  for (const f of readdirSync(dir)) if (f.endsWith('.upload')) rmSync(join(dir, f), { force: true })
}

export type UploadResult<E extends string> = { ok: true; extension: E; size: number } | { ok: false; reason: 'tooLarge' | 'empty' | 'format' }

/**
 * Receives an upload as `<dir>/<name>.<extension>`: streams it into a temp file (random suffix, so two
 * uploads for the same name never share one), checks size and format, removes the previous file (by default
 * in any of the formats, or with `removeOld`) and renames the temp file. Nothing is left behind on a rejection.
 */
export async function receiveUpload<E extends string>(
  stream: Readable,
  {
    dir,
    name,
    maxBytes,
    formats,
    detect,
    removeOld = () => removeMedia(dir, name, formats),
  }: { dir: string; name: string; maxBytes: number; formats: Readonly<Record<E, string>>; detect: (head: Buffer) => string | null; removeOld?: () => void },
): Promise<UploadResult<E>> {
  const temp = join(dir, `${name}.${randomBytes(6).toString('hex')}.upload`)
  const { size, tooLarge } = await streamToFile(stream, temp, maxBytes)
  if (tooLarge) return { ok: false, reason: 'tooLarge' }
  try {
    if (size === 0) return { ok: false, reason: 'empty' }
    const head = Buffer.alloc(16)
    const file = await open(temp, 'r')
    try {
      await file.read(head, 0, 16, 0)
    } finally {
      await file.close()
    }
    const found = detect(head)
    // Only formats this kind of media accepts (music, for example, takes no WebM)
    if (!found || !Object.hasOwn(formats, found)) return { ok: false, reason: 'format' }
    const extension = found as E
    removeOld()
    renameSync(temp, join(dir, `${name}.${extension}`))
    return { ok: true, extension, size }
  } finally {
    await rm(temp, { force: true })
  }
}

/**
 * Streams a request body into a temp file with a size limit.
 *
 * Writes chunk by chunk with back-pressure instead of `pipe()`. Unpiping from inside a `data` handler
 * still delivers the current chunk to the already-ended file stream ("write after end").
 * An oversized body is drained but not written, so the client still gets a proper error response.
 * Resolves only after the temp file is closed. On a failure or an oversized upload the temp file is removed.
 */

export interface StreamToFileResult {
  /** Bytes received (also counts the drained remainder of an oversized upload). */
  size: number
  tooLarge: boolean
}

export async function streamToFile(source: Readable, path: string, maxBytes: number): Promise<StreamToFileResult> {
  const out = createWriteStream(path)
  let writeError: unknown
  out.on('error', (err) => (writeError ??= err))
  const closed = new Promise<void>((resolve) => out.on('close', () => resolve()))
  let size = 0
  let tooLarge = false
  try {
    for await (const chunk of source as AsyncIterable<Buffer>) {
      size += chunk.length
      if (tooLarge || writeError) continue
      if (size > maxBytes) {
        tooLarge = true
        continue
      }
      if (!out.write(chunk)) await new Promise<void>((resolve) => (out.once('drain', resolve), out.once('close', resolve)))
    }
  } catch (err) {
    writeError ??= err
  } finally {
    out.end()
    await closed
  }
  if (writeError || tooLarge) await rm(path, { force: true })
  if (writeError) throw writeError
  return { size, tooLarge }
}
