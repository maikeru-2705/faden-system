import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/dateien'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'

describe('Eigene Klangdateien (E-92)', () => {
  let app: FastifyInstance
  let ordner: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    ordner = mkdtempSync(join(tmpdir(), 'faden-klaenge-'))
    for (const d of ['treffer.ogg', 'treffer-2.ogg', 'schlag_schwert.mp3', 'Laut.wav', 'notizen.txt', 'phase_gegner.wav']) writeFileSync(join(ordner, d), 'x')
    app = await baueApp({ db, content: loadCoreContent(), klaengeOrdner: ordner })
  })
  afterEach(async () => {
    await app.close()
  })
  const sl = async () => {
    const r = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } })
    return `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  }

  it('listet passende Dateien mit Klangname und Variante, nur für Angemeldete', async () => {
    expect((await app.inject({ url: '/api/klaenge' })).statusCode).toBe(401)
    const liste = (await app.inject({ url: '/api/klaenge', headers: { cookie: await sl() } })).json() as Array<{ datei: string; klang: string }>
    expect(liste.map((k) => `${k.klang}:${k.datei}`).sort()).toEqual([
      'laut:Laut.wav',
      'phase_gegner:phase_gegner.wav',
      'schlag_schwert:schlag_schwert.mp3',
      'treffer:treffer-2.ogg',
      'treffer:treffer.ogg',
    ])
  })

  it('liefert nur gelistete Dateien mit passendem Typ', async () => {
    const c = await sl()
    const r = await app.inject({ url: '/api/klaenge/treffer.ogg', headers: { cookie: c } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('audio/ogg')
    expect((await app.inject({ url: '/api/klaenge/notizen.txt', headers: { cookie: c } })).statusCode).toBe(404)
    expect((await app.inject({ url: '/api/klaenge/..%2F..%2Fgeheim.ogg', headers: { cookie: c } })).statusCode).toBe(404)
  })

  it('SL kann Klangdateien hochladen, ersetzen und zur Synthese zurücksetzen', async () => {
    const c = await sl()
    const einladung = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: c } })
    const token = (einladung.json() as { pfad: string }).pfad.split('/').pop()!
    const spieler = await app.inject({ method: 'POST', url: '/api/einladung', payload: { token } })
    const spielerCookie = `${COOKIE}=${spieler.cookies.find((x) => x.name === COOKIE)!.value}`
    const upload = (klang: string, daten: Buffer, cookie = c) =>
      app.inject({
        method: 'PUT',
        url: `/api/sl/klaenge/${klang}`,
        payload: daten,
        headers: { cookie, 'content-type': 'audio/ogg' },
      })

    expect((await upload('treffer', Buffer.from('OggSdata'), spielerCookie)).statusCode).toBe(401)
    expect((await upload('treffer', Buffer.from('kein Klang'))).statusCode).toBe(400)
    expect((await upload('unbekannt', Buffer.from('OggSdata'))).statusCode).toBe(400)
    expect((await upload('treffer', Buffer.from('OggSdata'))).statusCode).toBe(200)
    expect(readdirSync(ordner)).not.toContain('treffer-2.ogg')

    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])
    expect((await upload('treffer', webm)).statusCode).toBe(200)
    expect(readdirSync(ordner)).toContain('treffer.webm')
    expect(readdirSync(ordner)).not.toContain('treffer.ogg')
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/klaenge/treffer', headers: { cookie: c } })).statusCode).toBe(200)
    expect(readdirSync(ordner).some((name) => name.startsWith('treffer'))).toBe(false)
  })
})
