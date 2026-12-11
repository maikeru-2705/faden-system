import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { CONTENT_KINDS, loadContentFiles } from '@faden/content/dateien'
import { buildApp, COOKIE, contentFromDatabase, setGmPassword } from './app.ts'
import { Database } from './db.ts'

const content = loadCoreContent()
const PASSWORD = 'ein-sicheres-sl-passwort'
let app: FastifyInstance
let db: Database

/** Testdaten (E-141) in die Datenbank; die Werkstatt liest und schreibt dort. */
const fixturesInDb = () => {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ art: kind, id: x.id, daten: x }))))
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
  const res = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } })
  expect(res.statusCode).toBe(200)
  return cookieFrom(res)
}

async function invitePlayerRoute(gmCookieValue: string, name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: gmCookieValue } })
  expect(res.statusCode).toBe(200)
  return res.json() as { id: string; name: string; pfad: string }
}

async function acceptInvitation(path: string, name?: string) {
  const token = path.split('/').pop()!
  return app.inject({ method: 'POST', url: '/api/einladung', payload: { token, ...(name ? { name } : {}) } })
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
const waiter = new WeakMap<WebSocket, Array<{ typ: string; resolve: (m: Record<string, unknown>) => void }>>()
function watch(ws: WebSocket) {
  if (buffer.has(ws)) return
  buffer.set(ws, [])
  waiter.set(ws, [])
  ws.on('message', (raw: Buffer) => {
    const m = JSON.parse(raw.toString()) as Record<string, unknown>
    const w = waiter.get(ws)!
    const i = w.findIndex((x) => x.typ === m.typ)
    if (i >= 0) w.splice(i, 1)[0]!.resolve(m)
    else buffer.get(ws)!.push(m)
  })
}
function nextOne(ws: WebSocket, type: string): Promise<Record<string, unknown>> {
  watch(ws)
  const p = buffer.get(ws)!
  const i = p.findIndex((m) => m.typ === type)
  if (i >= 0) return Promise.resolve(p.splice(i, 1)[0]!)
  return new Promise((resolve) => waiter.get(ws)!.push({ typ: type, resolve }))
}

describe('Anmeldung der Spielleitung', () => {
  it('richtiges Passwort → Sitzungs-Cookie (httpOnly, SameSite=Lax)', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } })
    expect(res.statusCode).toBe(200)
    const c = res.cookies.find((x) => x.name === COOKIE)!
    expect(c.httpOnly).toBe(true)
    expect(c.sameSite).toBe('Lax')
    const me = await app.inject({ method: 'GET', url: '/api/ich', headers: { cookie: cookieFrom(res) } })
    expect(me.json()).toMatchObject({ rolle: 'sl' })
  })

  it('falsches Passwort → 401, kein Cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: 'falsch' } })
    expect(res.statusCode).toBe(401)
    expect(cookieFrom(res)).toBe('')
  })

  it('Anfragen von fremden Seiten werden abgewiesen', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/sl/anmelden',
      payload: { passwort: PASSWORD },
      headers: { origin: 'https://boese.example', host: 'localhost' },
    })
    expect(res.statusCode).toBe(403)
  })

  it('hinter einem Proxy: die eingetragene öffentliche Adresse gilt als eigener Ursprung', async () => {
    const proxyApp = await buildApp({ db, content, urspruenge: ['https://pc.beispiel.ts.net'] })
    try {
      const request = (origin: string) =>
        proxyApp.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD }, headers: { origin, host: '127.0.0.1:8080' } })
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
    const res = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Anna' } })
    expect(res.statusCode).toBe(401)
  })

  it('Link annehmen → angemeldet als Spieler, Name änderbar', async () => {
    const gm = await gmLogin()
    const { pfad: path } = await invitePlayerRoute(gm, 'Anna')
    expect(path).toMatch(/^\/einladung\/[A-Za-z0-9_-]{40,}$/)
    const res = await acceptInvitation(path, 'Anna K.')
    expect(res.statusCode).toBe(200)
    const me = await app.inject({ method: 'GET', url: '/api/ich', headers: { cookie: cookieFrom(res) } })
    expect(me.json()).toMatchObject({ rolle: 'spieler', name: 'Anna K.' })
  })

  it('der Token wird nicht im Klartext gespeichert', async () => {
    const gm = await gmLogin()
    const { pfad: path } = await invitePlayerRoute(gm, 'Anna')
    const token = path.split('/').pop()!
    const lines = db.db.prepare('SELECT token_hash FROM spieler').all() as Array<{ token_hash: string }>
    expect(lines[0]!.token_hash).not.toBe(token)
  })

  it('widerrufen beendet Sitzungen und macht den Link ungültig; neuer Link geht wieder', async () => {
    const gm = await gmLogin()
    const { id, pfad: path } = await invitePlayerRoute(gm, 'Ben')
    const session = cookieFrom(await acceptInvitation(path))
    await app.inject({ method: 'POST', url: `/api/sl/spieler/${id}/widerrufen`, headers: { cookie: gm } })
    expect((await app.inject({ method: 'GET', url: '/api/ich', headers: { cookie: session } })).statusCode).toBe(401)
    expect((await acceptInvitation(path)).statusCode).toBe(404)
    const isNew = (await app.inject({ method: 'POST', url: `/api/sl/spieler/${id}/neuer-link`, headers: { cookie: gm } })).json() as { pfad: string }
    expect((await acceptInvitation(isNew.pfad)).statusCode).toBe(200)
    expect((await acceptInvitation(path)).statusCode).toBe(404)
  })

  it('erfundene Links werden abgelehnt', async () => {
    expect((await acceptInvitation('/einladung/' + 'x'.repeat(43))).statusCode).toBe(404)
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
    const { id, pfad: path } = await invitePlayerRoute(gm, 'Anna')
    const playerCookie = cookieFrom(await acceptInvitation(path))

    const gmWs = await connect(gm)
    const welcome = await nextOne(gmWs, 'willkommen')
    expect(welcome.ich).toMatchObject({ rolle: 'sl' })

    gmWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'zuteilen', figur: 'ysolde', spieler: id } }))
    await nextOne(gmWs, 'ereignisse')
    gmWs.send(
      JSON.stringify({
        typ: 'befehl',
        befehl: { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] },
      }),
    )
    const started = await nextOne(gmWs, 'ereignisse')
    expect((started.liste as Array<{ ereignis: { typ: string } }>)[0]!.ereignis.typ).toBe('begegnung/gestartet')

    const playerWs = await connect(playerCookie)
    const playerWelcome = await nextOne(playerWs, 'willkommen')
    expect((playerWelcome.stand as { begegnung: string }).begegnung).toBe('oneshot_akt1_geschriebene')

    // fremde Einheit: Fehler nur an den Spieler
    playerWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'warten', id: 'figur:bram' }, anfrage: 'a1' }))
    expect(await nextOne(playerWs, 'fehler')).toMatchObject({ text: 'Bram wird nicht von dir gesteuert.', anfrage: 'a1' })

    // eigene Einheit bewegen: beide bekommen das Ereignis
    const atGm = nextOne(gmWs, 'ereignisse')
    playerWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }, anfrage: 'a2' }))
    const atPlayer = await nextOne(playerWs, 'ereignisse')
    expect(atPlayer.anfrage).toBe('a2')
    expect(((await atGm).liste as Array<{ ereignis: { typ: string } }>)[0]!.ereignis).toMatchObject({ typ: 'einheit/bewegt', x: 5, y: 9 })

    // Rückgängig (nur SL) setzt den Stand zurück
    playerWs.send(JSON.stringify({ typ: 'rueckgaengig' }))
    expect(await nextOne(playerWs, 'fehler')).toMatchObject({ text: 'Nur die Spielleitung kann zurücknehmen.' })
    gmWs.send(JSON.stringify({ typ: 'rueckgaengig' }))
    const newState = (await nextOne(playerWs, 'stand')).stand as { einheiten: Record<string, { x: number }> }
    expect(newState.einheiten['figur:ysolde']!.x).toBe(0)

    // Ereignisse sind gespeichert: neuer Server mit derselben DB hat denselben Stand
    const app2 = await buildApp({ db, content })
    const base2 = await app2.listen({ port: 0, host: '127.0.0.1' })
    const ws3 = await new Promise<WebSocket>((res) => {
      const w = new WebSocket(base2.replace('http', 'ws') + '/ws', { headers: { cookie: gm } })
      watch(w)
      w.once('open', () => res(w))
    })
    const w3 = await nextOne(ws3, 'willkommen')
    expect((w3.stand as { begegnung: string }).begegnung).toBe('oneshot_akt1_geschriebene')
    ws3.terminate()
    await app2.close()

    gmWs.terminate()
    playerWs.terminate()
  })

  it('verdeckte SL-Nachrichten sehen Spieler nicht', async () => {
    const gm = await gmLogin()
    const { pfad: path } = await invitePlayerRoute(gm, 'Anna')
    const playerCookie = cookieFrom(await acceptInvitation(path))
    const gmWs = await connect(gm)
    await nextOne(gmWs, 'willkommen')
    const playerWs = await connect(playerCookie)
    await nextOne(playerWs, 'willkommen')
    const atPlayer = nextOne(playerWs, 'ereignisse')
    gmWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'chat', text: 'geheim', nurSl: true } }))
    await nextOne(gmWs, 'ereignisse')
    gmWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'chat', text: 'für alle' } }))
    const list = (await atPlayer).liste as Array<{ ereignis: { text: string } }>
    expect(list).toHaveLength(1)
    expect(list[0]!.ereignis.text).toBe('für alle')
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
      const side = await webApp.inject({ url: '/einladung/abcdefghijklmnopqrstuvwxyz' })
      expect(side.statusCode).toBe(200)
      expect(side.headers['content-type']).toContain('text/html')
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
    const res = await workshop.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } })
    return cookieFrom(res)
  }
  const newMap = {
    name: 'Testwiese',
    legende: { '.': 'ebene', '#': 'mauer' },
    zeilen: ['....', '.##.', '....'],
    zonen: [
      {
        id: 'start',
        name: 'Start',
        art: 'start',
        felder: [
          [0, 0],
          [0, 1],
        ],
      },
    ],
    beschreibung: 'Eine kleine Wiese.',
  }

  it('SL speichert eine neue Karte: Datei geschrieben, alle Verbindungen bekommen den neuen Stand', async () => {
    const gm = await login()
    const s = await ws(gm)
    await nextOne(s, 'willkommen')
    const res = await workshop.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: newMap, headers: { cookie: gm } })
    expect(res.statusCode).toBe(200)
    const file = fromDb('karten', 'testwiese')
    expect(file).toMatchObject({ id: 'testwiese', feldMeter: 3, objekte: [], zeilen: newMap.zeilen })
    const contentData = (await nextOne(s, 'inhalt')).inhalt as { karten: Array<{ id: string }> }
    expect(contentData.karten.map((k) => k.id)).toContain('testwiese')
    s.close()
  })

  it('ungültige Karte → 400 mit allen Problemen; ungültige ID → 400; Spieler → 401', async () => {
    const gm = await login()
    const broken = { ...newMap, zeilen: ['....', '.?#'] }
    const res = await workshop.inject({ method: 'PUT', url: '/api/sl/karten/kaputt', payload: broken, headers: { cookie: gm } })
    expect(res.statusCode).toBe(400)
    const problemList = (res.json() as { probleme: string[] }).probleme.join('\n')
    expect(problemList).toMatch(/Zeile 1 hat 3 statt 4/)
    expect(problemList).toMatch(/„\?“/)
    expect((await workshop.inject({ method: 'PUT', url: '/api/sl/karten/Böse..', payload: newMap, headers: { cookie: gm } })).statusCode).toBe(400)
    expect((await workshop.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: newMap })).statusCode).toBe(401)
    expect(fromDb('karten', 'kaputt')).toBeUndefined()
  })

  it('eine Karte, die eine Begegnung nutzt, lässt sich nicht löschen; eine ungenutzte schon', async () => {
    const gm = await login()
    expect((await workshop.inject({ method: 'DELETE', url: '/api/sl/karten/traeumergaerten', headers: { cookie: gm } })).statusCode).toBe(409)
    await workshop.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: newMap, headers: { cookie: gm } })
    expect((await workshop.inject({ method: 'DELETE', url: '/api/sl/karten/testwiese', headers: { cookie: gm } })).statusCode).toBe(200)
  })

  it('Begegnung speichern prüft Gegner gegen die Karte; die laufende Begegnung lässt sich nicht löschen', async () => {
    const gm = await login()
    await workshop.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: newMap, headers: { cookie: gm } })
    const encounter = {
      name: 'Probe',
      ort: 'Test',
      karte: 'testwiese',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 5, feld: [1, 1] }],
      siegbedingung: 'Alle besiegt.',
    }
    const wall = await workshop.inject({ method: 'PUT', url: '/api/sl/begegnungen/probe', payload: encounter, headers: { cookie: gm } })
    expect(wall.statusCode).toBe(400)
    expect((wall.json() as { probleme: string[] }).probleme.join()).toMatch(/nicht betretbar/)
    const good = { ...encounter, gegner: [{ vorlage: 'geschriebener_soldat', stufe: 5, feld: [3, 2] }] }
    expect((await workshop.inject({ method: 'PUT', url: '/api/sl/begegnungen/probe', payload: good, headers: { cookie: gm } })).statusCode).toBe(200)

    const s = await ws(gm)
    await nextOne(s, 'willkommen')
    s.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'begegnung_starten', begegnung: 'probe', teilnehmer: ['ysolde'] } }))
    await nextOne(s, 'ereignisse')
    expect((await workshop.inject({ method: 'DELETE', url: '/api/sl/begegnungen/probe', headers: { cookie: gm } })).statusCode).toBe(409)
    s.close()
  })

  it('Spieler bekommen Begegnungen ohne Sonderregeln und Notizen, die SL mit', async () => {
    const gm = await login()
    const invitation = await workshop.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Bea' }, headers: { cookie: gm } })
    const token = (invitation.json() as { pfad: string }).pfad.split('/').pop()!
    const player = cookieFrom(await workshop.inject({ method: 'POST', url: '/api/einladung', payload: { token } }))
    type B = { id: string; regeln: string[]; gegner: Array<{ notiz?: string }> }
    const act1 = async (cookie: string) => {
      const s = await ws(cookie)
      const w = (await nextOne(s, 'willkommen')).inhalt as { begegnungen: B[] }
      s.close()
      return w.begegnungen.find((b) => b.id === 'oneshot_akt1_geschriebene')!
    }
    const forGm = await act1(gm)
    const forPlayer = await act1(player)
    expect(forGm.regeln.length).toBeGreaterThan(0)
    expect(forGm.gegner.some((g) => g.notiz)).toBe(true)
    expect(forPlayer.regeln).toEqual([])
    expect(forPlayer.gegner.some((g) => g.notiz)).toBe(false)
    // Die gefilterten Inhalte müssen für Spieler gültig bleiben (sonst stürzt der Browser ab)
    const s = await ws(player)
    const raw = (await nextOne(s, 'willkommen')).inhalt as { karten: unknown[]; begegnungen: unknown[] }
    s.close()
    const { coreData, loadContent, withOwnContent } = await import('@faden/content')
    expect(() => loadContent(withOwnContent(coreData(), raw))).not.toThrow()
    expect((raw as { figuren?: unknown[] }).figuren?.length).toBeGreaterThan(0)
  })
})

