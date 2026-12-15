/**
 * The connected vault of this browser, per campaign: the folder handle is kept in IndexedDB (it stays on this
 * machine), the index of its files in memory. After a reload the browser asks again before the platform may read
 * the folder; that needs a click ("Vault wieder verbinden").
 *
 * Links from game things (encounter, character …) to notes are kept in localStorage for the same reason: each
 * person's vault is their own, so are the links into it.
 */
import { useSyncExternalStore } from 'react'
import { currentCampaign } from '../../lib/api.ts'
import { indexVault, type VaultDir, type VaultEntry } from './vaultFs.ts'

export type VaultStatus = 'unsupported' | 'none' | 'permission' | 'ready'
export interface VaultState {
  status: VaultStatus
  /** Folder name of the vault. */
  name: string | null
  entries: readonly VaultEntry[]
  /** The vault is larger than the index holds. */
  limited: boolean
  error: string | null
  /** A note something asked to open (a link on a game thing, a written sheet); the notes view shows it. */
  wanted: string | null
}

/** The parts of the browser's directory handle beyond VaultDir (not in TypeScript's DOM types yet). */
type BrowserDir = VaultDir & {
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>
}
type Picker = (o: { id?: string; mode: 'readwrite' }) => Promise<BrowserDir>

const picker = (): Picker | null =>
  typeof window !== 'undefined' && window.isSecureContext && 'showDirectoryPicker' in window
    ? ((window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker as Picker)
    : null

let state: VaultState = { status: 'none', name: null, entries: [], limited: false, error: null, wanted: null }
let handle: BrowserDir | null = null
let campaignId: string | null = null
const listeners = new Set<() => void>()
const set = (patch: Partial<VaultState>) => {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

// ── IndexedDB: one handle per campaign ──
const DB = 'faden-vault'
const STORE = 'handles'
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function stored(key: string, value?: BrowserDir | null): Promise<BrowserDir | undefined> {
  const d = await db()
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, value === undefined ? 'readonly' : 'readwrite')
    const s = tx.objectStore(STORE)
    const r = value === undefined ? s.get(key) : value === null ? s.delete(key) : s.put(value, key)
    r.onsuccess = () => resolve(value === undefined ? (r.result as BrowserDir | undefined) : undefined)
    r.onerror = () => reject(r.error)
  })
}

async function load(h: BrowserDir) {
  handle = h
  try {
    const { entries, limited } = await indexVault(h)
    set({ status: 'ready', name: h.name, entries, limited, error: null })
  } catch (err) {
    set({ status: 'permission', name: h.name, error: (err as Error).message })
  }
}

export const vault = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  /** The vault's root folder, once it is ready. */
  root: (): VaultDir | null => (state.status === 'ready' ? handle : null),

  /** Looks for this campaign's vault (on entering a campaign). Never asks the person anything. */
  async init() {
    const id = currentCampaign().id
    if (id === campaignId) return
    campaignId = id
    handle = null
    set({ status: picker() ? 'none' : 'unsupported', name: null, entries: [], limited: false, error: null, wanted: null })
    if (!picker()) return
    try {
      const h = await stored(id)
      if (!h || campaignId !== id) return
      if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') await load(h)
      else {
        handle = h
        set({ status: 'permission', name: h.name })
      }
    } catch {
      // No IndexedDB (private window): connect each time
    }
  },

  /** Chooses the vault folder (needs a click). */
  async connect() {
    const pick = picker()
    if (!pick) return
    try {
      const h = await pick({ id: 'faden-vault', mode: 'readwrite' })
      await stored(currentCampaign().id, h).catch(() => undefined)
      await load(h)
    } catch (err) {
      if ((err as Error).name !== 'AbortError') set({ error: (err as Error).message })
    }
  },

  /** Asks the browser again for access to the known folder (needs a click). */
  async reconnect() {
    if (!handle) return vault.connect()
    if ((await handle.requestPermission({ mode: 'readwrite' })) === 'granted') await load(handle)
    else set({ error: 'Der Browser hat den Zugriff nicht erlaubt.' })
  },

  /** Forgets the folder for this campaign (the files stay untouched). */
  async disconnect() {
    await stored(currentCampaign().id, null).catch(() => undefined)
    handle = null
    set({ status: 'none', name: null, entries: [], limited: false, error: null })
  },

  /** Reads the folder again (after files changed outside). */
  async refresh() {
    if (handle && state.status === 'ready') await load(handle)
  },

  /** Asks the notes view to show a note. */
  open(path: string | null) {
    set({ wanted: path })
  },
}

export const useVault = (): VaultState => useSyncExternalStore(vault.subscribe, vault.get, vault.get)

// ── Links from game things to notes ──
export type LinkKind = 'encounters' | 'characters' | 'enemies' | 'maps'
const linksKey = () => `faden_vault_links_${currentCampaign().id}`

export function noteLinks(storage: Pick<Storage, 'getItem'> = localStorage): Record<string, string> {
  try {
    const v = JSON.parse(storage.getItem(linksKey()) ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
const linkListeners = new Set<() => void>()
let linksVersion = 0

/** Links a game thing to a note (null: removes the link). */
export function setNoteLink(kind: LinkKind, id: string, path: string | null, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const links = noteLinks(storage)
  if (path) links[`${kind}:${id}`] = path
  else delete links[`${kind}:${id}`]
  try {
    storage.setItem(linksKey(), JSON.stringify(links))
  } catch {
    /* storage unavailable: the link lasts until the page closes */
  }
  linksVersion++
  for (const l of linkListeners) l()
}
export const noteLinkOf = (kind: LinkKind, id: string): string | null => noteLinks()[`${kind}:${id}`] ?? null
/** Re-renders when links change. */
export const useNoteLinks = () =>
  useSyncExternalStore(
    (fn) => {
      linkListeners.add(fn)
      return () => linkListeners.delete(fn)
    },
    () => linksVersion,
    () => linksVersion,
  )
