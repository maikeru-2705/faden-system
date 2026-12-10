import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { loadCoreContent } from '@faden/content/dateien'
import { naechsterTitel, type MusikTitel } from '@faden/game'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'
import { erkenneFormat, MAX_MUSIK_BYTES, MusikDienst } from './musik.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'
/** Kleinste „MP3“: ID3-Kopf + etwas Inhalt. */
const MP3 = Buffer.concat([Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(2000, 7)])

describe('Formaterkennung (E-75)', () => {
  it('erkennt die Formate am Dateianfang', () => {
    expect(erkenneFormat(MP3)?.mime).toBe('audio/mpeg')
    expect(erkenneFormat(Buffer.from([0xff, 0xfb, 0x90, 0x00]))?.mime).toBe('audio/mpeg')
    expect(erkenneFormat(Buffer.from('OggS\x00\x02', 'latin1'))?.mime).toBe('audio/ogg')
    expect(erkenneFormat(Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt ', 'latin1'))?.mime).toBe('audio/wav')
    expect(erkenneFormat(Buffer.from('\x00\x00\x00\x20ftypM4A ', 'latin1'))?.mime).toBe('audio/mp4')
    expect(erkenneFormat(Buffer.from('<html><script>', 'latin1'))).toBeNull()
  })
})

describe('Nächster Titel', () => {
  const t = (id: string, liste: string, pos: number): MusikTitel => ({ id, name: id, liste, pos, dauer: 60, mime: 'audio/mpeg', groesse: 1 })
  const liste = [t('a', 'Kampf', 0), t('b', 'Kampf', 1), t('c', 'Kampf', 2), t('x', 'Lager', 0)]
  it('bleibt in der Liste, springt am Ende an den Anfang; „aus“ hört auf; „titel“ wiederholt', () => {
    expect(naechsterTitel(liste, liste[0]!, { wiederholen: 'liste', zufall: false }, 0, true)?.id).toBe('b')
    expect(naechsterTitel(liste, liste[2]!, { wiederholen: 'liste', zufall: false }, 0, true)?.id).toBe('a')
    expect(naechsterTitel(liste, liste[2]!, { wiederholen: 'aus', zufall: false }, 0, true)).toBeNull()
    expect(naechsterTitel(liste, liste[1]!, { wiederholen: 'titel', zufall: false }, 0, true)?.id).toBe('b')
    // „Nächster“ von Hand wiederholt nicht denselben Titel
    expect(naechsterTitel(liste, liste[1]!, { wiederholen: 'titel', zufall: false }, 0, false)?.id).toBe('c')
    expect(naechsterTitel(liste, liste[0]!, { wiederholen: 'liste', zufall: true }, 0.99, true)?.id).toBe('c')
  })
})

describe('Musik über Server und Verbindung', () => {
  let app: FastifyInstance
  let db: Datenbank
  let ordner: string
  let basis: string

  beforeEach(async () => {
    db = new Datenbank(':memory:')
    await slPasswortSetzen(db, PASSWORT)
    ordner = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    app = await baueApp({ db, content: loadCoreContent(), musikOrdner: ordner })
    basis = await app.listen({ port: 0, host: '127.0.0.1' })
  })
  afterEach(async () => {
    await app.close()
  })

  const cookie = (res: { cookies: Array<{ name: string; value: string }> }) => `${COOKIE}=${res.cookies.find((c) => c.name === COOKIE)!.value}`
  const sl = async () => cookie(await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } }))
  const spieler = async (slCookie: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/sl/spieler', payload: { name: 'Pia' }, headers: { cookie: slCookie } })
    const token = (r.json() as { pfad: string }).pfad.split('/').pop()!
    return cookie(await app.inject({ method: 'POST', url: '/api/einladung', payload: { token } }))
  }
  const hochladen = (c: string, body: Buffer, typ = 'audio/mpeg', q = 'name=Schlacht&liste=Kampf&dauer=120') =>
    app.inject({ method: 'PUT', url: `/api/sl/musik?${q}`, payload: body, headers: { cookie: c, 'content-type': typ } })

  it('nur die SL lädt hoch; Format wird geprüft; nichts Ungültiges bleibt liegen', async () => {
    const s = await sl()
    const p = await spieler(s)
    expect((await hochladen(p, MP3)).statusCode).toBe(401)
    expect((await hochladen(s, MP3, 'application/octet-stream')).statusCode).toBe(415)
    const falsch = await hochladen(s, Buffer.from('<html>kein Audio</html>'))
    expect(falsch.statusCode).toBe(400)
    expect(falsch.json().fehler).toMatch(/keine unterstützte Audiodatei/)
    const gut = await hochladen(s, MP3)
    expect(gut.statusCode).toBe(200)
    expect(gut.json()).toMatchObject({ name: 'Schlacht', liste: 'Kampf', dauer: 120, mime: 'audio/mpeg', groesse: MP3.length })
    expect(readdirSync(ordner)).toEqual([`${gut.json().id}.mp3`])
  })

  it('zu große Dateien werden abgewiesen', async () => {
    const s = await sl()
    const gross = Buffer.alloc(MAX_MUSIK_BYTES + 1024, 1)
    MP3.copy(gross)
    const r = await hochladen(s, gross)
    expect(r.statusCode).toBe(400)
    expect(r.json().fehler).toMatch(/größer als/)
    expect(readdirSync(ordner)).toEqual([])
  })

  it('Abruf nur angemeldet, mit Range (206) für Spieler', async () => {
    const s = await sl()
    const p = await spieler(s)
    const id = (await hochladen(s, MP3)).json().id as string
    expect((await app.inject({ url: `/api/musik/${id}` })).statusCode).toBe(401)
    const ganz = await app.inject({ url: `/api/musik/${id}`, headers: { cookie: p } })
    expect(ganz.statusCode).toBe(200)
    expect(ganz.rawPayload.equals(MP3)).toBe(true)
    const teil = await app.inject({ url: `/api/musik/${id}`, headers: { cookie: p, range: 'bytes=0-9' } })
    expect(teil.statusCode).toBe(206)
    expect(teil.headers['content-range']).toBe(`bytes 0-9/${MP3.length}`)
    expect(teil.rawPayload.equals(MP3.subarray(0, 10))).toBe(true)
    expect((await app.inject({ url: '/api/musik/../../geheim', headers: { cookie: p } })).statusCode).toBe(404)
  })

  it('SL steuert Musik; alle bekommen Zustandsänderungen und Begegnungsende stoppt den Titel', async () => {
    const s = await sl()
    const p = await spieler(s)
    const id = (await hochladen(s, MP3)).json().id as string
    const verbinden = (c: string) =>
      new Promise<{ ws: WebSocket; naechste: (typ: string) => Promise<Record<string, unknown>> }>((resolve, reject) => {
        const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c } })
        const puffer: Array<Record<string, unknown>> = []
        const warter: Array<{ typ: string; f: (m: Record<string, unknown>) => void }> = []
        ws.on('message', (roh: Buffer) => {
          const m = JSON.parse(roh.toString())
          const i = warter.findIndex((w) => w.typ === m.typ)
          if (i >= 0) warter.splice(i, 1)[0]!.f(m)
          else puffer.push(m)
        })
        const naechste = (typ: string) => {
          const i = puffer.findIndex((m) => m.typ === typ)
          if (i >= 0) return Promise.resolve(puffer.splice(i, 1)[0]!)
          return new Promise<Record<string, unknown>>((f) => warter.push({ typ, f }))
        }
        ws.once('open', () => resolve({ ws, naechste }))
        ws.once('error', reject)
      })
    const a = await verbinden(s)
    const b = await verbinden(p)
    const w = await b.naechste('willkommen')
    expect((w.musik as { titel: MusikTitel[] }).titel).toHaveLength(1)
    b.ws.send(JSON.stringify({ typ: 'musik', aktion: { art: 'spielen', titel: id }, anfrage: 'm1' }))
    expect(await b.naechste('fehler')).toMatchObject({ text: 'Die Musik steuert die Spielleitung.' })
    a.ws.send(JSON.stringify({ typ: 'musik', aktion: { art: 'spielen', titel: id }, anfrage: 'm2' }))
    const bei = await b.naechste('musik')
    const m = bei.musik as { zustand: { titel: string; start: number }; jetzt: number }
    expect(m.zustand.titel).toBe(id)
    expect(Math.abs(m.zustand.start - m.jetzt)).toBeLessThan(1000)
    a.ws.send(JSON.stringify({ typ: 'befehl', befehl: { typ: 'begegnung_beenden' }, anfrage: 'a2' }))
    const ende = await b.naechste('musik')
    expect((ende.musik as { zustand: { titel: string; start: number | null } }).zustand).toMatchObject({ titel: null, start: null })
    a.ws.close()
    b.ws.close()
  })

  it('Erkundung (E-132): Kampfmusik endet mit dem Kampf, dann läuft die Musik von vorher; spontane Kämpfe lassen sie laufen', async () => {
    const s = await sl()
    const hoehle = (await hochladen(s, MP3)).json().id as string
    const boss = (await hochladen(s, MP3)).json().id as string
    const karte = {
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
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/hoehle', payload: karte, headers: { cookie: s } })).statusCode).toBe(200)
    const beg = {
      name: 'Boss',
      ort: '-',
      karte: 'hoehle',
      schwierigkeit: 'leicht',
      startzonen: ['start'],
      siegbedingung: '-',
      gegner: [{ vorlage: 'geschriebener_soldat', stufe: 1, feld: [5, 1] }],
      musik: { titel: boss },
    }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/begegnungen/hoehle_boss', payload: beg, headers: { cookie: s } })).statusCode).toBe(200)
    const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: s } })
    await new Promise((r) => ws.once('open', r))
    let n = 0
    const schicke = (nachricht: Record<string, unknown>) =>
      new Promise<void>((resolve, reject) => {
        const anfrage = `e${++n}`
        const f = (roh: Buffer) => {
          const m = JSON.parse(roh.toString()) as { typ: string; anfrage?: string; text?: string }
          if (m.anfrage !== anfrage) return
          ws.off('message', f)
          if (m.typ === 'fehler') reject(new Error(m.text))
          else resolve()
        }
        ws.on('message', f)
        ws.send(JSON.stringify({ ...nachricht, anfrage }))
      })
    const befehl = (b: Record<string, unknown>) => schicke({ typ: 'befehl', befehl: b })
    const titel = () => (JSON.parse(db.konfig('musik_zustand') ?? '{}') as { titel: string | null }).titel
    await schicke({ typ: 'musik', aktion: { art: 'spielen', titel: hoehle } })
    await befehl({ typ: 'erkundung_starten', karte: 'hoehle', teilnehmer: ['bram'] })
    await befehl({ typ: 'kampf_hier', begegnung: 'hoehle_boss', beginnt: 'spieler' })
    expect(titel()).toBe(hoehle)
    await befehl({ typ: 'ziel_ansage_schliessen' })
    expect(titel()).toBe(boss)
    await befehl({ typ: 'begegnung_beenden' })
    expect(titel()).toBe(hoehle)
    // Spontan: keine eigene Musik, die Höhlenmusik läuft einfach weiter
    await befehl({ typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 1, x: 4, y: 0 })
    await befehl({ typ: 'kampf_hier', beginnt: 'gegner' })
    await befehl({ typ: 'begegnung_beenden' })
    expect(titel()).toBe(hoehle)
    ws.close()
  })
})