describe('Werkstatt: mehrere Änderungen auf einmal', () => {
  it('Karte und Begegnung zusammen: nur wenn beides passt, wird gespeichert', async () => {
    fixturesInDb()
    const w = await buildApp({ db })
    try {
      const gm = cookieFrom(await w.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
      const map = fromDb('karten', 'traeumergaerten')
      const encounter = fromDb('begegnungen', 'oneshot_akt1_geschriebene')
      // Eine Zeile oben einfügen, ohne die Begegnung zu verschieben → Gegner stehen falsch → abgelehnt
      const higher = {
        ...map,
        zeilen: ['~'.repeat(map.zeilen[0].length), ...map.zeilen],
        objekte: map.objekte.map((o: { feld: number[] }) => ({ ...o, feld: [o.feld[0], o.feld[1]! + 1] })),
        zonen: map.zonen.map((z: { felder: number[][] }) => ({ ...z, felder: z.felder.map(([x, y]) => [x, y! + 1]) })),
      }
      const alone = await w.inject({
        method: 'POST',
        url: '/api/sl/inhalte',
        payload: { aenderungen: [{ art: 'karten', id: 'traeumergaerten', daten: higher }] },
        headers: { cookie: gm },
      })
      expect(alone.statusCode).toBe(400)
      expect(fromDb('karten', 'traeumergaerten').zeilen.length).toBe(map.zeilen.length)
      const shifted = { ...encounter, gegner: encounter.gegner.map((g: { feld: number[] }) => ({ ...g, feld: [g.feld[0], g.feld[1]! + 1] })) }
      const together = await w.inject({
        method: 'POST',
        url: '/api/sl/inhalte',
        payload: {
          aenderungen: [
            { art: 'karten', id: 'traeumergaerten', daten: higher },
            { art: 'begegnungen', id: 'oneshot_akt1_geschriebene', daten: shifted },
          ],
        },
        headers: { cookie: gm },
      })
      expect(together.statusCode).toBe(200)
      expect(fromDb('karten', 'traeumergaerten').zeilen.length).toBe(map.zeilen.length + 1)
      // PUT ohne Inhalt löscht nicht
      expect((await w.inject({ method: 'PUT', url: '/api/sl/karten/traeumergaerten', headers: { cookie: gm } })).statusCode).toBe(400)
    } finally {
      await w.close()
    }
  })
})

describe('Spielerfiguren über WebSocket (2b)', () => {
  it('Spieler reicht ein, SL gibt frei, beide sehen die Figur; Neuverbinden stellt sie wieder her', async () => {
    const { emptyCreation } = await import('@faden/game')
    const gm = await gmLogin()
    const { pfad: path } = await invitePlayerRoute(gm, 'Cara')
    const player = cookieFrom(await acceptInvitation(path))
    const gmWs = await connect(gm)
    await nextOne(gmWs, 'willkommen')
    const playerWs = await connect(player)
    await nextOne(playerWs, 'willkommen')
    const creation = {
      ...emptyCreation(),
      name: 'Cara Wend',
      punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
      persoenlich: 'ruhige_hand',
      talente: ['schwert', 'bogen'],
    }
    playerWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'figur_einreichen', erschaffung: creation }, anfrage: 'e1' }))
    expect(await nextOne(playerWs, 'ereignisse')).toMatchObject({ anfrage: 'e1' })
    await nextOne(gmWs, 'ereignisse')
    gmWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'figur_freigeben', figur: 'sf_cara_wend' } }))
    const free = (await nextOne(playerWs, 'ereignisse')).liste as Array<{ ereignis: { typ: string } }>
    expect(free.map((e) => e.ereignis.typ)).toEqual(['figur/freigegeben', 'zuteilung/gesetzt'])
    playerWs.close()
    const again = await connect(player)
    const w = await nextOne(again, 'willkommen')
    expect((w.stand as { figuren: Record<string, { status: string }> }).figuren.sf_cara_wend!.status).toBe('freigegeben')
    again.close()
    gmWs.close()
  })
})

