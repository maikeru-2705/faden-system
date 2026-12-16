// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { cleanup, render } from '../testing/render.tsx'
import { TouchHints } from './TouchHints.tsx'

const touch = (target: Element, type: string, init: Record<string, unknown> = {}) =>
  act(() => {
    const ev = new Event(type, { bubbles: true, cancelable: true })
    Object.assign(ev, { pointerType: 'touch', clientX: 50, clientY: 100, ...init })
    target.dispatchEvent(ev)
  })

describe('TouchHints', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('a long press on something with a title shows the text; a short tap does not', () => {
    const { container } = render(
      <div>
        <button title="Erklärung hier">x</button>
        <TouchHints />
      </div>,
    )
    const b = container.querySelector('button')!
    touch(b, 'pointerdown')
    act(() => void vi.advanceTimersByTime(200))
    touch(b, 'pointerup')
    act(() => void vi.advanceTimersByTime(600))
    expect(container.querySelector('.touch-hint')).toBeNull()
    touch(b, 'pointerdown')
    act(() => void vi.advanceTimersByTime(600))
    expect(container.querySelector('.touch-hint')?.textContent).toBe('Erklärung hier')
    act(() => void vi.advanceTimersByTime(4500))
    expect(container.querySelector('.touch-hint')).toBeNull()
  })

  it('the mouse is ignored (it has real hover)', () => {
    const { container } = render(
      <div>
        <button title="Nur Hover">x</button>
        <TouchHints />
      </div>,
    )
    touch(container.querySelector('button')!, 'pointerdown', { pointerType: 'mouse' })
    act(() => void vi.advanceTimersByTime(900))
    expect(container.querySelector('.touch-hint')).toBeNull()
  })
})
