import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { apply, executeCommand, emptyCreation, emptyState, OPEN_DRAFTS } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'

const c = loadContent(withOwnContent(coreData(['faden']), loadContentFiles()))
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
const GM_ROLE: Actor = { role: 'gm', name: 'Spielleitung' }
const draft = (name: string): Command => ({
  type: 'submit_character',
  creation: {
    ...emptyCreation(c),
    name,
    points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
    personal: 'ruhige_hand',
    talents: ['sword', 'bow'],
  },
})

describe('character submissions', () => {
  it(`a player can have at most ${OPEN_DRAFTS} characters waiting for the GM; resubmitting one still works`, () => {
    let gameState = emptyState()
    const run = (a: Actor, b: Command) => {
      const r = executeCommand(c, gameState, a, b, seededRng(1))
      if (r.ok) for (const e of r.events) gameState = apply(gameState, e)
      return r
    }
    const names = ['Ada', 'Bea', 'Cid', 'Dag', 'Eli']
    for (const n of names) expect(run(PIA, draft(n)).ok).toBe(true)
    expect(run(PIA, draft('Fay'))).toMatchObject({ ok: false })
    // Revising an existing draft is not a new one
    const first = Object.keys(gameState.characters)[0]!
    expect(run(PIA, { ...(draft('Ada') as object), character: first } as Command).ok).toBe(true)
    // Once the GM releases one, there is room again; the GM has no limit
    expect(run(GM_ROLE, { type: 'release_character', character: first }).ok).toBe(true)
    expect(run(PIA, draft('Fay')).ok).toBe(true)
    expect(run(GM_ROLE, draft('Gil')).ok).toBe(true)
  })
})
