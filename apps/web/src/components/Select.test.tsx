// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { cleanup, click, press, render } from '../testing/render.tsx'
import { Select } from './Select.tsx'

afterEach(() => {
  cleanup()
  document.body.querySelectorAll('.select-list').forEach((e) => e.remove())
})

const demo = (onChange = vi.fn(), value = 'b') =>
  render(
    <Select value={value} onChange={onChange} aria-label="Wahl">
      <option value="a">Alpha</option>
      <option value="b">Beta ({1 + 1})</option>
      <optgroup label="Mehr">
        <option value="c">Gamma</option>
        <option value="d" disabled>
          Delta
        </option>
      </optgroup>
    </Select>,
  )

describe('Select', () => {
  it('shows the chosen label, opens a themed list with groups, and reports the new value like a native select', () => {
    const onChange = vi.fn()
    const { container } = demo(onChange)
    const trigger = container.querySelector('button.select')!
    expect(trigger.textContent).toBe('Beta (2)')
    click(trigger)
    const options = [...document.querySelectorAll('.select-option')]
    expect(options.map((o) => o.textContent)).toEqual(['Alpha', 'Beta (2)', 'Gamma', 'Delta'])
    expect(document.querySelector('.select-group')?.textContent).toBe('Mehr')
    click(options[2]!)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ target: expect.objectContaining({ value: 'c' }) }))
    expect(document.querySelector('.select-list')).toBeNull()
  })

  it('a disabled entry cannot be chosen; choosing the current value reports nothing', () => {
    const onChange = vi.fn()
    const { container } = demo(onChange)
    click(container.querySelector('button.select')!)
    const options = [...document.querySelectorAll('.select-option')]
    click(options[3]!)
    click(options[1]!)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('works with the keyboard: arrows move, Enter picks, Escape closes', () => {
    const onChange = vi.fn()
    const { container } = demo(onChange)
    const trigger = container.querySelector('button.select')!
    press('ArrowDown', trigger)
    expect(document.querySelector('.select-list')).not.toBeNull()
    press('ArrowUp', trigger)
    press('Enter', trigger)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ target: expect.objectContaining({ value: 'a' }) }))
    press('Enter', trigger)
    press('Escape', trigger)
    expect(document.querySelector('.select-list')).toBeNull()
  })

  it('without a value prop it keeps its own choice', () => {
    const { container } = render(
      <Select defaultValue="y">
        <option value="x">Ex</option>
        <option value="y">Why</option>
      </Select>,
    )
    const trigger = container.querySelector('button.select')!
    expect(trigger.textContent).toBe('Why')
    click(trigger)
    act(() => void 0)
    click(document.querySelectorAll('.select-option')[0]!)
    expect(trigger.textContent).toBe('Ex')
  })
})
