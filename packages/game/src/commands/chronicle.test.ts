import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { apply, executeCommand, emptyState, encounterDraft, nextUp } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'

const c = loadContent(withOwnContent(coreData(['faden']), loadContentFiles()))
const GM: Actor = { role: 'gm', name: 'Spielleitung' }
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }

const table = () => {
  let state = emptyState()
  const run = (a: Actor, b: Command) => {
    const r = executeCommand(c, state, a, b, seededRng(1))
    if (r.ok) for (const e of r.events) state = apply(state, e)
    return r
  }
  return {
    run,
    get state() {
      return state
    },
    set(s: typeof state) {
      state = s
    },
  }
}
const add = (t: ReturnType<typeof table>, over: Partial<Extract<Command, { type: 'chronicle_add' }>> = {}) =>
  t.run(GM, { type: 'chronicle_add', kind: 'event', title: 'Das Tor fällt', text: 'Es war laut.', when: 'Kapitel 1', ...over })

describe('chronicle', () => {
  it('only the GM writes; quests start open; titles are required', () => {
    const t = table()
    expect(t.run(PIA, { type: 'chronicle_add', kind: 'event', title: 'x', text: '', when: '' })).toMatchObject({ ok: false })
    expect(add(t, { title: '  ' })).toMatchObject({ ok: false })
    add(t)
    add(t, { kind: 'quest', title: 'Den Schlüssel finden' })
    expect(t.state.chronicle!.map((e) => [e.kind, e.quest])).toEqual([
      ['event', undefined],
      ['quest', 'open'],
    ])
  })

  it('editing: quest state, hiding and revealing, removing; a quest always has a state, others never', () => {
    const t = table()
    add(t, { kind: 'quest', title: 'Auftrag' })
    const id = t.state.chronicle![0]!.id
    t.run(GM, { type: 'chronicle_edit', id, patch: { quest: 'done' } })
    expect(t.state.chronicle![0]!.quest).toBe('done')
    t.run(GM, { type: 'chronicle_edit', id, patch: { kind: 'event' } })
    expect(t.state.chronicle![0]!.quest).toBeUndefined()
    t.run(GM, { type: 'chronicle_edit', id, patch: { kind: 'quest' } })
    expect(t.state.chronicle![0]!.quest).toBe('open')
    t.run(GM, { type: 'chronicle_edit', id, patch: { hidden: true } })
    expect(t.state.chronicle![0]!.hidden).toBe(true)
    expect(t.run(PIA, { type: 'chronicle_remove', id })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'chronicle_remove', id }).ok).toBe(true)
    expect(t.state.chronicle).toEqual([])
  })

  it('a finished encounter suggests a draft that the GM edits and publishes, or discards', () => {
    const t = table()
    const enc = [...c.encounters.values()][0]!
    const events = encounterDraft(c, { ...t.state, encounter: enc.id, outcome: { kind: 'victory', reason: 'Das Dorf ist sicher.' } })
    expect(events).toHaveLength(1)
    expect(encounterDraft(c, { ...t.state, encounter: enc.id, outcome: null })).toEqual([])
    t.set(apply(t.state, events[0]!))
    const draft = t.state.chronicleDrafts![0]!
    expect(draft).toMatchObject({ title: `${enc.name}: gewonnen`, text: 'Das Dorf ist sicher.' })
    expect(t.run(PIA, { type: 'chronicle_publish', draft: draft.id })).toMatchObject({ ok: false })
    t.run(GM, { type: 'chronicle_publish', draft: draft.id, title: 'Schlacht am Dorfrand', when: 'Tag 3' })
    expect(t.state.chronicle![0]).toMatchObject({ title: 'Schlacht am Dorfrand', when: 'Tag 3', hidden: false })
    expect(t.state.chronicleDrafts).toEqual([])
    t.set(apply(t.state, events[0]!))
    expect(t.run(GM, { type: 'chronicle_discard', draft: t.state.chronicleDrafts![0]!.id }).ok).toBe(true)
    expect(t.state.chronicleDrafts).toEqual([])
  })
})

describe('chapters', () => {
  const chapter = {
    id: 'k1',
    title: 'Das Dorf',
    summary: 'Ankunft und Streit.',
    done: false,
    items: [{ id: 'i1', kind: 'note' as const, label: 'Wirt treffen', done: false }],
  }
  it('only the GM plans; finishing a chapter marks it and suggests a chronicle draft; players never see chapters', () => {
    const t = table()
    expect(t.run(PIA, { type: 'chapters_set', chapters: [chapter] })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'chapters_set', chapters: [{ ...chapter, title: ' ' }] })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'chapters_set', chapters: [chapter] }).ok).toBe(true)
    expect(nextUp(t.state.chapters)).toMatchObject({ chapter: { id: 'k1' }, item: { id: 'i1' } })
    expect(t.run(GM, { type: 'chapter_finish', id: 'nope' })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'chapter_finish', id: 'k1' }).ok).toBe(true)
    expect(t.state.chapters![0]!.done).toBe(true)
    expect(t.state.chronicleDrafts![0]).toMatchObject({ title: 'Das Dorf: abgeschlossen', text: 'Ankunft und Streit.' })
    expect(nextUp(t.state.chapters)).toBeNull()
    expect(t.run(GM, { type: 'chapter_finish', id: 'k1' })).toMatchObject({ ok: false })
  })
})
