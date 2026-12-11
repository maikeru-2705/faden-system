import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { nextTrack, type MusicTrack } from '@faden/game'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'
import { detectFormat, MAX_MUSIC_BYTES, MusicService } from './musik.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
/** Kleinste „MP3“: ID3-Kopf + etwas Inhalt. */
const MP3 = Buffer.concat([Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(2000, 7)])

describe('Formaterkennung (E-75)', () => {
  it('erkennt die Formate am Dateianfang', () => {
    expect(detectFormat(MP3)?.mime).toBe('audio/mpeg')
    expect(detectFormat(Buffer.from([0xff, 0xfb, 0x90, 0x00]))?.mime).toBe('audio/mpeg')
    expect(detectFormat(Buffer.from('OggS\x00\x02', 'latin1'))?.mime).toBe('audio/ogg')
    expect(detectFormat(Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt ', 'latin1'))?.mime).toBe('audio/wav')
    expect(detectFormat(Buffer.from('\x00\x00\x00\x20ftypM4A ', 'latin1'))?.mime).toBe('audio/mp4')
    expect(detectFormat(Buffer.from('<html><script>', 'latin1'))).toBeNull()
  })
})

describe('Nächster Titel', () => {
  const t = (id: string, list: string, pos: number): MusicTrack => ({ id, name: id, liste: list, pos, dauer: 60, mime: 'audio/mpeg', groesse: 1 })
  const list = [t('a', 'Kampf', 0), t('b', 'Kampf', 1), t('c', 'Kampf', 2), t('x', 'Lager', 0)]
  it('bleibt in der Liste, springt am Ende an den Anfang; „aus“ hört auf; „titel“ wiederholt', () => {
    expect(nextTrack(list, list[0]!, { wiederholen: 'liste', zufall: false }, 0, true)?.id).toBe('b')
    expect(nextTrack(list, list[2]!, { wiederholen: 'liste', zufall: false }, 0, true)?.id).toBe('a')
    expect(nextTrack(list, list[2]!, { wiederholen: 'aus', zufall: false }, 0, true)).toBeNull()
    expect(nextTrack(list, list[1]!, { wiederholen: 'titel', zufall: false }, 0, true)?.id).toBe('b')
    // „Nächster“ von Hand wiederholt nicht denselben Titel
    expect(nextTrack(list, list[1]!, { wiederholen: 'titel', zufall: false }, 0, false)?.id).toBe('c')
    expect(nextTrack(list, list[0]!, { wiederholen: 'liste', zufall: true }, 0.99, true)?.id).toBe('c')
  })
})

describe('Musik über Server und Verbindung', () => {
  let app: FastifyInstance
  let db: Database
  let dir: string
  let base: string

  beforeEach(async () => {
    db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    app = await buildApp({ db, content: loadCoreContent(), musikOrdner: dir })
    base = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const gm = async () => cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
  const player = async (gmCookieValue: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Pia' }, headers: { cookie: gmCookieValue } })
    const token = (r.json() as { pfad: string }).pfad.split('/').pop()!
    return cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token } }))
  }
  const upload = (c: string, body: Buffer, type = 'audio/mpeg', q = 'name=Schlacht&liste=Kampf&dauer=120') =>
    app.inject({ method: 'PUT', url: `/api/sl/musik?${q}`, payload: body, headers: { cookie: c, 'content-type': type } })

  it('nur die SL lädt hoch; Format wird geprüft; nichts Ungültiges bleibt liegen', async () => {
    const s = await gm()
    const p = await player(s)
    expect((await upload(p, MP3)).statusCode).toBe(401)
    expect((await upload(s, MP3, 'application/octet-stream')).statusCode).toBe(415)
    const wrong = await upload(s, Buffer.from('<html>kein Audio</html>'))
    expect(wrong.statusCode).toBe(400)
    expect(wrong.json().fehler).toMatch(/keine unterstützte Audiodatei/)
    const good = await upload(s, MP3)
    expect(good.statusCode).toBe(200)
    expect(good.json()).toMatchObject({ name: 'Schlacht', liste: 'Kampf', dauer: 120, mime: 'audio/mpeg', groesse: MP3.length })
    expect(readdirSync(dir)).toEqual([`${good.json().id}.mp3`])
  })

  it('zu große Dateien werden abgewiesen', async () => {
    const s = await gm()
    const big = Buffer.alloc(MAX_MUSIC_BYTES + 1024, 1)
    MP3.copy(big)
    const r = await upload(s, big)
    expect(r.statusCode).toBe(400)
    expect(r.json().fehler).toMatch(/größer als/)
    expect(readdirSync(dir)).toEqual([])
  })

  it('Abruf nur angemeldet, mit Range (206) für Spieler', async () => {
    const s = await gm()
    const p = await player(s)
    const id = (await upload(s, MP3)).json().id as string
    expect((await app.inject({ url: `/api/musik/${id}` })).statusCode).toBe(401)
    const whole = await app.inject({ url: `/api/musik/${id}`, headers: { cookie: p } })
    expect(whole.statusCode).toBe(200)
    expect(whole.rawPayload.equals(MP3)).toBe(true)
    const part = await app.inject({ url: `/api/musik/${id}`, headers: { cookie: p, range: 'bytes=0-9' } })
    expect(part.statusCode).toBe(206)
    expect(part.headers['content-range']).toBe(`bytes 0-9/${MP3.length}`)
    expect(part.rawPayload.equals(MP3.subarray(0, 10))).toBe(true)
    expect((await app.inject({ url: '/api/musik/../../geheim', headers: { cookie: p } })).statusCode).toBe(404)
  })

  it('SL steuert Musik; alle bekommen Zustandsänderungen und Begegnungsende stoppt den Titel', async () => {
    const s = await gm()
    const p = await player(s)
    const id = (await upload(s, MP3)).json().id as string
    const connect = (c: string) =>
      new Promise<{ ws: WebSocket; naechste: (type: string) => Promise<Record<string, unknown>> }>((resolve, reject) => {
        const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        const buffer: Array<Record<string, unknown>> = []
        const waiter: Array<{ typ: string; f: (m: Record<string, unknown>) => void }> = []
        ws.on('message', (raw: Buffer) => {
          const m = JSON.parse(raw.toString())
          const i = waiter.findIndex((w) => w.typ === m.typ)
          if (i >= 0) waiter.splice(i, 1)[0]!.f(m)
          else buffer.push(m)
        })
        const nextOne = (type: string) => {
          const i = buffer.findIndex((m) => m.typ === type)
          if (i >= 0) return Promise.resolve(buffer.splice(i, 1)[0]!)
          return new Promise<Record<string, unknown>>((f) => waiter.push({ typ: type, f }))
        }
        ws.once('open', () => resolve({ ws, naechste: nextOne }))
        ws.once('error', reject)
      })
    const a = await connect(s)
    const b = await connect(p)
    const w = await b.naechste('willkommen')
    expect((w.musik as { titel: MusicTrack[] }).titel).toHaveLength(1)
    b.ws.send(JSON.stringify({ typ: 'musik', aktion: { art: 'spielen', titel: id }, anfrage: 'm1' }))
    expect(await b.naechste('fehler')).toMatchObject({ text: 'Die Musik steuert die Spielleitung.' })
    a.ws.send(JSON.stringify({ typ: 'musik', aktion: { art: 'spielen', titel: id }, anfrage: 'm2' }))
    const at = await b.naechste('musik')
    const m = at.musik as { zustand: { titel: string; start: number }; jetzt: number }
    expect(m.zustand.titel).toBe(id)
    expect(Math.abs(m.zustand.start - m.jetzt)).toBeLessThan(1000)
    a.ws.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'begegnung_beenden' }, anfrage: 'a2' }))
    const end = await b.naechste('musik')
    expect((end.musik as { zustand: { titel: string; start: number | null } }).zustand).toMatchObject({ titel: null, start: null })
    a.ws.close()
    b.ws.close()
  })

  it('Erkundung (E-132): Kampfmusik endet mit dem Kampf, dann läuft die Musik von vorher; spontane Kämpfe lassen sie laufen', async () => {
    const s = await gm()
    const cave = (await upload(s, MP3)).json().id as string
    const boss = (await upload(s, MP3)).json().id as string
    const map = {
      name: 'Höhle',
      art: 'erkundung',
      legende: { '.': 'ebene' },
      beschreibung: '-',
      zeilen: ['......', '......'],
      zonen: [
        {
          id: 'start',
          name: 'Start',
          art: 'start',
          felder: [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ],
        },
      ],
      objekte: [],
    }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/hoehle', payload: map, headers: { cookie: s } })).statusCode).toBe(200)
    const enc = {
      name: 'Boss',
      ort: '-',
      karte: 'hoehle',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [5, 1] }],
      musik: { titel: boss },
    }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/begegnungen/hoehle_boss', payload: enc, headers: { cookie: s } })).statusCode).toBe(200)
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: s } })
    await new Promise((r) => ws.once('open', r))
    let n = 0
    const send = (msgText: Record<string, unknown>) =>
      new Promise<void>((resolve, reject) => {
        const request = `e${++n}`
        const f = (raw: Buffer) => {
          const m = JSON.parse(raw.toString()) as { typ: string; anfrage?: string; text?: string }
          if (m.anfrage !== request) return
          ws.off('message', f)
          if (m.typ === 'fehler') reject(new Error(m.text))
          else resolve()
        }
        ws.on('message', f)
        ws.send(JSON.stringify({ ...msgText, anfrage: request }))
      })
    const command = (b: Record<string, unknown>) => send({ typ: 'befehl', befehl: b })
    const trackTitle = () => (JSON.parse(db.config('musik_zustand') ?? '{}') as { titel: string | null }).titel
    await send({ typ: 'musik', aktion: { art: 'spielen', titel: cave } })
    await command({ typ: 'erkundung_starten', karte: 'hoehle', teilnehmer: ['bram'] })
    await command({ typ: 'kampf_hier', begegnung: 'hoehle_boss', beginnt: 'spieler' })
    expect(trackTitle()).toBe(cave)
    await command({ typ: 'ziel_ansage_schliessen' })
    expect(trackTitle()).toBe(boss)
    await command({ typ: 'begegnung_beenden' })
    expect(trackTitle()).toBe(cave)
    // Spontan: keine eigene Musik, die Höhlenmusik läuft einfach weiter
    await command({ typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 4, y: 0 })
    await command({ typ: 'kampf_hier', beginnt: 'gegner' })
    await command({ typ: 'begegnung_beenden' })
    expect(trackTitle()).toBe(cave)
    ws.close()
  })
})

