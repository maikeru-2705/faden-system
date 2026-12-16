import { describe, expect, it } from 'vitest'
import { Database } from '../db/index.ts'
import { C, createTestApp, writeFixtureContent } from '../test-utils.ts'

const create = async () => {
  const db = new Database(':memory:')
  writeFixtureContent(db)
  const t = await createTestApp({ db })
  const cookie = await t.gmCookie()
  const save = (changes: unknown[]) => t.app.inject({ method: 'POST', url: C + '/gm/content', headers: { cookie }, payload: { changes } })
  return { t, save }
}

describe('Own weapons and items in the workshop', () => {
  it('saves an own item and an own weapon, which then exist in the content, and deletes them again', async () => {
    const { t, save } = await create()
    const item = { name: 'Zaubertrank', kind: 'consumable', charges: 2, effect: { heal: 10 }, description: 'Heilt 10 LP.' }
    const base = t.campaign.store.content.weapons.get('bronzeschwert')!
    const weapon = { ...base, name: 'Wanderschwert' }
    expect(
      (
        await save([
          { kind: 'items', id: 'eigen_trank', data: item },
          { kind: 'weapons', id: 'eigen_schwert', data: weapon },
        ])
      ).statusCode,
    ).toBe(200)
    const c = t.campaign.store.content
    expect(c.items.get('eigen_trank')).toMatchObject({ name: 'Zaubertrank', charges: 2 })
    expect(c.weapons.get('eigen_schwert')).toMatchObject({ name: 'Wanderschwert', kind: base.kind })
    expect(
      (
        await save([
          { kind: 'items', id: 'eigen_trank', data: null },
          { kind: 'weapons', id: 'eigen_schwert', data: null },
        ])
      ).statusCode,
    ).toBe(200)
    expect(t.campaign.store.content.items.has('eigen_trank')).toBe(false)
  })

  it('built-in weapons and items cannot be changed, and invalid data is explained', async () => {
    const { t, save } = await create()
    const base = t.campaign.store.content.weapons.get('bronzeschwert')!
    const r = await save([{ kind: 'weapons', id: 'bronzeschwert', data: base }])
    expect(r.statusCode).toBe(400)
    expect(r.json().error).toContain('eigen_')
    const bad = await save([{ kind: 'items', id: 'eigen_kaputt', data: { name: 'x', kind: 'nonsense', charges: 0, description: '' } }])
    expect(bad.statusCode).toBe(400)
    expect(bad.json().problems?.length).toBeGreaterThan(0)
  })
})
