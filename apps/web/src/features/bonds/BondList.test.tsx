// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { bondKey, emptyState } from '@faden/game'
import { cleanup, render } from '../../testing/render.tsx'
import { BondList } from './BondList.tsx'

afterEach(cleanup)
const [a, b, c] = ['ana', 'ben', 'cyr']

describe('BondList', () => {
  it('lists the partners of one character with rank and progress, strongest first', () => {
    const state = { ...emptyState(), bonds: { [bondKey(a, b)]: 12, [bondKey(a, c)]: 30, [bondKey(b, c)]: 50 } }
    render(<BondList state={state} character={a} />)
    const rows = [...document.querySelectorAll('li')].map((li) => li.textContent)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('♥ B')
    expect(rows[0]).toContain('30/45')
    expect(rows[1]).toContain('♥ C')
    expect(rows[1]).toContain('12/25')
  })
  it('says so when there are none', () => {
    render(<BondList state={emptyState()} character={a} />)
    expect(document.body.textContent).toContain('Noch keine')
  })
})
