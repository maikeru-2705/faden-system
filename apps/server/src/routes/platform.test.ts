import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { createServer } from '../app.ts'
import { CONFIG, Database } from '../db/index.ts'
import { PlatformDatabase } from '../db/platform.ts'
import { adoptLegacyCampaign, LEGACY_CAMPAIGN_ID } from '../services/legacyCampaign.ts'
import { passwordHash, secretHash, secretValue } from '../security.ts'
import { STARTER_DIR, loadContentFiles } from '@faden/content/contentFiles'
import { GM_NAME, TEST_PASSWORD, cookieFrom, createTestApp, writeFixtureContent } from '../test-utils.ts'

const SETUP_CODE = 'einrichtungscode'
const dirs: string[] = []
const apps: FastifyInstance[] = []
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'faden-platform-'))
  dirs.push(d)
  return d
}
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A platform without any account yet, as on the very first start. */
async function freshPlatform(platform = new PlatformDatabase(':memory:'), campaignsDir = tempDir()) {
  const { app, registry } = await createServer({ platform, campaignsDir, setupCode: SETUP_CODE })
  apps.push(app)
  return { app, registry, platform }
}
const post = (app: FastifyInstance, url: string, payload: unknown, cookie?: string) =>
  app.inject({ method: 'POST', url, payload: payload as Record<string, unknown>, headers: cookie ? { cookie } : {} })

describe('First setup', () => {
  it('needs the code from the server log, makes the first account admin, and happens only once', async () => {
    const { app } = await freshPlatform()
    expect((await app.inject({ url: '/api/status' })).json()).toEqual({ setupNeeded: true, starter: false })
    expect((await post(app, '/api/setup', { code: 'geraten', name: 'Ada', password: TEST_PASSWORD })).statusCode).toBe(403)
    expect((await post(app, '/api/setup', { code: SETUP_CODE, name: 'Ada', password: 'kurz' })).statusCode).toBe(400)
    const res = await post(app, '/api/setup', { code: SETUP_CODE, name: 'Ada', password: TEST_PASSWORD })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ account: { name: 'Ada', isAdmin: true }, campaigns: [] })
    expect(cookieFrom(res)).not.toBe('')
    expect((await app.inject({ url: '/api/status' })).json()).toEqual({ setupNeeded: false, starter: false })
    expect((await post(app, '/api/setup', { code: SETUP_CODE, name: 'Bob', password: TEST_PASSWORD })).statusCode).toBe(409)
  })
})

describe('An install from before the platform', () => {
  /** data/faden.db of an old install: content, one seat with an invitation link, the old GM password. */
  async function oldInstall() {
    const dir = tempDir()
    const db = new Database(join(dir, 'faden.db'))
    writeFixtureContent(db)
    db.setConfig(CONFIG.gmPassword, await passwordHash('altes-sl-passwort'))
    const token = secretValue()
    db.createPlayer('anna1', 'Anna', secretHash(token))
    db.createPlayer('weg1', 'Weg', secretHash(secretValue()))
    db.revokePlayer('weg1')
    db.close()
    mkdirSync(join(dir, 'images'))
    writeFileSync(join(dir, 'images', 'karte_x.png'), 'png')
    return { dir, token }
  }

  it('becomes the first campaign in place; the old GM password unlocks the setup; old links still lead to the seat', async () => {
    const { dir, token } = await oldInstall()
    const platform = new PlatformDatabase(':memory:')
    expect(adoptLegacyCampaign(platform, join(dir, 'faden.db'))).toEqual({ adopted: true })
    // a second start changes nothing
    expect(adoptLegacyCampaign(platform, join(dir, 'faden.db'))).toEqual({ adopted: false })
    expect(platform.campaign(LEGACY_CAMPAIGN_ID)).toMatchObject({ dir })
    // nothing was moved or copied
    expect(readdirSync(dir).sort()).toEqual(['faden.db', 'images'])

    const { app } = await freshPlatform(platform)
    const setup = await post(app, '/api/setup', { code: 'altes-sl-passwort', name: 'Ada', password: TEST_PASSWORD })
    expect(setup.statusCode).toBe(200)
    expect(setup.json()).toMatchObject({ campaigns: [{ id: LEGACY_CAMPAIGN_ID, role: 'gm' }] })
    const gm = cookieFrom(setup)
    expect((await app.inject({ url: `/api/c/${LEGACY_CAMPAIGN_ID}/images/karte_x`, headers: { cookie: gm } })).statusCode).not.toBe(403)

    // the old link (sent as /invite/<token> or /einladung/<token>) leads to the same seat
    expect((await app.inject({ url: `/api/join/${token}` })).json()).toMatchObject({ campaign: 'Erste Kampagne', seat: 'Anna', used: false })
    const joined = await post(app, `/api/join/${token}`, { name: 'Anna', password: TEST_PASSWORD })
    expect(joined.statusCode).toBe(200)
    expect(platform.membership(LEGACY_CAMPAIGN_ID, (joined.json() as { account: { id: string } }).account.id)).toMatchObject({
      role: 'player',
      player_id: 'anna1',
    })
  })

  it('an empty database is not adopted', () => {
    const dir = tempDir()
    new Database(join(dir, 'faden.db')).close()
    expect(adoptLegacyCampaign(new PlatformDatabase(':memory:'), join(dir, 'faden.db'))).toEqual({ adopted: false })
  })
})

