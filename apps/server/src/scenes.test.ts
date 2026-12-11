import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/contentFiles'
import { buildApp, setGmPassword } from './app.ts'
import { Database } from './db/index.ts'
import { COOKIE } from './auth.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'

describe('Szenen (E-102)', () => {
  let app: FastifyInstance
  let base: string
  let db: Database

  beforeEach(async () => {
    db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    app = await buildApp({ db, content: loadCoreContent() })
    base = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  /** Connect, wait for the welcome and return the scenes in it. */
  const scenesAtWelcome = (c: string) =>
    new Promise<Array<{ id: string; text: string; note?: string }>>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { type: string; content?: { scenes: Array<{ id: string; text: string; note?: string }> } }
        if (m.type === 'welcome') {
          ws.close()
          resolve(m.content!.scenes)
        }
      })
      ws.once('error', reject)
    })
  const command = (c: string, b: unknown) =>
    new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { type: string; text?: string }
        if (m.type === 'error') reject(new Error(m.text))
        if (m.type === 'events') {
          ws.close()
          resolve()
        }
      })
      ws.once('open', () => ws.send(JSON.stringify({ type: 'command', command: b })))
    })

  /** A player who stays connected: resolves with the next content message after `act` runs. */
  const contentWhileConnected = (c: string, act: () => Promise<void>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      const timer = setTimeout(() => {
        ws.close()
        reject(new Error('no content message arrived'))
      }, 2000)
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { type: string; content?: Record<string, unknown> }
        if (m.type === 'welcome') act().catch(reject)
        if (m.type === 'content') {
          clearTimeout(timer)
          ws.close()
          resolve(m.content!)
        }
      })
      ws.once('error', reject)
    })

  it('is stored as a file; only the intended players get the text, never the GM note', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
    const invite = async (name: string) => {
      const r = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name }, headers: { cookie: gm } })).json() as {
        id: string
        path: string
      }
      return { id: r.id, c: cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: r.path.split('/').pop() } })) }
    }
    const anna = await invite('Anna')
    const ben = await invite('Ben')
    const put = await app.inject({
      method: 'PUT',
      url: '/api/gm/scenes/brief',
      payload: { title: 'Ein Brief', text: 'Nur für Anna.', note: 'geheim' },
      headers: { cookie: gm },
    })
    expect(put.statusCode).toBe(200)
    expect(db.loadContentRows().scenes.some((x) => (x as { id: string }).id === 'brief')).toBe(true)

    expect(await scenesAtWelcome(anna.c)).toEqual([])
    // A connected player gets the scene at once, without reconnecting
    const live = await contentWhileConnected(anna.c, () => command(gm, { type: 'show_scene', scene: 'brief', on: [anna.id] }))
    expect((live.scenes as Array<{ id: string }>).map((x) => x.id)).toEqual(['brief'])
    const forAnna = await scenesAtWelcome(anna.c)
    expect(forAnna.map((s) => s.id)).toEqual(['brief'])
    expect(forAnna[0]!.note).toBeUndefined()
    expect(await scenesAtWelcome(ben.c)).toEqual([])
    expect((await scenesAtWelcome(gm)).map((s) => s.note)).toEqual(['geheim'])
    // A shown scene cannot be deleted; after it ends it can
    expect((await app.inject({ method: 'DELETE', url: '/api/gm/scenes/brief', headers: { cookie: gm } })).statusCode).toBe(409)
    await command(gm, { type: 'end_scene' })
    expect(await scenesAtWelcome(anna.c)).toEqual([])
    expect((await app.inject({ method: 'DELETE', url: '/api/gm/scenes/brief', headers: { cookie: gm } })).statusCode).toBe(200)
  })

  it('only sender, recipient and GM see whispers; no other player sees "GM only" (E-103)', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
    const invite = async (name: string) => {
      const r = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name }, headers: { cookie: gm } })).json() as {
        id: string
        path: string
      }
      return { id: r.id, c: cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: r.path.split('/').pop() } })) }
    }
    const anna = await invite('Anna')
    const ben = await invite('Ben')
    const carl = await invite('Carl')
    await command(anna.c, { type: 'chat', text: 'psst Ben', on: [ben.id], toNames: ['Ben'] })
    await command(anna.c, { type: 'chat', text: 'nur für die SL', gmOnly: true })
    const texts = (c: string) =>
      new Promise<string[]>((resolve) => {
        const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        ws.on('message', (raw: Buffer) => {
          const m = JSON.parse(raw.toString()) as { type: string; events?: Array<{ event: { type: string; text?: string } }> }
          if (m.type === 'welcome') {
            ws.close()
            resolve(m.events!.filter((e) => e.event.type === 'chat').map((e) => e.event.text!))
          }
        })
      })
    expect(await texts(anna.c)).toEqual(['psst Ben', 'nur für die SL'])
    expect(await texts(ben.c)).toEqual(['psst Ben'])
    expect(await texts(carl.c)).toEqual([])
    expect(await texts(gm)).toEqual(['psst Ben', 'nur für die SL'])
  })
})
