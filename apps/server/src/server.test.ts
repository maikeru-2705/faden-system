import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'

const content = loadCoreContent()
const PASSWORT = 'ein-sicheres-sl-passwort'
let app: FastifyInstance
let db: Datenbank

beforeEach(async () => {
  db = new Datenbank(':memory:')
  await slPasswortSetzen(db, PASSWORT)
  app = await baueApp({ db, content })
  basis = await app.listen({ port: 0, host: '127.0.0.1' })
})
afterEach(async () => {
  await app.close()
})

const cookieAus = (res: { cookies: Array<{ name: string; value: string }> }) => {
  const c = res.cookies.find((x) => x.name === COOKIE)
  return c ? `${COOKIE}=${c.value}` : ''
}

async function slAnmelden() {
  const res = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } })
  expect(res.statusCode).toBe(200)
  return cookieAus(res)
}

async function spielerEinladen(slCookie: string, name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name }, headers: { cookie: slCookie } })
  expect(res.statusCode).toBe(200)
  return res.json() as { id: string; name: string; pfad: string }
}

async function einladungAnnehmen(pfad: string, name?: string) {
  const token = pfad.split('/').pop()!
  return app.inject({ method: 'POST', url: '/api/einladung', payload: { token, ...(name ? { name } : {}) } })
}

/** Echte WebSocket-Verbindung zum laufenden Server (Port wird beim Start vergeben). */
let basis = ''
function verbinden(cookie?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', cookie ? { headers: { cookie } } : {})
    beobachten(ws)
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
}

/** Wartet auf die nächste Nachricht eines bestimmten Typs. */
const puffer = new WeakMap<WebSocket, Array<Record<string, unknown>>>()
const warter = new WeakMap<WebSocket, Array<{ typ: string; resolve: (m: Record<string, unknown>) => void }>>()
function beobachten(ws: WebSocket) {
  if (puffer.has(ws)) return
  puffer.set(ws, [])
  warter.set(ws, [])
  ws.on('message', (roh: Buffer) => {
    const m = JSON.parse(roh.toString()) as Record<string, unknown>
    const w = warter.get(ws)!
    const i = w.findIndex((x) => x.typ === m.typ)
    if (i >= 0) w.splice(i, 1)[0]!.resolve(m)
    else puffer.get(ws)!.push(m)
  })
}
function naechste(ws: WebSocket, typ: string): Promise<Record<string, unknown>> {
  beobachten(ws)
  const p = puffer.get(ws)!
  const i = p.findIndex((m) => m.typ === typ)
  if (i >= 0) return Promise.resolve(p.splice(i, 1)[0]!)
  return new Promise((resolve) => warter.get(ws)!.push({ typ, resolve }))
}

