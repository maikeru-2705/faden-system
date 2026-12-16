import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/contentFiles'
import { CONTENT_KINDS, loadContentFiles } from '@faden/content/contentFiles'
import { C, GM_NAME, TEST_PASSWORD, createTestApp, type TestApp, type TestAppOptions } from './test-utils.ts'
import { Database } from './db/index.ts'
import { COOKIE, LEGACY_COOKIE, PLUGIN_FRAME, PLUGIN_FRAME_CSP } from './auth.ts'
import { contentFromDatabase } from './services/contentStore.ts'

const content = loadCoreContent()
let app: FastifyInstance
let db: Database

/** Each app comes with its own test platform (GM account, campaign "test" on the given database). */
const platforms = new Map<FastifyInstance, TestApp>()
async function buildApp(opt: TestAppOptions) {
  const t = await createTestApp(opt)
  platforms.set(t.app, t)
  return t.app
}
const loginOn = (a: FastifyInstance) => platforms.get(a)!.gmLogin()
const acceptOn = (a: FastifyInstance, token: string) => platforms.get(a)!.acceptInvite(token)

/** Test data (E-141) into the database; the workshop reads and writes there. */
const fixturesInDb = () => {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ kind, id: x.id, data: x }))))
}
/** An entry from the database (or undefined). */
const fromDb = (kind: (typeof CONTENT_KINDS)[number], id: string) =>
  (db.loadContentRows()[kind] as Array<{ id: string } & Record<string, unknown>>).find((x) => x.id === id) as any

beforeEach(async () => {
  db = new Database(':memory:')
  app = await buildApp({ db, content })
  base = await app.listen({ port: 0, host: '127.0.0.1' })
})
afterEach(async () => {
  await app.close()
})

const cookieFrom = (res: { cookies: Array<{ name: string; value: string }> }) => {
  const c = res.cookies.find((x) => x.name === COOKIE)
  return c ? `${COOKIE}=${c.value}` : ''
}

async function gmLogin() {
  const res = await loginOn(app)
  expect(res.statusCode).toBe(200)
  return cookieFrom(res)
}

async function invitePlayerRoute(gmCookieValue: string, name: string) {
  const res = await app.inject({ method: 'POST', url: C + '/gm/players', payload: { name }, headers: { cookie: gmCookieValue } })
  expect(res.statusCode).toBe(200)
  return res.json() as { id: string; name: string; path: string }
}

/** Takes the invitation with a new account (named after the seat, or `name`). */
async function acceptInvitation(path: string, name?: string) {
  const token = path.split('/').pop()!
  const info = await app.inject({ url: `/api/join/${token}` })
  const account = name ?? (info.statusCode === 200 ? (info.json() as { seat: string }).seat + ' ' + ++accounts : 'Jemand ' + ++accounts)
  return app.inject({ method: 'POST', url: `/api/join/${token}`, payload: { name: account, password: TEST_PASSWORD } })
}
let accounts = 0

/** Real WebSocket connection to the running server (port is assigned at startup). */
let base = ''
function connect(cookie?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace('http', 'ws') + `${C}/ws`, cookie ? { headers: { cookie } } : {})
    watch(ws)
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
}

/** Waits for the next message of a given type. */
const buffer = new WeakMap<WebSocket, Array<Record<string, unknown>>>()
const waiter = new WeakMap<WebSocket, Array<{ type: string; resolve: (m: Record<string, unknown>) => void }>>()
function watch(ws: WebSocket) {
  if (buffer.has(ws)) return
  buffer.set(ws, [])
  waiter.set(ws, [])
  ws.on('message', (raw: Buffer) => {
    const m = JSON.parse(raw.toString()) as Record<string, unknown>
    const w = waiter.get(ws)!
    const i = w.findIndex((x) => x.type === m.type)
    if (i >= 0) w.splice(i, 1)[0]!.resolve(m)
    else buffer.get(ws)!.push(m)
  })
}
function nextOne(ws: WebSocket, type: string): Promise<Record<string, unknown>> {
  watch(ws)
  const p = buffer.get(ws)!
  const i = p.findIndex((m) => m.type === type)
  if (i >= 0) return Promise.resolve(p.splice(i, 1)[0]!)
  return new Promise((resolve) => waiter.get(ws)!.push({ type, resolve }))
}

const login = (payload: Record<string, unknown>, headers: Record<string, string> = {}, on = app) =>
  on.inject({ method: 'POST', url: '/api/login', payload, headers })

