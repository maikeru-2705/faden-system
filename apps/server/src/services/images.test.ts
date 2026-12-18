import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/contentFiles'
import { C, createTestApp, type TestApp } from '../test-utils.ts'
import { Database } from '../db/index.ts'
import { detectImage } from './mediaStore.ts'
import { COOKIE } from '../auth.ts'
import sharp from 'sharp'

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 4)])

describe('Images for the battle scene (E-81)', () => {
  let app: FastifyInstance
  let t: TestApp
  let dir: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    dir = mkdtempSync(join(tmpdir(), 'faden-bilder-'))
    t = await createTestApp({ db, content: loadCoreContent(), imageDir: dir })
    app = t.app
  })
  afterEach(async () => {
    await app.close()
  })
  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const gm = async () => cookie(await t.gmLogin())
  const high = (c: string, key: string, body: Buffer, type = 'image/png') =>
    app.inject({ method: 'PUT', url: `${C}/gm/images/${key}`, payload: body, headers: { cookie: c, 'content-type': type } })

  it('recognizes PNG, JPEG, WebP, GIF – but not SVG', () => {
    expect(detectImage(PNG)).toBe('png')
    expect(detectImage(JPG)).toBe('jpg')
    expect(detectImage(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'))).toBe('webp')
    expect(detectImage(Buffer.from('<svg onload="x">', 'latin1'))).toBeNull()
  })

  it('GM uploads and replaces; players see it, but only when logged in; wrong keys and formats are rejected', async () => {
    const s = await gm()
    expect((await high(s, 'figur_ysolde', PNG)).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual(['figur_ysolde.png'])
    // Replacing with JPEG: only one file remains
    expect((await high(s, 'figur_ysolde', JPG, 'image/jpeg')).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual(['figur_ysolde.jpg'])
    expect((await high(s, 'figur_ysolde', Buffer.from('<svg/>'), 'image/svg+xml')).statusCode).toBe(400)
    expect((await high(s, 'irgendwas', PNG)).statusCode).toBe(400)
    expect((await app.inject({ method: 'PUT', url: C + '/gm/images/figur_ysolde', payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode).toBe(
      401,
    )
    expect((await app.inject({ url: C + '/images/figur_ysolde' })).statusCode).toBe(401)
    const r = await app.inject({ url: C + '/images/figur_ysolde', headers: { cookie: s } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('image/jpeg')
    expect((await app.inject({ method: 'DELETE', url: C + '/gm/images/figur_ysolde', headers: { cookie: s } })).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual([])
  })

  it('serves smaller versions as WebP, regenerates after a replace, and removes them with the image', async () => {
    const s = await gm()
    const big = await sharp({ create: { width: 1024, height: 1536, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 1 } } })
      .png()
      .toBuffer()
    expect((await high(s, 'figur_ysolde', big)).statusCode).toBe(200)
    const get = (q: string) => app.inject({ url: `${C}/images/figur_ysolde${q}`, headers: { cookie: s } })
    const small = await get('?size=small')
    expect(small.statusCode).toBe(200)
    expect(small.headers['content-type']).toBe('image/webp')
    expect(await sharp(small.rawPayload).metadata()).toMatchObject({ width: 128, height: 192 })
    const medium = await sharp((await get('?size=medium')).rawPayload).metadata()
    expect(medium).toMatchObject({ width: 640, height: 960 })
    // Unknown size: the original
    expect((await get('?size=huge')).headers['content-type']).toBe('image/png')
    // Replace with a wide image: the small version follows the new file
    const wide = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#123456' } })
      .jpeg()
      .toBuffer()
    expect((await high(s, 'figur_ysolde', wide, 'image/jpeg')).statusCode).toBe(200)
    expect(await sharp((await get('?size=small')).rawPayload).metadata()).toMatchObject({ width: 192, height: 96 })
    // Never larger than the original
    expect(await sharp((await get('?size=medium')).rawPayload).metadata()).toMatchObject({ width: 800, height: 400 })
    expect((await app.inject({ method: 'DELETE', url: C + '/gm/images/figur_ysolde', headers: { cookie: s } })).statusCode).toBe(200)
    expect((await get('?size=small')).statusCode).toBe(404)
    expect(readdirSync(dir).filter((f) => f !== 'sizes')).toEqual([])
    expect(readdirSync(join(dir, 'sizes'))).toEqual([])
  })

  it('a file that cannot be decoded is served as the original', async () => {
    const s = await gm()
    await high(s, 'figur_ysolde', PNG)
    const r = await app.inject({ url: C + '/images/figur_ysolde?size=small', headers: { cookie: s } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('image/png')
  })
})
