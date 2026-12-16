// @vitest-environment happy-dom
import { useState } from 'react'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog } from './Dialog.tsx'
import { Tabs } from './Tabs.tsx'
import { ConfirmButton, CONFIRM_TIMEOUT_MS } from './ConfirmButton.tsx'
import { cleanup, click, press, render } from '../testing/render.tsx'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Dialog', () => {
  it('is a labelled modal dialog, takes focus and closes with Esc, the close button and the backdrop', () => {
    const onClose = vi.fn()
    const { container } = render(
      <Dialog title="Titel" onClose={onClose}>
        <input aria-label="Feld" />
      </Dialog>,
    )
    const dialog = container.querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(container.querySelector(`#${CSS.escape(dialog.getAttribute('aria-labelledby')!)}`)?.textContent).toBe('Titel')
    expect(dialog.contains(document.activeElement)).toBe(true)
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    click(container.querySelector('button[aria-label="Schließen"]')!)
    expect(onClose).toHaveBeenCalledTimes(2)
    act(() => {
      container.querySelector('.dialog-backdrop')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('bare keeps the behaviour and brings no header or box of its own', () => {
    const onClose = vi.fn()
    const { container } = render(
      <Dialog title="Eigenes" onClose={onClose} bare="details-backdrop" className="details">
        <button>Inhalt</button>
      </Dialog>,
    )
    const dialog = container.querySelector('.details-backdrop > section.details[role="dialog"]')!
    expect(dialog.getAttribute('aria-label')).toBe('Eigenes')
    expect(container.querySelector('.dialog-header')).toBeNull()
    expect(dialog.contains(document.activeElement)).toBe(true)
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not close when the click starts inside the box', () => {
    const onClose = vi.fn()
    const { container } = render(
      <Dialog title="T" onClose={onClose}>
        <p>Inhalt</p>
      </Dialog>,
    )
    act(() => {
      container.querySelector('p')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('Tabs', () => {
  const items = [
    { id: 'a', label: 'Eins' },
    { id: 'b', label: 'Zwei' },
    { id: 'c', label: 'Drei' },
  ]
  function Host({ onChange }: { onChange?: (id: string) => void }) {
    const [value, setValue] = useState('a')
    return (
      <Tabs
        items={items}
        value={value}
        label="Test"
        onChange={(id) => {
          setValue(id)
          onChange?.(id)
        }}
      />
    )
  }

  it('marks the chosen tab and keeps only it in the Tab order', () => {
    const { container } = render(<Host />)
    const tabs = [...container.querySelectorAll('[role="tab"]')]
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Test')
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1'])
  })

  it('moves with arrow keys, wraps around, and Home and End jump', () => {
    const onChange = vi.fn()
    const { container } = render(<Host onChange={onChange} />)
    const tabs = () => [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
    press('ArrowRight', tabs()[0])
    expect(onChange).toHaveBeenLastCalledWith('b')
    expect(document.activeElement).toBe(tabs()[1])
    press('End', tabs()[1])
    expect(onChange).toHaveBeenLastCalledWith('c')
    press('ArrowRight', tabs()[2])
    expect(onChange).toHaveBeenLastCalledWith('a')
    press('ArrowLeft', tabs()[0])
    expect(onChange).toHaveBeenLastCalledWith('c')
    press('Home', tabs()[2])
    expect(onChange).toHaveBeenLastCalledWith('a')
  })

  it('changes on click', () => {
    const onChange = vi.fn()
    const { container } = render(<Host onChange={onChange} />)
    click(container.querySelectorAll('[role="tab"]')[2]!)
    expect(onChange).toHaveBeenCalledWith('c')
  })
})

describe('ConfirmButton', () => {
  it('needs two clicks, and cancel does nothing', () => {
    const onConfirm = vi.fn()
    const { container } = render(<ConfirmButton onConfirm={onConfirm}>Löschen</ConfirmButton>)
    click(container.querySelector('button')!)
    expect(onConfirm).not.toHaveBeenCalled()
    const buttons = [...container.querySelectorAll('button')]
    expect(buttons.map((b) => b.textContent)).toEqual(['Wirklich löschen?', 'Abbrechen'])
    click(buttons[1]!)
    expect(container.querySelector('button')!.textContent).toBe('Löschen')
    expect(onConfirm).not.toHaveBeenCalled()
    click(container.querySelector('button')!)
    click(container.querySelector('button')!)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button')!.textContent).toBe('Löschen')
  })

  it('reverts by itself after a few seconds', () => {
    vi.useFakeTimers()
    const onConfirm = vi.fn()
    const { container } = render(<ConfirmButton onConfirm={onConfirm}>Löschen</ConfirmButton>)
    click(container.querySelector('button')!)
    expect(container.querySelectorAll('button')).toHaveLength(2)
    act(() => {
      vi.advanceTimersByTime(CONFIRM_TIMEOUT_MS + 10)
    })
    expect(container.querySelectorAll('button')).toHaveLength(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('reverts when focus leaves, and on Esc', () => {
    const { container } = render(
      <div>
        <ConfirmButton onConfirm={() => {}}>Löschen</ConfirmButton>
        <button id="other">Anderes</button>
      </div>,
    )
    click(container.querySelector('button')!)
    expect(container.querySelectorAll('.confirm-button button')).toHaveLength(2)
    act(() => {
      ;(container.querySelector('#other') as HTMLElement).focus()
    })
    expect(container.querySelectorAll('.confirm-button button')).toHaveLength(1)
    click(container.querySelector('.confirm-button button')!)
    press('Escape', container.querySelector('.confirm-button button')!)
    expect(container.querySelectorAll('.confirm-button button')).toHaveLength(1)
  })

  it('shows the note while armed', () => {
    const { container } = render(
      <ConfirmButton onConfirm={() => {}} note="Nicht rückgängig.">
        Löschen
      </ConfirmButton>,
    )
    expect(container.textContent).not.toContain('Nicht rückgängig.')
    click(container.querySelector('button')!)
    expect(container.textContent).toContain('Nicht rückgängig.')
  })
})
