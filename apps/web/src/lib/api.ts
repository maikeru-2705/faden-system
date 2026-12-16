/** Small helpers for the server HTTP API. */
import type { CritAnimations, CritAnimationsResponse, ImportStatus } from '@faden/shared'
import type { Terms } from '@faden/content'

/** Who one is in the open campaign (from the game connection). */
export interface Me {
  role: 'gm' | 'player'
  id: string | null
  name: string
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Individual validation errors (workshop). */
    public problemList: string[] = [],
  ) {
    super(message)
  }
}

async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  if (!res.ok) {
    const problemList = Array.isArray(json.problems) ? (json.problems as string[]) : []
    throw new ApiError(res.status, typeof json.error === 'string' ? json.error : `Fehler ${res.status}`, problemList)
  }
  return json as T
}

export interface ImportRow {
  kind: string
  id: string
  name: string
  status: ImportStatus
  images: number
}
export interface ImportResponse {
  preview?: ImportRow[]
  selection?: string[]
  check?: { ok: boolean; error?: string; problems?: string[] }
  /** Rule packs the import switches on for this campaign. */
  addPacks?: string[]
  /** Names of the own plugins in the file (ID → name). */
  pluginNames?: Record<string, string>
  ok?: boolean
  taken?: number
  imageError?: string[]
}

// ── The platform: accounts and campaigns ─────────────────────────────────────

export interface Account {
  id: string
  name: string
  isAdmin: boolean
}
export interface CampaignEntry {
  id: string
  name: string
  description: string
  role: 'gm' | 'player'
  archived: boolean
}
/** Who is logged in and where they play. */
export interface Session {
  account: Account
  campaigns: CampaignEntry[]
}
export type Preset = { preset: 'empty' } | { preset: 'starter' } | { preset: 'copy'; from: string }

const token = (t: string) => encodeURIComponent(t)

export const platform = {
  status: () => request<{ setupNeeded: boolean; starter: boolean }>('GET', '/api/status'),
  setup: (code: string, name: string, password: string) => request<Session>('POST', '/api/setup', { code, name, password }),
  login: (name: string, password: string) => request<Session>('POST', '/api/login', { name, password }),
  logout: () => request<{ ok: true }>('POST', '/api/logout', {}),
  /** The logged-in account, or null without a session. */
  session: async (): Promise<Session | null> => {
    try {
      return await request<Session>('GET', '/api/me')
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null
      throw err
    }
  },
  changePassword: (current: string, next: string) => request<{ ok: true }>('POST', '/api/account/password', { current, next }),
  joinInfo: (t: string) => request<{ campaign: string; seat: string; used: boolean }>('GET', `/api/join/${token(t)}`),
  /** Without a session, name and password create the account. */
  join: (t: string, account?: { name: string; password: string }) => request<Session & { joined: string }>('POST', `/api/join/${token(t)}`, account ?? {}),
  signupValid: (t: string) => request<{ ok: true }>('GET', `/api/signup/${token(t)}`),
  signup: (t: string, name: string, password: string) => request<Session>('POST', `/api/signup/${token(t)}`, { name, password }),
  createSignupLink: () => request<{ path: string; days: number }>('POST', '/api/admin/signup-links', {}),
  accounts: () => request<Array<Account & { created: string }>>('GET', '/api/admin/accounts'),
  /** The server's own daily backups: when the last one was written and how many days are kept. */
  backups: () => request<{ enabled: boolean; last: { day: string; at: string } | null; keep: number }>('GET', '/api/admin/backups'),
  setAccountPassword: (id: string, password: string) => request<{ ok: true }>('POST', `/api/admin/accounts/${encodeURIComponent(id)}/password`, { password }),
  createCampaign: (input: { name: string; description: string; packs?: string[]; terms?: Terms } & Preset) =>
    request<{ id: string }>('POST', '/api/campaigns', input),
  updateCampaign: (id: string, change: { name?: string; description?: string; archived?: boolean }) =>
    request<{ ok: true }>('PATCH', `/api/campaigns/${encodeURIComponent(id)}`, change),
}

// ── The open campaign ─────────────────────────────────────────────────────────

let campaign = { id: '', name: '' }
/** The campaign this page shows (set once from the address /c/<id>). */
export function enterCampaign(id: string, name: string) {
  campaign = { id, name }
}
export const currentCampaign = () => campaign
/** Path of a route of the open campaign: inCampaign('/images/x') → /api/c/<id>/images/x (also for <img src>). */
export const inCampaign = (path: string) => `/api/c/${encodeURIComponent(campaign.id)}${path}`

