/**
 * Unsaved changes: editors with an open draft register here, and everything that would throw the draft away
 * (a move to another address, the Back button, closing the tab) asks first.
 */
import { useEffect, useRef } from 'react'

const open = new Set<symbol>()

export const hasUnsavedChanges = () => open.size > 0
export const LEAVE_QUESTION = 'Es gibt ungespeicherte Änderungen. Trotzdem weggehen? Sie gehen verloren.'

/** True when nothing is open or the person agrees to lose it. */
export const mayLeave = () => !hasUnsavedChanges() || window.confirm(LEAVE_QUESTION)

/** Marks the component as holding unsaved changes while `dirty` is true. */
export function useDirty(dirty: boolean) {
  const key = useRef(Symbol('draft'))
  useEffect(() => {
    if (!dirty) return
    const k = key.current
    open.add(k)
    return () => void open.delete(k)
  }, [dirty])
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (ev) => {
    if (!hasUnsavedChanges()) return
    ev.preventDefault()
    ev.returnValue = ''
  })
}
