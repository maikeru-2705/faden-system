import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { coreWithCharacters, loadCoreContent } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'

describe('Kampfgespräche: erst beim Kampf für Spieler (E-133)', () => {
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
    new Promise<{ gegner: Array<{ id: string; gespraeche?: unknown[] }>; begegnungen: Array<{ id: string; gegner: Array<{ gespraeche?: unknown[] }> }> }>(
      (resolve, reject) => {
        const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        ws.on('message', (raw: Buffer) => {
          const m = JSON.parse(raw.toString()) as { typ: string; inhalt?: never }
          if (m.typ === 'willkommen') {
            ws.close()
            resolve(m.inhalt!)
          }
        })
        ws.once('error', reject)
      },
    )

  it('Spieler bekommen die Texte weder mit der Vorlage noch mit der Begegnung; die SL schon', async () => {
    const gm = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
    const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as { pfad: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } }))
    const soldier = (coreWithCharacters().gegner ?? []).find((g) => (g as { id: string }).id === 'geschriebener_soldat') as Record<string, unknown>
    const { id: _id, ...data } = soldier
    const secret = { zeilen: [{ sprecher: 'gegner', text: 'Geheim!' }] }
    const k = {
      name: 'Gang',
      legende: { '.': 'ebene' },
      beschreibung: '-',
      zeilen: ['....'],
      zonen: [{ id: 'start', name: 'Start', art: 'start', felder: [[0, 0]] }],
      objekte: [],
    }
    const b = {
      name: 'Gang',
      ort: '-',
      karte: 'gang',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [3, 0], gespraeche: [secret] }],
    }
    const changes = [
      { art: 'gegner', id: 'geschriebener_soldat', daten: { ...data, gespraeche: [secret] } },
      { art: 'karten', id: 'gang', daten: k },
      { art: 'begegnungen', id: 'gang', daten: b },
    ]
    const answer = await app.inject({ method: 'POST', url: '/api/sl/inhalte', payload: { aenderungen: changes }, headers: { cookie: gm } })
    expect(answer.statusCode, answer.body).toBe(200)

    const forAnna = await welcome(anna)
    expect(JSON.stringify(forAnna)).not.toContain('Geheim!')
    const forGm = await welcome(gm)
    expect(forGm.gegner.find((g) => g.id === 'geschriebener_soldat')!.gespraeche).toHaveLength(1)
    expect(forGm.begegnungen.find((x) => x.id === 'gang')!.gegner[0]!.gespraeche).toHaveLength(1)
  })
})
