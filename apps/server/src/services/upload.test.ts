import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { streamToFile } from './upload.ts'

/** Many small chunks, like a real request body. */
const chunked = (buf: Buffer, size = 1024) =>
  Readable.from(Array.from({ length: Math.ceil(buf.length / size) }, (_, i) => buf.subarray(i * size, (i + 1) * size)))

describe('streamToFile', () => {
  let dir: string
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'upload-'))))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('writes a body within the limit completely', async () => {
    const data = Buffer.alloc(50_000, 7)
    const r = await streamToFile(chunked(data), join(dir, 'a.upload'), 100_000)
    expect(r).toEqual({ size: 50_000, tooLarge: false })
    expect(readFileSync(join(dir, 'a.upload')).equals(data)).toBe(true)
  })

  it('drains an oversized body, reports it and leaves no temp file', async () => {
    for (let i = 0; i < 20; i++) {
      const r = await streamToFile(chunked(Buffer.alloc(100_000, 1)), join(dir, `b${i}.upload`), 10_000)
      expect(r).toEqual({ size: 100_000, tooLarge: true })
    }
    expect(readdirSync(dir)).toEqual([])
  })

  it('removes the temp file and rethrows when the source fails', async () => {
    const failing = new Readable({
      read() {
        this.push(Buffer.alloc(1000))
        this.destroy(new Error('aborted'))
      },
    })
    await expect(streamToFile(failing, join(dir, 'c.upload'), 10_000)).rejects.toThrow('aborted')
    expect(readdirSync(dir)).toEqual([])
  })
})
