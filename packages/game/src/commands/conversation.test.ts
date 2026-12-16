import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { apply, executeCommand, emptyState } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'

const c = loadContent(withOwnContent(coreData(['faden']), loadContentFiles()))
const GM: Actor = { role: 'gm', name: 'Spielleitung' }
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
const [mine, other, npc] = [...c.characters.keys()]

const table = () => {
  let state = emptyState()
  const run = (a: Actor, b: Command) => {
    const r = executeCommand(c, state, a, b, seededRng(1))
    if (r.ok) for (const e of r.events) state = apply(state, e)
    return r
  }
  run(GM, { type: 'assign', character: mine!, player: 'p1', playerName: 'Pia' })
  return {
    run,
    get state() {
      return state
    },
  }
}
const open = (t: ReturnType<typeof table>) => t.run(GM, { type: 'open_conversation', title: 'Am Tor', participants: [mine!, npc!] })

describe('conversation on stage', () => {
  it('the GM opens it with known characters; it shows in the state and only one runs at a time', () => {
    const t = table()
    expect(open(t).ok).toBe(true)
    expect(t.state.conversation).toMatchObject({ title: 'Am Tor', participants: [mine, npc], playersMaySpeak: true, lines: [] })
    expect(open(t)).toMatchObject({ ok: false })
    const t2 = table()
    expect(t2.run(GM, { type: 'open_conversation', title: 'x', participants: ['gibt_es_nicht'] })).toMatchObject({ ok: false })
    expect(t2.run(PIA, { type: 'open_conversation', title: 'x', participants: [mine!] })).toMatchObject({ ok: false })
  })

  it('a player speaks only as their own character, who must be on stage; the GM as anyone on stage or as narrator', () => {
    const t = table()
    open(t)
    expect(t.run(PIA, { type: 'say', character: mine!, text: 'Guten Tag.' }).ok).toBe(true)
    expect(t.run(PIA, { type: 'say', character: npc!, text: 'Ich bin der Wirt.' })).toMatchObject({ ok: false })
    expect(t.run(PIA, { type: 'say', character: null, text: 'Es regnet.' })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'say', character: npc!, text: 'Willkommen.' }).ok).toBe(true)
    expect(t.run(GM, { type: 'say', character: null, text: 'Es regnet.' }).ok).toBe(true)
    expect(t.run(GM, { type: 'say', character: other!, text: 'Ich bin nicht da.' })).toMatchObject({ ok: false })
    expect(t.state.conversation!.lines.map((l) => [l.who, l.text])).toEqual([
      [mine, 'Guten Tag.'],
      [npc, 'Willkommen.'],
      [null, 'Es regnet.'],
    ])
  })

  it('the GM can hold the floor: players cannot speak until it is released again', () => {
    const t = table()
    open(t)
    t.run(GM, { type: 'conversation_settings', playersMaySpeak: false })
    expect(t.run(PIA, { type: 'say', character: mine!, text: 'Hallo?' })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'say', character: npc!, text: 'Ruhe.' }).ok).toBe(true)
    t.run(GM, { type: 'conversation_settings', playersMaySpeak: true })
    expect(t.run(PIA, { type: 'say', character: mine!, text: 'Hallo!' }).ok).toBe(true)
  })

  it('empty lines are refused, only 200 lines are kept, and ending removes the conversation', () => {
    const t = table()
    open(t)
    expect(t.run(GM, { type: 'say', character: npc!, text: '   ' })).toMatchObject({ ok: false })
    for (let i = 0; i < 205; i++) t.run(GM, { type: 'say', character: npc!, text: `Zeile ${i}` })
    expect(t.state.conversation!.lines).toHaveLength(200)
    expect(t.state.conversation!.lines.at(-1)!.text).toBe('Zeile 204')
    expect(t.run(GM, { type: 'close_conversation' }).ok).toBe(true)
    expect(t.state.conversation).toBeNull()
    expect(t.run(GM, { type: 'say', character: npc!, text: 'Hallo' })).toMatchObject({ ok: false })
  })

  it('no fight starts while a conversation is open', () => {
    const t = table()
    open(t)
    const encounter = [...c.encounters.keys()][0]
    if (encounter) expect(t.run(GM, { type: 'start_encounter', encounter })).toMatchObject({ ok: false, error: expect.stringContaining('Gespräch') })
  })
})
