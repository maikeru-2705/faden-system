import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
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
    slWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', teilnehmer: ['ysolde', 'bram', 'nima', 'tavi'] } }))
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

describe('Werkstatt: Karten und Begegnungen speichern (E-66, E-68)', () => {
  let ordner: string
  let werkstatt: FastifyInstance
  let werkstattBasis: string

  beforeEach(async () => {
    const { cpSync, mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { INHALTE_ORDNER } = await import('@faden/content/dateien')
    ordner = mkdtempSync(join(tmpdir(), 'faden-werkstatt-'))
    cpSync(INHALTE_ORDNER, ordner, { recursive: true })
    werkstatt = await baueApp({ db, content: loadCoreContent(ordner), inhalteOrdner: ordner })
    werkstattBasis = await werkstatt.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await werkstatt.close()
  })

  const ws = (cookie: string) =>
    new Promise<WebSocket>((resolve, reject) => {
      const s = new WebSocket(werkstattBasis.replace('http', 'ws') + '/ws', { headers: { cookie } })
      beobachten(s)
      s.once('open', () => resolve(s))
      s.once('error', reject)
    })
  const anmelden = async () => {
    const res = await werkstatt.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } })
    return cookieAus(res)
  }
  const neueKarte = {
    name: 'Testwiese',
    legende: { '.': 'ebene', '#': 'mauer' },
    zeilen: ['....', '.##.', '....'],
    zonen: [{ id: 'start', name: 'Start', art: 'start', felder: [[0, 0], [0, 1]] }],
    beschreibung: 'Eine kleine Wiese.',
  }

  it('SL speichert eine neue Karte: Datei geschrieben, alle Verbindungen bekommen den neuen Stand', async () => {
    const sl = await anmelden()
    const s = await ws(sl)
    await naechste(s, 'willkommen')
    const res = await werkstatt.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: neueKarte, headers: { cookie: sl } })
    expect(res.statusCode).toBe(200)
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const datei = JSON.parse(readFileSync(join(ordner, 'karten', 'testwiese.json'), 'utf8'))
    expect(datei).toMatchObject({ id: 'testwiese', feldMeter: 3, objekte: [], zeilen: neueKarte.zeilen })
    const inhalt = (await naechste(s, 'inhalt')).inhalt as { karten: Array<{ id: string }> }
    expect(inhalt.karten.map((k) => k.id)).toContain('testwiese')
    s.close()
  })

  it('ungültige Karte → 400 mit allen Problemen; ungültige ID → 400; Spieler → 401', async () => {
    const sl = await anmelden()
    const kaputt = { ...neueKarte, zeilen: ['....', '.?#'] }
    const res = await werkstatt.inject({ method: 'PUT', url: '/api/sl/karten/kaputt', payload: kaputt, headers: { cookie: sl } })
    expect(res.statusCode).toBe(400)
    const probleme = (res.json() as { probleme: string[] }).probleme.join('\n')
    expect(probleme).toMatch(/Zeile 1 hat 3 statt 4/)
    expect(probleme).toMatch(/„\?“/)
    expect((await werkstatt.inject({ method: 'PUT', url: '/api/sl/karten/Böse..', payload: neueKarte, headers: { cookie: sl } })).statusCode).toBe(400)
    expect((await werkstatt.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: neueKarte })).statusCode).toBe(401)
    const { existsSync } = await import('node:fs')
    const { join } = await import('node:path')
    expect(existsSync(join(ordner, 'karten', 'kaputt.json'))).toBe(false)
  })

  it('eine Karte, die eine Begegnung nutzt, lässt sich nicht löschen; eine ungenutzte schon', async () => {
    const sl = await anmelden()
    expect((await werkstatt.inject({ method: 'DELETE', url: '/api/sl/karten/traeumergaerten', headers: { cookie: sl } })).statusCode).toBe(409)
    await werkstatt.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: neueKarte, headers: { cookie: sl } })
    expect((await werkstatt.inject({ method: 'DELETE', url: '/api/sl/karten/testwiese', headers: { cookie: sl } })).statusCode).toBe(200)
  })

  it('Begegnung speichern prüft Gegner gegen die Karte; die laufende Begegnung lässt sich nicht löschen', async () => {
    const sl = await anmelden()
    await werkstatt.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: neueKarte, headers: { cookie: sl } })
    const begegnung = {
      name: 'Probe',
      ort: 'Test',
      karte: 'testwiese',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 5, feld: [1, 1] }],
      siegbedingung: 'Alle besiegt.',
    }
    const mauer = await werkstatt.inject({ method: 'PUT', url: '/api/sl/begegnungen/probe', payload: begegnung, headers: { cookie: sl } })
    expect(mauer.statusCode).toBe(400)
    expect((mauer.json() as { probleme: string[] }).probleme.join()).toMatch(/nicht betretbar/)
    const gut = { ...begegnung, gegner: [{ vorlage: 'geschriebener_soldat', stufe: 5, feld: [3, 2] }] }
    expect((await werkstatt.inject({ method: 'PUT', url: '/api/sl/begegnungen/probe', payload: gut, headers: { cookie: sl } })).statusCode).toBe(200)

    const s = await ws(sl)
    await naechste(s, 'willkommen')
    s.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'begegnung_starten', begegnung: 'probe', teilnehmer: ['ysolde'] } }))
    await naechste(s, 'ereignisse')
    expect((await werkstatt.inject({ method: 'DELETE', url: '/api/sl/begegnungen/probe', headers: { cookie: sl } })).statusCode).toBe(409)
    s.close()
  })

  it('Spieler bekommen Begegnungen ohne Sonderregeln und Notizen, die SL mit', async () => {
    const sl = await anmelden()
    const einladung = await werkstatt.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Bea' }, headers: { cookie: sl } })
    const token = (einladung.json() as { pfad: string }).pfad.split('/').pop()!
    const spieler = cookieAus(await werkstatt.inject({ method: 'POST', url: '/api/einladung', payload: { token } }))
    type B = { id: string; regeln: string[]; gegner: Array<{ notiz?: string }> }
    const akt1 = async (cookie: string) => {
      const s = await ws(cookie)
      const w = (await naechste(s, 'willkommen')).inhalt as { begegnungen: B[] }
      s.close()
      return w.begegnungen.find((b) => b.id === 'oneshot_akt1_geschriebene')!
    }
    const furSl = await akt1(sl)
    const furSpieler = await akt1(spieler)
    expect(furSl.regeln.length).toBeGreaterThan(0)
    expect(furSl.gegner.some((g) => g.notiz)).toBe(true)
    expect(furSpieler.regeln).toEqual([])
    expect(furSpieler.gegner.some((g) => g.notiz)).toBe(false)
    // Die gefilterten Inhalte müssen für Spieler gültig bleiben (sonst stürzt der Browser ab)
    const s = await ws(spieler)
    const roh = (await naechste(s, 'willkommen')).inhalt as { karten: unknown[]; begegnungen: unknown[] }
    s.close()
    const { kernDaten, loadContent, mitEigenenInhalten } = await import('@faden/content')
    expect(() => loadContent(mitEigenenInhalten(kernDaten(), roh))).not.toThrow()
    expect((roh as { figuren?: unknown[] }).figuren?.length).toBeGreaterThan(0)
  })

  it('ohne Inhalte-Ordner kann die Werkstatt nicht speichern', async () => {
    const sl = await slAnmelden()
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/testwiese', payload: neueKarte, headers: { cookie: sl } })).statusCode).toBe(503)
  })
})