describe('Sign-up links', () => {
  it('only the admin makes them; each one creates one account', async () => {
    const t = await createTestApp({ campaignsDir: tempDir() })
    apps.push(t.app)
    const gm = await t.gmCookie()
    const link = (await post(t.app, '/api/admin/signup-links', {}, gm)).json() as { path: string }
    expect(link.path).toMatch(/^\/signup\/[A-Za-z0-9_-]{40,}$/)
    const url = `/api/signup/${link.path.split('/').pop()}`
    expect((await t.app.inject({ url })).statusCode).toBe(200)
    const res = await post(t.app, url, { name: 'Ben', password: TEST_PASSWORD })
    expect(res.json()).toMatchObject({ account: { name: 'Ben', isAdmin: false }, campaigns: [] })
    expect((await post(t.app, url, { name: 'Cara', password: TEST_PASSWORD })).statusCode).toBe(404)
    // Ben is no admin
    expect((await post(t.app, '/api/admin/signup-links', {}, cookieFrom(res))).statusCode).toBe(403)
  })

  it('the admin sets a new password; the old sessions of that account end', async () => {
    const t = await createTestApp({ campaignsDir: tempDir() })
    apps.push(t.app)
    const gm = await t.gmCookie()
    const anna = await t.invitePlayer(gm, 'Anna')
    const accounts = (await t.app.inject({ url: '/api/admin/accounts', headers: { cookie: gm } })).json() as Array<{ id: string; name: string }>
    const id = accounts.find((a) => a.name === 'Anna')!.id
    expect((await post(t.app, `/api/admin/accounts/${id}/password`, { password: 'neues-passwort-123' }, gm)).statusCode).toBe(200)
    expect((await t.app.inject({ url: '/api/me', headers: { cookie: anna.cookie } })).statusCode).toBe(401)
    expect((await post(t.app, '/api/login', { name: 'Anna', password: 'neues-passwort-123' })).statusCode).toBe(200)
  })
})

describe('Own password', () => {
  it('needs the current one; other devices are logged out, this one stays', async () => {
    const t = await createTestApp({ campaignsDir: tempDir() })
    apps.push(t.app)
    const here = await t.gmCookie()
    const elsewhere = await t.gmCookie()
    expect((await post(t.app, '/api/account/password', { current: 'falsch', next: 'neues-passwort-123' }, here)).statusCode).toBe(403)
    expect((await post(t.app, '/api/account/password', { current: TEST_PASSWORD, next: 'neues-passwort-123' }, here)).statusCode).toBe(200)
    expect((await t.app.inject({ url: '/api/me', headers: { cookie: here } })).statusCode).toBe(200)
    expect((await t.app.inject({ url: '/api/me', headers: { cookie: elsewhere } })).statusCode).toBe(401)
    expect((await post(t.app, '/api/login', { name: GM_NAME, password: 'neues-passwort-123' })).statusCode).toBe(200)
  })
})