describe('Sicherung (E-101)', () => {
  it('nur die SL lädt eine SQLite-Kopie herunter', async () => {
    expect((await app.inject({ url: '/api/sl/sicherung' })).statusCode).toBe(401)
    const gm = await gmLogin()
    const r = await app.inject({ url: '/api/sl/sicherung', headers: { cookie: gm } })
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
      const gm = cookieFrom(await w.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
      const save = (changes: unknown[]) => w.inject({ method: 'POST', url: '/api/sl/inhalte', headers: { cookie: gm }, payload: { aenderungen: changes } })
      const ability = { name: 'Lied der Laterne', quelle: 'lore', beschreibung: 'Res +2.', effekte: [{ typ: 'werte', werte: { res: 2 } }] }
      const art = { name: 'Funkenhieb', art: 'schwert', rang: 'C', hb: 3, mt: 2, beschreibung: 'Ein Hieb voller Funken.' }
      expect(
        (
          await save([
            { art: 'faehigkeiten', id: 'eigen_lied_der_laterne', daten: ability },
            { art: 'kampfkuenste', id: 'eigen_funkenhieb', daten: art },
          ])
        ).statusCode,
      ).toBe(200)
      expect(fromDb('faehigkeiten', 'eigen_lied_der_laterne')).toBeDefined()
      expect(contentFromDatabase(db).kampfkuenste.get('eigen_funkenhieb')?.name).toBe('Funkenhieb')
      // Eingebaute nicht überschreiben
      expect((await save([{ art: 'faehigkeiten', id: 'zorn', daten: ability }])).statusCode).toBe(400)
      // Ungültige Effekte → 400 mit Problemen
      const broken = await save([{ art: 'faehigkeiten', id: 'eigen_kaputt', daten: { ...ability, effekte: [{ typ: 'gibtsnicht' }] } }])
      expect(broken.statusCode).toBe(400)
      expect(broken.json().probleme.length).toBeGreaterThan(0)
      // Spieler dürfen nicht
      expect((await w.inject({ method: 'POST', url: '/api/sl/inhalte', payload: { aenderungen: [] } })).statusCode).toBe(401)
      expect((await save([{ art: 'kampfkuenste', id: 'eigen_funkenhieb', daten: null }])).statusCode).toBe(200)
      expect(fromDb('kampfkuenste', 'eigen_funkenhieb')).toBeUndefined()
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
      const gm = cookieFrom(await w.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } }))
      const save = (changes: unknown[]) => w.inject({ method: 'POST', url: '/api/sl/inhalte', headers: { cookie: gm }, payload: { aenderungen: changes } })
      const tavi = { ...base.figuren.get('tavi')!, stufe: 40, steckbrief: { ...base.figuren.get('tavi')!.steckbrief!, geburtstag: '3. Sternmond' } }
      expect((await save([{ art: 'figuren', id: 'tavi', daten: tavi }])).statusCode).toBe(200)
      expect(fromDb('figuren', 'tavi')).toBeDefined()
      const isNew = contentFromDatabase(db)
      expect(isNew.figuren.get('tavi')?.stufe).toBe(40)
      expect(isNew.figuren.get('tavi')?.steckbrief?.geburtstag).toBe('3. Sternmond')
      expect(isNew.figuren.size).toBe(base.figuren.size)
      // Gegner tunen und einen neuen anlegen
      const template = [...base.gegner.values()][0]!
      expect(
        (
          await save([
            { art: 'gegner', id: template.id, daten: { ...template, basis: { ...template.basis, hp: template.basis.hp + 5 } } },
            { art: 'gegner', id: 'testgegner', daten: { ...template, name: 'Testgegner' } },
          ])
        ).statusCode,
      ).toBe(200)
      expect(contentFromDatabase(db).gegner.get(template.id)?.basis.hp).toBe(template.basis.hp + 5)
      expect(contentFromDatabase(db).gegner.get('testgegner')?.name).toBe('Testgegner')
      // Ungültig: unbekannte Klasse im Pfad → 400 mit Problemen
      const broken = await save([{ art: 'figuren', id: 'tavi', daten: { ...tavi, pfad: ['gibtsnicht'] } }])
      expect(broken.statusCode).toBe(400)
      // Neue Kategorie, Gegner hineinschieben; eine Kategorie der falschen Art geht nicht
      expect((await save([{ art: 'kategorien', id: 'banditen', daten: { name: 'Banditen', art: 'vorlage', farbe: '#336699' } }])).statusCode).toBe(200)
      expect((await save([{ art: 'gegner', id: 'testgegner', daten: { ...template, name: 'Testgegner', kategorie: 'banditen' } }])).statusCode).toBe(200)
      expect(contentFromDatabase(db).gegner.get('testgegner')?.kategorie).toBe('banditen')
      expect((await save([{ art: 'gegner', id: 'testgegner', daten: { ...template, kategorie: 'erben' } }])).statusCode).toBe(400)
      // Eine Kategorie mit Einträgen lässt sich nicht löschen
      expect((await save([{ art: 'kategorien', id: 'banditen', daten: null }])).statusCode).toBe(400)
      // Löschen: Datei weg; wer in einer Begegnung steht, bleibt
      expect(
        (
          await save([
            { art: 'gegner', id: 'testgegner', daten: null },
            { art: 'kategorien', id: 'banditen', daten: null },
          ])
        ).statusCode,
      ).toBe(200)
      expect(fromDb('gegner', 'testgegner')).toBeUndefined()
      const needed = await save([{ art: 'gegner', id: 'geschriebener_soldat', daten: null }])
      expect(needed.statusCode).toBe(400)
      expect(needed.json().probleme.join(' ')).toContain('geschriebener_soldat')
      expect((await save([{ art: 'figuren', id: 'tavi', daten: null }])).statusCode).toBe(200)
      expect(contentFromDatabase(db).figuren.has('tavi')).toBe(false)
    } finally {
      await w.close()
    }
  })
})
