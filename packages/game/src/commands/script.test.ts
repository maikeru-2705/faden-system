import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent, type Scene } from '@faden/content'
import { apply, executeCommand, emptyState } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'

const GM: Actor = { role: 'gm', name: 'Spielleitung' }
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
const OTTO: Actor = { role: 'player', id: 'p2', name: 'Otto' }
const ids = [...loadContent(withOwnContent(coreData(['faden']), loadContentFiles())).characters.keys()]
const [mine, other, npc] = ids as [string, string, string]

const scene: Scene = {
  id: 'tor',
  title: 'Am Tor',
  text: '',
  script: [
    { id: 'a', type: 'line', who: npc, text: 'Halt! Wer seid ihr?' },
    {
      id: 'b',
      type: 'choice',
      who: mine,
      options: [
        { text: 'Freunde.', next: 'c' },
        { text: 'Das geht dich nichts an.', next: 'e' },
      ],
    },
    { id: 'c', type: 'check', who: mine, value: 'wisdom', difficulty: 'normal', onSuccess: 'd', onFailure: 'e' },
    { id: 'd', type: 'line', who: npc, text: 'Dann tretet ein.', next: 'end' },
    { id: 'e', type: 'line', who: npc, text: 'Dann bleibt draußen.' },
  ],
}
const c = loadContent(withOwnContent(coreData(['faden']), { ...loadContentFiles(), scenes: [scene] }))

const table = (rolls: number[] = []) => {
  let state = emptyState()
  const rng = scriptedRng(rolls)
  const run = (a: Actor, b: Command) => {
    const r = executeCommand(c, state, a, b, rng)
    if (r.ok) for (const e of r.events) state = apply(state, e)
    return r
  }
  run(GM, { type: 'assign', character: mine, player: 'p1', playerName: 'Pia' })
  run(GM, { type: 'assign', character: other, player: 'p2', playerName: 'Otto' })
  return {
    run,
    get state() {
      return state
    },
  }
}
const open = (t: ReturnType<typeof table>, participants = [mine, npc]) =>
  t.run(GM, { type: 'open_conversation', title: 'Am Tor', backdrop: 'tor', participants, script: true })
const texts = (t: ReturnType<typeof table>) => t.state.conversation!.lines.map((l) => l.text)

describe('scripted conversation', () => {
  it('needs everyone from the script on stage and a scene that has a script', () => {
    const t = table()
    expect(open(t, [npc])).toMatchObject({ ok: false, error: expect.stringContaining('nicht im Gespräch') })
    expect(t.run(GM, { type: 'open_conversation', title: 'x', backdrop: 'gibt_es_nicht', participants: [mine], script: true })).toMatchObject({ ok: false })
    expect(open(t).ok).toBe(true)
    expect(t.state.conversation!.script).toMatchObject({ scene: 'tor', cursor: 'a', pending: null })
  })

  it('the GM moves on line by line; a choice waits for the addressed player; a roll decides the branch', () => {
    const t = table([5])
    open(t)
    expect(t.run(PIA, { type: 'script_next' })).toMatchObject({ ok: false })
    t.run(GM, { type: 'script_next' })
    expect(texts(t)).toEqual(['Halt! Wer seid ihr?'])
    t.run(GM, { type: 'script_next' })
    expect(t.state.conversation!.script!.pending).toEqual({ type: 'choice', step: 'b', who: mine, options: ['Freunde.', 'Das geht dich nichts an.'] })
    expect(t.run(GM, { type: 'script_next' })).toMatchObject({ ok: false })
    expect(t.run(OTTO, { type: 'script_choose', option: 0 })).toMatchObject({ ok: false })
    expect(t.run(PIA, { type: 'script_choose', option: 0 }).ok).toBe(true)
    expect(texts(t).at(-1)).toBe('Freunde.')
    expect(t.state.conversation!.lines.at(-1)!.who).toBe(mine)
    t.run(GM, { type: 'script_next' })
    const request = t.state.checkRequests![0]!
    expect(request).toMatchObject({ character: mine, player: 'p1', value: 'wisdom' })
    expect(t.state.conversation!.script!.pending).toEqual({ type: 'check', request: request.id })
    t.run(PIA, { type: 'check', request: request.id, who: '', value: '', number: 0, difficulty: 'normal' })
    expect(t.state.conversation!.script).toMatchObject({ cursor: 'd', pending: null })
    t.run(GM, { type: 'script_next' })
    expect(texts(t).at(-1)).toBe('Dann tretet ein.')
    expect(t.state.conversation!.script!.cursor).toBeNull()
    expect(t.run(GM, { type: 'script_next' })).toMatchObject({ ok: false })
  })

  it('a failed roll takes the other branch; a withdrawn request goes on below', () => {
    const t = table([99])
    open(t)
    t.run(GM, { type: 'script_next' })
    t.run(GM, { type: 'script_next' })
    t.run(GM, { type: 'script_choose', option: 0 })
    t.run(GM, { type: 'script_next' })
    const id = t.state.checkRequests![0]!.id
    t.run(PIA, { type: 'check', request: id, who: '', value: '', number: 0, difficulty: 'normal' })
    expect(t.state.conversation!.script!.cursor).toBe('e')

    const u = table()
    open(u)
    u.run(GM, { type: 'script_next' })
    u.run(GM, { type: 'script_next' })
    u.run(GM, { type: 'script_choose', option: 0 })
    u.run(GM, { type: 'script_next' })
    u.run(GM, { type: 'cancel_check', id: u.state.checkRequests![0]!.id })
    expect(u.state.conversation!.script).toMatchObject({ cursor: 'd', pending: null })
  })

  it('the GM can leave the script and go on talking freely', () => {
    const t = table()
    open(t)
    expect(t.run(GM, { type: 'script_leave' }).ok).toBe(true)
    expect(t.state.conversation!.script).toBeNull()
    expect(t.run(GM, { type: 'script_next' })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'say', character: npc, text: 'Na gut.' }).ok).toBe(true)
  })
})
