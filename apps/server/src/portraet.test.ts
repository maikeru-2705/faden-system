import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { leereErschaffung } from '@faden/game'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])

describe('Porträt der eigenen Figur (E-94)', () => {
  let app: FastifyInstance
  let ordner: string
  let basis: string

  beforeEach(async () => {
    const db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    ordner = mkdtempSync(join(tmpdir(), 'faden-portraet-'))
    app = await baueApp({ db, content: loadCoreContent(), bilderOrdner: ordner })
    basis = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (r: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  const hoch = (c: string, schluessel: string) =>
    app.inject({ method: 'PUT', url: `/api/bilder/${schluessel}`, payload: PNG, headers: { cookie: c, 'content-type': 'image/png' } })

  it('Spieler setzen nur das Bild ihrer eigenen Figur; die SL alles', async () => {
    const sl = cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
    const einladen = async (name: string) => {
      const { pfad } = (await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: sl } })).json() as { pfad: string }
      return cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token: pfad.split('/').pop() } }))
    }
    const anna = await einladen('Anna')
    const ben = await einladen('Ben')

    // Anna reicht eine Figur ein und wartet, bis sie im Stand steht
    const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: anna } })
    const figurId = await new Promise<string>((resolve, reject) => {
      ws.on('message', (roh: Buffer) => {
        const m = JSON.parse(roh.toString()) as { typ: string; liste?: Array<{ ereignis: { typ: string; figur?: string } }>; text?: string }
        if (m.typ === 'fehler') reject(new Error(m.text))
        const id = m.liste?.find((e) => e.ereignis.typ === 'figur/eingereicht')?.ereignis.figur
        if (id) resolve(id)
      })
      ws.once('open', () =>
        ws.send(
          JSON.stringify({
            typ: 'befehl',
            befehl: {
              typ: 'figur_einreichen',
              erschaffung: {
                ...leereErschaffung(),
                name: 'Mira Falk',
                beschreibung: 'Wildhüterin.',
                herkunft: 'wille',
                hintergrund: 'wildhueter',
                grundklasse: 'rekrut',
                punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
                persoenlich: 'ruhige_hand',
                talente: ['schwert', 'bogen'],
              },
            },
          }),
        ),
      )
    })
    ws.close()

    expect((await hoch(anna, `figur_${figurId}`)).statusCode).toBe(200)
    expect((await hoch(ben, `figur_${figurId}`)).statusCode).toBe(403)
    expect((await hoch(anna, 'figur_ysolde')).statusCode).toBe(403)
    expect((await hoch(anna, 'gegner_soldat')).statusCode).toBe(403)
    expect((await app.inject({ method: 'PUT', url: `/api/bilder/figur_${figurId}`, payload: PNG, headers: { 'content-type': 'image/png' } })).statusCode).toBe(
      401,
    )
    expect((await hoch(sl, 'figur_ysolde')).statusCode).toBe(200)
    expect(readdirSync(ordner).sort()).toEqual([`figur_${figurId}.png`, 'figur_ysolde.png'])
    expect((await app.inject({ method: 'DELETE', url: `/api/bilder/figur_${figurId}`, headers: { cookie: ben } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'DELETE', url: `/api/bilder/figur_${figurId}`, headers: { cookie: anna } })).statusCode).toBe(200)
  })
})