describe('Musikdienst: Ablauf', () => {
  const dienst = () => {
    const db = new Datenbank(':memory:')
    const ordner = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    let meldungen = 0
    const d = new MusikDienst(db, ordner, () => meldungen++)
    return { d, db, meldungen: () => meldungen }
  }

  it('springt am Titelende automatisch zum nächsten der Liste', async () => {
    const { d } = dienst()
    const a = (await d.hochladen(Readable.from([MP3]), { name: 'A', liste: 'Kampf', dauer: 0.05 })) as MusikTitel
    const b = (await d.hochladen(Readable.from([MP3]), { name: 'B', liste: 'Kampf', dauer: 60 })) as MusikTitel
    d.aktion({ art: 'spielen', titel: a.id })
    await new Promise((r) => setTimeout(r, 150))
    expect(d.zustand.titel).toBe(b.id)
    expect(d.zustand.start).not.toBeNull()
    d.beenden()
  })

  it('Pause merkt die Position, Fortsetzen macht dort weiter; Löschen des laufenden Titels stoppt', async () => {
    const { d } = dienst()
    const a = (await d.hochladen(Readable.from([MP3]), { name: 'A', liste: 'Lager', dauer: 300 })) as MusikTitel
    d.aktion({ art: 'spielen', titel: a.id })
    d.aktion({ art: 'springen', position: 42 })
    d.aktion({ art: 'pause' })
    expect(d.zustand.start).toBeNull()
    expect(d.zustand.position).toBeGreaterThanOrEqual(42)
    d.aktion({ art: 'fortsetzen' })
    expect(Date.now() - d.zustand.start!).toBeGreaterThanOrEqual(42000 - 50)
    expect(d.loeschen(a.id)).toBe(true)
    expect(d.zustand.titel).toBeNull()
    d.beenden()
  })

  it('Musik einer Begegnung (E-125): fester Titel in Schleife, sonst der erste der Liste', async () => {
    const { d } = dienst()
    const a = (await d.hochladen(Readable.from([MP3]), { name: 'A', liste: 'Boss', dauer: 300 })) as MusikTitel
    const b = (await d.hochladen(Readable.from([MP3]), { name: 'B', liste: 'Boss', dauer: 300 })) as MusikTitel
    expect(d.begegnungStarten({ titel: b.id })).toBeNull()
    expect(d.zustand).toMatchObject({ titel: b.id, wiederholen: 'titel' })
    expect(d.begegnungStarten({ liste: 'Boss' })).toBeNull()
    expect(d.zustand).toMatchObject({ titel: a.id, wiederholen: 'liste' })
    expect(d.begegnungStarten({ liste: 'Gibt es nicht' })).toMatch(/gibt es nicht/)
    d.beenden()
  })

  it('Erkundung (E-132): Musik vor dem Kampf merken und danach dort fortsetzen', async () => {
    const { d } = dienst()
    const a = (await d.hochladen(Readable.from([MP3]), { name: 'Höhle', liste: 'Erkundung', dauer: 300 })) as MusikTitel
    const b = (await d.hochladen(Readable.from([MP3]), { name: 'Kampf', liste: 'Boss', dauer: 300 })) as MusikTitel
    d.aktion({ art: 'spielen', titel: a.id })
    d.aktion({ art: 'springen', position: 42 })
    d.vorKampfMerken()
    d.begegnungStarten({ titel: b.id })
    expect(d.zustand.titel).toBe(b.id)
    expect(d.vorKampfFortsetzen()).toBeNull()
    expect(d.zustand).toMatchObject({ titel: a.id, wiederholen: 'liste' })
    expect(Date.now() - d.zustand.start!).toBeGreaterThanOrEqual(42000 - 50)
    // Lief vorher nichts, ist nach dem Kampf Stille
    d.aktion({ art: 'stopp' })
    d.vorKampfMerken()
    d.begegnungStarten({ titel: b.id })
    d.vorKampfFortsetzen()
    expect(d.zustand.titel).toBeNull()
    d.beenden()
  })

  it('der Zustand übersteht einen Neustart', async () => {
    const db = new Datenbank(':memory:')
    const ordner = mkdtempSync(join(tmpdir(), 'faden-musik-'))
    const d1 = new MusikDienst(db, ordner, () => {})
    const a = (await d1.hochladen(Readable.from([MP3]), { name: 'A', liste: 'Lager', dauer: 300 })) as MusikTitel
    d1.aktion({ art: 'spielen', titel: a.id })
    d1.aktion({ art: 'wiederholen', modus: 'titel' })
    d1.beenden()
    const d2 = new MusikDienst(db, ordner, () => {})
    expect(d2.zustand).toMatchObject({ titel: a.id, wiederholen: 'titel' })
    d2.beenden()
  })
})
