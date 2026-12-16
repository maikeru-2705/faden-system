/** Personal display choices, stored in this browser. */
import { useSyncExternalStore } from 'react'

const KEY = 'faden.view.tileIcons'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Whether map tiles show a small picture of their terrain. */
export function setTileIcons(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* does not matter */
  }
  for (const l of listeners) l()
}

export function useTileIcons(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    read,
    () => false,
  )
}
