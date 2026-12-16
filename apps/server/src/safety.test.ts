/**
 * Safety net around the data: a database from a newer version is refused, the data folder can be moved,
 * a campaign without its database stays closed, backups are written once a day and rotated, and a one-time
 * link works exactly once even when two requests race.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { createServer } from './app.ts'
import { Database } from './db/index.ts'
import { PlatformDatabase } from './db/platform.ts'
import { BackupService } from './services/backups.ts'
import { adoptLegacyCampaign, LEGACY_CAMPAIGN_ID } from './services/legacyCampaign.ts'
import { CampaignRegistry } from './services/campaignRegistry.ts'
import { campaignPaths } from './dataPaths.ts'
import { secretHash, secretValue } from './security.ts'
import { GM_NAME, TEST_PASSWORD, cookieFrom, createTestApp, writeFixtureContent } from './test-utils.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const dirs: string[] = []
const apps: FastifyInstance[] = []
const closing: Array<{ close(): void }> = []
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'faden-safety-'))
  dirs.push(d)
  return d
}
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const c of closing.splice(0)) c.close()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const quiet = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
  trace: () => {},
  fatal: () => {},
  child: () => quiet,
  level: 'silent',
  silent: () => {},
}
const log = quiet as unknown as ConstructorParameters<typeof CampaignRegistry>[2]

/** A data folder with a platform database and a registry on it. */
function platformIn(dataDir: string) {
  const platform = new PlatformDatabase(join(dataDir, 'platform.db'))
  const registry = new CampaignRegistry(platform, join(dataDir, 'campaigns'), log)
  closing.push({ close: () => (registry.close(), platform.close()) })
  return { platform, registry }
}

