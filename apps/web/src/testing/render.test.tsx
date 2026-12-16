// @vitest-environment happy-dom
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, click, render } from './render.tsx'

afterEach(cleanup)

function Counter() {
  const [n, setN] = useState(0)
  return <button onClick={() => setN(n + 1)}>{n}</button>
}

describe('render helper', () => {
  it('renders and reacts to clicks', () => {
    const { container } = render(<Counter />)
    const button = container.querySelector('button')!
    expect(button.textContent).toBe('0')
    click(button)
    expect(button.textContent).toBe('1')
  })
})
