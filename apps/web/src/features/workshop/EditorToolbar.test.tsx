// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, click, press, render } from '../../testing/render.tsx'
import { SaveBar } from './EditorToolbar.tsx'

afterEach(cleanup)

describe('SaveBar', () => {
  it('is disabled and quiet without changes', () => {
    const { container } = render(<SaveBar changed={false} save={() => {}} discard={() => {}} />)
    const [save, discard] = [...container.querySelectorAll('button')]
    expect(save!.disabled).toBe(true)
    expect(discard!.disabled).toBe(true)
    expect(container.querySelector('.badge')).toBeNull()
  })

  it('saves and discards by button, and saves with Strg+S only while changed', () => {
    const save = vi.fn()
    const discard = vi.fn()
    const { container, rerender } = render(<SaveBar changed save={save} discard={discard} />)
    expect(container.querySelector('.badge')?.textContent).toBe('ungespeichert')
    const [saveButton, discardButton] = [...container.querySelectorAll('button')]
    click(saveButton!)
    click(discardButton!)
    expect(save).toHaveBeenCalledTimes(1)
    expect(discard).toHaveBeenCalledTimes(1)
    press('s', document.body, { ctrlKey: true })
    expect(save).toHaveBeenCalledTimes(2)
    rerender(<SaveBar changed={false} save={save} discard={discard} />)
    press('s', document.body, { ctrlKey: true })
    expect(save).toHaveBeenCalledTimes(2)
  })
})
