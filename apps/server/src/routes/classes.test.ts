import { describe, expect, it } from 'vitest'
import { Database } from '../db/index.ts'
import { C, createTestApp, writeFixtureContent } from '../test-utils.ts'
import { withDependencies } from '../services/exchange.ts'
import { checkContentChanges } from '../services/contentStore.ts'
import { projectContentFor } from '../projection.ts'
import type { GameState } from '@faden/game'

const withFaden = () => {
  const db = new Database(':memory:')
  writeFixtureContent(db)
  return db
}

describe('Classes in the workshop', () => {
  it('a built-in class is changed under its ID and reset; a new one needs the prefix; it travels with the export', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const save = (changes: unknown[]) => t.app.inject({ method: 'POST', url: C + '/gm/content', headers: { cookie }, payload: { changes } })
    const original = t.campaign.store.content.classes.get('rekrut')!

    // Change a built-in class: two class abilities
    const changed = { ...original, abilities: [...original.abilities, 'lied'], name: 'Knappe' }
    expect((await save([{ kind: 'classes', id: 'rekrut', data: changed }])).statusCode).toBe(200)
    let c = t.campaign.store.content
    expect(c.classes.get('rekrut')).toMatchObject({ name: 'Knappe', abilities: expect.arrayContaining(['lied']) })
    expect(c.ownClasses.has('rekrut')).toBe(true)
    // Browsers get the changed class with the content (GM and players alike)
    for (const role of ['gm', 'player'] as const)
      expect(projectContentFor({ role, id: 'x', name: 'X' }, t.campaign.session.state, c).classes).toEqual([
        expect.objectContaining({ id: 'rekrut', name: 'Knappe' }),
      ])
    expect(c.classes.size).toBe(t.campaign.store.content.classes.size)

    // New classes: prefix required, then fine
    const fresh = { ...original, name: 'Wanderer', from: [] }
    expect((await save([{ kind: 'classes', id: 'wanderer', data: { ...fresh, id: 'wanderer' } }])).statusCode).toBe(400)
    expect((await save([{ kind: 'classes', id: 'eigen_wanderer', data: { ...fresh, id: 'eigen_wanderer' } }])).statusCode).toBe(200)
    c = t.campaign.store.content
    expect(c.classes.get('eigen_wanderer')?.name).toBe('Wanderer')
    expect(withDependencies(c, [{ kind: 'classes', id: 'eigen_wanderer' }])).toEqual([{ kind: 'classes', id: 'eigen_wanderer' }])
    // Unchanged built-in classes stay out of the export
    expect(withDependencies(c, [{ kind: 'classes', id: 'novize' }])).toEqual([])

    // A broken class is refused with the problem list
    const broken = await save([{ kind: 'classes', id: 'eigen_kaputt', data: { ...fresh, id: 'eigen_kaputt', abilities: ['gibt_es_nicht'] } }])
    expect(broken.statusCode).toBe(400)

    // Reset: the built-in class is back
    expect((await save([{ kind: 'classes', id: 'rekrut', data: null }])).statusCode).toBe(200)
    c = t.campaign.store.content
    expect(c.classes.get('rekrut')).toEqual(original)
    expect(c.ownClasses.has('rekrut')).toBe(false)
  })

  it('an own class someone is in cannot be deleted', async () => {
    const t = await createTestApp({ db: withFaden() })
    const cookie = await t.gmCookie()
    const base = t.campaign.store.content.classes.get('rekrut')!
    await t.app.inject({
      method: 'POST',
      url: C + '/gm/content',
      headers: { cookie },
      payload: { changes: [{ kind: 'classes', id: 'eigen_wanderer', data: { ...base, id: 'eigen_wanderer', name: 'Wanderer' } }] },
    })
    const state = { ...t.campaign.session.state, characters: { mira: { classId: 'eigen_wanderer', creation: { name: 'Mira' } } } } as unknown as GameState
    const r = checkContentChanges(t.campaign.store.content, state, [{ kind: 'classes', id: 'eigen_wanderer', data: null }])
    expect(r).toMatchObject({ ok: false, code: 409, error: expect.stringContaining('Mira') })
  })
})
