import { describe, expect, it } from 'vitest'
import { Database, CONFIG } from '../db/index.ts'
import { C, createTestApp, writeFixtureContent } from '../test-utils.ts'

const withFaden = () => {
  const db = new Database(':memory:')
  writeFixtureContent(db)
  return db
}

describe('Rule packs and names of a campaign', () => {
  it('the GM renames things; only what differs from the packs is stored, and the content shows the names', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    expect(t.campaign.store.content.terms.heir).toEqual({ one: 'Erbe', many: 'Erben' })
    const res = await t.app.inject({
      method: 'PUT',
      url: `${C}/gm/rules`,
      headers: { cookie },
      payload: {
        packs: ['faden'],
        terms: { heir: { one: 'Held', many: 'Helden' }, weaponTypes: { white_magic: 'Wunschmagie' }, classes: { rekrut: 'Knappe' } },
      },
    })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(t.db.config(CONFIG.terms)!)).toEqual({ heir: { one: 'Held', many: 'Helden' }, classes: { rekrut: 'Knappe' } })
    const c = t.campaign.store.content
    expect(c.terms.heir.one).toBe('Held')
    expect(c.terms.weaponTypes.black_magic).toBe('Willensmagie')
    expect(c.classes.get('rekrut')?.name).toBe('Knappe')
  })

  it('a pack the content needs cannot be switched off; players may not change the rules', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const off = await t.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie }, payload: { packs: [] } })
    expect(off.statusCode).toBe(400)
    expect((off.json() as { problems: string[] }).problems.length).toBeGreaterThan(0)
    expect(t.campaign.store.content.packs).toEqual(['faden'])
    const player = await t.invitePlayer(cookie, 'Anna')
    const forbidden = await t.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie: player.cookie }, payload: { packs: ['faden'] } })
    expect(forbidden.statusCode).toBe(403)
  })
})
