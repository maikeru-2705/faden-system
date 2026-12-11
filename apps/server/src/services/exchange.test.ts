import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import type { FastifyInstance } from 'fastify'
import { CONTENT_KINDS, loadContentFiles, FIXTURES_DIR } from '@faden/content/dateien'
import { buildApp, setGmPassword } from '../app.ts'
import { Database } from '../db/index.ts'
import { migrateContentFiles } from './contentFolderImport.ts'
import { COOKIE } from '../auth.ts'

/** German (version 1) content samples, kept for the migration tests. */
const V1_DIR = join(dirname(createRequire(import.meta.url).resolve('@faden/content/migrations')), 'v1')

const PASSWORD = 'ein-sicheres-sl-passwort'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
const open: FastifyInstance[] = []
afterEach(async () => {
  for (const a of open.splice(0)) await a.close()
})

const fixturesInDb = (db: Database) => {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ kind: kind, id: x.id, data: x }))))
}
async function round(db: Database, imageDir?: string) {
  await setGmPassword(db, PASSWORD)
  const app = await buildApp({ db, ...(imageDir ? { imageDir: imageDir } : {}) })
  open.push(app)
  const r = await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: PASSWORD } })
  const gm = `${COOKIE}=${r.cookies.find((c) => c.name === COOKIE)!.value}`
  return { app, gm: gm }
}

describe('Content in the database (E-141)', () => {
  it('a fresh server starts empty; stored content survives a restart', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'faden-db-')), 'faden.db')
    const db1 = new Database(path)
    const { app, gm: gm } = await round(db1)
    const map = { name: 'Wiese', legend: { '.': 'ebene' }, rows: ['..', '..'], zones: [], description: '' }
    expect((await app.inject({ method: 'PUT', url: '/api/gm/maps/wiese', payload: map, headers: { cookie: gm } })).statusCode).toBe(200)
    await app.close()
    open.length = 0
    db1.db.close()
    const db2 = new Database(path)
    const { app: app2, gm: gm2 } = await round(db2)
    const r = await app2.inject({ method: 'POST', url: '/api/gm/content/export', payload: {}, headers: { cookie: gm2 } })
    expect(r.json().content.maps.map((k: { id: string }) => k.id)).toEqual(['wiese'])
    expect(r.json().content.characters).toEqual([])
    db2.db.close()
  })
})

