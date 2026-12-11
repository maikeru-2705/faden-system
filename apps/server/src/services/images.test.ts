import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/contentFiles'
import { buildApp, setGmPassword } from '../app.ts'
import { Database } from '../db/index.ts'
import { detectImage } from './mediaStore.ts'
import { COOKIE } from '../auth.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 4)])

describe('Images for the battle scene (E-81)', () => {
  let app: FastifyInstance
  let dir: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-bilder-'))
    app = await buildApp({ db, content: loadCoreContent(), imageDir: dir })
  })
  afterEach(async () => {
    await app.close()
  })
  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const gm = async () => cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
  const high = (c: string, key: string, body: Buffer, type = 'image/png') =>
    app.inject({ method: 'PUT', url: `/api/gm/images/${key}`, payload: body, headers: { cookie: c, 'content-type': type } })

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
    expect((await app.inject({ method: 'PUT', url: '/api/gm/images/figur_ysolde', payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode).toBe(
      401,
    )
    expect((await app.inject({ url: '/api/images/figur_ysolde' })).statusCode).toBe(401)
    const r = await app.inject({ url: '/api/images/figur_ysolde', headers: { cookie: s } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('image/jpeg')
    expect((await app.inject({ method: 'DELETE', url: '/api/gm/images/figur_ysolde', headers: { cookie: s } })).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual([])
  })
})
