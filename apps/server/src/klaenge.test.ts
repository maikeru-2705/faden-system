import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadCoreContent } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'

describe('Eigene Klangdateien (E-92)', () => {
  let app: FastifyInstance
  let dir: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-klaenge-'))
    for (const d of ['treffer.ogg', 'treffer-2.ogg', 'schlag_schwert.mp3', 'Laut.wav', 'notizen.txt', 'phase_gegner.wav']) writeFileSync(join(dir, d), 'x')
    app = await buildApp({ db, content: loadCoreContent(), soundsDir: dir })
  })
  afterEach(async () => {
    await app.close()
  })
  const gm = async () => {
    const r = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { password: PASSWORD } })
    return `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  }

  it('listet passende Dateien mit Klangname und Variante, nur für Angemeldete; alte deutsche Dateinamen gelten weiter', async () => {
    expect((await app.inject({ url: '/api/klaenge' })).statusCode).toBe(401)
    const list = (await app.inject({ url: '/api/klaenge', headers: { cookie: await gm() } })).json() as Array<{ file: string; sound: string }>
    expect(list.map((k) => `${k.sound}:${k.file}`).sort()).toEqual([
      'hit:treffer-2.ogg',
      'hit:treffer.ogg',
      'phase_enemy:phase_gegner.wav',
      'strike_sword:schlag_schwert.mp3',
    ])
  })

  it('liefert nur gelistete Dateien mit passendem Typ', async () => {
    const c = await gm()
    const r = await app.inject({ url: '/api/klaenge/treffer.ogg', headers: { cookie: c } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toBe('audio/ogg')
    expect((await app.inject({ url: '/api/klaenge/notizen.txt', headers: { cookie: c } })).statusCode).toBe(404)
    expect((await app.inject({ url: '/api/klaenge/..%2F..%2Fgeheim.ogg', headers: { cookie: c } })).statusCode).toBe(404)
  })

  it('SL kann Klangdateien hochladen, ersetzen und zur Synthese zurücksetzen', async () => {
    const c = await gm()
    const invitation = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: c } })
    const token = (invitation.json() as { path: string }).path.split('/').pop()!
    const player = await app.inject({ method: 'POST', url: '/api/einladung', payload: { token } })
    const playerCookie = `${COOKIE}=${player.cookies.find((x) => x.name === COOKIE)!.value}`
    const upload = (sound: string, data: Buffer, cookie = c) =>
      app.inject({
        method: 'PUT',
        url: `/api/sl/klaenge/${sound}`,
        payload: data,
        headers: { cookie, 'content-type': 'audio/ogg' },
      })

    expect((await upload('hit', Buffer.from('OggSdata'), playerCookie)).statusCode).toBe(401)
    expect((await upload('hit', Buffer.from('kein Klang'))).statusCode).toBe(400)
    expect((await upload('unbekannt', Buffer.from('OggSdata'))).statusCode).toBe(400)
    expect((await upload('hit', Buffer.from('OggSdata'))).statusCode).toBe(200)
    // The upload replaces the files under the old name too
    expect(readdirSync(dir)).not.toContain('treffer.ogg')
    expect(readdirSync(dir)).not.toContain('treffer-2.ogg')
    expect(readdirSync(dir)).toContain('hit.ogg')

    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])
    expect((await upload('hit', webm)).statusCode).toBe(200)
    expect(readdirSync(dir)).toContain('hit.webm')
    expect(readdirSync(dir)).not.toContain('hit.ogg')
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/klaenge/hit', headers: { cookie: c } })).statusCode).toBe(200)
    expect(readdirSync(dir).some((name) => name.startsWith('hit'))).toBe(false)
  })
})
