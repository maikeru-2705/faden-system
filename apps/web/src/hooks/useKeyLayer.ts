/**
 * Keyboard handling for stacked UI. One window listener hands each key to the topmost layer first:
 * a fight scene above a dialog above a side panel above the game screen. A layer returns true when it used
 * the key (then it stops there); a modal layer also swallows keys it did not use, so Esc or Space never
 * reach the game underneath (where Esc would, for example, take back a move).
 */
import { useEffect, useLayoutEffect, useRef } from 'react'

export type KeyLevel = 'screen' | 'panel' | 'dialog' | 'scene'
const RANK: Record<KeyLevel, number> = { screen: 0, panel: 10, dialog: 20, scene: 30 }

/** Return true if the key was used (its default action is then prevented). */
export type KeyHandler = (e: KeyboardEvent) => boolean | void

interface Layer {
  rank: number
  order: number
  modal: boolean
  handler: { current: KeyHandler }
}

const layers: Layer[] = []
let counter = 0

function onKeyDown(e: KeyboardEvent) {
  // Topmost first: higher level, and within a level the one that opened last
  const sorted = [...layers].sort((a, b) => b.rank - a.rank || b.order - a.order)
  for (const layer of sorted) {
    if (layer.handler.current(e) === true) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (layer.modal) return
  }
}

/** Registers a layer (the hook does this for components). Returns the function that removes it. */
export function addKeyLayer(handler: { current: KeyHandler }, { level, modal }: { level: KeyLevel; modal: boolean }): () => void {
  const layer: Layer = { rank: RANK[level], order: ++counter, modal, handler }
  if (layers.length === 0) window.addEventListener('keydown', onKeyDown)
  layers.push(layer)
  return () => {
    layers.splice(layers.indexOf(layer), 1)
    if (layers.length === 0) window.removeEventListener('keydown', onKeyDown)
  }
}

/** Is the key being typed into a form field? Game shortcuts should leave those alone. */
export const inFormField = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')

export function useKeyLayer(
  handler: KeyHandler,
  { level, modal = level === 'dialog' || level === 'scene', active = true }: { level: KeyLevel; modal?: boolean; active?: boolean },
) {
  const latest = useRef(handler)
  useLayoutEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    if (!active) return
    return addKeyLayer(latest, { level, modal })
  }, [level, modal, active])
}
