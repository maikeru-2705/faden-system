/**
 * Shared upload helper: stream a request body into a temp file with a size limit.
 *
 * Writes chunk by chunk with back-pressure instead of `pipe()`. Unpiping from inside a `data` handler
 * still delivers the current chunk to the already-ended file stream ("write after end").
 * An oversized body is drained but not written, so the client still gets a proper error response.
 * Resolves only after the temp file is closed. On a failure or an oversized upload the temp file is removed.
 */
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { Readable } from 'node:stream'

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
