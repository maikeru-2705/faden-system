import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/dateien'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'
import { erkenneBild } from './bilder.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 4)])

describe('Bilder für die Kampfszene (E-81)', () => {
  let app: FastifyInstance
  let ordner: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    ordner = mkdtempSync(join(tmpdir(), 'faden-bilder-'))
    app = await baueApp({ db, content: loadCoreContent(), bilderOrdner: ordner })
  })
  afterEach(async () => {
    await app.close()
  })
  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const sl = async () => cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
  const hoch = (c: string, schluessel: string, body: Buffer, typ = 'image/png') =>
    app.inject({ method: 'PUT', url: `/api/sl/bilder/${schluessel}`, payload: body, headers: { cookie: c, 'content-type': typ } })

  it('erkennt PNG, JPEG, WebP, GIF – aber kein SVG', () => {
    expect(erkenneBild(PNG)).toBe('png')
    expect(erkenneBild(JPG)).toBe('jpg')
    expect(erkenneBild(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'))).toBe('webp')
    expect(erkenneBild(Buffer.from('<svg onload="x">', 'latin1'))).toBeNull()
  })

  it('SL lädt hoch und ersetzt; Spieler sehen es, aber nur angemeldet; falsche Schlüssel und Formate fliegen raus', async () => {
    const s = await sl()
    expect((await hoch(s, 'figur_ysolde', PNG)).statusCode).toBe(200)
    expect(readdirSync(ordner)).toEqual(['figur_ysolde.png'])
    // Ersetzen durch JPEG: nur eine Datei bleibt
    expect((await hoch(s, 'figur_ysolde', JPG, 'image/jpeg')).statusCode).toBe(200)
    expect(readdirSync(ordner)).toEqual(['figur_ysolde.jpg'])
    expect((await hoch(s, 'figur_ysolde', Buffer.from('<svg/>'), 'image/svg+xml')).statusCode).toBe(400)
    expect((await hoch(s, 'irgendwas', PNG)).statusCode).toBe(400)
    expect((await app.inject({ method: 'PUT', url: '/api/sl/bilder/figur_ysolde', payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode).toBe(
      401,
    )
    expect((await app.inject({ url: '/api/bilder/figur_ysolde' })).statusCode).toBe(401)
    const r = await app.inject({ url: '/api/bilder/figur_ysolde', headers: { cookie: s } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('image/jpeg')
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/bilder/figur_ysolde', headers: { cookie: s } })).statusCode).toBe(200)
    expect(readdirSync(ordner)).toEqual([])
  })
})
