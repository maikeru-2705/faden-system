// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { ConnectionBanner } from './ConnectionBanner.tsx'
import { cleanup, render } from '../../testing/render.tsx'

afterEach(cleanup)

describe('ConnectionBanner', () => {
  it('shows while disconnected and disappears on reconnect', () => {
    const { container, rerender } = render(<ConnectionBanner connected={false} />)
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Verbindung verloren')
    rerender(<ConnectionBanner connected />)
    expect(container.querySelector('[role="status"]')).toBeNull()
  })
})
