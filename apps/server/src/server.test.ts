import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { CONTENT_KINDS, loadContentFiles } from '@faden/content/dateien'
import { buildApp, COOKIE, LEGACY_COOKIE, contentFromDatabase, setGmPassword } from './app.ts'
import { Database } from './db.ts'

const content = loadCoreContent()
const PASSWORD = 'ein-sicheres-sl-passwort'
let app: FastifyInstance
let db: Database

/** Testdaten (E-141) in die Datenbank; die Werkstatt liest und schreibt dort. */
const fixturesInDb = () => {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ kind: kind, id: x.id, data: x }))))
}
/** Ein Eintrag aus der Datenbank (oder undefined). */
const fromDb = (kind: (typeof CONTENT_KINDS)[number], id: string) =>
  (db.loadContentRows()[kind] as Array<{ id: string } & Record<string, unknown>>).find((x) => x.id === id) as any

beforeEach(async () => {
  db = new Database(':memory:')
  await setGmPassword(db, PASSWORD)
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
  const res = await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } })
  expect(res.statusCode).toBe(200)
  return cookieFrom(res)
}

async function invitePlayerRoute(gmCookieValue: string, name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name }, headers: { cookie: gmCookieValue } })
  expect(res.statusCode).toBe(200)
  return res.json() as { id: string; name: string; path: string }
}

async function acceptInvitation(path: string, name?: string) {
  const token = path.split('/').pop()!
  return app.inject({ method: 'POST', url: '/api/invitation', payload: { token, ...(name ? { name } : {}) } })
}

/** Echte WebSocket-Verbindung zum laufenden Server (Port wird beim Start vergeben). */
let base = ''
function connect(cookie?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', cookie ? { headers: { cookie } } : {})
    watch(ws)
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
}

/** Wartet auf die nächste Nachricht eines bestimmten Typs. */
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
  return new Promise((resolve) => waiter.get(ws)!.push({ type: type, resolve }))
}

describe('Anmeldung der Spielleitung', () => {
  it('richtiges Passwort → Sitzungs-Cookie (httpOnly, SameSite=Lax)', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } })
    expect(res.statusCode).toBe(200)
    const c = res.cookies.find((x) => x.name === COOKIE)!
    expect(c.httpOnly).toBe(true)
    expect(c.sameSite).toBe('Lax')
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: cookieFrom(res) } })
    expect(me.json()).toMatchObject({ role: 'gm' })
  })

  it('a session cookie from before the English rename still works and is moved to the new name', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } })
    const id = res.cookies.find((x) => x.name === COOKIE)!.value
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: `${LEGACY_COOKIE}=${id}` } })
    expect(me.json()).toMatchObject({ role: 'gm' })
    expect(me.cookies.find((x) => x.name === COOKIE)?.value).toBe(id)
    expect(me.cookies.find((x) => x.name === LEGACY_COOKIE)?.value).toBe('')
  })

  it('falsches Passwort → 401, kein Cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: 'falsch' } })
    expect(res.statusCode).toBe(401)
    expect(cookieFrom(res)).toBe('')
  })

  it('Anfragen von fremden Seiten werden abgewiesen', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/gm/login',
      payload: { password: PASSWORD },
      headers: { origin: 'https://boese.example', host: 'localhost' },
    })
    expect(res.statusCode).toBe(403)
  })

  it('hinter einem Proxy: die eingetragene öffentliche Adresse gilt als eigener Ursprung', async () => {
    const proxyApp = await buildApp({ db, content, origins: ['https://pc.beispiel.ts.net'] })
    try {
      const request = (origin: string) =>
        proxyApp.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD }, headers: { origin, host: '127.0.0.1:8080' } })
      expect((await request('https://pc.beispiel.ts.net')).statusCode).toBe(200)
      expect((await request('https://boese.example')).statusCode).toBe(403)
    } finally {
      await proxyApp.close()
    }
  })

  it('Sicherheits-Header sind gesetzt', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/status' })
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(res.headers['content-security-policy']).toContain("default-src 'self'")
  })
})