describe('Login', () => {
  it('right password → session cookie (httpOnly, SameSite=Lax); /api/me lists the campaigns with role', async () => {
    const res = await login({ name: GM_NAME, password: TEST_PASSWORD })
    expect(res.statusCode).toBe(200)
    const c = res.cookies.find((x) => x.name === COOKIE)!
    expect(c.httpOnly).toBe(true)
    expect(c.sameSite).toBe('Lax')
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: cookieFrom(res) } })
    expect(me.json()).toMatchObject({ account: { name: GM_NAME, isAdmin: true }, campaigns: [{ id: 'test', role: 'gm' }] })
    // the name is matched without case
    expect((await login({ name: GM_NAME.toUpperCase(), password: TEST_PASSWORD })).statusCode).toBe(200)
  })

  it('a session cookie from before the English rename still works and is moved to the new name', async () => {
    const res = await login({ name: GM_NAME, password: TEST_PASSWORD })
    const id = res.cookies.find((x) => x.name === COOKIE)!.value
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: `${LEGACY_COOKIE}=${id}` } })
    expect(me.json()).toMatchObject({ account: { name: GM_NAME } })
    expect(me.cookies.find((x) => x.name === COOKIE)?.value).toBe(id)
    expect(me.cookies.find((x) => x.name === LEGACY_COOKIE)?.value).toBe('')
  })

  it('wrong password or unknown name → the same 401, no cookie', async () => {
    const wrong = await login({ name: GM_NAME, password: 'falsch-falsch' })
    const unknown = await login({ name: 'Niemand', password: TEST_PASSWORD })
    expect(wrong.statusCode).toBe(401)
    expect(unknown.statusCode).toBe(401)
    expect(wrong.json()).toEqual(unknown.json())
    expect(cookieFrom(wrong)).toBe('')
  })

  it('logging out ends the session', async () => {
    const gm = await gmLogin()
    await app.inject({ method: 'POST', url: '/api/logout', headers: { cookie: gm } })
    expect((await app.inject({ url: '/api/me', headers: { cookie: gm } })).statusCode).toBe(401)
  })

  it('requests from foreign sites are rejected', async () => {
    const res = await login({ name: GM_NAME, password: TEST_PASSWORD }, { origin: 'https://boese.example', host: 'localhost' })
    expect(res.statusCode).toBe(403)
  })

  it('behind a proxy: the configured public address counts as own origin', async () => {
    const proxyApp = await buildApp({ db, content, origins: ['https://pc.beispiel.ts.net'] })
    try {
      const request = (origin: string) => login({ name: GM_NAME, password: TEST_PASSWORD }, { origin, host: '127.0.0.1:8080' }, proxyApp)
      expect((await request('https://pc.beispiel.ts.net')).statusCode).toBe(200)
      expect((await request('https://boese.example')).statusCode).toBe(403)
    } finally {
      await proxyApp.close()
    }
  })

  it('security headers are set', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/status' })
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(res.headers['content-security-policy']).toContain("default-src 'self'")
    expect(res.headers['x-frame-options']).toBe('DENY')
  })

  it('the plugin frame may be shown by the platform only, and its scripts reach nothing', async () => {
    const res = await app.inject({ method: 'GET', url: `${PLUGIN_FRAME}?x=1` })
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN')
    const csp = String(res.headers['content-security-policy'])
    expect(csp).toBe(PLUGIN_FRAME_CSP)
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'self'")
    expect(csp).not.toContain('connect-src')
  })
})

describe('Campaign access', () => {
  it('without login 401, without a seat in the campaign 403, unknown campaign 404', async () => {
    expect((await app.inject({ url: `${C}/sounds` })).statusCode).toBe(401)
    const t = platforms.get(app)!
    const { passwordHash } = await import('./security.ts')
    t.platform.createAccount({ id: 'fremd', name: 'Fremde', passwordHash: await passwordHash(TEST_PASSWORD), isAdmin: false })
    const stranger = cookieFrom(await login({ name: 'Fremde', password: TEST_PASSWORD }))
    expect((await app.inject({ url: `${C}/sounds`, headers: { cookie: stranger } })).statusCode).toBe(403)
    expect((await app.inject({ url: '/api/c/gibtsnicht/sounds', headers: { cookie: stranger } })).statusCode).toBe(404)
    // nor over the WebSocket
    const ws = new WebSocket(base.replace('http', 'ws') + `${C}/ws`, { headers: { cookie: stranger } })
    expect(await new Promise<number>((r) => ws.on('close', (c) => r(c)))).toBe(4401)
  })
})

