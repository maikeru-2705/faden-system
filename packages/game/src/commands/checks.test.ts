import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { apply, executeCommand, emptyState } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'
import { opposedWinner } from './execute.ts'

const c = loadContent(withOwnContent(coreData(['faden']), loadContentFiles()))
const GM: Actor = { role: 'gm', name: 'Spielleitung' }
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
const [mine, second, third] = [...c.characters.keys()]

const table = (rolls: number[]) => {
  let state = emptyState()
  const rng = scriptedRng(rolls)
  const run = (a: Actor, b: Command) => {
    const r = executeCommand(c, state, a, b, rng)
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

describe('helpers', () => {
  it('each helper adds 10 to the chance, at most two; helping needs an own character; the GM can remove', () => {
    const t = table([])
    t.run(GM, { type: 'request_check', character: mine!, value: 'wisdom', difficulty: 'normal' })
    const id = t.state.checkRequests![0]!.id
    expect(t.run(PIA, { type: 'help_check', request: id, helper: second! })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'help_check', request: id, helper: mine! })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'help_check', request: id, helper: second! }).ok).toBe(true)
    expect(t.run(GM, { type: 'help_check', request: id, helper: second! })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'help_check', request: id, helper: third! }).ok).toBe(true)
    expect(t.state.checkRequests![0]!.helpers).toEqual([second, third])
    t.run(GM, { type: 'help_check', request: id, helper: third!, remove: true })
    expect(t.state.checkRequests![0]!.helpers).toEqual([second])
  })
})

describe('group check', () => {
  it('asks everyone, then gives one verdict: at least half must succeed', () => {
    const t = table([1, 99, 1])
    expect(t.run(GM, { type: 'request_group_check', characters: [mine!], value: 'wisdom', difficulty: 'normal' })).toMatchObject({ ok: false })
    t.run(GM, { type: 'request_group_check', characters: [mine!, second!, third!], value: 'wisdom', difficulty: 'normal' })
    const ids = t.state.checkRequests!.map((a) => a.id)
    expect(ids).toHaveLength(3)
    const roll = (id: string) => t.run(GM, { type: 'check', request: id, who: '', value: '', number: 0, difficulty: 'normal' })
    roll(ids[0]!)
    roll(ids[1]!)
    expect(t.state.checkGroups).toBeDefined()
    const last = roll(ids[2]!)
    expect(last.ok && last.events.some((e) => e.type === 'check/group' && e.successes === 2 && e.success)).toBe(true)
    expect(t.state.checkGroups).toEqual({})
  })
  it('two of four is still enough, one of four is not', () => {
    for (const [rolls, ok] of [
      [[1, 1, 99, 99], true],
      [[1, 99, 99, 99], false],
    ] as const) {
      const t = table([...rolls])
      t.run(GM, {
        type: 'request_group_check',
        characters: [mine!, second!, third!, [...c.characters.keys()][3] ?? mine!].slice(0, 4),
        value: 'wisdom',
        difficulty: 'normal',
      })
      const ids = t.state.checkRequests!.map((a) => a.id)
      if (ids.length < 4) return
      let verdict: boolean | undefined
      for (const id of ids) {
        const r = t.run(GM, { type: 'check', request: id, who: '', value: '', number: 0, difficulty: 'normal' })
        const g = r.ok ? r.events.find((e) => e.type === 'check/group') : undefined
        if (g && g.type === 'check/group') verdict = g.success
      }
      expect(verdict).toBe(ok)
    }
  })
})

describe('opposed check', () => {
  it('rules: success beats failure; both succeed → bigger margin; ties and double failure → defender', () => {
    const s = (chance: number, roll: number) => ({ chance, roll, success: roll <= chance })
    expect(opposedWinner(s(50, 10), s(50, 60))).toBe('a')
    expect(opposedWinner(s(50, 60), s(50, 10))).toBe('b')
    expect(opposedWinner(s(50, 10), s(50, 20))).toBe('a')
    expect(opposedWinner(s(50, 20), s(50, 20))).toBe('b')
    expect(opposedWinner(s(50, 90), s(50, 80))).toBe('b')
  })
  it('only the GM rolls it, between two different known characters', () => {
    const t = table([10, 80])
    const cmd: Command = { type: 'opposed_check', character: mine!, value: 'wisdom', against: second!, againstValue: 'wisdom' }
    expect(t.run(PIA, cmd)).toMatchObject({ ok: false })
    expect(t.run(GM, { ...cmd, against: mine! } as Command)).toMatchObject({ ok: false })
    const r = t.run(GM, cmd)
    expect(r.ok && r.events[0]).toMatchObject({ type: 'check/opposed', winner: 'a' })
  })
})

describe('dice', () => {
  it('rolls the requested dice for anyone; odd dice are refused', () => {
    const t = table([3, 5])
    const r = t.run(PIA, { type: 'roll_dice', sides: 6, count: 2 })
    expect(r.ok && r.events[0]).toMatchObject({ type: 'dice/rolled', results: [3, 5], total: 8 })
    expect(t.run(PIA, { type: 'roll_dice', sides: 7, count: 1 })).toMatchObject({ ok: false })
  })
})
