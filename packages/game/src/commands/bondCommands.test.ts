import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent, type Scene } from '@faden/content'
import { apply, executeCommand, emptyState, readyTalks, bondPoints } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'

const GM: Actor = { role: 'gm', name: 'Spielleitung' }
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
const [a, b] = [...loadContent(withOwnContent(coreData(['faden']), loadContentFiles())).characters.keys()] as [string, string]
const talk: Scene = { id: 'rast', title: 'Rast', text: '', support: { a, b, rank: 'C' }, script: [{ id: 'x', type: 'line', who: a, text: 'Danke.' }] }
const c = loadContent(withOwnContent(coreData(['faden']), { ...loadContentFiles(), scenes: [talk] }))

const table = () => {
  let state = emptyState()
  const run = (who: Actor, cmd: Command) => {
    const r = executeCommand(c, state, who, cmd, seededRng(1))
    if (r.ok) for (const e of r.events) state = apply(state, e)
    return r
  }
  return {
    run,
    get state() {
      return state
    },
  }
}

describe('bond commands', () => {
  it('only the GM awards points, between two different known characters; the total stays within 0 and 99', () => {
    const t = table()
    expect(t.run(PIA, { type: 'award_bond', pair: [a, b], points: 3 })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'award_bond', pair: [a, a], points: 3 })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'award_bond', pair: [a, 'niemand'], points: 3 })).toMatchObject({ ok: false })
    t.run(GM, { type: 'award_bond', pair: [a, b], points: 5 })
    t.run(GM, { type: 'award_bond', pair: [b, a], points: -50 })
    expect(bondPoints(t.state, a, b)).toBe(0)
  })

  it('a support talk becomes ready at its rank and is used up once its conversation has begun', () => {
    const t = table()
    t.run(GM, { type: 'award_bond', pair: [a, b], points: 9 })
    expect(readyTalks(c, t.state)).toEqual([])
    t.run(GM, { type: 'award_bond', pair: [a, b], points: 1 })
    expect(readyTalks(c, t.state)).toEqual([{ scene: 'rast', pair: [a, b], rank: 'C' }])
    t.run(GM, { type: 'open_conversation', title: 'Rast', backdrop: 'rast', participants: [a, b], script: true })
    expect(readyTalks(c, t.state)).toEqual([])
  })
})