describe('Einladungen', () => {
  it('only the GM can invite', async () => {
    expect((await app.inject({ method: 'POST', url: C + '/gm/players', payload: { name: 'Anna' } })).statusCode).toBe(401)
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Anna')
    const anna = cookieFrom(await acceptInvitation(path))
    expect((await app.inject({ method: 'POST', url: C + '/gm/players', payload: { name: 'Ben' }, headers: { cookie: anna } })).statusCode).toBe(403)
  })

  it('accepting a link → a new account, logged in, a player of the campaign; the seat takes the account name', async () => {
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Anna')
    expect(path).toMatch(/^\/join\/[A-Za-z0-9_-]{40,}$/)
    const info = await app.inject({ url: `/api/join/${path.split('/').pop()}` })
    expect(info.json()).toMatchObject({ campaign: 'Testkampagne', seat: 'Anna', used: false })
    const res = await acceptInvitation(path, 'Anna K.')
    expect(res.statusCode).toBe(200)
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: cookieFrom(res) } })
    expect(me.json()).toMatchObject({ account: { name: 'Anna K.', isAdmin: false }, campaigns: [{ id: 'test', role: 'player' }] })
    const players = (await app.inject({ url: C + '/gm/players', headers: { cookie: gm } })).json() as Array<{ name: string }>
    expect(players.map((p) => p.name)).toContain('Anna K.')
  })

  it('a link takes one account only; a logged-in account can take a link without a new account', async () => {
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Anna')
    expect((await acceptInvitation(path)).statusCode).toBe(200)
    expect((await acceptInvitation(path)).statusCode).toBe(410)
    // an account that exists (here: a second seat for the same person is refused, the GM already leads the campaign)
    const second = await invitePlayerRoute(gm, 'Zweitfigur')
    const res = await app.inject({ method: 'POST', url: `/api/join/${second.path.split('/').pop()}`, headers: { cookie: gm } })
    expect(res.statusCode).toBe(409)
  })

  it('weak passwords and taken names are refused', async () => {
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Anna')
    const token = path.split('/').pop()!
    const join = (name: string, password: string) => app.inject({ method: 'POST', url: `/api/join/${token}`, payload: { name, password } })
    expect((await join('Anna', 'kurz')).statusCode).toBe(400)
    expect((await join(GM_NAME.toLowerCase(), TEST_PASSWORD)).statusCode).toBe(400)
  })

  it('the token is stored only as a hash', async () => {
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Anna')
    const token = path.split('/').pop()!
    const t = platforms.get(app)!
    const rows = t.platform.db.prepare('SELECT token_hash FROM invites').all() as Array<{ token_hash: string }>
    expect(rows).toHaveLength(1)
    expect(rows[0]!.token_hash).not.toBe(token)
    const seats = db.db.prepare('SELECT token_hash FROM players').all() as Array<{ token_hash: string }>
    expect(seats[0]!.token_hash).not.toBe(token)
  })

  it('revoking removes the account from the campaign and invalidates the link; a new link works again', async () => {
    const gm = await gmLogin()
    const { id, path } = await invitePlayerRoute(gm, 'Ben')
    const session = cookieFrom(await acceptInvitation(path))
    expect((await app.inject({ url: `${C}/sounds`, headers: { cookie: session } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: `${C}/gm/players/${id}/revoke`, headers: { cookie: gm } })).statusCode).toBe(200)
    // the account stays, the seat is gone
    expect((await app.inject({ url: '/api/me', headers: { cookie: session } })).json()).toMatchObject({ campaigns: [] })
    expect((await app.inject({ url: `${C}/sounds`, headers: { cookie: session } })).statusCode).toBe(403)
    expect((await acceptInvitation(path)).statusCode).toBe(404)
    const isNew = (await app.inject({ method: 'POST', url: `${C}/gm/players/${id}/new-link`, headers: { cookie: gm } })).json() as { path: string }
    expect((await acceptInvitation(isNew.path)).statusCode).toBe(200)
    expect((await acceptInvitation(path)).statusCode).toBe(404)
  })

  it('a new link moves the seat to whoever takes it next', async () => {
    const gm = await gmLogin()
    const { id, path } = await invitePlayerRoute(gm, 'Cara')
    const first = cookieFrom(await acceptInvitation(path))
    const isNew = (await app.inject({ method: 'POST', url: `${C}/gm/players/${id}/new-link`, headers: { cookie: gm } })).json() as { path: string }
    expect((await app.inject({ url: `${C}/sounds`, headers: { cookie: first } })).statusCode).toBe(403)
    const second = cookieFrom(await acceptInvitation(isNew.path))
    const me = await app.inject({ url: `${C}/sounds`, headers: { cookie: second } })
    expect(me.statusCode).toBe(200)
  })

  it('made-up links are rejected', async () => {
    expect((await acceptInvitation('/join/' + 'x'.repeat(43))).statusCode).toBe(404)
  })
})

