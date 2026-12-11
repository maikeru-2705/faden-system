import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { coreWithCharacters, loadCoreContent } from '@faden/content/dateien'
import { buildApp, setGmPassword } from './app.ts'
import { Database } from './db/index.ts'
import { COOKIE } from './auth.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'

describe('Battle dialogue: only visible to players during the fight (E-133)', () => {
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
  const welcome = (c: string) =>
    new Promise<{ enemies: Array<{ id: string; dialogues?: unknown[] }>; encounters: Array<{ id: string; enemies: Array<{ dialogues?: unknown[] }> }> }>(
      (resolve, reject) => {
        const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        ws.on('message', (raw: Buffer) => {
          const m = JSON.parse(raw.toString()) as { type: string; content?: never }
          if (m.type === 'welcome') {
            ws.close()
            resolve(m.content!)
          }
        })
        ws.once('error', reject)
      },
    )

  it('players get the texts neither with the template nor with the encounter; the GM does', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
    const r = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as { path: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: r.path.split('/').pop() } }))
    const soldier = (coreWithCharacters().enemies ?? []).find((g) => (g as { id: string }).id === 'geschriebener_soldat') as Record<string, unknown>
    const { id: _id, ...data } = soldier
    const secret = { rows: [{ speaker: 'enemy', text: 'Geheim!' }] }
    const k = {
      name: 'Gang',
      legend: { '.': 'ebene' },
      description: '-',
      rows: ['....'],
      zones: [{ id: 'start', name: 'Start', kind: 'start', tiles: [[0, 0]] }],
      objects: [],
    }
    const b = {
      name: 'Gang',
      place: '-',
      map: 'gang',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [{ template: 'geschriebener_soldat', level: 1, tile: [3, 0], dialogues: [secret] }],
    }
    const changes = [
      { kind: 'enemies', id: 'geschriebener_soldat', data: { ...data, dialogues: [secret] } },
      { kind: 'maps', id: 'gang', data: k },
      { kind: 'encounters', id: 'gang', data: b },
    ]
    const answer = await app.inject({ method: 'POST', url: '/api/gm/content', payload: { changes: changes }, headers: { cookie: gm } })
    expect(answer.statusCode, answer.body).toBe(200)

    const forAnna = await welcome(anna)
    expect(JSON.stringify(forAnna)).not.toContain('Geheim!')
    const forGm = await welcome(gm)
    expect(forGm.enemies.find((g) => g.id === 'geschriebener_soldat')!.dialogues).toHaveLength(1)
    expect(forGm.encounters.find((x) => x.id === 'gang')!.enemies[0]!.dialogues).toHaveLength(1)
  })
})