describe('Musikdienst: Ablauf', () => {
  const service = () => {
    const db = new Database(':memory:')
    const dir = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    let messages = 0
    const d = new MusicService(db, dir, () => messages++)
    return { d, db, meldungen: () => messages }
  }

  it('springt am Titelende automatisch zum nächsten der Liste', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'A', liste: 'Kampf', dauer: 0.05 })) as MusicTrack
    const b = (await d.upload(Readable.from([MP3]), { name: 'B', liste: 'Kampf', dauer: 60 })) as MusicTrack
    d.action({ art: 'spielen', titel: a.id })
    await new Promise((r) => setTimeout(r, 150))
    expect(d.status.titel).toBe(b.id)
    expect(d.status.start).not.toBeNull()
    d.end()
  })

  it('Pause merkt die Position, Fortsetzen macht dort weiter; Löschen des laufenden Titels stoppt', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'A', liste: 'Lager', dauer: 300 })) as MusicTrack
    d.action({ art: 'spielen', titel: a.id })
    d.action({ art: 'springen', position: 42 })
    d.action({ art: 'pause' })
    expect(d.status.start).toBeNull()
    expect(d.status.position).toBeGreaterThanOrEqual(42)
    d.action({ art: 'fortsetzen' })
    expect(Date.now() - d.status.start!).toBeGreaterThanOrEqual(42000 - 50)
    expect(d.remove(a.id)).toBe(true)
    expect(d.status.titel).toBeNull()
    d.end()
  })

  it('Musik einer Begegnung (E-125): fester Titel in Schleife, sonst der erste der Liste', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'A', liste: 'Boss', dauer: 300 })) as MusicTrack
    const b = (await d.upload(Readable.from([MP3]), { name: 'B', liste: 'Boss', dauer: 300 })) as MusicTrack
    expect(d.startEncounter({ titel: b.id })).toBeNull()
    expect(d.status).toMatchObject({ titel: b.id, wiederholen: 'titel' })
    expect(d.startEncounter({ liste: 'Boss' })).toBeNull()
    expect(d.status).toMatchObject({ titel: a.id, wiederholen: 'liste' })
    expect(d.startEncounter({ liste: 'Gibt es nicht' })).toMatch(/gibt es nicht/)
    d.end()
  })

  it('Erkundung (E-132): Musik vor dem Kampf merken und danach dort fortsetzen', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'Höhle', liste: 'Erkundung', dauer: 300 })) as MusicTrack
    const b = (await d.upload(Readable.from([MP3]), { name: 'Kampf', liste: 'Boss', dauer: 300 })) as MusicTrack
    d.action({ art: 'spielen', titel: a.id })
    d.action({ art: 'springen', position: 42 })
    d.rememberPreCombat()
    d.startEncounter({ titel: b.id })
    expect(d.status.titel).toBe(b.id)
    expect(d.resumePreCombat()).toBeNull()
    expect(d.status).toMatchObject({ titel: a.id, wiederholen: 'liste' })
    expect(Date.now() - d.status.start!).toBeGreaterThanOrEqual(42000 - 50)
    // Lief vorher nichts, ist nach dem Kampf Stille
    d.action({ art: 'stopp' })
    d.rememberPreCombat()
    d.startEncounter({ titel: b.id })
    d.resumePreCombat()
    expect(d.status.titel).toBeNull()
    d.end()
  })

  it('der Zustand übersteht einen Neustart', async () => {
    const db = new Database(':memory:')
    const dir = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    const d1 = new MusicService(db, dir, () => {})
    const a = (await d1.upload(Readable.from([MP3]), { name: 'A', liste: 'Lager', dauer: 300 })) as MusicTrack
    d1.action({ art: 'spielen', titel: a.id })
    d1.action({ art: 'wiederholen', modus: 'titel' })
    d1.end()
    const d2 = new MusicService(db, dir, () => {})
    expect(d2.status).toMatchObject({ titel: a.id, wiederholen: 'titel' })
    d2.end()
  })
})