describe('Live game over WebSocket', () => {
  it('without login the connection is closed', async () => {
    const ws = new WebSocket(base.replace('http', 'ws') + `${C}/ws`)
    const code = await new Promise<number>((r) => ws.on('close', (c) => r(c)))
    expect(code).toBe(4401)
  })

  it('GM starts an encounter, player moves their heir, both see the events', async () => {
    const gm = await gmLogin()
    const { id, path } = await invitePlayerRoute(gm, 'Anna')
    const playerCookie = cookieFrom(await acceptInvitation(path))

    const gmWs = await connect(gm)
    const welcome = await nextOne(gmWs, 'welcome')
    expect(welcome.me).toMatchObject({ role: 'gm' })

    gmWs.send(JSON.stringify({ type: 'command', command: { type: 'assign', character: 'ysolde', player: id } }))
    await nextOne(gmWs, 'events')
    gmWs.send(
      JSON.stringify({
        type: 'command',
        command: { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', participants: ['ysolde', 'bram', 'nima', 'tavi'] },
      }),
    )
    const started = await nextOne(gmWs, 'events')
    expect((started.list as Array<{ event: { type: string } }>)[0]!.event.type).toBe('encounter/started')

    const playerWs = await connect(playerCookie)
    const playerWelcome = await nextOne(playerWs, 'welcome')
    expect((playerWelcome.state as { encounter: string }).encounter).toBe('oneshot_akt1_geschriebene')

    // someone else's unit: error only to the player
    playerWs.send(JSON.stringify({ type: 'command', command: { type: 'wait', id: 'figur:bram' }, request: 'a1' }))
    expect(await nextOne(playerWs, 'error')).toMatchObject({ text: 'Bram wird nicht von dir gesteuert.', request: 'a1' })

    // moving own unit: both get the event
    const atGm = nextOne(gmWs, 'events')
    playerWs.send(JSON.stringify({ type: 'command', command: { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }, request: 'a2' }))
    const atPlayer = await nextOne(playerWs, 'events')
    expect(atPlayer.request).toBe('a2')
    expect(((await atGm).list as Array<{ event: { type: string } }>)[0]!.event).toMatchObject({ type: 'unit/moved', x: 5, y: 9 })

    // Undo (GM only) resets the game state
    playerWs.send(JSON.stringify({ type: 'undo' }))
    expect(await nextOne(playerWs, 'error')).toMatchObject({ text: 'Nur die Spielleitung kann zurücknehmen.' })
    gmWs.send(JSON.stringify({ type: 'undo' }))
    const newState = (await nextOne(playerWs, 'state')).state as { units: Record<string, { x: number }> }
    expect(newState.units['figur:ysolde']!.x).toBe(0)

    // Events are stored: a new server with the same DB has the same game state
    const app2 = await buildApp({ db, content })
    const base2 = await app2.listen({ port: 0, host: '127.0.0.1' })
    const gm2 = cookieFrom(await loginOn(app2))
    const ws3 = await new Promise<WebSocket>((res) => {
      const w = new WebSocket(base2.replace('http', 'ws') + `${C}/ws`, { headers: { cookie: gm2 } })
      watch(w)
      w.once('open', () => res(w))
    })
    const w3 = await nextOne(ws3, 'welcome')
    expect((w3.state as { encounter: string }).encounter).toBe('oneshot_akt1_geschriebene')
    ws3.terminate()
    await app2.close()

    gmWs.terminate()
    playerWs.terminate()
  })

  it('players do not see hidden GM messages', async () => {
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Anna')
    const playerCookie = cookieFrom(await acceptInvitation(path))
    const gmWs = await connect(gm)
    await nextOne(gmWs, 'welcome')
    const playerWs = await connect(playerCookie)
    await nextOne(playerWs, 'welcome')
    const atPlayer = nextOne(playerWs, 'events')
    gmWs.send(JSON.stringify({ type: 'command', command: { type: 'chat', text: 'geheim', gmOnly: true } }))
    await nextOne(gmWs, 'events')
    gmWs.send(JSON.stringify({ type: 'command', command: { type: 'chat', text: 'für alle' } }))
    const list = (await atPlayer).list as Array<{ event: { text: string } }>
    expect(list).toHaveLength(1)
    expect(list[0]!.event.text).toBe('für alle')
    gmWs.terminate()
    playerWs.terminate()
  })
})

describe('Web-App ausliefern', () => {
  it('SPA routes → index.html, missing assets → 404, new builds without restart', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const root = mkdtempSync(join(tmpdir(), 'faden-web-'))
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>t</title>')
    writeFileSync(join(root, 'assets', 'alt.js'), 'console.log(1)')
    const webApp = await buildApp({ db, content, webRoot: root })
    try {
      const side = await webApp.inject({ url: '/invite/abcdefghijklmnopqrstuvwxyz' })
      expect(side.statusCode).toBe(200)
      expect(side.headers['content-type']).toContain('text/html')
      // links sent before the English rename
      expect((await webApp.inject({ url: '/einladung/abcdefghijklmnopqrstuvwxyz' })).statusCode).toBe(200)
      expect((await webApp.inject({ url: '/assets/alt.js' })).statusCode).toBe(200)
      expect((await webApp.inject({ url: '/assets/fehlt.js' })).statusCode).toBe(404)
      expect((await webApp.inject({ url: '/api/gibtsnicht' })).statusCode).toBe(404)
      // File created only after startup (new build) → is served anyway
      writeFileSync(join(root, 'assets', 'neu.js'), 'console.log(2)')
      const isNew = await webApp.inject({ url: '/assets/neu.js' })
      expect(isNew.statusCode).toBe(200)
      expect(isNew.headers['content-type']).toContain('javascript')
    } finally {
      await webApp.close()
    }
  })
})

