/**
 * The draft of one workshop entry: the working copy, the saved state it is compared with, and the reload from the
 * content store. New content from the server (someone saved something, a category changed) reloads the draft only
 * while it has no unsaved changes; switching to another entry always loads it.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useContentVersion } from '../../lib/content.ts'
import { useDirty } from '../../lib/dirty.ts'
import { useHistory } from './useHistory.ts'

interface Options<T> {
  /** The selected entry; null for none. */
  id: string | null
  /** A new entry is being written: nothing is loaded and the draft counts as changed. */
  isNew: boolean
  /** What the content holds for `id` right now (undefined when there is nothing, or it has not arrived yet). */
  stored: T | undefined
  empty: () => T
  clone?: (x: T) => T
}

export function useEntityDraft<T>({ id, isNew, stored, empty, clone = (x) => structuredClone(x) }: Options<T>) {
  const contentVersion = useContentVersion()
  // Every change is a step of the undo history (Strg+Z); loading and saving start a new one
  const history = useHistory<T>(empty())
  const draft = history.value
  const setDraft = useCallback((value: T) => history.set(() => value), [history.set]) // eslint-disable-line react-hooks/exhaustive-deps
  const { reset } = history
  const [saved, setSaved] = useState('')
  const changed = isNew || JSON.stringify(draft) !== saved
  // A new entry nobody has typed into yet is nothing to lose
  useDirty(isNew ? JSON.stringify(draft) !== JSON.stringify(empty()) : changed)

  const latest = useRef({ stored, empty, clone, changed, draft })
  latest.current = { stored, empty, clone, changed, draft }
  const loadedId = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    const now = latest.current
    if (isNew) {
      loadedId.current = undefined
      return
    }
    // New content for the same entry leaves an open draft alone, unless the content now holds exactly the draft (it was just saved)
    if (loadedId.current === id && now.changed && JSON.stringify(now.stored) !== JSON.stringify(now.draft)) return
    // An entry the content does not hold yet (just saved, the broadcast is on its way) keeps the draft
    if (id && !now.stored) {
      loadedId.current = id
      return
    }
    loadedId.current = id
    const copy = now.stored ? now.clone(now.stored) : now.empty()
    reset(copy)
    setSaved(JSON.stringify(copy))
  }, [id, isNew, contentVersion, reset])

  return {
    draft,
    setDraft,
    saved,
    changed,
    /** After saving: the draft is the saved state. */
    markSaved: (value: T) => {
      reset(value)
      setSaved(JSON.stringify(value))
    },
    /** Back to the saved state. */
    discard: () => reset(saved ? (JSON.parse(saved) as T) : empty()),
    /** Undo and redo of the changes since loading, for SaveBar. */
    history,
  }
}
