import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'
import { CritAnimationService } from './kritAnimationen.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const DATA = {
  types: { sword: { style: 'slash' }, bow: { style: 'arrow', imageId: 'grafik-1' } },
  weapons: { eisenschwert: { style: 'quick' } },
}

describe('Geteilte kritische Animationen', () => {
  let app: FastifyInstance
  let dir: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-krit-animationen-'))
    app = await buildApp({ db, content: loadCoreContent(), critAnimationsDir: dir })
  })

  afterEach(async () => {
    await app.close()
  })

  const gm = async () => {
    const r = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { password: PASSWORD } })
    return `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  }

  const player = async (cookie: string) => {
    const invitation = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie } })
    const token = (invitation.json() as { path: string }).path.split('/').pop()!
    const loggedIn = await app.inject({ method: 'POST', url: '/api/einladung', payload: { token } })
    return `${COOKIE}=${loggedIn.cookies.find((c) => c.name === COOKIE)!.value}`
  }

  it('teilt veröffentlichte Animationen mit Spielern und erlaubt Änderungen nur der SL', async () => {
    expect((await app.inject({ url: '/api/krit-animationen' })).statusCode).toBe(401)
    const gmCookieValue = await gm()
    const playerCookie = await player(gmCookieValue)
    const read = (cookie: string) => app.inject({ url: '/api/krit-animationen', headers: { cookie } })
    const save = (data: object, cookie = gmCookieValue) =>
      app.inject({
        method: 'PUT',
        url: '/api/sl/krit-animationen',
        payload: data,
        headers: { cookie },
      })

    expect((await read(playerCookie)).json()).toEqual({ types: {}, weapons: {}, images: [] })
    expect((await save(DATA, playerCookie)).statusCode).toBe(401)
    expect((await save({ types: { sword: { style: 'unbekannt' } }, weapons: {} })).statusCode).toBe(400)
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])
    await app.inject({
      method: 'PUT',
      url: '/api/sl/krit-animationen/bilder/grafik-1',
      payload: image,
      headers: { cookie: gmCookieValue, 'content-type': 'image/png' },
    })
    expect((await save(DATA)).statusCode).toBe(200)
    expect((await read(playerCookie)).json()).toMatchObject(DATA)
    expect(readdirSync(dir)).toContain('presets.json')
  })

  it('prüft Bildsignaturen und verhindert das Löschen verwendeter Grafiken', async () => {
    const cookie = await gm()
    const image = (id: string, bytes: Buffer) =>
      app.inject({
        method: 'PUT',
        url: `/api/sl/krit-animationen/bilder/${id}`,
        payload: bytes,
        headers: { cookie, 'content-type': 'image/png' },
      })
    expect((await image('bad!', Buffer.from([0x89, 0x50, 0x4e, 0x47]))).statusCode).toBe(400)
    expect((await image('grafik-1', Buffer.from('not an image'))).statusCode).toBe(400)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01])
    expect((await image('grafik-1', png)).statusCode).toBe(200)

    const withImage = {
      types: { sword: { style: 'slash', imageId: 'grafik-1' }, bow: { style: 'arrow' } },
      weapons: { eisenschwert: { style: 'quick' } },
    }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/krit-animationen', payload: withImage, headers: { cookie } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/krit-animationen/bilder/grafik-1', headers: { cookie } })).statusCode).toBe(400)

    const fetchItem = await app.inject({ url: '/api/krit-animationen/bilder/grafik-1', headers: { cookie } })
    expect(fetchItem.statusCode).toBe(200)
    expect(fetchItem.headers['content-type']).toBe('image/png')
    expect(fetchItem.rawPayload).toEqual(png)
  })
})

describe('Crit animation presets saved before the English rename', () => {
  it('are upcast on load', () => {
    const dir = mkdtempSync(join(tmpdir(), 'faden-krit-alt-'))
    const old = {
      typen: { schwert: { stil: 'schnell', bildId: 'klinge', bildLage: { drehung: 10, x: 1, y: 2, groesse: 120 } }, faust: { stil: 'faustschlag' } },
      waffen: { eisenschwert: { stil: 'stoss' } },
    }
    writeFileSync(join(dir, 'presets.json'), JSON.stringify(old))
    expect(new CritAnimationService(dir).answer()).toEqual({
      types: { sword: { style: 'quick', imageId: 'klinge', imagePlacement: { rotation: 10, x: 1, y: 2, size: 120 } }, fist: { style: 'punch' } },
      weapons: { eisenschwert: { style: 'thrust' } },
      images: [],
    })
  })
})
