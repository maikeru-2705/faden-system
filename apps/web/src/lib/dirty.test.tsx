// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges, useDirty } from './dirty.ts'
import { navigate } from './router.ts'
import { cleanup, render } from '../testing/render.tsx'

function Draft({ dirty }: { dirty: boolean }) {
  useDirty(dirty)
  return null
}

describe('unsaved changes guard', () => {
  beforeEach(() => navigate('/c/abc/werkstatt/klassen', { replace: true }))
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('registers while dirty and clears when clean or unmounted', () => {
    const { rerender, unmount } = render(<Draft dirty />)
    expect(hasUnsavedChanges()).toBe(true)
    rerender(<Draft dirty={false} />)
    expect(hasUnsavedChanges()).toBe(false)
    rerender(<Draft dirty />)
    unmount()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('navigate asks first and stays put when declined', () => {
    render(<Draft dirty />)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    act(() => navigate('/c/abc/figuren'))
    expect(confirm).toHaveBeenCalledOnce()
    expect(location.pathname).toBe('/c/abc/werkstatt/klassen')
    confirm.mockReturnValue(true)
    act(() => navigate('/c/abc/figuren'))
    expect(location.pathname).toBe('/c/abc/figuren')
  })

  it('does not ask without changes, nor when the app replaces an address itself', () => {
    const confirm = vi.spyOn(window, 'confirm')
    act(() => navigate('/c/abc/figuren'))
    expect(confirm).not.toHaveBeenCalled()
    render(<Draft dirty />)
    act(() => navigate('/c/abc/notizen', { replace: true }))
    expect(confirm).not.toHaveBeenCalled()
    expect(location.pathname).toBe('/c/abc/notizen')
  })

  it('the Back button puts the address back when the person wants to keep the draft', () => {
    render(<Draft dirty />)
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    history.pushState(null, '', '/c/abc/figuren')
    act(() => window.dispatchEvent(new PopStateEvent('popstate')))
    expect(location.pathname).toBe('/c/abc/werkstatt/klassen')
  })
})