describe('Werkstatt: mehrere Änderungen auf einmal', () => {
  it('Karte und Begegnung zusammen: nur wenn beides passt, wird gespeichert', async () => {
    const { cpSync, mkdtempSync, readFileSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { INHALTE_ORDNER } = await import('@faden/content/dateien')
    const ordner = mkdtempSync(join(tmpdir(), 'faden-stapel-'))
    cpSync(INHALTE_ORDNER, ordner, { recursive: true })
    const w = await baueApp({ db, content: loadCoreContent(ordner), inhalteOrdner: ordner })
    try {
      const sl = cookieAus(await w.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
      const karte = JSON.parse(readFileSync(join(ordner, 'karten', 'traeumergaerten.json'), 'utf8'))
      const begegnung = JSON.parse(readFileSync(join(ordner, 'begegnungen', 'oneshot_akt1_geschriebene.json'), 'utf8'))
      // Eine Zeile oben einfügen, ohne die Begegnung zu verschieben → Gegner stehen falsch → abgelehnt
      const hoeher = {
        ...karte,
        zeilen: ['~'.repeat(karte.zeilen[0].length), ...karte.zeilen],
        objekte: karte.objekte.map((o: { feld: number[] }) => ({ ...o, feld: [o.feld[0], o.feld[1]! + 1] })),
        zonen: karte.zonen.map((z: { felder: number[][] }) => ({ ...z, felder: z.felder.map(([x, y]) => [x, y! + 1]) })),
      }
      const allein = await w.inject({ method: 'POST', url: '/api/sl/inhalte', payload: { aenderungen: [{ art: 'karten', id: 'traeumergaerten', daten: hoeher }] }, headers: { cookie: sl } })
      expect(allein.statusCode).toBe(400)
      expect(JSON.parse(readFileSync(join(ordner, 'karten', 'traeumergaerten.json'), 'utf8')).zeilen.length).toBe(karte.zeilen.length)
      const verschoben = { ...begegnung, gegner: begegnung.gegner.map((g: { feld: number[] }) => ({ ...g, feld: [g.feld[0], g.feld[1]! + 1] })) }
      const zusammen = await w.inject({
        method: 'POST',
        url: '/api/sl/inhalte',
        payload: { aenderungen: [{ art: 'karten', id: 'traeumergaerten', daten: hoeher }, { art: 'begegnungen', id: 'oneshot_akt1_geschriebene', daten: verschoben }] },
        headers: { cookie: sl },
      })
      expect(zusammen.statusCode).toBe(200)
      expect(JSON.parse(readFileSync(join(ordner, 'karten', 'traeumergaerten.json'), 'utf8')).zeilen.length).toBe(karte.zeilen.length + 1)
      // PUT ohne Inhalt löscht nicht
      expect((await w.inject({ method: 'PUT', url: '/api/sl/karten/traeumergaerten', headers: { cookie: sl } })).statusCode).toBe(400)
    } finally {
      await w.close()
    }
  })
})

describe('Spielerfiguren über WebSocket (2b)', () => {
  it('Spieler reicht ein, SL gibt frei, beide sehen die Figur; Neuverbinden stellt sie wieder her', async () => {
    const { leereErschaffung } = await import('@faden/game')
    const sl = await slAnmelden()
    const { pfad } = await spielerEinladen(sl, 'Cara')
    const spieler = cookieAus(await einladungAnnehmen(pfad))
    const slWs = await verbinden(sl)
    await naechste(slWs, 'willkommen')
    const spWs = await verbinden(spieler)
    await naechste(spWs, 'willkommen')
    const erschaffung = {
      ...leereErschaffung(),
      name: 'Cara Wend',
      punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
      persoenlich: 'ruhige_hand',
      talente: ['schwert', 'bogen'],
    }
    spWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'figur_einreichen', erschaffung }, anfrage: 'e1' }))
    expect(await naechste(spWs, 'ereignisse')).toMatchObject({ anfrage: 'e1' })
    await naechste(slWs, 'ereignisse')
    slWs.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'figur_freigeben', figur: 'sf_cara_wend' } }))
    const frei = (await naechste(spWs, 'ereignisse')).liste as Array<{ ereignis: { typ: string } }>
    expect(frei.map((e) => e.ereignis.typ)).toEqual(['figur/freigegeben', 'zuteilung/gesetzt'])
    spWs.close()
    const wieder = await verbinden(spieler)
    const w = await naechste(wieder, 'willkommen')
    expect((w.stand as { figuren: Record<string, { status: string }> }).figuren.sf_cara_wend!.status).toBe('freigegeben')
    wieder.close()
    slWs.close()
  })
})