describe('Anmeldung der Spielleitung', () => {
  it('richtiges Passwort → Sitzungs-Cookie (httpOnly, SameSite=Lax)', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } })
    expect(res.statusCode).toBe(200)
    const c = res.cookies.find((x) => x.name === COOKIE)!
    expect(c.httpOnly).toBe(true)
    expect(c.sameSite).toBe('Lax')
    const ich = await app.inject({ method: 'GET', url: '/api/ich', headers: { cookie: cookieAus(res) } })
    expect(ich.json()).toMatchObject({ rolle: 'sl' })
  })

  it('falsches Passwort → 401, kein Cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: 'falsch' } })
    expect(res.statusCode).toBe(401)
    expect(cookieAus(res)).toBe('')
  })

  it('Anfragen von fremden Seiten werden abgewiesen', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/sl/anmelden',
      payload: { passwort: PASSWORT },
      headers: { origin: 'https://boese.example', host: 'localhost' },
    })
    expect(res.statusCode).toBe(403)
  })

  it('hinter einem Proxy: die eingetragene öffentliche Adresse gilt als eigener Ursprung', async () => {
    const proxyApp = await baueApp({ db, content, urspruenge: ['https://pc.beispiel.ts.net'] })
    try {
      const anfrage = (origin: string) =>
        proxyApp.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT }, headers: { origin, host: '127.0.0.1:8080' } })
      expect((await anfrage('https://pc.beispiel.ts.net')).statusCode).toBe(200)
      expect((await anfrage('https://boese.example')).statusCode).toBe(403)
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
    const sl = await slAnmelden()
    const { pfad } = await spielerEinladen(sl, 'Anna')
    expect(pfad).toMatch(/^\/einladung\/[A-Za-z0-9_-]{40,}$/)
    const res = await einladungAnnehmen(pfad, 'Anna K.')
    expect(res.statusCode).toBe(200)
    const ich = await app.inject({ method: 'GET', url: '/api/ich', headers: { cookie: cookieAus(res) } })
    expect(ich.json()).toMatchObject({ rolle: 'spieler', name: 'Anna K.' })
  })

  it('der Token wird nicht im Klartext gespeichert', async () => {
    const sl = await slAnmelden()
    const { pfad } = await spielerEinladen(sl, 'Anna')
    const token = pfad.split('/').pop()!
    const zeilen = db.db.prepare('SELECT token_hash FROM spieler').all() as Array<{ token_hash: string }>
    expect(zeilen[0]!.token_hash).not.toBe(token)
  })

  it('widerrufen beendet Sitzungen und macht den Link ungültig; neuer Link geht wieder', async () => {
    const sl = await slAnmelden()
    const { id, pfad } = await spielerEinladen(sl, 'Ben')
    const sitzung = cookieAus(await einladungAnnehmen(pfad))
    await app.inject({ method: 'POST', url: `/api/sl/spieler/${id}/widerrufen`, headers: { cookie: sl } })
    expect((await app.inject({ method: 'GET', url: '/api/ich', headers: { cookie: sitzung } })).statusCode).toBe(401)
    expect((await einladungAnnehmen(pfad)).statusCode).toBe(404)
    const neu = (await app.inject({ method: 'POST', url: `/api/sl/spieler/${id}/neuer-link`, headers: { cookie: sl } })).json() as { pfad: string }
    expect((await einladungAnnehmen(neu.pfad)).statusCode).toBe(200)
    expect((await einladungAnnehmen(pfad)).statusCode).toBe(404)
  })

  it('erfundene Links werden abgelehnt', async () => {
    expect((await einladungAnnehmen('/einladung/' + 'x'.repeat(43))).statusCode).toBe(404)
  })
})

