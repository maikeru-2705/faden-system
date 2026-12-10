import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { addKeyLayer, type KeyHandler, type KeyLevel } from './useKeyLayer.ts'

beforeAll(() => {
  ;(globalThis as { window?: EventTarget }).window = new EventTarget()
})

const removers: Array<() => void> = []
afterEach(() => removers.splice(0).forEach((r) => r()))

function layer(level: KeyLevel, handler: KeyHandler, modal = level === 'dialog' || level === 'scene') {
  removers.push(addKeyLayer({ current: handler }, { level, modal }))
}
function press(key: string) {
  const e = new Event('keydown', { cancelable: true }) as Event & { key: string }
  e.key = key
  window.dispatchEvent(e)
  return e
}

describe('key layers', () => {
  it('a fight scene above the game takes Esc; the game never sees it', () => {
    const seen: string[] = []
    layer('screen', () => {
      seen.push('game')
      return true
    })
    layer('scene', (e) => {
      seen.push('scene')
      return e.key === 'Escape'
    })
    const e = press('Escape')
    expect(seen).toEqual(['scene'])
    expect(e.defaultPrevented).toBe(true)
  })

  it('a modal dialog swallows keys it does not use', () => {
    const seen: string[] = []
    layer('screen', () => void seen.push('game'))
    layer('dialog', () => false)
    press('r')
    expect(seen).toEqual([])
  })

  it('a side panel passes keys it does not use down to the game', () => {
    const seen: string[] = []
    layer('screen', (e) => {
      seen.push(`game:${e.key}`)
      return true
    })
    layer('panel', (e) => {
      if (e.key !== 'ArrowRight') return false
      seen.push('panel')
      return true
    })
    press('ArrowRight')
    press('Escape')
    expect(seen).toEqual(['panel', 'game:Escape'])
  })

  it('the level decides, not the order of opening; within a level the newest is on top', () => {
    const seen: string[] = []
    layer('scene', () => void seen.push('scene-1'), true)
    layer('screen', () => void seen.push('game'))
    layer('scene', () => void seen.push('scene-2'), false)
    press('x')
    expect(seen).toEqual(['scene-2', 'scene-1'])
  })

  it('once a layer is gone, the one below gets the keys again', () => {
    const seen: string[] = []
    layer('screen', () => {
      seen.push('game')
      return true
    })
    const remove = addKeyLayer({ current: () => true }, { level: 'dialog', modal: true })
    press('Escape')
    remove()
    press('Escape')
    expect(seen).toEqual(['game'])
  })
})