describe('Einladungen', () => {
  it('nur die SL kann einladen', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name: 'Anna' } })
    expect(res.statusCode).toBe(401)
  })

  it('Link annehmen → angemeldet als Spieler, Name änderbar', async () => {
    const gm = await gmLogin()
    const { path: path } = await invitePlayerRoute(gm, 'Anna')
    expect(path).toMatch(/^\/invite\/[A-Za-z0-9_-]{40,}$/)
    const res = await acceptInvitation(path, 'Anna K.')
    expect(res.statusCode).toBe(200)
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: cookieFrom(res) } })
    expect(me.json()).toMatchObject({ role: 'player', name: 'Anna K.' })
  })

  it('der Token wird nicht im Klartext gespeichert', async () => {
    const gm = await gmLogin()
    const { path: path } = await invitePlayerRoute(gm, 'Anna')
    const token = path.split('/').pop()!
    const lines = db.db.prepare('SELECT token_hash FROM players').all() as Array<{ token_hash: string }>
    expect(lines[0]!.token_hash).not.toBe(token)
  })

  it('widerrufen beendet Sitzungen und macht den Link ungültig; neuer Link geht wieder', async () => {
    const gm = await gmLogin()
    const { id, path: path } = await invitePlayerRoute(gm, 'Ben')
    const session = cookieFrom(await acceptInvitation(path))
    await app.inject({ method: 'POST', url: `/api/gm/players/${id}/revoke`, headers: { cookie: gm } })
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: session } })).statusCode).toBe(401)
    expect((await acceptInvitation(path)).statusCode).toBe(404)
    const isNew = (await app.inject({ method: 'POST', url: `/api/gm/players/${id}/new-link`, headers: { cookie: gm } })).json() as { path: string }
    expect((await acceptInvitation(isNew.path)).statusCode).toBe(200)
    expect((await acceptInvitation(path)).statusCode).toBe(404)
  })

  it('erfundene Links werden abgelehnt', async () => {
    expect((await acceptInvitation('/invite/' + 'x'.repeat(43))).statusCode).toBe(404)
  })
})

