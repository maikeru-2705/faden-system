// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, click, render } from '../testing/render.tsx'
import { IconChoice } from './IconChoice.tsx'

afterEach(cleanup)

describe('IconChoice', () => {
  const options = [
    { value: 'a', label: 'Schwert', icon: 'broadsword' as const },
    { value: 'b', label: 'Bogen', icon: 'bow-arrow' as const },
  ]
  it('marks the chosen tile and reports a click on another', () => {
    const onChange = vi.fn()
    const { container } = render(<IconChoice label="Waffenart" value="a" options={options} onChange={onChange} />)
    const tiles = [...container.querySelectorAll('button')]
    expect(tiles.map((t) => t.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    click(tiles[1]!)
    expect(onChange).toHaveBeenCalledWith('b')
  })
})
