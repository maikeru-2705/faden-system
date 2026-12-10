import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * A function whose identity never changes but that always calls the latest `fn`.
 * Lets memoized children (map tiles, lists) skip re-rendering when the parent passes an inline handler.
 * Not for use during render: only call it from events and effects.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn)
  useLayoutEffect(() => {
    latest.current = fn
  })
  return useCallback((...args: A) => latest.current(...args), [])
}