describe('Live-Spiel über WebSocket', () => {
  it('ohne Anmeldung wird die Verbindung geschlossen', async () => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws')
    const code = await new Promise<number>((r) => ws.on('close', (c) => r(c)))
    expect(code).toBe(4401)
  })

  it('SL startet eine Begegnung, Spieler bewegt seinen Erben, beide sehen die Ereignisse', async () => {
    const gm = await gmLogin()
    const { id, path: path } = await invitePlayerRoute(gm, 'Anna')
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

    // fremde Einheit: Fehler nur an den Spieler
    playerWs.send(JSON.stringify({ type: 'command', command: { type: 'wait', id: 'figur:bram' }, request: 'a1' }))
    expect(await nextOne(playerWs, 'error')).toMatchObject({ text: 'Bram wird nicht von dir gesteuert.', request: 'a1' })

    // eigene Einheit bewegen: beide bekommen das Ereignis
    const atGm = nextOne(gmWs, 'events')
    playerWs.send(JSON.stringify({ type: 'command', command: { type: 'move', id: 'figur:ysolde', x: 5, y: 9 }, request: 'a2' }))
    const atPlayer = await nextOne(playerWs, 'events')
    expect(atPlayer.request).toBe('a2')
    expect(((await atGm).list as Array<{ event: { type: string } }>)[0]!.event).toMatchObject({ type: 'unit/moved', x: 5, y: 9 })

    // Rückgängig (nur SL) setzt den Stand zurück
    playerWs.send(JSON.stringify({ type: 'undo' }))
    expect(await nextOne(playerWs, 'error')).toMatchObject({ text: 'Nur die Spielleitung kann zurücknehmen.' })
    gmWs.send(JSON.stringify({ type: 'undo' }))
    const newState = (await nextOne(playerWs, 'state')).state as { units: Record<string, { x: number }> }
    expect(newState.units['figur:ysolde']!.x).toBe(0)

    // Ereignisse sind gespeichert: neuer Server mit derselben DB hat denselben Stand
    const app2 = await buildApp({ db, content })
    const base2 = await app2.listen({ port: 0, host: '127.0.0.1' })
    const ws3 = await new Promise<WebSocket>((res) => {
      const w = new WebSocket(base2.replace('http', 'ws') + '/ws', { headers: { cookie: gm } })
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

  it('verdeckte SL-Nachrichten sehen Spieler nicht', async () => {
    const gm = await gmLogin()
    const { path: path } = await invitePlayerRoute(gm, 'Anna')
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
  it('SPA-Routen → index.html, fehlende Assets → 404, neue Builds ohne Neustart', async () => {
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
      // Datei erst nach dem Start angelegt (neuer Build) → wird trotzdem ausgeliefert
      writeFileSync(join(root, 'assets', 'neu.js'), 'console.log(2)')
      const isNew = await webApp.inject({ url: '/assets/neu.js' })
      expect(isNew.statusCode).toBe(200)
      expect(isNew.headers['content-type']).toContain('javascript')
    } finally {
      await webApp.close()
    }
  })
})

describe('Werkstatt: Karten und Begegnungen speichern (E-66, E-68)', () => {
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
      const s = new WebSocket(workshopBase.replace('http', 'ws') + '/ws', { headers: { cookie } })
      watch(s)
      s.once('open', () => resolve(s))
      s.once('error', reject)
    })
  const login = async () => {
    const res = await workshop.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } })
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

  it('SL speichert eine neue Karte: Datei geschrieben, alle Verbindungen bekommen den neuen Stand', async () => {
    const gm = await login()
    const s = await ws(gm)
    await nextOne(s, 'welcome')
    const res = await workshop.inject({ method: 'PUT', url: '/api/gm/maps/testwiese', payload: newMap, headers: { cookie: gm } })
    expect(res.statusCode).toBe(200)
    const file = fromDb('maps', 'testwiese')
    expect(file).toMatchObject({ id: 'testwiese', tileMeters: 3, objects: [], rows: newMap.rows })
    const contentData = (await nextOne(s, 'content')).content as { maps: Array<{ id: string }> }
    expect(contentData.maps.map((k) => k.id)).toContain('testwiese')
    s.close()
  })

  it('ungültige Karte → 400 mit allen Problemen; ungültige ID → 400; Spieler → 401', async () => {
    const gm = await login()
    const broken = { ...newMap, rows: ['....', '.?#'] }
    const res = await workshop.inject({ method: 'PUT', url: '/api/gm/maps/kaputt', payload: broken, headers: { cookie: gm } })
    expect(res.statusCode).toBe(400)
    const problemList = (res.json() as { problems: string[] }).problems.join('\n')
    expect(problemList).toMatch(/Zeile 1 hat 3 statt 4/)
    expect(problemList).toMatch(/„\?“/)
    expect((await workshop.inject({ method: 'PUT', url: '/api/gm/maps/Böse..', payload: newMap, headers: { cookie: gm } })).statusCode).toBe(400)
    expect((await workshop.inject({ method: 'PUT', url: '/api/gm/maps/testwiese', payload: newMap })).statusCode).toBe(401)
    expect(fromDb('maps', 'kaputt')).toBeUndefined()
  })

  it('eine Karte, die eine Begegnung nutzt, lässt sich nicht löschen; eine ungenutzte schon', async () => {
    const gm = await login()
    expect((await workshop.inject({ method: 'DELETE', url: '/api/gm/maps/traeumergaerten', headers: { cookie: gm } })).statusCode).toBe(409)
    await workshop.inject({ method: 'PUT', url: '/api/gm/maps/testwiese', payload: newMap, headers: { cookie: gm } })
    expect((await workshop.inject({ method: 'DELETE', url: '/api/gm/maps/testwiese', headers: { cookie: gm } })).statusCode).toBe(200)
  })

  it('Begegnung speichern prüft Gegner gegen die Karte; die laufende Begegnung lässt sich nicht löschen', async () => {
    const gm = await login()
    await workshop.inject({ method: 'PUT', url: '/api/gm/maps/testwiese', payload: newMap, headers: { cookie: gm } })
    const encounter = {
      name: 'Probe',
      place: 'Test',
      map: 'testwiese',
      difficulty: 'easy',
      startZones: ['start'],
      enemies: [{ template: 'geschriebener_soldat', level: 5, tile: [1, 1] }],
      victoryCondition: 'Alle besiegt.',
    }
    const wall = await workshop.inject({ method: 'PUT', url: '/api/gm/encounters/probe', payload: encounter, headers: { cookie: gm } })
    expect(wall.statusCode).toBe(400)
    expect((wall.json() as { problems: string[] }).problems.join()).toMatch(/nicht betretbar/)
    const good = { ...encounter, enemies: [{ template: 'geschriebener_soldat', level: 5, tile: [3, 2] }] }
    expect((await workshop.inject({ method: 'PUT', url: '/api/gm/encounters/probe', payload: good, headers: { cookie: gm } })).statusCode).toBe(200)

    const s = await ws(gm)
    await nextOne(s, 'welcome')
    s.send(JSON.stringify({ type: 'command', command: { type: 'start_encounter', encounter: 'probe', participants: ['ysolde'] } }))
    await nextOne(s, 'events')
    expect((await workshop.inject({ method: 'DELETE', url: '/api/gm/encounters/probe', headers: { cookie: gm } })).statusCode).toBe(409)
    s.close()
  })

  it('Spieler bekommen Begegnungen ohne Sonderregeln und Notizen, die SL mit', async () => {
    const gm = await login()
    const invitation = await workshop.inject({ method: 'POST', url: '/api/gm/players', payload: { name: 'Bea' }, headers: { cookie: gm } })
    const token = (invitation.json() as { path: string }).path.split('/').pop()!
    const player = cookieFrom(await workshop.inject({ method: 'POST', url: '/api/invitation', payload: { token } }))
    type B = { id: string; rules: string[]; enemies: Array<{ note?: string }> }
    const act1 = async (cookie: string) => {
      const s = await ws(cookie)
      const w = (await nextOne(s, 'welcome')).content as { encounters: B[] }
      s.close()
      return w.encounters.find((b) => b.id === 'oneshot_akt1_geschriebene')!
    }
    const forGm = await act1(gm)
    const forPlayer = await act1(player)
    expect(forGm.rules.length).toBeGreaterThan(0)
    expect(forGm.enemies.some((g) => g.note)).toBe(true)
    expect(forPlayer.rules).toEqual([])
    expect(forPlayer.enemies.some((g) => g.note)).toBe(false)
    // Die gefilterten Inhalte müssen für Spieler gültig bleiben (sonst stürzt der Browser ab)
    const s = await ws(player)
    const raw = (await nextOne(s, 'welcome')).content as { maps: unknown[]; encounters: unknown[] }
    s.close()
    const { coreData, loadContent, withOwnContent } = await import('@faden/content')
    expect(() => loadContent(withOwnContent(coreData(), raw))).not.toThrow()
    expect((raw as { characters?: unknown[] }).characters?.length).toBeGreaterThan(0)
  })
})

