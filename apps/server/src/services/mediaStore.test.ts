import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { detectImage, IMAGE_FORMATS, receiveUpload, removeStaleUploads, streamToFile } from './mediaStore.ts'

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

describe('receiveUpload', () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
  const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 4)])
  let dir: string
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'media-'))))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const upload = (data: Buffer, extra: { maxBytes?: number; removeOld?: () => void } = {}) =>
    receiveUpload(chunked(data), { dir, name: 'pic', maxBytes: 10_000, formats: IMAGE_FORMATS, detect: detectImage, ...extra })

  it('stores the file under its detected format and replaces the old one in another format', async () => {
    expect(await upload(PNG)).toEqual({ ok: true, extension: 'png', size: PNG.length })
    expect(await upload(JPG)).toEqual({ ok: true, extension: 'jpg', size: JPG.length })
    expect(readdirSync(dir)).toEqual(['pic.jpg'])
  })

  it('rejects empty, oversized and unknown uploads and keeps the previous file', async () => {
    await upload(PNG)
    expect(await upload(Buffer.alloc(0))).toEqual({ ok: false, reason: 'empty' })
    expect(await upload(Buffer.alloc(20_000, 1))).toEqual({ ok: false, reason: 'tooLarge' })
    expect(await upload(Buffer.from('<svg onload="x"/>'))).toEqual({ ok: false, reason: 'format' })
    expect(readdirSync(dir)).toEqual(['pic.png'])
  })

  it('rejects a detected format that this kind of media does not accept', async () => {
    const r = await receiveUpload(chunked(JPG), { dir, name: 'pic', maxBytes: 10_000, formats: { png: 'image/png' }, detect: detectImage })
    expect(r).toEqual({ ok: false, reason: 'format' })
    expect(readdirSync(dir)).toEqual([])
  })

  it('uses removeOld instead of the default removal', async () => {
    writeFileSync(join(dir, 'pic-2.png'), PNG)
    let called = 0
    await upload(PNG, { removeOld: () => called++ })
    expect(called).toBe(1)
    expect(readdirSync(dir).sort()).toEqual(['pic-2.png', 'pic.png'])
  })

  it('removeStaleUploads clears temp files left by an interrupted upload', () => {
    writeFileSync(join(dir, 'pic.1a2b3c.upload'), 'x')
    writeFileSync(join(dir, 'pic.png'), PNG)
    removeStaleUploads(dir)
    expect(readdirSync(dir)).toEqual(['pic.png'])
  })
})