describe('Creating campaigns', () => {
  it('empty: the creator leads it; only its GM may rename it', async () => {
    const t = await createTestApp({ campaignsDir: tempDir() })
    apps.push(t.app)
    const gm = await t.gmCookie()
    const anna = await t.invitePlayer(gm, 'Anna')
    const created = await post(t.app, '/api/campaigns', { name: 'Annas Runde', description: 'Kurz', preset: 'empty' }, anna.cookie)
    expect(created.statusCode).toBe(200)
    const { id } = created.json() as { id: string }
    const me = (await t.app.inject({ url: '/api/me', headers: { cookie: anna.cookie } })).json() as { campaigns: Array<{ id: string; role: string }> }
    expect(me.campaigns).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'test', role: 'player' }), expect.objectContaining({ id, role: 'gm' })]))
    // Anna is GM there; the content is empty
    expect((await t.app.inject({ url: `/api/c/${id}/gm/players`, headers: { cookie: anna.cookie } })).json()).toEqual([])
    expect(t.registry.get(id)!.db.contentCount()).toBe(0)
    // the platform GM does not belong to Anna's campaign
    expect((await t.app.inject({ url: `/api/c/${id}/sounds`, headers: { cookie: gm } })).statusCode).toBe(403)
    const patch = (cookie: string, body: Record<string, unknown>) =>
      t.app.inject({ method: 'PATCH', url: `/api/campaigns/${id}`, payload: body, headers: { cookie } })
    expect((await patch(gm, { name: 'Gekapert' })).statusCode).toBe(403)
    expect((await patch(anna.cookie, { name: 'Annas große Runde', archived: true })).statusCode).toBe(200)
    expect(t.platform.campaign(id)).toMatchObject({ name: 'Annas große Runde', archived: 1 })
    expect((await post(t.app, '/api/campaigns', { name: 'x', preset: 'empty' }, anna.cookie)).statusCode).toBe(400)
    expect((await post(t.app, '/api/campaigns', { name: 'Gut', preset: 'irgendwas' }, anna.cookie)).statusCode).toBe(400)
  })

  it('copy: takes content and images of a campaign one leads, leaves the source alone; not from others', async () => {
    const campaignsDir = tempDir()
    const platform = new PlatformDatabase(':memory:')
    const { app, registry } = await freshPlatform(platform, campaignsDir)
    const ada = cookieFrom(await post(app, '/api/setup', { code: SETUP_CODE, name: 'Ada', password: TEST_PASSWORD }))
    const { id: source } = (await post(app, '/api/campaigns', { name: 'Quelle', preset: 'empty' }, ada)).json() as { id: string }
    const sourceRt = registry.get(source)!
    writeFixtureContent(sourceRt.db)
    const sourceImages = join(campaignsDir, source, 'images')
    mkdirSync(sourceImages, { recursive: true })
    writeFileSync(join(sourceImages, 'karte_x.png'), 'png')
    const before = sourceRt.db.contentCount()

    const copied = await post(app, '/api/campaigns', { name: 'Kopie', preset: 'copy', from: source }, ada)
    expect(copied.statusCode).toBe(200)
    const { id } = copied.json() as { id: string }
    expect(registry.get(id)!.db.contentCount()).toBe(before)
    expect(existsSync(join(campaignsDir, id, 'images', 'karte_x.png'))).toBe(true)
    expect(sourceRt.db.contentCount()).toBe(before)

    // someone who does not lead the source cannot copy it
    const link = (await post(app, '/api/admin/signup-links', {}, ada)).json() as { path: string }
    const ben = cookieFrom(await post(app, `/api/signup/${link.path.split('/').pop()}`, { name: 'Ben', password: TEST_PASSWORD }))
    expect((await post(app, '/api/campaigns', { name: 'Klau', preset: 'copy', from: source }, ben)).statusCode).toBe(403)
  })

  it('the wizard sets rule packs and names; only names that differ from the packs are stored', async () => {
    const t = await createTestApp({ campaignsDir: tempDir() })
    apps.push(t.app)
    const gm = await t.gmCookie()
    const res = await post(
      t.app,
      '/api/campaigns',
      {
        name: 'Helden',
        preset: 'empty',
        packs: ['faden', 'gibt_es_nicht'],
        terms: { heir: { one: 'Held', many: 'Helden' }, weaponTypes: { white_magic: 'Wunschmagie' } },
      },
      gm,
    )
    const { id } = res.json() as { id: string }
    const c = t.registry.get(id)!.store.content
    expect(c.packs).toEqual(['faden'])
    expect(c.terms.heir).toEqual({ one: 'Held', many: 'Helden' })
    expect(c.terms.weaponTypes.white_magic).toBe('Wunschmagie')
    expect(c.ownTerms).toEqual({ heir: { one: 'Held', many: 'Helden' } })
  })

  it('the starter is offered only when the server has it', async () => {
    const t = await createTestApp({ campaignsDir: tempDir() })
    apps.push(t.app)
    expect((await post(t.app, '/api/campaigns', { name: 'Start', preset: 'starter' }, await t.gmCookie())).statusCode).toBe(503)
  })

  it('starter: the new campaign has the starter content and can start its encounter', async () => {
    const t = await createTestApp({ campaignsDir: tempDir(), starter: loadContentFiles(STARTER_DIR) })
    apps.push(t.app)
    const gm = await t.gmCookie()
    expect((await t.app.inject({ url: '/api/status' })).json()).toMatchObject({ starter: true })
    const { id } = (await post(t.app, '/api/campaigns', { name: 'Start', preset: 'starter' }, gm)).json() as { id: string }
    const rt = t.registry.get(id)!
    expect([...rt.store.content.encounters.keys()]).toEqual(['ueberfall_lichtung'])
    const started = rt.session.run(
      rt.store.content,
      { role: 'gm', name: 'SL' },
      { type: 'start_encounter', encounter: 'ueberfall_lichtung', participants: ['kael', 'mira'] },
      'SL',
    )
    expect(started).toMatchObject({ ok: true })
    expect(rt.session.state.encounter).toBe('ueberfall_lichtung')
  })
})