describe('Sicherung (E-101)', () => {
  it('nur die SL lädt eine SQLite-Kopie herunter', async () => {
    expect((await app.inject({ url: '/api/sl/sicherung' })).statusCode).toBe(401)
    const sl = await slAnmelden()
    const r = await app.inject({ url: '/api/sl/sicherung', headers: { cookie: sl } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="faden-sicherung-.*\.db"/)
    expect(r.rawPayload.subarray(0, 15).toString('latin1')).toBe('SQLite format 3')
  })
})

describe('Werkstatt: eigene Fähigkeiten und Kampfkünste (E-114)', () => {
  it('SL legt eigene an (Datei, geprüft), eingebaute bleiben unantastbar, Löschen geht', async () => {
    const { cpSync, existsSync, mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { INHALTE_ORDNER } = await import('@faden/content/dateien')
    const ordner = mkdtempSync(join(tmpdir(), 'faden-faehigkeiten-'))
    cpSync(INHALTE_ORDNER, ordner, { recursive: true })
    const w = await baueApp({ db, content: loadCoreContent(ordner), inhalteOrdner: ordner })
    try {
      const sl = cookieAus(await w.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
      const speichern = (aenderungen: unknown[]) => w.inject({ method: 'POST', url: '/api/sl/inhalte', headers: { cookie: sl }, payload: { aenderungen } })
      const faehigkeit = { name: 'Lied der Laterne', quelle: 'lore', beschreibung: 'Res +2.', effekte: [{ typ: 'werte', werte: { res: 2 } }] }
      const kunst = { name: 'Funkenhieb', art: 'schwert', rang: 'C', hb: 3, mt: 2, beschreibung: 'Ein Hieb voller Funken.' }
      expect((await speichern([{ art: 'faehigkeiten', id: 'eigen_lied_der_laterne', daten: faehigkeit }, { art: 'kampfkuenste', id: 'eigen_funkenhieb', daten: kunst }])).statusCode).toBe(200)
      expect(existsSync(join(ordner, 'faehigkeiten', 'eigen_lied_der_laterne.json'))).toBe(true)
      expect(loadCoreContent(ordner).kampfkuenste.get('eigen_funkenhieb')?.name).toBe('Funkenhieb')
      // Eingebaute nicht überschreiben
      expect((await speichern([{ art: 'faehigkeiten', id: 'zorn', daten: faehigkeit }])).statusCode).toBe(400)
      // Ungültige Effekte → 400 mit Problemen
      const kaputt = await speichern([{ art: 'faehigkeiten', id: 'eigen_kaputt', daten: { ...faehigkeit, effekte: [{ typ: 'gibtsnicht' }] } }])
      expect(kaputt.statusCode).toBe(400)
      expect(kaputt.json().probleme.length).toBeGreaterThan(0)
      // Spieler dürfen nicht
      expect((await w.inject({ method: 'POST', url: '/api/sl/inhalte', payload: { aenderungen: [] } })).statusCode).toBe(401)
      expect((await speichern([{ art: 'kampfkuenste', id: 'eigen_funkenhieb', daten: null }])).statusCode).toBe(200)
      expect(existsSync(join(ordner, 'kampfkuenste', 'eigen_funkenhieb.json'))).toBe(false)
    } finally {
      await w.close()
    }
  })
})

describe('Werkstatt: Figuren, Gegner und Kategorien (E-122, E-135, E-136)', () => {
  it('SL ändert, legt an und löscht; Gebrauchtes und Unsinn werden abgelehnt', async () => {
    const { cpSync, existsSync, mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { INHALTE_ORDNER } = await import('@faden/content/dateien')
    const ordner = mkdtempSync(join(tmpdir(), 'faden-figuren-'))
    cpSync(INHALTE_ORDNER, ordner, { recursive: true })
    const basis = loadCoreContent(ordner)
    const w = await baueApp({ db, content: basis, inhalteOrdner: ordner })
    try {
      const sl = cookieAus(await w.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
      const speichern = (aenderungen: unknown[]) => w.inject({ method: 'POST', url: '/api/sl/inhalte', headers: { cookie: sl }, payload: { aenderungen } })
      const tavi = { ...basis.figuren.get('tavi')!, stufe: 40, steckbrief: { ...basis.figuren.get('tavi')!.steckbrief!, geburtstag: '3. Sternmond' } }
      expect((await speichern([{ art: 'figuren', id: 'tavi', daten: tavi }])).statusCode).toBe(200)
      expect(existsSync(join(ordner, 'figuren', 'tavi.json'))).toBe(true)
      const neu = loadCoreContent(ordner)
      expect(neu.figuren.get('tavi')?.stufe).toBe(40)
      expect(neu.figuren.get('tavi')?.steckbrief?.geburtstag).toBe('3. Sternmond')
      expect(neu.figuren.size).toBe(basis.figuren.size)
      // Gegner tunen und einen neuen anlegen
      const vorlage = [...basis.gegner.values()][0]!
      expect((await speichern([{ art: 'gegner', id: vorlage.id, daten: { ...vorlage, basis: { ...vorlage.basis, hp: vorlage.basis.hp + 5 } } }, { art: 'gegner', id: 'testgegner', daten: { ...vorlage, name: 'Testgegner' } }])).statusCode).toBe(200)
      expect(loadCoreContent(ordner).gegner.get(vorlage.id)?.basis.hp).toBe(vorlage.basis.hp + 5)
      expect(loadCoreContent(ordner).gegner.get('testgegner')?.name).toBe('Testgegner')
      // Ungültig: unbekannte Klasse im Pfad → 400 mit Problemen
      const kaputt = await speichern([{ art: 'figuren', id: 'tavi', daten: { ...tavi, pfad: ['gibtsnicht'] } }])
      expect(kaputt.statusCode).toBe(400)
      // Neue Kategorie, Gegner hineinschieben; eine Kategorie der falschen Art geht nicht
      expect((await speichern([{ art: 'kategorien', id: 'banditen', daten: { name: 'Banditen', art: 'vorlage', farbe: '#336699' } }])).statusCode).toBe(200)
      expect((await speichern([{ art: 'gegner', id: 'testgegner', daten: { ...vorlage, name: 'Testgegner', kategorie: 'banditen' } }])).statusCode).toBe(200)
      expect(loadCoreContent(ordner).gegner.get('testgegner')?.kategorie).toBe('banditen')
      expect((await speichern([{ art: 'gegner', id: 'testgegner', daten: { ...vorlage, kategorie: 'erben' } }])).statusCode).toBe(400)
      // Eine Kategorie mit Einträgen lässt sich nicht löschen
      expect((await speichern([{ art: 'kategorien', id: 'banditen', daten: null }])).statusCode).toBe(400)
      // Löschen: Datei weg; wer in einer Begegnung steht, bleibt
      expect((await speichern([{ art: 'gegner', id: 'testgegner', daten: null }, { art: 'kategorien', id: 'banditen', daten: null }])).statusCode).toBe(200)
      expect(existsSync(join(ordner, 'gegner', 'testgegner.json'))).toBe(false)
      const gebraucht = await speichern([{ art: 'gegner', id: 'geschriebener_soldat', daten: null }])
      expect(gebraucht.statusCode).toBe(400)
      expect(gebraucht.json().probleme.join(' ')).toContain('geschriebener_soldat')
      expect((await speichern([{ art: 'figuren', id: 'tavi', daten: null }])).statusCode).toBe(200)
      expect(loadCoreContent(ordner).figuren.has('tavi')).toBe(false)
    } finally {
      await w.close()
    }
  })
})
