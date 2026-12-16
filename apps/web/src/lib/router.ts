/**
 * Addresses inside a campaign: /c/<id>/<view>/<sub>, for example /c/abc/werkstatt/karten.
 * The segments are German (people see them in the address bar); the identifiers here are English.
 * No library: pushState plus popstate, read through useSyncExternalStore.
 */
import { useSyncExternalStore } from 'react'
import { hasUnsavedChanges, mayLeave } from './dirty.ts'

export type View = 'home' | 'game' | 'characters' | 'notes' | 'workshop'
export type WorkshopArea =
  'maps' | 'encounters' | 'scenes' | 'abilities' | 'classes' | 'weapons' | 'items' | 'images' | 'effects' | 'exchange' | 'plugins' | 'rules'

const VIEW_SEGMENT: Record<View, string> = { home: 'start', game: 'spiel', characters: 'figuren', notes: 'notizen', workshop: 'werkstatt' }
const AREA_SEGMENT: Record<WorkshopArea, string> = {
  maps: 'karten',
  encounters: 'begegnungen',
  scenes: 'szenen',
  abilities: 'faehigkeiten',
  classes: 'klassen',
  weapons: 'waffen',
  items: 'gegenstaende',
  images: 'bilder',
  effects: 'effekte',
  exchange: 'austausch',
  plugins: 'plugins',
  rules: 'kampagne',
}
export const DEFAULT_AREA: WorkshopArea = 'maps'

const entries = <T extends string>(map: Record<T, string>) => Object.entries(map) as Array<[T, string]>
const viewOf = (segment: string | undefined): View | null => entries(VIEW_SEGMENT).find(([, s]) => s === segment)?.[0] ?? null

export interface CampaignRoute {
  id: string
  view: View
  /** Second segment: the Werkstatt area, or "sl" for the Spielleitung tab beside the board. */
  sub: string | null
  /** Third segment: the Spielleitung area (/spiel/sl/<area>). */
  entry: string | null
}

/** Reads /c/<id>[/<view>[/<sub>]]; null for any other address. No view is the campaign home, an unknown view counts as the game. */
export function parseCampaignPath(path: string): CampaignRoute | null {
  const m = path.match(/^\/c\/([A-Za-z0-9_-]{1,40})(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?\/?$/)
  if (!m) return null
  if (m[2] === undefined) return { id: m[1]!, view: 'home', sub: null, entry: null }
  const view = viewOf(m[2])
  if (!view) return { id: m[1]!, view: 'game', sub: null, entry: null }
  return { id: m[1]!, view, sub: m[3] ?? null, entry: m[4] ?? null }
}

export function buildCampaignPath(id: string, view: View, sub?: string | null, entry?: string | null): string {
  return `/c/${encodeURIComponent(id)}/${VIEW_SEGMENT[view]}${sub ? `/${sub}` : ''}${sub && entry ? `/${entry}` : ''}`
}

export type GmArea = 'round' | 'exploration' | 'intervene' | 'encounter' | 'scene' | 'conversation' | 'bonds' | 'trade' | 'chronicle' | 'chapters' | 'player'
const GM_SEGMENT: Record<GmArea, string> = {
  round: 'runde',
  exploration: 'erkundung',
  intervene: 'eingreifen',
  encounter: 'begegnung',
  scene: 'szene',
  conversation: 'gespraech',
  bonds: 'bindungen',
  trade: 'handel',
  chronicle: 'chronik',
  chapters: 'kapitel',
  player: 'spieler',
}
/** The Spielleitung tab beside the board; without an area the panel picks the one that fits the game. */
export const GM_SUB = 'sl'
export const gmPath = (id: string, area?: GmArea) => buildCampaignPath(id, 'game', GM_SUB, area ? GM_SEGMENT[area] : null)
/** The Spielleitung area named by an entry segment; null when missing or unknown. */
export const gmAreaOf = (entry: string | null): GmArea | null => entries(GM_SEGMENT).find(([, s]) => s === entry)?.[0] ?? null

export const workshopPath = (id: string, area: WorkshopArea) => buildCampaignPath(id, 'workshop', AREA_SEGMENT[area])
/** The Werkstatt area named by a sub segment; the first one when it is missing or unknown. */
export const workshopAreaOf = (sub: string | null): WorkshopArea => entries(AREA_SEGMENT).find(([, s]) => s === sub)?.[0] ?? DEFAULT_AREA

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())
function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

/** Moves to another address of the app without reloading; `replace` overwrites the current history entry. */
export function navigate(path: string, { replace = false }: { replace?: boolean } = {}) {
  if (path === location.pathname + location.search) return
  // Replacing is the app correcting an address itself (no choice of the person), so it never asks
  if (!replace && !mayLeave()) return
  history[replace ? 'replaceState' : 'pushState'](null, '', path)
  settledPath = location.pathname + location.search
  notify()
}

/** The current address path (re-renders on navigate and on the Back/Forward buttons). */
export const usePath = () =>
  useSyncExternalStore(
    subscribe,
    () => location.pathname,
    () => '/',
  )

/** The campaign route of the current address, or null outside a campaign. */
export function useCampaignRoute(): CampaignRoute | null {
  return parseCampaignPath(usePath())
}

// The Back and Forward buttons cannot be stopped, only undone: when the person does not want to lose the draft, the old
// address is put back. Registered before the listeners of the components, so they never see the move.
let settledPath = typeof location === 'undefined' ? '' : location.pathname + location.search
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (ev) => {
    const now = location.pathname + location.search
    if (now !== settledPath && hasUnsavedChanges() && !mayLeave()) {
      ev.stopImmediatePropagation()
      history.pushState(null, '', settledPath)
      return
    }
    settledPath = now
  })
}
