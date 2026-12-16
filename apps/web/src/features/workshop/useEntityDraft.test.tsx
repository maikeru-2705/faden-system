// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setContent } from '../../lib/content.ts'
import { click, cleanup, render } from '../../testing/render.tsx'
import { useEntityDraft } from './useEntityDraft.ts'

interface Thing {
  name: string
}
let store: Record<string, Thing> = { a: { name: 'Alpha' }, b: { name: 'Beta' } }

function Probe({ id, isNew = false }: { id: string | null; isNew?: boolean }) {
  const d = useEntityDraft<Thing>({ id, isNew, stored: id ? store[id] : undefined, empty: () => ({ name: '' }) })
  return (
    <div>
      <output>{d.draft.name}</output>
      <i>{String(d.changed)}</i>
      <button id="edit" onClick={() => d.setDraft({ name: 'Eigene Änderung' })} />
      <button id="save" onClick={() => d.markSaved(d.draft)} />
      <button id="discard" onClick={d.discard} />
      <button id="undo" onClick={d.history.undo} />
    </div>
  )
}
const arrive = () => act(() => setContent({ maps: [], encounters: [] }))

describe('useEntityDraft', () => {
  afterEach(() => {
    cleanup()
    store = { a: { name: 'Alpha' }, b: { name: 'Beta' } }
  })
  const text = (c: HTMLElement, sel: string) => c.querySelector(sel)!.textContent

  it('loads the entry and follows new content while nothing is changed', () => {
    const { container } = render(<Probe id="a" />)
    expect(text(container, 'output')).toBe('Alpha')
    store = { ...store, a: { name: 'Alpha 2' } }
    arrive()
    expect(text(container, 'output')).toBe('Alpha 2')
  })

  it('keeps an unsaved draft when new content arrives', () => {
    const { container } = render(<Probe id="a" />)
    click(container.querySelector('#edit')!)
    store = { ...store, a: { name: 'Von jemand anderem' } }
    arrive()
    expect(text(container, 'output')).toBe('Eigene Änderung')
    expect(text(container, 'i')).toBe('true')
  })

  it('switching to another entry loads it even with a draft open', () => {
    const { container, rerender } = render(<Probe id="a" />)
    click(container.querySelector('#edit')!)
    rerender(<Probe id="b" />)
    expect(text(container, 'output')).toBe('Beta')
    expect(text(container, 'i')).toBe('false')
  })

  it('discard returns to the saved state; markSaved makes the draft the saved state', () => {
    const { container } = render(<Probe id="a" />)
    click(container.querySelector('#edit')!)
    click(container.querySelector('#discard')!)
    expect(text(container, 'output')).toBe('Alpha')
    click(container.querySelector('#edit')!)
    click(container.querySelector('#save')!)
    expect(text(container, 'i')).toBe('false')
  })

  it('after a save, the arriving content that holds the draft makes it clean', () => {
    const { container } = render(<Probe id="a" />)
    click(container.querySelector('#edit')!)
    store = { ...store, a: { name: 'Eigene Änderung' } }
    arrive()
    expect(text(container, 'i')).toBe('false')
  })

  it('clones with the global function, as browsers insist (no method call: "Illegal invocation")', () => {
    const real = structuredClone
    vi.stubGlobal('structuredClone', function (this: unknown, x: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
      return real(x)
    })
    try {
      const { container } = render(<Probe id="a" />)
      expect(text(container, 'output')).toBe('Alpha')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('undo takes a change back', () => {
    const { container } = render(<Probe id="a" />)
    click(container.querySelector('#edit')!)
    click(container.querySelector('#undo')!)
    expect(text(container, 'output')).toBe('Alpha')
    expect(text(container, 'i')).toBe('false')
  })

  it('leaving a new entry for the same id loads the stored one', () => {
    const { container, rerender } = render(<Probe id="a" />)
    rerender(<Probe id="a" isNew />)
    expect(text(container, 'i')).toBe('true')
    rerender(<Probe id="a" />)
    expect(text(container, 'output')).toBe('Alpha')
  })
})
