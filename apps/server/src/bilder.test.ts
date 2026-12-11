import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'
import { detectImage } from './bilder.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 4)])

describe('Bilder für die Kampfszene (E-81)', () => {
  let app: FastifyInstance
  let dir: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-bilder-'))
    app = await buildApp({ db, content: loadCoreContent(), bilderOrdner: dir })
  })
  afterEach(async () => {
    await app.close()
  })
  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const gm = async () => cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
  const high = (c: string, key: string, body: Buffer, type = 'image/png') =>
    app.inject({ method: 'PUT', url: `/api/sl/bilder/${key}`, payload: body, headers: { cookie: c, 'content-type': type } })

  it('erkennt PNG, JPEG, WebP, GIF – aber kein SVG', () => {
    expect(detectImage(PNG)).toBe('png')
    expect(detectImage(JPG)).toBe('jpg')
    expect(detectImage(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'))).toBe('webp')
    expect(detectImage(Buffer.from('<svg onload="x">', 'latin1'))).toBeNull()
  })

  it('SL lädt hoch und ersetzt; Spieler sehen es, aber nur angemeldet; falsche Schlüssel und Formate fliegen raus', async () => {
    const s = await gm()
    expect((await high(s, 'figur_ysolde', PNG)).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual(['figur_ysolde.png'])
    // Ersetzen durch JPEG: nur eine Datei bleibt
    expect((await high(s, 'figur_ysolde', JPG, 'image/jpeg')).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual(['figur_ysolde.jpg'])
    expect((await high(s, 'figur_ysolde', Buffer.from('<svg/>'), 'image/svg+xml')).statusCode).toBe(400)
    expect((await high(s, 'irgendwas', PNG)).statusCode).toBe(400)
    expect((await app.inject({ method: 'PUT', url: '/api/sl/bilder/figur_ysolde', payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode).toBe(
      401,
    )
    expect((await app.inject({ url: '/api/bilder/figur_ysolde' })).statusCode).toBe(401)
    const r = await app.inject({ url: '/api/bilder/figur_ysolde', headers: { cookie: s } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('image/jpeg')
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/bilder/figur_ysolde', headers: { cookie: s } })).statusCode).toBe(200)
    expect(readdirSync(dir)).toEqual([])
  })
})
