import { describe, expect, it } from 'vitest'
import { checklist, nextStep, type ChecklistInput } from './checklist.ts'

const empty: ChecklistInput = { maps: 0, enemies: 0, encounters: 0, invited: 0, state: { characters: {}, encounter: null } }

describe('checklist', () => {
  it('starts with a map and ticks off what exists', () => {
    expect(nextStep(checklist(empty))?.id).toBe('maps')
    const s = checklist({ ...empty, maps: 2, enemies: 1 })
    expect(s.filter((x) => x.done).map((x) => x.id)).toEqual(['maps', 'enemies'])
    expect(nextStep(s)?.id).toBe('encounters')
  })
  it('counts a character only once released', () => {
    const f = (status: string) => ({ x: { status } }) as never
    expect(checklist({ ...empty, state: { characters: f('submitted'), encounter: null } }).find((x) => x.id === 'characters')!.done).toBe(false)
    expect(checklist({ ...empty, state: { characters: f('released'), encounter: null } }).find((x) => x.id === 'characters')!.done).toBe(true)
  })
  it('is finished when a fight has been started', () => {
    const all = checklist({ maps: 1, enemies: 1, encounters: 1, invited: 1, state: { characters: { a: { status: 'released' } } as never, encounter: 'e1' } })
    expect(nextStep(all)).toBeNull()
  })
})
