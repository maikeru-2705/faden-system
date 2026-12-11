import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { CONTENT_KINDS, loadContentFiles, FIXTURES_DIR } from '@faden/content/dateien'
import { buildApp, COOKIE, setGmPassword } from './app.ts'
import { Database } from './db.ts'
import { migrateContentFiles } from './umzug.ts'

const PASSWORD = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const open: FastifyInstance[] = []
afterEach(async () => {
  for (const a of open.splice(0)) await a.close()
})

const fixturesInDb = (db: Database) => {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ art: kind, id: x.id, daten: x }))))
}
async function round(db: Database, imageDir?: string) {
  await setGmPassword(db, PASSWORD)
  const app = await buildApp({ db, ...(imageDir ? { bilderOrdner: imageDir } : {}) })
  open.push(app)
  const r = await app.inject({ method: 'POST', url: '/api/sl/anmelden', payload: { passwort: PASSWORD } })
  const gm = `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  return { app, sl: gm }
}

describe('Inhalte in der Datenbank (E-141)', () => {
  it('ein frischer Server startet leer; Gespeichertes übersteht einen Neustart', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'faden-db-')), 'faden.db')
    const db1 = new Database(path)
    const { app, sl: gm } = await round(db1)
    const map = { name: 'Wiese', legende: { '.': 'ebene' }, zeilen: ['..', '..'], zonen: [], beschreibung: '' }
    expect((await app.inject({ method: 'PUT', url: '/api/sl/karten/wiese', payload: map, headers: { cookie: gm } })).statusCode).toBe(200)
    await app.close()
    open.length = 0
    db1.db.close()
    const db2 = new Database(path)
    const { app: app2, sl: gm2 } = await round(db2)
    const r = await app2.inject({ method: 'POST', url: '/api/sl/inhalte/export', payload: {}, headers: { cookie: gm2 } })
    expect(r.json().inhalte.karten.map((k: { id: string }) => k.id)).toEqual(['wiese'])
    expect(r.json().inhalte.figuren).toEqual([])
    db2.db.close()
  })
})

describe('Austausch: Export und Import (E-141)', () => {
  it('Export bringt Abhängigkeiten und Bilder mit; Import zeigt eine Vorschau und übernimmt nur Gewähltes', async () => {
    const sourceImages = mkdtempSync(join(tmpdir(), 'faden-bilder-a-'))
    const targetImages = mkdtempSync(join(tmpdir(), 'faden-bilder-b-'))
    const dbA = new Database(':memory:')
    fixturesInDb(dbA)
    const a = await round(dbA, sourceImages)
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
    const file = ex.json()
    expect(file.format).toBe('faden-inhalte')
    expect(file.inhalte.begegnungen.map((b: { id: string }) => b.id)).toEqual(['oneshot_akt1_geschriebene'])
    expect(file.inhalte.karten.map((k: { id: string }) => k.id)).toEqual(['traeumergaerten'])
    expect(file.inhalte.gegner.map((g: { id: string }) => g.id)).toContain('geschriebener_soldat')
    expect(file.inhalte.kategorien.length).toBeGreaterThan(0)
    expect(file.inhalte.figuren).toEqual([])
    expect(Object.keys(file.bilder)).toEqual(['karte_traeumergaerten'])

    // In eine leere Runde
    const b = await round(new Database(':memory:'), targetImages)
    const imp = (payload: object) => b.app.inject({ method: 'POST', url: '/api/sl/inhalte/import', payload, headers: { cookie: b.sl } })
    expect((await imp({ datei: { format: 'etwas' } })).statusCode).toBe(400)
    const preview = (await imp({ datei: file })).json()
    expect(preview.vorschau.every((v: { status: string }) => v.status === 'neu')).toBe(true)
    expect(preview.pruefung.ok).toBe(true)
    expect(readdirSync(targetImages)).toEqual([])
    const taken = await imp({ datei: file, uebernehmen: true })
    expect(taken.statusCode).toBe(200)
    expect(taken.json()).toMatchObject({ ok: true, uebernommen: preview.vorschau.length, bildFehler: [] })
    expect(readdirSync(targetImages)).toEqual(['karte_traeumergaerten.png'])

    // Noch einmal: alles gleich, nichts zu tun
    const again = (await imp({ datei: file })).json()
    expect(again.vorschau.every((v: { status: string }) => v.status === 'gleich')).toBe(true)
    expect((await imp({ datei: file, uebernehmen: true })).statusCode).toBe(400)

    // Geänderte Karte: „vorhanden“, ersetzt nur, wenn ausgewählt
    const changed = structuredClone(file)
    changed.inhalte.karten[0].name = 'Andere Gärten'
    const v2 = (await imp({ datei: changed })).json()
    expect(v2.vorschau.find((v: { id: string }) => v.id === 'traeumergaerten').status).toBe('vorhanden')
    expect(v2.auswahl).toEqual([])
    expect((await imp({ datei: changed, uebernehmen: true, auswahl: ['karten:traeumergaerten'] })).statusCode).toBe(200)
    const laterOn = (await b.app.inject({ method: 'POST', url: '/api/sl/inhalte/export', payload: {}, headers: { cookie: b.sl } })).json()
    expect(laterOn.inhalte.karten[0].name).toBe('Andere Gärten')

    // Ungültiges wird nicht übernommen
    const broken = structuredClone(file)
    broken.inhalte.begegnungen[0].id = 'kaputt'
    broken.inhalte.begegnungen[0].karte = 'gibtsnicht'
    const k = (await imp({ datei: broken, auswahl: ['begegnungen:kaputt'] })).json()
    expect(k.pruefung.ok).toBe(false)
    expect((await imp({ datei: broken, uebernehmen: true, auswahl: ['begegnungen:kaputt'] })).statusCode).toBe(400)
  })
})

describe('Einmaliger Umzug alter Inhalte-Ordner (E-141)', () => {
  it('übernimmt einen Ordner einmal; Fehlerhaftes bleibt draußen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'faden-alt-'))
    cpSync(FIXTURES_DIR, dir, { recursive: true })
    const db = new Database(':memory:')
    const r = migrateContentFiles(db, [join(dir, 'gibtsnicht'), dir, undefined])
    expect(r).toMatchObject({ art: 'umgezogen', quellen: [dir] })
    expect(db.contentCount()).toBe(CONTENT_KINDS.reduce((n, kind) => n + loadContentFiles()[kind].length, 0))
    expect(migrateContentFiles(db, [dir])).toEqual({ art: 'keiner' })

    const broken = mkdtempSync(join(tmpdir(), 'faden-alt-kaputt-'))
    mkdirSync(join(broken, 'begegnungen'))
    writeFileSync(join(broken, 'begegnungen', 'x.json'), JSON.stringify({ id: 'x', name: 'X', karte: 'gibtsnicht' }))
    const db2 = new Database(':memory:')
    const f = migrateContentFiles(db2, [broken])
    expect(f.art).toBe('fehler')
    expect(db2.contentCount()).toBe(0)
    expect(existsSync(join(broken, 'begegnungen', 'x.json'))).toBe(true)
  })
})