describe('Live-Spiel über WebSocket', () => {
  it('ohne Anmeldung wird die Verbindung geschlossen', async () => {
    const ws = new WebSocket(basis.replace('http', 'ws') + '/ws')
    const code = await new Promise<number>((r) => ws.on('close', (c) => r(c)))
    expect(code).toBe(4401)
  })

  it('SL startet eine Begegnung, Spieler bewegt seinen Erben, beide sehen die Ereignisse', async () => {
    const sl = await slAnmelden()
    const { id, pfad } = await spielerEinladen(sl, 'Anna')
    const spielerCookie = cookieAus(await einladungAnnehmen(pfad))

    const slWs = await verbinden(sl)
    const willkommen = await naechste(slWs, 'willkommen')
    expect(willkommen.ich).toMatchObject({ rolle: 'sl' })

    slWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'zuteilen', figur: 'ysolde', spieler: id } }))
    await naechste(slWs, 'ereignisse')
    slWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene' } }))
    const gestartet = await naechste(slWs, 'ereignisse')
    expect((gestartet.liste as Array<{ ereignis: { typ: string } }>)[0]!.ereignis.typ).toBe('begegnung/gestartet')

    const spWs = await verbinden(spielerCookie)
    const spWillkommen = await naechste(spWs, 'willkommen')
    expect((spWillkommen.stand as { begegnung: string }).begegnung).toBe('oneshot_akt1_geschriebene')

    // fremde Einheit: Fehler nur an den Spieler
    spWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'warten', id: 'figur:bram' }, anfrage: 'a1' }))
    expect(await naechste(spWs, 'fehler')).toMatchObject({ text: 'Bram wird nicht von dir gesteuert.', anfrage: 'a1' })

    // eigene Einheit bewegen: beide bekommen das Ereignis
    const beiSl = naechste(slWs, 'ereignisse')
    spWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'bewegen', id: 'figur:ysolde', x: 5, y: 9 }, anfrage: 'a2' }))
    const beimSpieler = await naechste(spWs, 'ereignisse')
    expect(beimSpieler.anfrage).toBe('a2')
    expect(((await beiSl).liste as Array<{ ereignis: { typ: string } }>)[0]!.ereignis).toMatchObject({ typ: 'einheit/bewegt', x: 5, y: 9 })

    // Rückgängig (nur SL) setzt den Stand zurück
    spWs.send(JSON.stringify({ typ: 'rueckgaengig' }))
    expect(await naechste(spWs, 'fehler')).toMatchObject({ text: 'Nur die Spielleitung kann zurücknehmen.' })
    slWs.send(JSON.stringify({ typ: 'rueckgaengig' }))
    const neuerStand = (await naechste(spWs, 'stand')).stand as { einheiten: Record<string, { x: number }> }
    expect(neuerStand.einheiten['figur:ysolde']!.x).toBe(0)

    // Ereignisse sind gespeichert: neuer Server mit derselben DB hat denselben Stand
    const app2 = await baueApp({ db, content })
    const basis2 = await app2.listen({ port: 0, host: '127.0.0.1' })
    const ws3 = await new Promise<WebSocket>((res) => {
      const w = new WebSocket(basis2.replace('http', 'ws') + '/ws', { headers: { cookie: sl } })
      beobachten(w)
      w.once('open', () => res(w))
    })
    const w3 = await naechste(ws3, 'willkommen')
    expect((w3.stand as { begegnung: string }).begegnung).toBe('oneshot_akt1_geschriebene')
    ws3.terminate()
    await app2.close()

    slWs.terminate()
    spWs.terminate()
  })

  it('verdeckte SL-Nachrichten sehen Spieler nicht', async () => {
    const sl = await slAnmelden()
    const { pfad } = await spielerEinladen(sl, 'Anna')
    const spielerCookie = cookieAus(await einladungAnnehmen(pfad))
    const slWs = await verbinden(sl)
    await naechste(slWs, 'willkommen')
    const spWs = await verbinden(spielerCookie)
    await naechste(spWs, 'willkommen')
    const beimSpieler = naechste(spWs, 'ereignisse')
    slWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'chat', text: 'geheim', nurSl: true } }))
    await naechste(slWs, 'ereignisse')
    slWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'chat', text: 'für alle' } }))
    const liste = (await beimSpieler).liste as Array<{ ereignis: { text: string } }>
    expect(liste).toHaveLength(1)
    expect(liste[0]!.ereignis.text).toBe('für alle')
    slWs.terminate()
    spWs.terminate()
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
    const webApp = await baueApp({ db, content, webRoot: root })
    try {
      const seite = await webApp.inject({ url: '/einladung/abcdefghijklmnopqrstuvwxyz' })
      expect(seite.statusCode).toBe(200)
      expect(seite.headers['content-type']).toContain('text/html')
      expect((await webApp.inject({ url: '/assets/alt.js' })).statusCode).toBe(200)
      expect((await webApp.inject({ url: '/assets/fehlt.js' })).statusCode).toBe(404)
      expect((await webApp.inject({ url: '/api/gibtsnicht' })).statusCode).toBe(404)
      // Datei erst nach dem Start angelegt (neuer Build) → wird trotzdem ausgeliefert
      writeFileSync(join(root, 'assets', 'neu.js'), 'console.log(2)')
      const neu = await webApp.inject({ url: '/assets/neu.js' })
      expect(neu.statusCode).toBe(200)
      expect(neu.headers['content-type']).toContain('javascript')
    } finally {
      await webApp.close()
    }
  })
})
