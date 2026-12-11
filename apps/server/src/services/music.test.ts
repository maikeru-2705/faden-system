import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { nextTrack, type MusicTrack } from '@faden/game'
import { buildApp, setGmPassword } from '../app.ts'
import { CONFIG, Database } from '../db/index.ts'
import { detectFormat, MAX_MUSIC_BYTES, MusicService } from './music.ts'
import { COOKIE } from '../auth.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
/** Smallest "MP3": ID3 header + some content. */
const MP3 = Buffer.concat([Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(2000, 7)])

describe('Formaterkennung (E-75)', () => {
  it('recognizes the formats at the start of the file', () => {
    expect(detectFormat(MP3)?.mime).toBe('audio/mpeg')
    expect(detectFormat(Buffer.from([0xff, 0xfb, 0x90, 0x00]))?.mime).toBe('audio/mpeg')
    expect(detectFormat(Buffer.from('OggS\x00\x02', 'latin1'))?.mime).toBe('audio/ogg')
    expect(detectFormat(Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt ', 'latin1'))?.mime).toBe('audio/wav')
    expect(detectFormat(Buffer.from('\x00\x00\x00\x20ftypM4A ', 'latin1'))?.mime).toBe('audio/mp4')
    expect(detectFormat(Buffer.from('<html><script>', 'latin1'))).toBeNull()
  })
})

describe('Next track', () => {
  const t = (id: string, list: string, pos: number): MusicTrack => ({ id, name: id, list: list, pos, duration: 60, mime: 'audio/mpeg', size: 1 })
  const list = [t('a', 'Kampf', 0), t('b', 'Kampf', 1), t('c', 'Kampf', 2), t('x', 'Lager', 0)]
  it('stays in the list, jumps to the start at the end; "aus" stops; "titel" repeats', () => {
    expect(nextTrack(list, list[0]!, { repeat: 'list', random: false }, 0, true)?.id).toBe('b')
    expect(nextTrack(list, list[2]!, { repeat: 'list', random: false }, 0, true)?.id).toBe('a')
    expect(nextTrack(list, list[2]!, { repeat: 'off', random: false }, 0, true)).toBeNull()
    expect(nextTrack(list, list[1]!, { repeat: 'title', random: false }, 0, true)?.id).toBe('b')
    // "Next" by hand does not repeat the same track
    expect(nextTrack(list, list[1]!, { repeat: 'title', random: false }, 0, false)?.id).toBe('c')
    expect(nextTrack(list, list[0]!, { repeat: 'list', random: true }, 0.99, true)?.id).toBe('c')
  })
})

describe('Music over server and connection', () => {
  let app: FastifyInstance
  let db: Database
  let dir: string
  let base: string

  beforeEach(async () => {
    db = new Database(':memory:')
    await setGmPassword(db, PASSWORD)
    dir = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    app = await buildApp({ db, content: loadCoreContent(), musicDir: dir })
    base = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const gm = async () => cookie(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
  const player = async (gmCookieValue: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name: 'Pia' }, headers: { cookie: gmCookieValue } })
    const token = (r.json() as { path: string }).path.split('/').pop()!
    return cookie(await app.inject({ method: 'POST', url: '/api/invitation', payload: { token } }))
  }
  const upload = (c: string, body: Buffer, type = 'audio/mpeg', q = 'name=Schlacht&list=Kampf&duration=120') =>
    app.inject({ method: 'PUT', url: `/api/gm/music?${q}`, payload: body, headers: { cookie: c, 'content-type': type } })

  it('only the GM uploads; the format is checked; nothing invalid is left behind', async () => {
    const s = await gm()
    const p = await player(s)
    expect((await upload(p, MP3)).statusCode).toBe(401)
    expect((await upload(s, MP3, 'application/octet-stream')).statusCode).toBe(415)
    const wrong = await upload(s, Buffer.from('<html>kein Audio</html>'))
    expect(wrong.statusCode).toBe(400)
    expect(wrong.json().error).toMatch(/keine unterstützte Audiodatei/)
    const good = await upload(s, MP3)
    expect(good.statusCode).toBe(200)
    expect(good.json()).toMatchObject({ name: 'Schlacht', list: 'Kampf', duration: 120, mime: 'audio/mpeg', size: MP3.length })
    expect(readdirSync(dir)).toEqual([`${good.json().id}.mp3`])
  })

  it('files that are too large are rejected', async () => {
    const s = await gm()
    const big = Buffer.alloc(MAX_MUSIC_BYTES + 1024, 1)
    MP3.copy(big)
    const r = await upload(s, big)
    expect(r.statusCode).toBe(400)
    expect(r.json().error).toMatch(/größer als/)
    expect(readdirSync(dir)).toEqual([])
  })

  it('fetching only when logged in, with Range (206) for players', async () => {
    const s = await gm()
    const p = await player(s)
    const id = (await upload(s, MP3)).json().id as string
    expect((await app.inject({ url: `/api/music/${id}` })).statusCode).toBe(401)
    const whole = await app.inject({ url: `/api/music/${id}`, headers: { cookie: p } })
    expect(whole.statusCode).toBe(200)
    expect(whole.rawPayload.equals(MP3)).toBe(true)
    const part = await app.inject({ url: `/api/music/${id}`, headers: { cookie: p, range: 'bytes=0-9' } })
    expect(part.statusCode).toBe(206)
    expect(part.headers['content-range']).toBe(`bytes 0-9/${MP3.length}`)
    expect(part.rawPayload.equals(MP3.subarray(0, 10))).toBe(true)
    expect((await app.inject({ url: '/api/music/../../geheim', headers: { cookie: p } })).statusCode).toBe(404)
  })

  it('the GM controls music; everyone gets state changes and the end of an encounter stops the track', async () => {
    const s = await gm()
    const p = await player(s)
    const id = (await upload(s, MP3)).json().id as string
    const connect = (c: string) =>
      new Promise<{ ws: WebSocket; next: (type: string) => Promise<Record<string, unknown>> }>((resolve, reject) => {
        const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        const buffer: Array<Record<string, unknown>> = []
        const waiter: Array<{ type: string; f: (m: Record<string, unknown>) => void }> = []
        ws.on('message', (raw: Buffer) => {
          const m = JSON.parse(raw.toString())
          const i = waiter.findIndex((w) => w.type === m.type)
          if (i >= 0) waiter.splice(i, 1)[0]!.f(m)
          else buffer.push(m)
        })
        const nextOne = (type: string) => {
          const i = buffer.findIndex((m) => m.type === type)
          if (i >= 0) return Promise.resolve(buffer.splice(i, 1)[0]!)
          return new Promise<Record<string, unknown>>((f) => waiter.push({ type: type, f }))
        }
        ws.once('open', () => resolve({ ws, next: nextOne }))
        ws.once('error', reject)
      })
    const a = await connect(s)
    const b = await connect(p)
    const w = await b.next('welcome')
    expect((w.music as { title: MusicTrack[] }).title).toHaveLength(1)
    b.ws.send(JSON.stringify({ type: 'music', action: { kind: 'play', title: id }, request: 'm1' }))
    expect(await b.next('error')).toMatchObject({ text: 'Die Musik steuert die Spielleitung.' })
    a.ws.send(JSON.stringify({ type: 'music', action: { kind: 'play', title: id }, request: 'm2' }))
    const at = await b.next('music')
    const m = at.music as { status: { title: string; start: number }; now: number }
    expect(m.status.title).toBe(id)
    expect(Math.abs(m.status.start - m.now)).toBeLessThan(1000)
    a.ws.send(JSON.stringify({ type: 'command', command: { type: 'end_encounter' }, request: 'a2' }))
    const end = await b.next('music')
    expect((end.music as { status: { title: string; start: number | null } }).status).toMatchObject({ title: null, start: null })
    a.ws.close()
    b.ws.close()
  })

  it('Exploration (E-132): battle music ends with the fight, then the earlier music resumes; spontaneous fights let it keep playing', async () => {
    const s = await gm()
    const cave = (await upload(s, MP3)).json().id as string
    const boss = (await upload(s, MP3)).json().id as string
    const map = {
      name: 'Höhle',
      kind: 'exploration',
      legend: { '.': 'ebene' },
      description: '-',
      rows: ['......', '......'],
      zones: [
        {
          id: 'start',
          name: 'Start',
          kind: 'start',
          tiles: [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ],
        },
      ],
      objects: [],
    }
    expect((await app.inject({ method: 'PUT', url: '/api/gm/maps/hoehle', payload: map, headers: { cookie: s } })).statusCode).toBe(200)
    const enc = {
      name: 'Boss',
      place: '-',
      map: 'hoehle',
      difficulty: 'easy',
      startZones: ['start'],
      victoryCondition: '-',
      enemies: [{ template: 'geschriebener_soldat', level: 1, tile: [5, 1] }],
      music: { title: boss },
    }
    expect((await app.inject({ method: 'PUT', url: '/api/gm/encounters/hoehle_boss', payload: enc, headers: { cookie: s } })).statusCode).toBe(200)
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: s } })
    await new Promise((r) => ws.once('open', r))
    let n = 0
    const send = (msgText: Record<string, unknown>) =>
      new Promise<void>((resolve, reject) => {
        const request = `e${++n}`
        const f = (raw: Buffer) => {
          const m = JSON.parse(raw.toString()) as { type: string; request?: string; text?: string }
          if (m.request !== request) return
          ws.off('message', f)
          if (m.type === 'error') reject(new Error(m.text))
          else resolve()
        }
        ws.on('message', f)
        ws.send(JSON.stringify({ ...msgText, request: request }))
      })
    const command = (b: Record<string, unknown>) => send({ type: 'command', command: b })
    const trackTitle = () => (JSON.parse(db.config(CONFIG.musicState) ?? '{}') as { title: string | null }).title
    await send({ type: 'music', action: { kind: 'play', title: cave } })
    await command({ type: 'start_exploration', map: 'hoehle', participants: ['bram'] })
    await command({ type: 'combat_here', encounter: 'hoehle_boss', starts: 'player' })
    expect(trackTitle()).toBe(cave)
    await command({ type: 'close_target_announcement' })
    expect(trackTitle()).toBe(boss)
    await command({ type: 'end_encounter' })
    expect(trackTitle()).toBe(cave)
    // Spontaneous: no music of its own, the cave music simply keeps playing
    await command({ type: 'place_marker', template: 'geschriebener_soldat', level: 1, x: 4, y: 0 })
    await command({ type: 'combat_here', starts: 'enemy' })
    await command({ type: 'end_encounter' })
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
    return { d, db, messages: () => messages }
  }

  it('automatically jumps to the next track in the list at the end of a track', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'A', list: 'Kampf', duration: 0.05 })) as MusicTrack
    const b = (await d.upload(Readable.from([MP3]), { name: 'B', list: 'Kampf', duration: 60 })) as MusicTrack
    d.action({ kind: 'play', title: a.id })
    await new Promise((r) => setTimeout(r, 150))
    expect(d.status.title).toBe(b.id)
    expect(d.status.start).not.toBeNull()
    d.end()
  })

  it('pause remembers the position, resuming continues there; deleting the running track stops it', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'A', list: 'Lager', duration: 300 })) as MusicTrack
    d.action({ kind: 'play', title: a.id })
    d.action({ kind: 'jump', position: 42 })
    d.action({ kind: 'pause' })
    expect(d.status.start).toBeNull()
    expect(d.status.position).toBeGreaterThanOrEqual(42)
    d.action({ kind: 'resume' })
    expect(Date.now() - d.status.start!).toBeGreaterThanOrEqual(42000 - 50)
    expect(d.remove(a.id)).toBe(true)
    expect(d.status.title).toBeNull()
    d.end()
  })

  it('Music of an encounter (E-125): fixed track on loop, otherwise the first of the list', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'A', list: 'Boss', duration: 300 })) as MusicTrack
    const b = (await d.upload(Readable.from([MP3]), { name: 'B', list: 'Boss', duration: 300 })) as MusicTrack
    expect(d.startEncounter({ title: b.id })).toBeNull()
    expect(d.status).toMatchObject({ title: b.id, repeat: 'title' })
    expect(d.startEncounter({ list: 'Boss' })).toBeNull()
    expect(d.status).toMatchObject({ title: a.id, repeat: 'list' })
    expect(d.startEncounter({ list: 'Gibt es nicht' })).toMatch(/gibt es nicht/)
    d.end()
  })

  it('Exploration (E-132): remember the music before the fight and continue it afterwards', async () => {
    const { d } = service()
    const a = (await d.upload(Readable.from([MP3]), { name: 'Höhle', list: 'Erkundung', duration: 300 })) as MusicTrack
    const b = (await d.upload(Readable.from([MP3]), { name: 'Kampf', list: 'Boss', duration: 300 })) as MusicTrack
    d.action({ kind: 'play', title: a.id })
    d.action({ kind: 'jump', position: 42 })
    d.rememberPreCombat()
    d.startEncounter({ title: b.id })
    expect(d.status.title).toBe(b.id)
    expect(d.resumePreCombat()).toBeNull()
    expect(d.status).toMatchObject({ title: a.id, repeat: 'list' })
    expect(Date.now() - d.status.start!).toBeGreaterThanOrEqual(42000 - 50)
    // If nothing was playing before, there is silence after the fight
    d.action({ kind: 'stop' })
    d.rememberPreCombat()
    d.startEncounter({ title: b.id })
    d.resumePreCombat()
    expect(d.status.title).toBeNull()
    d.end()
  })

  it('the state survives a restart', async () => {
    const db = new Database(':memory:')
    const dir = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    const d1 = new MusicService(db, dir, () => {})
    const a = (await d1.upload(Readable.from([MP3]), { name: 'A', list: 'Lager', duration: 300 })) as MusicTrack
    d1.action({ kind: 'play', title: a.id })
    d1.action({ kind: 'repeat', mode: 'title' })
    d1.end()
    const d2 = new MusicService(db, dir, () => {})
    expect(d2.status).toMatchObject({ title: a.id, repeat: 'title' })
    d2.end()
  })
})