describe('Workshop: saving maps and encounters (E-66, E-68)', () => {
  let workshop: FastifyInstance
  let workshopBase: string

  beforeEach(async () => {
    fixturesInDb()
    workshop = await buildApp({ db })
    workshopBase = await workshop.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await workshop.close()
  })

  const ws = (cookie: string) =>
    new Promise<WebSocket>((resolve, reject) => {
      const s = new WebSocket(workshopBase.replace('http', 'ws') + `${C}/ws`, { headers: { cookie } })
      watch(s)
      s.once('open', () => resolve(s))
      s.once('error', reject)
    })
  const login = async () => {
    const res = await loginOn(workshop)
    return cookieFrom(res)
  }
  const newMap = {
    name: 'Testwiese',
    legend: { '.': 'ebene', '#': 'mauer' },
    rows: ['....', '.##.', '....'],
    zones: [
      {
        id: 'start',
        name: 'Start',
        kind: 'start',
        tiles: [
          [0, 0],
          [0, 1],
        ],
      },
    ],
    description: 'Eine kleine Wiese.',
  }

  it('GM saves a new map: file written, all connections get the new state', async () => {
    const gm = await login()
    const s = await ws(gm)
    await nextOne(s, 'welcome')
    const res = await workshop.inject({ method: 'PUT', url: C + '/gm/maps/testwiese', payload: newMap, headers: { cookie: gm } })
    expect(res.statusCode).toBe(200)
    const file = fromDb('maps', 'testwiese')
    expect(file).toMatchObject({ id: 'testwiese', tileMeters: 3, objects: [], rows: newMap.rows })
    const contentData = (await nextOne(s, 'content')).content as { maps: Array<{ id: string }> }
    expect(contentData.maps.map((k) => k.id)).toContain('testwiese')
    s.close()
  })

  it('invalid map → 400 with all problems; invalid ID → 400; player → 401', async () => {
    const gm = await login()
    const broken = { ...newMap, rows: ['....', '.?#'] }
    const res = await workshop.inject({ method: 'PUT', url: C + '/gm/maps/kaputt', payload: broken, headers: { cookie: gm } })
    expect(res.statusCode).toBe(400)
    const problemList = (res.json() as { problems: string[] }).problems.join('\n')
    expect(problemList).toMatch(/Zeile 1 hat 3 statt 4/)
    expect(problemList).toMatch(/„\?“/)
    expect((await workshop.inject({ method: 'PUT', url: C + '/gm/maps/Böse..', payload: newMap, headers: { cookie: gm } })).statusCode).toBe(400)
    expect((await workshop.inject({ method: 'PUT', url: C + '/gm/maps/testwiese', payload: newMap })).statusCode).toBe(401)
    expect(fromDb('maps', 'kaputt')).toBeUndefined()
  })

  it('a map used by an encounter cannot be deleted; an unused one can', async () => {
    const gm = await login()
    expect((await workshop.inject({ method: 'DELETE', url: C + '/gm/maps/traeumergaerten', headers: { cookie: gm } })).statusCode).toBe(409)
    await workshop.inject({ method: 'PUT', url: C + '/gm/maps/testwiese', payload: newMap, headers: { cookie: gm } })
    expect((await workshop.inject({ method: 'DELETE', url: C + '/gm/maps/testwiese', headers: { cookie: gm } })).statusCode).toBe(200)
  })

  it('saving an encounter checks enemies against the map; the running encounter cannot be deleted', async () => {
    const gm = await login()
    await workshop.inject({ method: 'PUT', url: C + '/gm/maps/testwiese', payload: newMap, headers: { cookie: gm } })
    const encounter = {
      name: 'Probe',
      place: 'Test',
      map: 'testwiese',
      difficulty: 'easy',
      startZones: ['start'],
      enemies: [{ template: 'geschriebener_soldat', level: 5, tile: [1, 1] }],
      victoryCondition: 'Alle besiegt.',
    }
    const wall = await workshop.inject({ method: 'PUT', url: C + '/gm/encounters/probe', payload: encounter, headers: { cookie: gm } })
    expect(wall.statusCode).toBe(400)
    expect((wall.json() as { problems: string[] }).problems.join()).toMatch(/nicht betretbar/)
    const good = { ...encounter, enemies: [{ template: 'geschriebener_soldat', level: 5, tile: [3, 2] }] }
    expect((await workshop.inject({ method: 'PUT', url: C + '/gm/encounters/probe', payload: good, headers: { cookie: gm } })).statusCode).toBe(200)

    const s = await ws(gm)
    await nextOne(s, 'welcome')
    s.send(JSON.stringify({ type: 'command', command: { type: 'start_encounter', encounter: 'probe', participants: ['ysolde'] } }))
    await nextOne(s, 'events')
    expect((await workshop.inject({ method: 'DELETE', url: C + '/gm/encounters/probe', headers: { cookie: gm } })).statusCode).toBe(409)
    s.close()
  })

  it('players get encounters without special rules and notes, the GM with them', async () => {
    const gm = await login()
    const invitation = await workshop.inject({ method: 'POST', url: C + '/gm/players', payload: { name: 'Bea' }, headers: { cookie: gm } })
    const token = (invitation.json() as { path: string }).path.split('/').pop()!
    const player = cookieFrom(await acceptOn(workshop, token))
    type B = { id: string; rules: string[]; enemies: Array<{ note?: string }> }
    const act1 = async (cookie: string) => {
      const s = await ws(cookie)
      const w = (await nextOne(s, 'welcome')).content as { encounters: B[] }
      s.close()
      return w.encounters.find((b) => b.id === 'oneshot_akt1_geschriebene')!
    }
    const forGm = await act1(gm)
    // Players only get the encounter that is running
    expect(await act1(player)).toBeUndefined()
    const start = await ws(gm)
    await nextOne(start, 'welcome')
    start.send(JSON.stringify({ type: 'command', command: { type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', participants: ['ysolde'] } }))
    await nextOne(start, 'events')
    start.close()
    const forPlayer = await act1(player)
    expect(forGm.rules.length).toBeGreaterThan(0)
    expect(forGm.enemies.some((g) => g.note)).toBe(true)
    expect(forPlayer.rules).toEqual([])
    expect(forPlayer.enemies.some((g) => g.note)).toBe(false)
    // The filtered content must stay valid for players (otherwise the browser crashes)
    const s = await ws(player)
    const raw = (await nextOne(s, 'welcome')).content as { maps: unknown[]; encounters: unknown[] }
    s.close()
    const { coreData, loadContent, withOwnContent } = await import('@faden/content')
    expect(() => loadContent(withOwnContent(coreData((raw as { packs?: string[] }).packs), raw))).not.toThrow()
    expect((raw as { characters?: unknown[] }).characters?.length).toBeGreaterThan(0)
  })
})

describe('Workshop: several changes at once', () => {
  it('map and encounter together: saved only if both fit', async () => {
    fixturesInDb()
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await loginOn(w))
      const map = fromDb('maps', 'traeumergaerten')
      const encounter = fromDb('encounters', 'oneshot_akt1_geschriebene')
      // Insert a row at the top without shifting the encounter → enemies are misplaced → rejected
      const higher = {
        ...map,
        rows: ['~'.repeat(map.rows[0].length), ...map.rows],
        objects: map.objects.map((o: { tile: number[] }) => ({ ...o, tile: [o.tile[0], o.tile[1]! + 1] })),
        zones: map.zones.map((z: { tiles: number[][] }) => ({ ...z, tiles: z.tiles.map(([x, y]) => [x, y! + 1]) })),
      }
      const alone = await w.inject({
        method: 'POST',
        url: C + '/gm/content',
        payload: { changes: [{ kind: 'maps', id: 'traeumergaerten', data: higher }] },
        headers: { cookie: gm },
      })
      expect(alone.statusCode).toBe(400)
      expect(fromDb('maps', 'traeumergaerten').rows.length).toBe(map.rows.length)
      const shifted = { ...encounter, enemies: encounter.enemies.map((g: { tile: number[] }) => ({ ...g, tile: [g.tile[0], g.tile[1]! + 1] })) }
      const together = await w.inject({
        method: 'POST',
        url: C + '/gm/content',
        payload: {
          changes: [
            { kind: 'maps', id: 'traeumergaerten', data: higher },
            { kind: 'encounters', id: 'oneshot_akt1_geschriebene', data: shifted },
          ],
        },
        headers: { cookie: gm },
      })
      expect(together.statusCode).toBe(200)
      expect(fromDb('maps', 'traeumergaerten').rows.length).toBe(map.rows.length + 1)
      // PUT without content does not delete
      expect((await w.inject({ method: 'PUT', url: C + '/gm/maps/traeumergaerten', headers: { cookie: gm } })).statusCode).toBe(400)
    } finally {
      await w.close()
    }
  })
})

describe('Player characters over WebSocket (2b)', () => {
  it('player submits, GM releases, both see the character; reconnecting restores it', async () => {
    const { emptyCreation } = await import('@faden/game')
    const gm = await gmLogin()
    const { path } = await invitePlayerRoute(gm, 'Cara')
    const player = cookieFrom(await acceptInvitation(path))
    const gmWs = await connect(gm)
    await nextOne(gmWs, 'welcome')
    const playerWs = await connect(player)
    await nextOne(playerWs, 'welcome')
    const creation = {
      ...emptyCreation(content),
      name: 'Cara Wend',
      points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
      personal: 'ruhige_hand',
      talents: ['sword', 'bow'],
    }
    playerWs.send(JSON.stringify({ type: 'command', command: { type: 'submit_character', creation }, request: 'e1' }))
    expect(await nextOne(playerWs, 'events')).toMatchObject({ request: 'e1' })
    await nextOne(gmWs, 'events')
    gmWs.send(JSON.stringify({ type: 'command', command: { type: 'release_character', character: 'sf_cara_wend' } }))
    const free = (await nextOne(playerWs, 'events')).list as Array<{ event: { type: string } }>
    expect(free.map((e) => e.event.type)).toEqual(['character/released', 'assignment/set'])
    playerWs.close()
    const again = await connect(player)
    const w = await nextOne(again, 'welcome')
    expect((w.state as { characters: Record<string, { status: string }> }).characters.sf_cara_wend!.status).toBe('released')
    again.close()
    gmWs.close()
  })
})

describe('Sicherung (E-101)', () => {
  it('only the GM downloads an SQLite copy', async () => {
    expect((await app.inject({ url: C + '/gm/backup' })).statusCode).toBe(401)
    const gm = await gmLogin()
    const r = await app.inject({ url: C + '/gm/backup', headers: { cookie: gm } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="faden-sicherung-.*\.db"/)
    expect(r.rawPayload.subarray(0, 15).toString('latin1')).toBe('SQLite format 3')
  })
})

describe('Workshop: custom abilities and combat arts (E-114)', () => {
  it('GM creates custom ones (file, validated), built-in ones stay untouchable, deleting works', async () => {
    fixturesInDb()
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await loginOn(w))
      const save = (changes: unknown[]) => w.inject({ method: 'POST', url: C + '/gm/content', headers: { cookie: gm }, payload: { changes } })
      const ability = { name: 'Lied der Laterne', source: 'lore', description: 'Res +2.', effects: [{ type: 'stats', stats: { res: 2 } }] }
      const art = { name: 'Funkenhieb', kind: 'sword', rank: 'C', uses: 3, mt: 2, description: 'Ein Hieb voller Funken.' }
      expect(
        (
          await save([
            { kind: 'abilities', id: 'eigen_lied_der_laterne', data: ability },
            { kind: 'combatArts', id: 'eigen_funkenhieb', data: art },
          ])
        ).statusCode,
      ).toBe(200)
      expect(fromDb('abilities', 'eigen_lied_der_laterne')).toBeDefined()
      expect(contentFromDatabase(db).combatArts.get('eigen_funkenhieb')?.name).toBe('Funkenhieb')
      // Do not overwrite built-in ones
      expect((await save([{ kind: 'abilities', id: 'zorn', data: ability }])).statusCode).toBe(400)
      // Invalid effects → 400 with problems
      const broken = await save([{ kind: 'abilities', id: 'eigen_kaputt', data: { ...ability, effects: [{ type: 'doesnotexist' }] } }])
      expect(broken.statusCode).toBe(400)
      expect(broken.json().problems.length).toBeGreaterThan(0)
      // Players may not
      expect((await w.inject({ method: 'POST', url: C + '/gm/content', payload: { changes: [] } })).statusCode).toBe(401)
      expect((await save([{ kind: 'combatArts', id: 'eigen_funkenhieb', data: null }])).statusCode).toBe(200)
      expect(fromDb('combatArts', 'eigen_funkenhieb')).toBeUndefined()
    } finally {
      await w.close()
    }
  })
})

describe('Workshop: characters, enemies and categories (E-122, E-135, E-136)', () => {
  it('GM edits, creates and deletes; items in use and nonsense are rejected', async () => {
    fixturesInDb()
    const base = contentFromDatabase(db)
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await loginOn(w))
      const save = (changes: unknown[]) => w.inject({ method: 'POST', url: C + '/gm/content', headers: { cookie: gm }, payload: { changes } })
      const tavi = { ...base.characters.get('tavi')!, level: 40, profile: { ...base.characters.get('tavi')!.profile!, birthday: '3. Sternmond' } }
      expect((await save([{ kind: 'characters', id: 'tavi', data: tavi }])).statusCode).toBe(200)
      expect(fromDb('characters', 'tavi')).toBeDefined()
      const isNew = contentFromDatabase(db)
      expect(isNew.characters.get('tavi')?.level).toBe(40)
      expect(isNew.characters.get('tavi')?.profile?.birthday).toBe('3. Sternmond')
      expect(isNew.characters.size).toBe(base.characters.size)
      // Tune enemies and create a new one
      const template = [...base.enemies.values()][0]!
      expect(
        (
          await save([
            { kind: 'enemies', id: template.id, data: { ...template, base: { ...template.base, hp: template.base.hp + 5 } } },
            { kind: 'enemies', id: 'testgegner', data: { ...template, name: 'Testgegner' } },
          ])
        ).statusCode,
      ).toBe(200)
      expect(contentFromDatabase(db).enemies.get(template.id)?.base.hp).toBe(template.base.hp + 5)
      expect(contentFromDatabase(db).enemies.get('testgegner')?.name).toBe('Testgegner')
      // Invalid: unknown class in the path → 400 with problems
      const broken = await save([{ kind: 'characters', id: 'tavi', data: { ...tavi, path: ['doesnotexist'] } }])
      expect(broken.statusCode).toBe(400)
      // New category, move enemies into it; a category of the wrong kind does not work
      expect((await save([{ kind: 'categories', id: 'banditen', data: { name: 'Banditen', kind: 'template', color: '#336699' } }])).statusCode).toBe(200)
      expect((await save([{ kind: 'enemies', id: 'testgegner', data: { ...template, name: 'Testgegner', category: 'banditen' } }])).statusCode).toBe(200)
      expect(contentFromDatabase(db).enemies.get('testgegner')?.category).toBe('banditen')
      expect((await save([{ kind: 'enemies', id: 'testgegner', data: { ...template, category: 'erben' } }])).statusCode).toBe(400)
      // A category with entries cannot be deleted
      expect((await save([{ kind: 'categories', id: 'banditen', data: null }])).statusCode).toBe(400)
      // Deleting: file gone; anyone in an encounter stays
      expect(
        (
          await save([
            { kind: 'enemies', id: 'testgegner', data: null },
            { kind: 'categories', id: 'banditen', data: null },
          ])
        ).statusCode,
      ).toBe(200)
      expect(fromDb('enemies', 'testgegner')).toBeUndefined()
      const needed = await save([{ kind: 'enemies', id: 'geschriebener_soldat', data: null }])
      expect(needed.statusCode).toBe(400)
      expect(needed.json().problems.join(' ')).toContain('geschriebener_soldat')
      expect((await save([{ kind: 'characters', id: 'tavi', data: null }])).statusCode).toBe(200)
      expect(contentFromDatabase(db).characters.has('tavi')).toBe(false)
    } finally {
      await w.close()
    }
  })
})
