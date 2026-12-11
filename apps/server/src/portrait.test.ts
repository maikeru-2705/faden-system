import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { emptyCreation } from '@faden/game'
import { buildApp, setGmPassword } from './app.ts'
import { Database } from './db/index.ts'
import { COOKIE } from './auth.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])

describe('Portrait of their own character (E-94)', () => {
  let app: FastifyInstance
  let dir: string
  let base: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-portraet-'))
    app = await buildApp({ db, content: loadCoreContent(), imageDir: dir })
    base = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  const high = (c: string, key: string) =>
    app.inject({ method: 'PUT', url: `/api/images/${key}`, payload: PNG, headers: { cookie: c, 'content-type': 'image/png' } })

  it('players set only the image of their own character; the GM anything', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
    const invite = async (name: string) => {
      const { path: path } = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name }, headers: { cookie: gm } })).json() as {
        path: string
      }
      return cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: path.split('/').pop() } }))
    }
    const anna = await invite('Anna')
    const ben = await invite('Ben')

    // Anna submits a character and waits until it is in the game state
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: anna } })
    const characterId = await new Promise<string>((resolve, reject) => {
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { type: string; list?: Array<{ event: { type: string; character?: string } }>; text?: string }
        if (m.type === 'error') reject(new Error(m.text))
        const id = m.list?.find((e) => e.event.type === 'character/submitted')?.event.character
        if (id) resolve(id)
      })
      ws.once('open', () =>
        ws.send(
          JSON.stringify({
            type: 'command',
            command: {
              type: 'submit_character',
              creation: {
                ...emptyCreation(),
                name: 'Mira Falk',
                description: 'Wildhüterin.',
                origin: 'wille',
                background: 'wildhueter',
                baseClass: 'rekrut',
                points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
                personal: 'ruhige_hand',
                talents: ['sword', 'bow'],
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
      (await app.inject({ method: 'PUT', url: `/api/images/figur_${characterId}`, payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode,
    ).toBe(401)
    expect((await high(gm, 'figur_ysolde')).statusCode).toBe(200)
    expect(readdirSync(dir).sort()).toEqual([`figur_${characterId}.png`, 'figur_ysolde.png'])
    expect((await app.inject({ method: 'DELETE', url: `/api/images/figur_${characterId}`, headers: { cookie: ben } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'DELETE', url: `/api/images/figur_${characterId}`, headers: { cookie: anna } })).statusCode).toBe(200)
  })
})
