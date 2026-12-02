import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'

describe('Szenen (E-102)', () => {
  let app: FastifyInstance
  let basis: string
  let ordner: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    ordner = mkdtempSync(join(tmpdir(), 'faden-szenen-'))
    app = await baueApp({ db, content: loadCoreContent(), inhalteOrdner: ordner })
    basis = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  /** Verbinden, das Willkommen abwarten und die Szenen darin zurückgeben. */
  const szenenBeimWillkommen = (c: string) =>
    new Promise<Array<{ id: string; text: string; notiz?: string }>>((resolve, reject) => {
      const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (roh: Buffer) => {
        const m = JSON.parse(roh.toString()) as { typ: string; inhalt?: { szenen: Array<{ id: string; text: string; notiz?: string }> } }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.inhalt!.szenen)
        }
      })
      ws.once('error', reject)
    })
  const befehl = (c: string, b: unknown) =>
    new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (roh: Buffer) => {
        const m = JSON.parse(roh.toString()) as { typ: string; text?: string }
        if (m.typ === 'fehler') reject(new Error(m.text))
        if (m.typ === 'ereignisse') (ws.close(), resolve())
      })
      ws.once('open', () => ws.send(JSON.stringify({ typ: 'befehl', befehl: b })))
    })

  it('wird als Datei gespeichert; nur die gemeinten Spieler bekommen den Text, die SL-Notiz nie', async () => {
    const sl = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
    const einladen = async (name: string) => {
      const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: sl } })).json() as { id: string; pfad: string }
      return { id: r.id, c: cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } })) }
    }
    const anna = await einladen('Anna')
    const ben = await einladen('Ben')
    const put = await app.inject({ method: 'PUT', url: '/api/sl/szenen/brief', payload: { titel: 'Ein Brief', text: 'Nur für Anna.', notiz: 'geheim' }, headers: { cookie: sl } })
    expect(put.statusCode).toBe(200)
    expect(existsSync(join(ordner, 'szenen', 'brief.json'))).toBe(true)

    expect(await szenenBeimWillkommen(anna.c)).toEqual([])
    await befehl(sl, { typ: 'szene_zeigen', szene: 'brief', an: [anna.id] })
    const fuerAnna = await szenenBeimWillkommen(anna.c)
    expect(fuerAnna.map((s) => s.id)).toEqual(['brief'])
    expect(fuerAnna[0]!.notiz).toBeUndefined()
    expect(await szenenBeimWillkommen(ben.c)).toEqual([])
    expect((await szenenBeimWillkommen(sl)).map((s) => s.notiz)).toEqual(['geheim'])
    // Gezeigte Szene lässt sich nicht löschen; nach dem Beenden schon
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/szenen/brief', headers: { cookie: sl } })).statusCode).toBe(409)
    await befehl(sl, { typ: 'szene_beenden' })
    expect(await szenenBeimWillkommen(anna.c)).toEqual([])
    expect((await app.inject({ method: 'DELETE', url: '/api/sl/szenen/brief', headers: { cookie: sl } })).statusCode).toBe(200)
  })

  it('Flüstern sehen nur Absender, Empfänger und SL; „nur an die SL“ sieht kein anderer Spieler (E-103)', async () => {
    const sl = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
    const einladen = async (name: string) => {
      const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: sl } })).json() as { id: string; pfad: string }
      return { id: r.id, c: cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } })) }
    }
    const anna = await einladen('Anna')
    const ben = await einladen('Ben')
    const carl = await einladen('Carl')
    await befehl(anna.c, { typ: 'chat', text: 'psst Ben', an: [ben.id], anNamen: ['Ben'] })
    await befehl(anna.c, { typ: 'chat', text: 'nur für die SL', nurSl: true })
    const texte = (c: string) =>
      new Promise<string[]>((resolve) => {
        const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        ws.on('message', (roh: Buffer) => {
          const m = JSON.parse(roh.toString()) as { typ: string; ereignisse?: Array<{ ereignis: { typ: string; text?: string } }> }
          if (m.typ === 'willkommen') (ws.close(), resolve(m.ereignisse!.filter((e) => e.ereignis.typ === 'chat').map((e) => e.ereignis.text!)))
        })
      })
    expect(await texte(anna.c)).toEqual(['psst Ben', 'nur für die SL'])
    expect(await texte(ben.c)).toEqual(['psst Ben'])
    expect(await texte(carl.c)).toEqual([])
    expect(await texte(sl)).toEqual(['psst Ben', 'nur für die SL'])
  })
})