/** The routes of the open campaign. */
export const api = {
  invitePlayer: (name: string) => request<{ id: string; name: string; path: string }>('POST', inCampaign('/gm/players'), { name }),
  revokePlayer: (id: string) => request<{ ok: true }>('POST', inCampaign(`/gm/players/${encodeURIComponent(id)}/revoke`), {}),
  /** Workshop: save several maps/encounters at once (`daten: null` = delete). */
  saveContent: (
    changes: Array<{
      kind: 'classes' | 'maps' | 'encounters' | 'scenes' | 'abilities' | 'combatArts' | 'characters' | 'enemies' | 'categories'
      id: string
      data: unknown | null
    }>,
  ) => request<{ ok: true }>('POST', inCampaign('/gm/content'), { changes }),
  /** Exchange (E-141): download content as a file (dependencies come along automatically). */
  exportContent: async (selection: Array<{ kind: string; id: string }> | undefined, images: boolean): Promise<{ blob: Blob; name: string }> => {
    const res = await fetch(inCampaign('/gm/content/export'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ selection, images }),
    })
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'faden-content.json'
    return { blob: await res.blob(), name }
  },
  /** Store an own plugin (`check`: only check it). A rule script that does not load comes back as `scriptError`. */
  savePlugin: (id: string, plugin: unknown, check = false) =>
    request<{ ok: true; scriptError?: string; actions?: Array<{ id: string; name: string }> }>(
      'PUT',
      inCampaign(`/gm/plugins/${encodeURIComponent(id)}${check ? '?check=1' : ''}`),
      plugin,
    ),
  deletePlugin: (id: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/plugins/${encodeURIComponent(id)}`)),
  /** Rule packs and the campaign's own names. */
  saveRules: (packs: string[], terms: Terms) => request<{ ok: true }>('PUT', inCampaign('/gm/rules'), { packs, terms }),
  /** Exchange (E-141): without `uebernehmen` only preview and validation. */
  importContent: (file: unknown, selection?: string[], take = false) =>
    request<ImportResponse>('POST', inCampaign('/gm/content/import'), { file, ...(selection ? { selection } : {}), take }),
  deleteScene: (id: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/scenes/${encodeURIComponent(id)}`)),
  deleteMap: (id: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/maps/${encodeURIComponent(id)}`)),
  deleteEncounter: (id: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/encounters/${encodeURIComponent(id)}`)),
  /** Upload music (raw data, E-75). The server checks the format itself. */
  uploadMusic: async (file: File, name: string, list: string, duration: number) => {
    const q = new URLSearchParams({ name, list, duration: String(Math.round(duration * 10) / 10) })
    const res = await fetch(inCampaign(`/gm/music?${q}`), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    return json
  },
  changeMusic: (id: string, p: { name?: string; list?: string; pos?: number }) =>
    request<{ ok: true }>('POST', inCampaign(`/gm/music/${encodeURIComponent(id)}`), p),
  deleteMusic: (id: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/music/${encodeURIComponent(id)}`)),
  /** Image for the combat scene (E-81). Key "figur_<id>" or "gegner_<vorlage>". */
  uploadImage: async (key: string, file: File) => {
    const res = await fetch(inCampaign(`/images/${encodeURIComponent(key)}`), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('image/') ? file.type : 'image/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
  },
  deleteImage: (key: string) => request<{ ok: true }>('DELETE', inCampaign(`/images/${encodeURIComponent(key)}`)),
  sounds: () => request<Array<{ file: string; sound: string; v: number }>>('GET', inCampaign('/sounds')),
  critAnimations: () => request<CritAnimationsResponse>('GET', inCampaign('/crit-animations')),
  saveCritAnimations: (animations: CritAnimations) => request<{ ok: true }>('PUT', inCampaign('/gm/crit-animations'), animations),
  uploadCritAnimationImage: async (id: string, file: File) => {
    const res = await fetch(inCampaign(`/gm/crit-animations/images/${encodeURIComponent(id)}`), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('image/') ? file.type : 'image/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    return json
  },
  deleteCritAnimationImage: (id: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/crit-animations/images/${encodeURIComponent(id)}`)),
  uploadSound: async (sound: string, file: File) => {
    const res = await fetch(inCampaign(`/gm/sounds/${encodeURIComponent(sound)}`), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    return json
  },
  deleteSound: (sound: string) => request<{ ok: true }>('DELETE', inCampaign(`/gm/sounds/${encodeURIComponent(sound)}`)),
  newLink: (id: string) => request<{ id: string; name: string; path: string }>('POST', inCampaign(`/gm/players/${encodeURIComponent(id)}/new-link`), {}),
}
