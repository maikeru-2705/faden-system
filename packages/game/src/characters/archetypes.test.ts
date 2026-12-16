import { describe, expect, it } from 'vitest'
import { loadContent, coreData } from '@faden/content'
import { ARCHETYPES } from './archetypes.ts'
import { checkCreation, emptyCreation } from './rules.ts'

describe('archetypes', () => {
  const c = loadContent(coreData([]))
  const personal = [...c.abilities.values()].find((a) => a.source === 'personal')!.id
  it.each(ARCHETYPES.map((a) => [a.name, a] as const))('%s is a complete valid build once named', (_n, a) => {
    const e = { ...emptyCreation(c), ...a.build, name: 'Test', personal }
    expect(checkCreation(c, e)).toEqual([])
  })
  it('ids are unique', () => {
    expect(new Set(ARCHETYPES.map((a) => a.id)).size).toBe(ARCHETYPES.length)
  })
})
