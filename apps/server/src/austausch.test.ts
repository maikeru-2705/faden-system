import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { INHALT_ARTEN, ladeInhalte, TESTDATEN_ORDNER } from '@faden/content/dateien'
import { baueApp, COOKIE, slPasswortSetzen } from './app.ts'
import { Datenbank } from './db.ts'
import { inhalteUmziehen } from './umzug.ts'

const PASSWORT = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const offen: FastifyInstance[] = []
afterEach(async () => {
  for (const a of offen.splice(0)) await a.close()
})

const testdatenInDb = (db: Datenbank) => {
  const t = ladeInhalte()
  db.inhalteSchreiben(INHALT_ARTEN.flatMap((art) => (t[art] as Array<{ id: string }>).map((x) => ({ art, id: x.id, daten: x }))))
}
async function runde(db: Datenbank, bilderOrdner?: string) {
  await slPasswortSetzen(db, PASSWORT)
  const app = await baueApp({ db, ...(bilderOrdner ? { bilderOrdner } : {}) })
  offen.push(app)
  const r = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORT } })
  const sl = `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  return { app, sl }
}

describe('Inhalte in der Datenbank (E-141)', () => {
  it('ein frischer Server startet leer; Gespeichertes übersteht einen Neustart', async () => {
    const pfad = join(mkdtempSync(join(tmpdir(), 'faden-db-')), 'faden.db')
    const db1 = new Datenbank(pfad)
    const { app, sl } = await runde(db1)
    const karte = { name: 'Wiese', legende: { '.': 'ebene' }, zeilen: ['..', '..'], zonen: [], beschreibung: '' }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/wiese', payload: karte, headers: { cookie: sl } })).statusCode).toBe(200)
    await app.close()
    offen.length = 0
    db1.db.close()
    const db2 = new Datenbank(pfad)
    const { app: app2, sl: sl2 } = await runde(db2)
    const r = await app2.inject({ method: 'POST', url: '/api/sl/inhalte/export', payload: {}, headers: { cookie: sl2 } })
    expect(r.json().inhalte.karten.map((k: { id: string }) => k.id)).toEqual(['wiese'])
    expect(r.json().inhalte.figuren).toEqual([])
    db2.db.close()
  })
})

describe('Austausch: Export und Import (E-141)', () => {
  it('Export bringt Abhängigkeiten und Bilder mit; Import zeigt eine Vorschau und übernimmt nur Gewähltes', async () => {
    const quelleBilder = mkdtempSync(join(tmpdir(), 'faden-bilder-a-'))
    const zielBilder = mkdtempSync(join(tmpdir(), 'faden-bilder-b-'))
    const dbA = new Datenbank(':memory:')
    testdatenInDb(dbA)
    const a = await runde(dbA, quelleBilder)
    expect(
      (await a.app.inject({ method: 'PUT', url: '/api/sl/bilder/karte_traeumergaerten', payload: PNG, headers: { cookie: a.sl, 'content-type': 'image/png' } }))
        .statusCode,
    ).toBe(200)

    // Nur die Spieler-Seite darf nicht
    expect((await a.app.inject({ method: 'POST', url: '/api/sl/inhalte/export', payload: {} })).statusCode).toBe(401)
    const ex = await a.app.inject({
      method: 'POST',
      url: '/api/sl/inhalte/export',
      payload: { auswahl: [{ art: 'begegnungen', id: 'oneshot_akt1_geschriebene' }], bilder: true },
      headers: { cookie: a.sl },
    })
    expect(ex.statusCode).toBe(200)
    expect(ex.headers['content-disposition']).toMatch(/attachment; filename="faden-inhalte-.*\.json"/)
    const datei = ex.json()
    expect(datei.format).toBe('faden-inhalte')
    expect(datei.inhalte.begegnungen.map((b: { id: string }) => b.id)).toEqual(['oneshot_akt1_geschriebene'])
    expect(datei.inhalte.karten.map((k: { id: string }) => k.id)).toEqual(['traeumergaerten'])
    expect(datei.inhalte.gegner.map((g: { id: string }) => g.id)).toContain('geschriebener_soldat')
    expect(datei.inhalte.kategorien.length).toBeGreaterThan(0)
    expect(datei.inhalte.figuren).toEqual([])
    expect(Object.keys(datei.bilder)).toEqual(['karte_traeumergaerten'])

    // In eine leere Runde
    const b = await runde(new Datenbank(':memory:'), zielBilder)
    const imp = (payload: object) => b.app.inject({ method: 'POST', url: '/api/sl/inhalte/import', payload, headers: { cookie: b.sl } })
    expect((await imp({ datei: { format: 'etwas' } })).statusCode).toBe(400)
    const vorschau = (await imp({ datei })).json()
    expect(vorschau.vorschau.every((v: { status: string }) => v.status === 'neu')).toBe(true)
    expect(vorschau.pruefung.ok).toBe(true)
    expect(readdirSync(zielBilder)).toEqual([])
    const uebernommen = await imp({ datei, uebernehmen: true })
    expect(uebernommen.statusCode).toBe(200)
    expect(uebernommen.json()).toMatchObject({ ok: true, uebernommen: vorschau.vorschau.length, bildFehler: [] })
    expect(readdirSync(zielBilder)).toEqual(['karte_traeumergaerten.png'])

    // Noch einmal: alles gleich, nichts zu tun
    const nochmal = (await imp({ datei })).json()
    expect(nochmal.vorschau.every((v: { status: string }) => v.status === 'gleich')).toBe(true)
    expect((await imp({ datei, uebernehmen: true })).statusCode).toBe(400)

    // Geänderte Karte: „vorhanden“, ersetzt nur, wenn ausgewählt
    const geaendert = structuredClone(datei)
    geaendert.inhalte.karten[0].name = 'Andere Gärten'
    const v2 = (await imp({ datei: geaendert })).json()
    expect(v2.vorschau.find((v: { id: string }) => v.id === 'traeumergaerten').status).toBe('vorhanden')
    expect(v2.auswahl).toEqual([])
    expect((await imp({ datei: geaendert, uebernehmen: true, auswahl: ['karten:traeumergaerten'] })).statusCode).toBe(200)
    const nachher = (await b.app.inject({ method: 'POST', url: '/api/sl/inhalte/export', payload: {}, headers: { cookie: b.sl } })).json()
    expect(nachher.inhalte.karten[0].name).toBe('Andere Gärten')

    // Ungültiges wird nicht übernommen
    const kaputt = structuredClone(datei)
    kaputt.inhalte.begegnungen[0].id = 'kaputt'
    kaputt.inhalte.begegnungen[0].karte = 'gibtsnicht'
    const k = (await imp({ datei: kaputt, auswahl: ['begegnungen:kaputt'] })).json()
    expect(k.pruefung.ok).toBe(false)
    expect((await imp({ datei: kaputt, uebernehmen: true, auswahl: ['begegnungen:kaputt'] })).statusCode).toBe(400)
  })
})

describe('Einmaliger Umzug alter Inhalte-Ordner (E-141)', () => {
  it('übernimmt einen Ordner einmal; Fehlerhaftes bleibt draußen', () => {
    const ordner = mkdtempSync(join(tmpdir(), 'faden-alt-'))
    cpSync(TESTDATEN_ORDNER, ordner, { recursive: true })
    const db = new Datenbank(':memory:')
    const r = inhalteUmziehen(db, [join(ordner, 'gibtsnicht'), ordner, undefined])
    expect(r).toMatchObject({ art: 'umgezogen', quellen: [ordner] })
    expect(db.inhalteAnzahl()).toBe(INHALT_ARTEN.reduce((n, art) => n + ladeInhalte()[art].length, 0))
    expect(inhalteUmziehen(db, [ordner])).toEqual({ art: 'keiner' })

    const kaputt = mkdtempSync(join(tmpdir(), 'faden-alt-kaputt-'))
    mkdirSync(join(kaputt, 'begegnungen'))
    writeFileSync(join(kaputt, 'begegnungen', 'x.json'), JSON.stringify({ id: 'x', name: 'X', karte: 'gibtsnicht' }))
    const db2 = new Datenbank(':memory:')
    const f = inhalteUmziehen(db2, [kaputt])
    expect(f.art).toBe('fehler')
    expect(db2.inhalteAnzahl()).toBe(0)
    expect(existsSync(join(kaputt, 'begegnungen', 'x.json'))).toBe(true)
  })
})
