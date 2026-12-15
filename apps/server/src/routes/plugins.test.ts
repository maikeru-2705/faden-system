import { describe, expect, it } from 'vitest'
import { Database, CONFIG } from '../db/index.ts'
import { C, createTestApp, writeFixtureContent } from '../test-utils.ts'
import { projectContentFor } from '../projection.ts'

const withFaden = () => {
  const db = new Database(':memory:')
  writeFixtureContent(db)
  return db
}

/** An own plugin: a counter "Moral" and an ability that raises it, plus a little rule script. */
const MORALE = {
  name: 'Moral',
  version: '1.0',
  description: 'Moral sinkt, wer bricht, flieht.',
  content: {
    counters: [{ id: 'morale', name: 'Moral', max: 3, rouse: 1, levels: [{ at: 3, out: true, short: 'flieht' }] }],
    abilities: [
      {
        id: 'eigen_drohen',
        name: 'Drohen',
        source: 'enemy',
        description: '-',
        effects: [{ type: 'action', action: 'inflict', range: [1, 2], status: { status: 'morale', base: 50 } }],
      },
    ],
  },
  rules: 'faden.on("phaseStart", () => {})',
}

describe('Own plugins of a campaign', () => {
  it('the GM stores a plugin, switches it on, everyone gets it; players without the rule script', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const put = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie }, payload: MORALE })
    expect(put.statusCode).toBe(200)
    expect(t.campaign.store.content.ownPlugins.map((p) => p.id)).toEqual(['eigen_moral'])
    expect(t.campaign.store.content.counters.has('morale')).toBe(false) // stored, not yet switched on

    const on = await t.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie }, payload: { packs: ['faden', 'eigen_moral'] } })
    expect(on.statusCode).toBe(200)
    const c = t.campaign.store.content
    expect(c.counters.get('morale')?.name).toBe('Moral')
    expect(c.abilities.has('eigen_drohen')).toBe(true)
    expect(JSON.parse(t.db.config(CONFIG.plugins)!)).toEqual(['faden', 'eigen_moral'])

    const state = t.campaign.session.state
    expect(projectContentFor({ role: 'gm', id: 'x', name: 'X' }, state, c).plugins[0]!.rules).toBe(MORALE.rules)
    expect(projectContentFor({ role: 'player', id: 'x', name: 'X' }, state, c).plugins[0]!.rules).toBeUndefined()
  })

  it('a broken plugin is refused with its problems; deleting switches it off', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const bad = { ...MORALE, content: { abilities: MORALE.content.abilities } } // names a counter it does not bring
    const refused = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie }, payload: bad })
    expect(refused.statusCode).toBe(400)
    expect((refused.json() as { problems: string[] }).problems.join()).toContain('morale')
    const badId = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/faden`, headers: { cookie }, payload: MORALE })
    expect(badId.statusCode).toBe(400)

    await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie }, payload: MORALE })
    await t.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie }, payload: { packs: ['faden', 'eigen_moral'] } })
    const del = await t.app.inject({ method: 'DELETE', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie } })
    expect(del.statusCode).toBe(200)
    expect(t.campaign.store.content.packs).toEqual(['faden'])
    expect(t.campaign.store.content.counters.has('morale')).toBe(false)
    expect(t.db.pluginRows()).toEqual([])

    const player = await t.invitePlayer(cookie, 'Anna')
    const forbidden = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie: player.cookie }, payload: MORALE })
    expect(forbidden.statusCode).toBe(403)
  })

  it('an export carries the own plugins its content needs; the import installs and switches them on', async () => {
    const a = await createTestApp({ db: withFaden() })
    const gm = await a.gmCookie()
    await a.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie: gm }, payload: MORALE })
    await a.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie: gm }, payload: { packs: ['faden', 'eigen_moral'] } })
    const fear = { id: 'eigen_angst', name: 'Angst', source: 'enemy', description: '-', effects: [{ type: 'on_hit', status: 'morale', base: 30 }] }
    const saved = await a.app.inject({
      method: 'POST',
      url: `${C}/gm/content`,
      headers: { cookie: gm },
      payload: { changes: [{ kind: 'abilities', id: fear.id, data: fear }] },
    })
    expect(saved.statusCode).toBe(200)
    const exported = await a.app.inject({
      method: 'POST',
      url: `${C}/gm/content/export`,
      headers: { cookie: gm },
      payload: { selection: [{ kind: 'abilities', id: 'eigen_angst' }] },
    })
    const file = exported.json() as { content: { abilities: Array<{ id: string }> }; plugins: Array<{ id: string }> }
    expect(file.plugins.map((p) => p.id)).toEqual(['eigen_moral'])
    expect(file.content.abilities.map((x) => x.id)).toEqual(['eigen_angst']) // not the plugin's own "eigen_drohen"

    const b = await createTestApp({ db: withFaden() })
    const gmB = await b.gmCookie()
    const preview = await b.app.inject({ method: 'POST', url: `${C}/gm/content/import`, headers: { cookie: gmB }, payload: { file } })
    expect(preview.json()).toMatchObject({ addPacks: ['eigen_moral'], pluginNames: { eigen_moral: 'Moral' }, check: { ok: true } })
    const taken = await b.app.inject({ method: 'POST', url: `${C}/gm/content/import`, headers: { cookie: gmB }, payload: { file, take: true } })
    expect(taken.statusCode).toBe(200)
    const c = b.campaign.store.content
    expect(c.packs).toContain('eigen_moral')
    expect(c.counters.has('morale')).toBe(true)
    expect(c.abilities.has('eigen_angst')).toBe(true)
    expect(b.db.pluginRows()).toEqual([expect.objectContaining({ id: 'eigen_moral', rules: MORALE.rules })])
  })

  it('"Prüfen" stores nothing; a script that does not load is reported but does not stop saving', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const broken = { ...MORALE, rules: 'faden.on("phaseStart", () => [])\nnope(' }
    const check = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral?check=1`, headers: { cookie }, payload: broken })
    expect(check.json()).toMatchObject({ ok: true, scriptError: expect.stringContaining('Zeile 2') })
    expect(t.db.pluginRows()).toEqual([])
    const saved = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie }, payload: MORALE })
    expect(saved.json()).toEqual({ ok: true, actions: [] })
    expect(t.db.pluginRows()).toHaveLength(1)
  })
})

describe('the example in docs/plugins.md', () => {
  it('loads, fits the Faden content and its action works', async () => {
    const { readFileSync } = await import('node:fs')
    const doc = readFileSync(new URL('../../../../docs/plugins.md', import.meta.url), 'utf8')
    const json = /## Beispiel: Moral[\s\S]*?```json\n([\s\S]*?)\n```/.exec(doc)![1]!
    const example = JSON.parse(json) as Record<string, unknown>
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const put = await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie }, payload: example })
    expect(put.json()).toMatchObject({ ok: true, actions: [expect.objectContaining({ id: 'rally' })] })
    expect(put.json()).not.toHaveProperty('scriptError')
    const on = await t.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie }, payload: { packs: ['faden', 'eigen_moral'] } })
    expect(on.statusCode).toBe(200)
    expect(t.campaign.store.content.counters.get('morale')?.levels).toHaveLength(3)
  })
})
