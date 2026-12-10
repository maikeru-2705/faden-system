import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'
const GEWOELBE = {
  name: 'Gewölbe',
  art: 'erkundung',
  legende: { '.': 'ebene', '#': 'mauer' },
  beschreibung: '-',
  zeilen: ['...#...', '.......', '...#...'],
  zonen: [
    {
      id: 'start',
      name: 'Eingang',
      art: 'start',
      felder: [
        [0, 0],
        [0, 1],
      ],
    },
    {
      id: 'schatz',
      name: 'Schatzkammer',
      art: 'bereich',
      felder: [
        [4, 0],
        [5, 0],
        [6, 0],
        [4, 1],
        [5, 1],
        [6, 1],
        [4, 2],
        [5, 2],
        [6, 2],
      ],
    },
  ],
  objekte: [{ name: 'Goldtruhe', feld: [6, 1], art: 'truhe', inhalt: 'elixier', hinweis: 'Falle!' }],
}

type K = { id: string; zeilen: string[]; legende: Record<string, string>; objekte: Array<{ name: string }>; zonen: Array<{ id: string; name: string }> }

describe('Erkundung: Nebel für Spieler (E-132)', () => {
  let app: FastifyInstance
  let basis: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    app = await baueApp({ db, content: loadCoreContent() })
    basis = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  const karteBeimWillkommen = (c: string) =>
    new Promise<K>((resolve, reject) => {
      const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (roh: Buffer) => {
        const m = JSON.parse(roh.toString()) as { typ: string; inhalt?: { karten: K[] } }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.inhalt!.karten.find((k) => k.id === 'gewoelbe')!)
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
        if (m.typ === 'ereignisse') {
          ws.close()
          resolve()
        }
      })
      ws.once('open', () => ws.send(JSON.stringify({ typ: 'befehl', befehl: b })))
    })

  const standBeimWillkommen = (c: string) =>
    new Promise<{ einheiten: Record<string, { x: number; y: number }> }>((resolve, reject) => {
      const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (roh: Buffer) => {
        const m = JSON.parse(roh.toString()) as { typ: string; stand?: { einheiten: Record<string, { x: number; y: number }> } }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.stand!)
        }
      })
      ws.once('error', reject)
    })

  it('Marken in verdeckten Bereichen sehen Spieler erst, wenn der Bereich aufgedeckt ist', async () => {
    const sl = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
    const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: sl } })).json() as { pfad: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } }))
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/gewoelbe', payload: GEWOELBE, headers: { cookie: sl } })).statusCode).toBe(200)
    await befehl(sl, { typ: 'erkundung_starten', karte: 'gewoelbe', teilnehmer: ['bram'] })
    await befehl(sl, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 5, y: 1 })
    const inSchatzkammer = (s: { einheiten: Record<string, { x: number; y: number }> }) => Object.values(s.einheiten).filter((e) => e.x === 5 && e.y === 1)

    expect(inSchatzkammer(await standBeimWillkommen(sl))).toHaveLength(1)
    expect(inSchatzkammer(await standBeimWillkommen(anna))).toHaveLength(0)
    await befehl(sl, { typ: 'bereich_aufdecken', bereich: 'schatz', aufgedeckt: true })
    expect(inSchatzkammer(await standBeimWillkommen(anna))).toHaveLength(1)
  })

  it('verdeckte Felder kommen als „unbekannt“ ohne Objekte und Bereichsnamen; die SL sieht alles; Aufdecken zeigt es', async () => {
    const sl = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
    const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: sl } })).json() as { pfad: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } }))
    const karte = GEWOELBE
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/gewoelbe', payload: karte, headers: { cookie: sl } })).statusCode).toBe(200)

    const vorher = await karteBeimWillkommen(anna)
    expect(vorher.zeilen[1]).toBe('....???')
    expect(vorher.legende['?']).toBe('unbekannt')
    expect(vorher.objekte).toEqual([])
    expect(vorher.zonen.find((z) => z.id === 'schatz')!.name).toBe('Verdeckt')
    const furSl = await karteBeimWillkommen(sl)
    expect(furSl.zeilen[1]).toBe('.......')
    expect(furSl.objekte.map((o) => o.name)).toEqual(['Goldtruhe'])

    await befehl(sl, { typ: 'erkundung_starten', karte: 'gewoelbe', teilnehmer: ['bram'] })
    await befehl(sl, { typ: 'bereich_aufdecken', bereich: 'schatz', aufgedeckt: true })
    const nachher = await karteBeimWillkommen(anna)
    expect(nachher.zeilen[1]).toBe('.......')
    expect(nachher.objekte).toEqual([expect.objectContaining({ name: 'Goldtruhe' })])
    expect((nachher.objekte[0] as { hinweis?: string }).hinweis).toBeUndefined()
    expect(nachher.zonen.find((z) => z.id === 'schatz')!.name).toBe('Schatzkammer')
  })
})