describe('Exchange: export and import (E-141)', () => {
  it('export includes dependencies and images; import shows a preview and takes over only what is selected', async () => {
    const sourceImages = mkdtempSync(join(tmpdir(), 'faden-bilder-a-'))
    const targetImages = mkdtempSync(join(tmpdir(), 'faden-bilder-b-'))
    const dbA = new Database(':memory:')
    fixturesInDb(dbA)
    const a = await round(dbA, sourceImages)
    expect(
      (await a.app.inject({ method: 'PUT', url: '/api/gm/images/karte_traeumergaerten', payload: PNG, headers: { cookie: a.gm, 'content-type': 'image/png' } }))
        .statusCode,
    ).toBe(200)

    // Only the player side may not
    expect((await a.app.inject({ method: 'POST', url: '/api/gm/content/export', payload: {} })).statusCode).toBe(401)
    const ex = await a.app.inject({
      method: 'POST',
      url: '/api/gm/content/export',
      payload: { selection: [{ kind: 'encounters', id: 'oneshot_akt1_geschriebene' }], images: true },
      headers: { cookie: a.gm },
    })
    expect(ex.statusCode).toBe(200)
    expect(ex.headers['content-disposition']).toMatch(/attachment; filename="faden-content-.*\.json"/)
    const file = ex.json()
    expect(file.format).toBe('faden-content')
    expect(file.content.encounters.map((b: { id: string }) => b.id)).toEqual(['oneshot_akt1_geschriebene'])
    expect(file.content.maps.map((k: { id: string }) => k.id)).toEqual(['traeumergaerten'])
    expect(file.content.enemies.map((g: { id: string }) => g.id)).toContain('geschriebener_soldat')
    expect(file.content.categories.length).toBeGreaterThan(0)
    expect(file.content.characters).toEqual([])
    expect(Object.keys(file.images)).toEqual(['karte_traeumergaerten'])

    // Into an empty game
    const b = await round(new Database(':memory:'), targetImages)
    const imp = (payload: object) => b.app.inject({ method: 'POST', url: '/api/gm/content/import', payload, headers: { cookie: b.gm } })
    expect((await imp({ file: { format: 'etwas' } })).statusCode).toBe(400)
    const preview = (await imp({ file: file })).json()
    expect(preview.preview.every((v: { status: string }) => v.status === 'new')).toBe(true)
    expect(preview.check.ok).toBe(true)
    expect(readdirSync(targetImages)).toEqual([])
    const taken = await imp({ file: file, take: true })
    expect(taken.statusCode).toBe(200)
    expect(taken.json()).toMatchObject({ ok: true, taken: preview.preview.length, imageError: [] })
    expect(readdirSync(targetImages)).toEqual(['karte_traeumergaerten.png'])

    // Once more: all the same, nothing to do
    const again = (await imp({ file: file })).json()
    expect(again.preview.every((v: { status: string }) => v.status === 'same')).toBe(true)
    expect((await imp({ file: file, take: true })).statusCode).toBe(400)

    // Changed map: "existing", replaced only if selected
    const changed = structuredClone(file)
    changed.content.maps[0].name = 'Andere Gärten'
    const v2 = (await imp({ file: changed })).json()
    expect(v2.preview.find((v: { id: string }) => v.id === 'traeumergaerten').status).toBe('existing')
    expect(v2.selection).toEqual([])
    expect((await imp({ file: changed, take: true, selection: ['maps:traeumergaerten'] })).statusCode).toBe(200)
    const laterOn = (await b.app.inject({ method: 'POST', url: '/api/gm/content/export', payload: {}, headers: { cookie: b.gm } })).json()
    expect(laterOn.content.maps[0].name).toBe('Andere Gärten')

    // Invalid items are not imported
    const broken = structuredClone(file)
    broken.content.encounters[0].id = 'kaputt'
    broken.content.encounters[0].map = 'doesnotexist'
    const k = (await imp({ file: broken, selection: ['encounters:kaputt'] })).json()
    expect(k.check.ok).toBe(false)
    expect((await imp({ file: broken, take: true, selection: ['encounters:kaputt'] })).statusCode).toBe(400)
  })

  it('a version 1 file (German kinds and fields) is upcast on import', async () => {
    const old = { karten: [] as unknown[], begegnungen: [] as unknown[], figuren: [] as unknown[], gegner: [] as unknown[], kategorien: [] as unknown[] }
    for (const dir of Object.keys(old) as Array<keyof typeof old>)
      for (const f of readdirSync(join(V1_DIR, dir))) old[dir].push(JSON.parse(readFileSync(join(V1_DIR, dir, f), 'utf8')))
    const b = await round(new Database(':memory:'))
    const file = { format: 'faden-inhalte', version: 1, created: '2026-01-01T00:00:00Z', content: old }
    const r = (await b.app.inject({ method: 'POST', url: '/api/gm/content/import', payload: { file }, headers: { cookie: b.gm } })).json()
    expect(r.check).toMatchObject({ ok: true })
    expect(r.preview).toHaveLength(Object.values(old).flat().length)
    expect((await b.app.inject({ method: 'POST', url: '/api/gm/content/import', payload: { file, take: true }, headers: { cookie: b.gm } })).statusCode).toBe(
      200,
    )
    const fixtures = loadContentFiles()
    const ex = (await b.app.inject({ method: 'POST', url: '/api/gm/content/export', payload: {}, headers: { cookie: b.gm } })).json()
    expect(ex.version).toBe(2)
    expect(ex.content.enemies).toEqual(fixtures.enemies.filter((x) => ex.content.enemies.some((y: { id: string }) => y.id === (x as { id: string }).id)))
    expect(ex.content.maps.map((x: { id: string }) => x.id)).toEqual(['kammer_unterbruecke', 'traeumergaerten'])
  })
})

describe('Einmaliger Umzug alter Inhalte-Ordner (E-141)', () => {
  it('imports a folder once; faulty items stay out', () => {
    const dir = mkdtempSync(join(tmpdir(), 'faden-alt-'))
    cpSync(FIXTURES_DIR, dir, { recursive: true })
    const db = new Database(':memory:')
    const r = migrateContentFiles(db, [join(dir, 'doesnotexist'), dir, undefined])
    expect(r).toMatchObject({ kind: 'migrated', sources: [dir] })
    expect(db.contentCount()).toBe(CONTENT_KINDS.reduce((n, kind) => n + loadContentFiles()[kind].length, 0))
    expect(migrateContentFiles(db, [dir])).toEqual({ kind: 'nobody' })

    // An old folder with German folder names and fields is upcast
    const db3 = new Database(':memory:')
    expect(migrateContentFiles(db3, [V1_DIR])).toMatchObject({ kind: 'migrated' })
    expect(db3.loadContentRows().enemies).toEqual(loadContentFiles(V1_DIR).enemies)

    const broken = mkdtempSync(join(tmpdir(), 'faden-alt-kaputt-'))
    mkdirSync(join(broken, 'encounters'))
    writeFileSync(join(broken, 'encounters', 'x.json'), JSON.stringify({ id: 'x', name: 'X', map: 'doesnotexist' }))
    const db2 = new Database(':memory:')
    const f = migrateContentFiles(db2, [broken])
    expect(f.kind).toBe('error')
    expect(db2.contentCount()).toBe(0)
    expect(existsSync(join(broken, 'encounters', 'x.json'))).toBe(true)
  })
})