describe('Werkstatt: mehrere Änderungen auf einmal', () => {
  it('Karte und Begegnung zusammen: nur wenn beides passt, wird gespeichert', async () => {
    fixturesInDb()
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await w.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
      const map = fromDb('maps', 'traeumergaerten')
      const encounter = fromDb('encounters', 'oneshot_akt1_geschriebene')
      // Eine Zeile oben einfügen, ohne die Begegnung zu verschieben → Gegner stehen falsch → abgelehnt
      const higher = {
        ...map,
        rows: ['~'.repeat(map.rows[0].length), ...map.rows],
        objects: map.objects.map((o: { tile: number[] }) => ({ ...o, tile: [o.tile[0], o.tile[1]! + 1] })),
        zones: map.zones.map((z: { tiles: number[][] }) => ({ ...z, tiles: z.tiles.map(([x, y]) => [x, y! + 1]) })),
      }
      const alone = await w.inject({
        method: 'POST',
        url: '/api/gm/content',
        payload: { changes: [{ kind: 'maps', id: 'traeumergaerten', data: higher }] },
        headers: { cookie: gm },
      })
      expect(alone.statusCode).toBe(400)
      expect(fromDb('maps', 'traeumergaerten').rows.length).toBe(map.rows.length)
      const shifted = { ...encounter, enemies: encounter.enemies.map((g: { tile: number[] }) => ({ ...g, tile: [g.tile[0], g.tile[1]! + 1] })) }
      const together = await w.inject({
        method: 'POST',
        url: '/api/gm/content',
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
      // PUT ohne Inhalt löscht nicht
      expect((await w.inject({ method: 'PUT', url: '/api/gm/maps/traeumergaerten', headers: { cookie: gm } })).statusCode).toBe(400)
    } finally {
      await w.close()
    }
  })
})

describe('Spielerfiguren über WebSocket (2b)', () => {
  it('Spieler reicht ein, SL gibt frei, beide sehen die Figur; Neuverbinden stellt sie wieder her', async () => {
    const { emptyCreation } = await import('@faden/game')
    const gm = await gmLogin()
    const { path: path } = await invitePlayerRoute(gm, 'Cara')
    const player = cookieFrom(await acceptInvitation(path))
    const gmWs = await connect(gm)
    await nextOne(gmWs, 'welcome')
    const playerWs = await connect(player)
    await nextOne(playerWs, 'welcome')
    const creation = {
      ...emptyCreation(),
      name: 'Cara Wend',
      points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
      personal: 'ruhige_hand',
      talents: ['sword', 'bow'],
    }
    playerWs.send(JSON.stringify({ type: 'command', command: { type: 'submit_character', creation: creation }, request: 'e1' }))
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
  it('nur die SL lädt eine SQLite-Kopie herunter', async () => {
    expect((await app.inject({ url: '/api/gm/backup' })).statusCode).toBe(401)
    const gm = await gmLogin()
    const r = await app.inject({ url: '/api/gm/backup', headers: { cookie: gm } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="faden-sicherung-.*\.db"/)
    expect(r.rawPayload.subarray(0, 15).toString('latin1')).toBe('SQLite format 3')
  })
})

describe('Werkstatt: eigene Fähigkeiten und Kampfkünste (E-114)', () => {
  it('SL legt eigene an (Datei, geprüft), eingebaute bleiben unantastbar, Löschen geht', async () => {
    fixturesInDb()
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await w.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
      const save = (changes: unknown[]) => w.inject({ method: 'POST', url: '/api/gm/content', headers: { cookie: gm }, payload: { changes: changes } })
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
      // Eingebaute nicht überschreiben
      expect((await save([{ kind: 'abilities', id: 'zorn', data: ability }])).statusCode).toBe(400)
      // Ungültige Effekte → 400 mit Problemen
      const broken = await save([{ kind: 'abilities', id: 'eigen_kaputt', data: { ...ability, effects: [{ type: 'doesnotexist' }] } }])
      expect(broken.statusCode).toBe(400)
      expect(broken.json().problems.length).toBeGreaterThan(0)
      // Spieler dürfen nicht
      expect((await w.inject({ method: 'POST', url: '/api/gm/content', payload: { changes: [] } })).statusCode).toBe(401)
      expect((await save([{ kind: 'combatArts', id: 'eigen_funkenhieb', data: null }])).statusCode).toBe(200)
      expect(fromDb('combatArts', 'eigen_funkenhieb')).toBeUndefined()
    } finally {
      await w.close()
    }
  })
})

describe('Werkstatt: Figuren, Gegner und Kategorien (E-122, E-135, E-136)', () => {
  it('SL ändert, legt an und löscht; Gebrauchtes und Unsinn werden abgelehnt', async () => {
    fixturesInDb()
    const base = contentFromDatabase(db)
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await w.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } }))
      const save = (changes: unknown[]) => w.inject({ method: 'POST', url: '/api/gm/content', headers: { cookie: gm }, payload: { changes: changes } })
      const tavi = { ...base.characters.get('tavi')!, level: 40, profile: { ...base.characters.get('tavi')!.profile!, birthday: '3. Sternmond' } }
      expect((await save([{ kind: 'characters', id: 'tavi', data: tavi }])).statusCode).toBe(200)
      expect(fromDb('characters', 'tavi')).toBeDefined()
      const isNew = contentFromDatabase(db)
      expect(isNew.characters.get('tavi')?.level).toBe(40)
      expect(isNew.characters.get('tavi')?.profile?.birthday).toBe('3. Sternmond')
      expect(isNew.characters.size).toBe(base.characters.size)
      // Gegner tunen und einen neuen anlegen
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
      // Ungültig: unbekannte Klasse im Pfad → 400 mit Problemen
      const broken = await save([{ kind: 'characters', id: 'tavi', data: { ...tavi, path: ['doesnotexist'] } }])
      expect(broken.statusCode).toBe(400)
      // Neue Kategorie, Gegner hineinschieben; eine Kategorie der falschen Art geht nicht
      expect((await save([{ kind: 'categories', id: 'banditen', data: { name: 'Banditen', kind: 'template', color: '#336699' } }])).statusCode).toBe(200)
      expect((await save([{ kind: 'enemies', id: 'testgegner', data: { ...template, name: 'Testgegner', category: 'banditen' } }])).statusCode).toBe(200)
      expect(contentFromDatabase(db).enemies.get('testgegner')?.category).toBe('banditen')
      expect((await save([{ kind: 'enemies', id: 'testgegner', data: { ...template, category: 'erben' } }])).statusCode).toBe(400)
      // Eine Kategorie mit Einträgen lässt sich nicht löschen
      expect((await save([{ kind: 'categories', id: 'banditen', data: null }])).statusCode).toBe(400)
      // Löschen: Datei weg; wer in einer Begegnung steht, bleibt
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
