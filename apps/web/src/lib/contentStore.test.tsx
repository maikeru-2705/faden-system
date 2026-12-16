// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { setContent, useContentVersion } from './content.ts'
import { cleanup, render } from '../testing/render.tsx'

describe('content store', () => {
  afterEach(cleanup)

  it('re-renders subscribers when new content arrives, and not when it is broken', () => {
    let renders = 0
    function Show() {
      renders++
      return <p>{useContentVersion()}</p>
    }
    const { container } = render(<Show />)
    const before = Number(container.querySelector('p')!.textContent)
    const rendersBefore = renders
    act(() => setContent({ maps: [], encounters: [] }))
    expect(Number(container.querySelector('p')!.textContent)).toBe(before + 1)
    expect(renders).toBeGreaterThan(rendersBefore)
    act(() => setContent({ maps: [{ id: 'kaputt' }], encounters: [] } as never))
    expect(Number(container.querySelector('p')!.textContent)).toBe(before + 1)
  })
})
