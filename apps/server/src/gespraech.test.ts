import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { kernDaten } from '@faden/content'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'

describe('Kampfgespräche: erst beim Kampf für Spieler (E-133)', () => {
  let app: FastifyInstance
  let basis: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    const ordner = mkdtempSync(join(tmpdir(), 'faden-gespraech-'))
    app = await baueApp({ db, content: loadCoreContent(), inhalteOrdner: ordner })
    basis = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  const willkommen = (c: string) =>
    new Promise<{ gegner: Array<{ id: string; gespraeche?: unknown[] }>; begegnungen: Array<{ id: string; gegner: Array<{ gespraeche?: unknown[] }> }> }>((resolve, reject) => {
      const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
      ws.on('message', (roh: Buffer) => {
        const m = JSON.parse(roh.toString()) as { typ: string; inhalt?: never }
        if (m.typ === 'willkommen') {
          ws.close()
          resolve(m.inhalt!)
        }
      })
      ws.once('error', reject)
    })

  it('Spieler bekommen die Texte weder mit der Vorlage noch mit der Begegnung; die SL schon', async () => {
    const sl = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
    const r = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' }, headers: { cookie: sl } })).json() as { pfad: string }
    const anna = cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: r.pfad.split('/').pop() } }))
    const soldat = (kernDaten().gegner ?? []).find((g) => (g as { id: string }).id === 'geschriebener_soldat') as Record<string, unknown>
    const { id: _id, ...daten } = soldat
    const geheim = { zeilen: [{ sprecher: 'gegner', text: 'Geheim!' }] }
    const k = { name: 'Gang', legende: { '.': 'ebene' }, beschreibung: '-', zeilen: ['....'], zonen: [{ id: 'start', name: 'Start', art: 'start', felder: [[0, 0]] }], objekte: [] }
    const b = { name: 'Gang', ort: '-', karte: 'gang', schwierigkeit: 'leicht', startzonen: ['start'], siegbedingung: '-', gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [3, 0], gespraeche: [geheim] }] }
    const aenderungen = [
      { art: 'gegner', id: 'geschriebener_soldat', daten: { ...daten, gespraeche: [geheim] } },
      { art: 'karten', id: 'gang', daten: k },
      { art: 'begegnungen', id: 'gang', daten: b },
    ]
    const antwort = await app.inject({ method: 'POST', url: '/api/sl/inhalte', payload: { aenderungen }, headers: { cookie: sl } })
    expect(antwort.statusCode, antwort.body).toBe(200)

    const furAnna = await willkommen(anna)
    expect(JSON.stringify(furAnna)).not.toContain('Geheim!')
    const furSl = await willkommen(sl)
    expect(furSl.gegner.find((g) => g.id === 'geschriebener_soldat')!.gespraeche).toHaveLength(1)
    expect(furSl.begegnungen.find((x) => x.id === 'gang')!.gegner[0]!.gespraeche).toHaveLength(1)
  })
})
