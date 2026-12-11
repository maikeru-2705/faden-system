import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/contentFiles'
import { buildApp, setGmPassword } from './app.ts'
import { Database } from './db/index.ts'
import { COOKIE } from './auth.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const VAULT = {
  name: 'Gewölbe',
  kind: 'exploration',
  legend: { '.': 'ebene', '#': 'mauer' },
  description: '-',
  rows: ['...#...', '.......', '...#...'],
  zones: [
    {
      id: 'start',
      name: 'Eingang',
      kind: 'start',
      tiles: [
        [0, 0],
        [0, 1],
      ],
    },
    {
      id: 'schatz',
      name: 'Schatzkammer',
      kind: 'area',
      tiles: [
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
  objects: [{ name: 'Goldtruhe', tile: [6, 1], kind: 'chest', content: 'elixier', hint: 'Falle!' }],
}

type K = { id: string; rows: string[]; legend: Record<string, string>; objects: Array<{ name: string }>; zones: Array<{ id: string; name: string }> }

describe('Exploration: fog for players (E-132)', () => {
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
        const m = JSON.parse(raw.toString()) as { type: string; content?: { maps: K[] } }
        if (m.type === 'welcome') {
          ws.close()
          resolve(m.content!.maps.find((k) => k.id === 'gewoelbe')!)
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

  const stateAtWelcome = (c: string) =>
    new Promise<{ units: Record<string, { x: number; y: number }> }>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { type: string; state?: { units: Record<string, { x: number; y: number }> } }
        if (m.type === 'welcome') {
          ws.close()
          resolve(m.state!)
        }
      })
      ws.once('error', reject)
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

  it('players only see markers in hidden areas once the area is uncovered', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
    const r = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as { path: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: r.path.split('/').pop() } }))
    expect((await app.inject({ method: 'PUT', url: '/api/gm/maps/gewoelbe', payload: VAULT, headers: { cookie: gm } })).statusCode).toBe(200)
    await command(gm, { type: 'start_exploration', map: 'gewoelbe', participants: ['bram'] })
    await command(gm, { type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 5, y: 1 })
    const inTreasury = (s: { units: Record<string, { x: number; y: number }> }) => Object.values(s.units).filter((e) => e.x === 5 && e.y === 1)

    expect(inTreasury(await stateAtWelcome(gm))).toHaveLength(1)
    expect(inTreasury(await stateAtWelcome(anna))).toHaveLength(0)
    await command(gm, { type: 'reveal_area', area: 'schatz', revealed: true })
    expect(inTreasury(await stateAtWelcome(anna))).toHaveLength(1)
  })

  it('hidden fields arrive as "unknown" without objects and area names; the GM sees everything; uncovering reveals it', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
    const r = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as { path: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: r.path.split('/').pop() } }))
    const map = VAULT
    expect((await app.inject({ method: 'PUT', url: '/api/gm/maps/gewoelbe', payload: map, headers: { cookie: gm } })).statusCode).toBe(200)

    const before = await mapAtWelcome(anna)
    expect(before.rows[1]).toBe('....???')
    expect(before.legend['?']).toBe('unbekannt')
    expect(before.objects).toEqual([])
    expect(before.zones.find((z) => z.id === 'schatz')!.name).toBe('Verdeckt')
    const forGm = await mapAtWelcome(gm)
    expect(forGm.rows[1]).toBe('.......')
    expect(forGm.objects.map((o) => o.name)).toEqual(['Goldtruhe'])

    await command(gm, { type: 'start_exploration', map: 'gewoelbe', participants: ['bram'] })
    // A connected player gets the uncovered area at once, without reconnecting
    const live = await contentWhileConnected(anna, () => command(gm, { type: 'reveal_area', area: 'schatz', revealed: true }))
    expect((live.maps as Array<{ id: string; rows: string[] }>).find((k) => k.id === 'gewoelbe')!.rows[1]).toBe('.......')
    const laterOn = await mapAtWelcome(anna)
    expect(laterOn.rows[1]).toBe('.......')
    expect(laterOn.objects).toEqual([expect.objectContaining({ name: 'Goldtruhe' })])
    expect((laterOn.objects[0] as { hint?: string }).hint).toBeUndefined()
    expect(laterOn.zones.find((z) => z.id === 'schatz')!.name).toBe('Schatzkammer')
  })
})
