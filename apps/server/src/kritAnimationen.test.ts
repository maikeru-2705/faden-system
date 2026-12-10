import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/dateien'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'
const DATEN = {
  typen: { schwert: { stil: 'schlag' }, bogen: { stil: 'pfeil', bildId: 'grafik-1' } },
  waffen: { eisenschwert: { stil: 'schnell' } },
}

describe('Geteilte kritische Animationen', () => {
  let app: FastifyInstance
  let ordner: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    ordner = mkdtempSync(join(tmpdir(), 'faden-krit-animationen-'))
    app = await baueApp({ db, content: loadCoreContent(), kritAnimationenOrdner: ordner })
  })

  afterEach(async () => {
    await app.close()
  })

  const sl = async () => {
    const r = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } })
    return `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  }

  const spieler = async (cookie: string) => {
    const einladung = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie } })
    const token = (einladung.json() as { pfad: string }).pfad.split('/').pop()!
    const angemeldet = await app.inject({ method: 'POST', url: '/api/einladung', payload: { token } })
    return `${COOKIE}=${angemeldet.cookies.find((c) => c.name === COOKIE)!.value}`
  }

  it('teilt veröffentlichte Animationen mit Spielern und erlaubt Änderungen nur der SL', async () => {
    expect((await app.inject({ url: '/api/krit-animationen' })).statusCode).toBe(401)
    const slCookie = await sl()
    const spielerCookie = await spieler(slCookie)
    const lesen = (cookie: string) => app.inject({ url: '/api/krit-animationen', headers: { cookie } })
    const speichern = (daten: object, cookie = slCookie) =>
      app.inject({
        method: 'PUT',
        url: '/api/sl/krit-animationen',
        payload: daten,
        headers: { cookie },
      })

    expect((await lesen(spielerCookie)).json()).toEqual({ typen: {}, waffen: {}, bilder: [] })
    expect((await speichern(DATEN, spielerCookie)).statusCode).toBe(401)
    expect((await speichern({ typen: { schwert: { stil: 'unbekannt' } }, waffen: {} })).statusCode).toBe(400)
    const bild = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])
    await app.inject({
      method: 'PUT',
      url: '/api/sl/krit-animationen/bilder/grafik-1',
      payload: bild,
      headers: { cookie: slCookie, 'content-type': 'image/png' },
    })
    expect((await speichern(DATEN)).statusCode).toBe(200)
    expect((await lesen(spielerCookie)).json()).toMatchObject(DATEN)
    expect(readdirSync(ordner)).toContain('presets.json')
  })

  it('prüft Bildsignaturen und verhindert das Löschen verwendeter Grafiken', async () => {
    const cookie = await sl()
    const bild = (id: string, bytes: Buffer) =>
      app.inject({
        method: 'PUT',
        url: `/api/sl/krit-animationen/bilder/${id}`,
        payload: bytes,
        headers: { cookie, 'content-type': 'image/png' },
      })
    expect((await bild('bad!', Buffer.from([0x89, 0x50, 0x4e, 0x47]))).statusCode).toBe(400)
    expect((await bild('grafik-1', Buffer.from('not an image'))).statusCode).toBe(400)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])
    expect((await bild('grafik-1', png)).statusCode).toBe(200)

    const mitBild = {
      typen: { schwert: { stil: 'schlag', bildId: 'grafik-1' }, bogen: { stil: 'pfeil' } },
      waffen: { eisenschwert: { stil: 'schnell' } },
    }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/krit-animationen', payload: mitBild, headers: { cookie } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/krit-animationen/bilder/grafik-1', headers: { cookie } })).statusCode).toBe(400)

    const abruf = await app.inject({ url: '/api/krit-animationen/bilder/grafik-1', headers: { cookie } })
    expect(abruf.statusCode).toBe(200)
    expect(abruf.headers['content-type']).toBe('image/png')
    expect(abruf.rawPayload).toEqual(png)
  })
})
