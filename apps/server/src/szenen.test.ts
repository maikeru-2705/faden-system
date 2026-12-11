import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'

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
  /** Verbinden, das Willkommen abwarten und die Szenen darin zurückgeben. */
  const scenesAtWelcome = (c: string) =>
    new Promise<Array<{ id: string; text: string; notiz?: string }>>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { typ: string; inhalt?: { szenen: Array<{ id: string; text: string; notiz?: string }> } }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.inhalt!.szenen)
        }
      })
      ws.once('error', reject)
    })
  const command = (c: string, b: unknown) =>
    new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { typ: string; text?: string }
        if (m.typ === 'fehler') reject(new Error(m.text))
        if (m.typ === 'ereignisse') {
          ws.close()
          resolve()
        }
      })
      ws.once('open', () => ws.send(JSON.stringify({ typ: 'befehl', befehl: b })))
    })

  it('wird als Datei gespeichert; nur die gemeinten Spieler bekommen den Text, die SL-Notiz nie', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
    const invite = async (name: string) => {
      const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: gm } })).json() as {
        id: string
        pfad: string
      }
      return { id: r.id, c: cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } })) }
    }
    const anna = await invite('Anna')
    const ben = await invite('Ben')
    const put = await app.inject({
      method: 'PUT',
      url: '/api/sl/szenen/brief',
      payload: { titel: 'Ein Brief', text: 'Nur für Anna.', notiz: 'geheim' },
      headers: { cookie: gm },
    })
    expect(put.statusCode).toBe(200)
    expect(db.loadContentRows().szenen.some((x) => (x as { id: string }).id === 'brief')).toBe(true)

    expect(await scenesAtWelcome(anna.c)).toEqual([])
    await command(gm, { typ: 'szene_zeigen', szene: 'brief', an: [anna.id] })
    const forAnna = await scenesAtWelcome(anna.c)
    expect(forAnna.map((s) => s.id)).toEqual(['brief'])
    expect(forAnna[0]!.notiz).toBeUndefined()
    expect(await scenesAtWelcome(ben.c)).toEqual([])
    expect((await scenesAtWelcome(gm)).map((s) => s.notiz)).toEqual(['geheim'])
    // Gezeigte Szene lässt sich nicht löschen; nach dem Beenden schon
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/szenen/brief', headers: { cookie: gm } })).statusCode).toBe(409)
    await command(gm, { typ: 'szene_beenden' })
    expect(await scenesAtWelcome(anna.c)).toEqual([])
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/szenen/brief', headers: { cookie: gm } })).statusCode).toBe(200)
  })

  it('Flüstern sehen nur Absender, Empfänger und SL; „nur an die SL“ sieht kein anderer Spieler (E-103)', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
    const invite = async (name: string) => {
      const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: gm } })).json() as {
        id: string
        pfad: string
      }
      return { id: r.id, c: cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } })) }
    }
    const anna = await invite('Anna')
    const ben = await invite('Ben')
    const carl = await invite('Carl')
    await command(anna.c, { typ: 'chat', text: 'psst Ben', an: [ben.id], anNamen: ['Ben'] })
    await command(anna.c, { typ: 'chat', text: 'nur für die SL', nurSl: true })
    const texts = (c: string) =>
      new Promise<string[]>((resolve) => {
        const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        ws.on('message', (raw: Buffer) => {
          const m = JSON.parse(raw.toString()) as { typ: string; ereignisse?: Array<{ ereignis: { typ: string; text?: string } }> }
          if (m.typ === 'willkommen') {
            ws.close()
            resolve(m.ereignisse!.filter((e) => e.ereignis.typ === 'chat').map((e) => e.ereignis.text!))
          }
        })
      })
    expect(await texts(anna.c)).toEqual(['psst Ben', 'nur für die SL'])
    expect(await texts(ben.c)).toEqual(['psst Ben'])
    expect(await texts(carl.c)).toEqual([])
    expect(await texts(gm)).toEqual(['psst Ben', 'nur für die SL'])
  })
})
