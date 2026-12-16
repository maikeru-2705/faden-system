// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '../testing/render.tsx'
import { WithBadge, waitingForApproval } from './WithBadge.tsx'

afterEach(cleanup)

describe('WithBadge', () => {
  it('shows the count only above zero', () => {
    expect(render(<WithBadge count={0}>Figuren</WithBadge>).container.querySelector('.badge')).toBeNull()
    cleanup()
    expect(render(<WithBadge count={2}>Figuren</WithBadge>).container.querySelector('.badge')?.textContent).toBe('2')
  })
  it('counts only submitted characters', () => {
    const s = { characters: { a: { status: 'submitted' }, b: { status: 'released' }, c: { status: 'submitted' }, d: { status: 'returned' } } } as never
    expect(waitingForApproval(s)).toBe(2)
  })
})
