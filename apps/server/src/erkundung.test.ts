import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const VAULT = {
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
  let base: string

  beforeEach(async () => {
    const db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    app = await buildApp({ db, content: loadCoreContent() })
    base = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  const mapAtWelcome = (c: string) =>
    new Promise<K>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { typ: string; inhalt?: { karten: K[] } }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.inhalt!.karten.find((k) => k.id === 'gewoelbe')!)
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

  const stateAtWelcome = (c: string) =>
    new Promise<{ einheiten: Record<string, { x: number; y: number }> }>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { typ: string; stand?: { einheiten: Record<string, { x: number; y: number }> } }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.stand!)
        }
      })
      ws.once('error', reject)
    })

  it('Marken in verdeckten Bereichen sehen Spieler erst, wenn der Bereich aufgedeckt ist', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
    const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as { pfad: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } }))
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/gewoelbe', payload: VAULT, headers: { cookie: gm } })).statusCode).toBe(200)
    await command(gm, { typ: 'erkundung_starten', karte: 'gewoelbe', teilnehmer: ['bram'] })
    await command(gm, { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 5, y: 1 })
    const inTreasury = (s: { einheiten: Record<string, { x: number; y: number }> }) => Object.values(s.einheiten).filter((e) => e.x === 5 && e.y === 1)

    expect(inTreasury(await stateAtWelcome(gm))).toHaveLength(1)
    expect(inTreasury(await stateAtWelcome(anna))).toHaveLength(0)
    await command(gm, { typ: 'bereich_aufdecken', bereich: 'schatz', aufgedeckt: true })
    expect(inTreasury(await stateAtWelcome(anna))).toHaveLength(1)
  })

  it('verdeckte Felder kommen als „unbekannt“ ohne Objekte und Bereichsnamen; die SL sieht alles; Aufdecken zeigt es', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
    const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as { pfad: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } }))
    const map = VAULT
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/gewoelbe', payload: map, headers: { cookie: gm } })).statusCode).toBe(200)

    const before = await mapAtWelcome(anna)
    expect(before.zeilen[1]).toBe('....???')
    expect(before.legende['?']).toBe('unbekannt')
    expect(before.objekte).toEqual([])
    expect(before.zonen.find((z) => z.id === 'schatz')!.name).toBe('Verdeckt')
    const forGm = await mapAtWelcome(gm)
    expect(forGm.zeilen[1]).toBe('.......')
    expect(forGm.objekte.map((o) => o.name)).toEqual(['Goldtruhe'])

    await command(gm, { typ: 'erkundung_starten', karte: 'gewoelbe', teilnehmer: ['bram'] })
    await command(gm, { typ: 'bereich_aufdecken', bereich: 'schatz', aufgedeckt: true })
    const laterOn = await mapAtWelcome(anna)
    expect(laterOn.zeilen[1]).toBe('.......')
    expect(laterOn.objekte).toEqual([expect.objectContaining({ name: 'Goldtruhe' })])
    expect((laterOn.objekte[0] as { hinweis?: string }).hinweis).toBeUndefined()
    expect(laterOn.zonen.find((z) => z.id === 'schatz')!.name).toBe('Schatzkammer')
  })
})
