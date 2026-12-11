import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { emptyCreation } from '@faden/game'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])

describe('Porträt der eigenen Figur (E-94)', () => {
  let app: FastifyInstance
  let dir: string
  let base: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-portraet-'))
    app = await buildApp({ db, content: loadCoreContent(), bilderOrdner: dir })
    base = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  const high = (c: string, key: string) =>
    app.inject({ method: 'PUT', url: `/api/bilder/${key}`, payload: PNG, headers: { cookie: c, 'content-type': 'image/png' } })

  it('Spieler setzen nur das Bild ihrer eigenen Figur; die SL alles', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
    const invite = async (name: string) => {
      const { pfad: path } = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: gm } })).json() as {
        pfad: string
      }
      return cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: path.split('/').pop() } }))
    }
    const anna = await invite('Anna')
    const ben = await invite('Ben')

    // Anna reicht eine Figur ein und wartet, bis sie im Stand steht
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: anna } })
    const characterId = await new Promise<string>((resolve, reject) => {
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { typ: string; liste?: Array<{ ereignis: { typ: string; figur?: string } }>; text?: string }
        if (m.typ === 'fehler') reject(new Error(m.text))
        const id = m.liste?.find((e) => e.ereignis.typ === 'figur/eingereicht')?.ereignis.figur
        if (id) resolve(id)
      })
      ws.once('open', () =>
        ws.send(
          JSON.stringify({
            typ: 'befehl',
            befehl: {
              typ: 'figur_einreichen',
              erschaffung: {
                ...emptyCreation(),
                name: 'Mira Falk',
                beschreibung: 'Wildhüterin.',
                herkunft: 'wille',
                hintergrund: 'wildhueter',
                grundklasse: 'rekrut',
                punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
                persoenlich: 'ruhige_hand',
                talente: ['schwert', 'bogen'],
              },
            },
          }),
        ),
      )
    })
    ws.close()

    expect((await high(anna, `figur_${characterId}`)).statusCode).toBe(200)
    expect((await high(ben, `figur_${characterId}`)).statusCode).toBe(403)
    expect((await high(anna, 'figur_ysolde')).statusCode).toBe(403)
    expect((await high(anna, 'gegner_soldat')).statusCode).toBe(403)
    expect(
      (await app.inject({ method: 'PUT', url: `/api/bilder/figur_${characterId}`, payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode,
    ).toBe(401)
    expect((await high(gm, 'figur_ysolde')).statusCode).toBe(200)
    expect(readdirSync(dir).sort()).toEqual([`figur_${characterId}.png`, 'figur_ysolde.png'])
    expect((await app.inject({ method: 'DELETE', url: `/api/bilder/figur_${characterId}`, headers: { cookie: ben } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'DELETE', url: `/api/bilder/figur_${characterId}`, headers: { cookie: anna } })).statusCode).toBe(200)
  })
})