describe('a database from a newer version', () => {
  const bump = (path: string) => {
    const raw = new DatabaseSync(path)
    raw.exec('PRAGMA user_version = 999')
    raw.close()
  }

  it('a campaign database is refused with a message that says what to do, and stays untouched', () => {
    const path = join(tempDir(), 'faden.db')
    new Database(path).close()
    bump(path)
    expect(() => new Database(path)).toThrow(/neueren Version/)
    const raw = new DatabaseSync(path)
    expect((raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(999)
    raw.close()
  })

  it('the platform database is refused too', () => {
    const path = join(tempDir(), 'platform.db')
    new PlatformDatabase(path).close()
    bump(path)
    expect(() => new PlatformDatabase(path)).toThrow(/neueren Version/)
  })
})

describe('moving the data folder', () => {
  it('a new campaign is stored relative to the data folder and opens after the folder was copied elsewhere', () => {
    const first = join(tempDir(), 'data')
    const a = platformIn(first)
    a.platform.createAccount({ id: 'acc', name: 'Ada', passwordHash: 'x', isAdmin: true })
    const id = a.registry.create('acc', { name: 'Runde', description: '', preset: { kind: 'empty' } })
    expect(a.platform.campaign(id)!.dir).toBe(`campaigns/${id}`)
    a.registry.get(id)!.db.setConfig('probe', 'da')
    closing.pop()!.close()

    const second = join(tempDir(), 'woanders')
    cpSync(first, second, { recursive: true })
    rmSync(first, { recursive: true, force: true })
    const b = platformIn(second)
    expect(b.registry.get(id)?.db.config('probe')).toBe('da')
  })

  it('campaigns stored with an absolute path by an older version are found again after a move', () => {
    const first = join(tempDir(), 'daten')
    mkdirSync(first, { recursive: true })
    // The install from before the platform: its game lies in the data folder itself
    const legacy = new Database(join(first, 'faden.db'))
    writeFixtureContent(legacy)
    legacy.close()
    const old = new PlatformDatabase(join(first, 'platform.db'))
    expect(adoptLegacyCampaign(old, join(first, 'faden.db')).adopted).toBe(true)
    // And a campaign created by the older version, with its absolute folder
    const campaignDir = join(first, 'campaigns', 'abc123')
    new Database(campaignPaths(campaignDir).dbPath).close()
    old.createCampaign({ id: 'abc123', name: 'Zweite', dir: campaignDir })
    old.close()

    const second = join(tempDir(), 'data')
    cpSync(first, second, { recursive: true })
    rmSync(first, { recursive: true, force: true })
    const { platform, registry } = platformIn(second)
    expect(platform.campaign(LEGACY_CAMPAIGN_ID)!.dir).toBe('.')
    expect(platform.campaign('abc123')!.dir).toBe('campaigns/abc123')
    expect(registry.get(LEGACY_CAMPAIGN_ID)!.store.content.maps.size).toBeGreaterThan(0)
    expect(registry.get('abc123')).toBeDefined()
  })

  it('a campaign whose database is missing stays closed; no empty database appears in its place', () => {
    const dataDir = join(tempDir(), 'data')
    const { platform, registry } = platformIn(dataDir)
    platform.createCampaign({ id: 'weg', name: 'Verloren', dir: 'campaigns/weg' })
    expect(registry.get('weg')).toBeUndefined()
    expect(existsSync(join(dataDir, 'campaigns', 'weg'))).toBe(false)
  })
})

describe('automatic backups', () => {
  const setup = () => {
    const dataDir = join(tempDir(), 'data')
    const { platform, registry } = platformIn(dataDir)
    platform.createAccount({ id: 'acc', name: 'Ada', passwordHash: 'x', isAdmin: true })
    const id = registry.create('acc', { name: 'Runde', description: '', preset: { kind: 'empty' } })
    registry.get(id)!.db.setConfig('probe', 'gesichert')
    let today = new Date(2026, 11, 16, 20, 0)
    const backups = new BackupService({
      dataDir,
      platform,
      campaignDb: (row) => campaignPaths(registry.dirOf(row)).dbPath,
      keep: 3,
      log: quiet,
      now: () => today,
    })
    return { dataDir, id, backups, nextDay: () => (today = new Date(today.getTime() + 86_400_000)) }
  }

  it('writes the platform database and every campaign once per day; the copies open and hold the data', () => {
    const { dataDir, id, backups } = setup()
    expect(backups.latest()).toBeNull()
    expect(backups.runIfDue()).toBe(true)
    expect(backups.runIfDue()).toBe(false)
    expect(backups.latest()?.day).toBe('2026-12-16')
    const folder = join(dataDir, 'backups', '2026-12-16')
    expect(readdirSync(folder).sort()).toEqual([`${id}.db`, 'platform.db'].sort())
    const copy = new Database(join(folder, `${id}.db`))
    expect(copy.config('probe')).toBe('gesichert')
    copy.close()
    const platformCopy = new PlatformDatabase(join(folder, 'platform.db'))
    expect(platformCopy.accountByName('ada')?.id).toBe('acc')
    platformCopy.close()
  })

  it('keeps only the newest days', () => {
    const { backups, nextDay } = setup()
    for (let i = 0; i < 5; i++) {
      backups.runIfDue()
      nextDay()
    }
    expect(backups.list()).toEqual(['2026-12-18', '2026-12-19', '2026-12-20'])
  })

  it('the admin sees when the last backup was written; others do not', async () => {
    const dataDir = join(tempDir(), 'data')
    const platform = new PlatformDatabase(join(dataDir, 'platform.db'))
    const { app } = await createServer({ platform, campaignsDir: join(dataDir, 'campaigns'), dataDir, setupCode: 'code' })
    apps.push(app)
    closing.push(platform)
    const admin = cookieFrom(await app.inject({ method: 'POST', url: '/api/setup', payload: { code: 'code', name: 'Ada', password: TEST_PASSWORD } }))
    const res = await app.inject({ url: '/api/admin/backups', headers: { cookie: admin } })
    expect(res.json()).toMatchObject({ enabled: true, keep: 7, last: { day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) } })
    expect(existsSync(join(dataDir, 'backups'))).toBe(true)
    expect((await app.inject({ url: '/api/admin/backups' })).statusCode).toBe(401)
  })
})

describe('one-time links under a race', () => {
  it('two requests with the same sign-up link create one account', async () => {
    const t = await createTestApp()
    apps.push(t.app)
    const token = secretValue()
    t.platform.createSignupLink(secretHash(token), 'gm-account', 14)
    const sign = (name: string) => t.app.inject({ method: 'POST', url: `/api/signup/${token}`, payload: { name, password: TEST_PASSWORD } })
    const results = await Promise.all([sign('Erste'), sign('Zweite')])
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 404])
    expect(
      t.platform
        .listAccounts()
        .map((a) => a.name)
        .sort(),
    ).toHaveLength(2) // the GM and one new account
    expect(t.platform.listAccounts().some((a) => a.name === GM_NAME)).toBe(true)
  })

  it('two requests with the same invitation give the seat to one account and create no second one', async () => {
    const t = await createTestApp()
    apps.push(t.app)
    const gm = await t.gmCookie()
    const { path } = (await t.app.inject({ method: 'POST', url: '/api/c/test/gm/players', payload: { name: 'Anna' }, headers: { cookie: gm } })).json() as {
      path: string
    }
    const join_ = (name: string) => t.app.inject({ method: 'POST', url: `/api${path}`, payload: { name, password: TEST_PASSWORD } })
    const results = await Promise.all([join_('Erste'), join_('Zweite')])
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 410])
    expect(t.platform.listAccounts()).toHaveLength(2)
    expect(t.platform.members('test').filter((m) => m.role === 'player')).toHaveLength(1)
  })
})
