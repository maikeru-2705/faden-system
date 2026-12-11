/** Kleine Helfer für die HTTP-API des Servers. */
import type { CritAnimations, CritAnimationsResponse, ImportStatus } from '@faden/shared'

export interface Me {
  role: 'gm' | 'player'
  id: string | null
  name: string
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Einzelne Prüffehler (Werkstatt). */
    public problemList: string[] = [],
  ) {
    super(message)
  }
}

async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: method,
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
  ok?: boolean
  taken?: number
  imageError?: string[]
}

export const api = {
  me: () => request<Me>('GET', '/api/ich'),
  status: () => request<{ gmSetUp: boolean }>('GET', '/api/status'),
  gmLogin: (password: string) => request<Me>('POST', '/api/sl/anmelden', { password: password }),
  logout: () => request<{ ok: true }>('POST', '/api/abmelden', {}),
  acceptInvitation: (token: string, name?: string) => request<Me>('POST', '/api/einladung', { token, ...(name ? { name } : {}) }),
  invitePlayer: (name: string) => request<{ id: string; name: string; path: string }>('POST', '/api/sl/spieler', { name }),
  revokePlayer: (id: string) => request<{ ok: true }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/widerrufen`, {}),
  /** Werkstatt: mehrere Karten/Begegnungen auf einmal speichern (`daten: null` = löschen). */
  saveContent: (
    changes: Array<{
      kind: 'maps' | 'encounters' | 'scenes' | 'abilities' | 'combatArts' | 'characters' | 'enemies' | 'categories'
      id: string
      data: unknown | null
    }>,
  ) => request<{ ok: true }>('POST', '/api/sl/inhalte', { changes: changes }),
  /** Austausch (E-141): Inhalte als Datei herunterladen (Abhängigkeiten kommen von selbst mit). */
  exportContent: async (selection: Array<{ kind: string; id: string }> | undefined, images: boolean): Promise<{ blob: Blob; name: string }> => {
    const res = await fetch('/api/sl/inhalte/export', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ selection: selection, images: images }),
    })
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'faden-inhalte.json'
    return { blob: await res.blob(), name }
  },
  /** Austausch (E-141): ohne `uebernehmen` nur Vorschau und Prüfung. */
  importContent: (file: unknown, selection?: string[], take = false) =>
    request<ImportResponse>('POST', '/api/sl/inhalte/import', { file: file, ...(selection ? { selection: selection } : {}), take: take }),
  deleteScene: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/szenen/${encodeURIComponent(id)}`),
  deleteMap: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/karten/${encodeURIComponent(id)}`),
  deleteEncounter: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/begegnungen/${encodeURIComponent(id)}`),
  /** Musik hochladen (Rohdaten, E-75). Der Server prüft das Format selbst. */
  uploadMusic: async (file: File, name: string, list: string, duration: number) => {
    const q = new URLSearchParams({ name, list, duration: String(Math.round(duration * 10) / 10) })
    const res = await fetch(`/api/sl/musik?${q}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    return json
  },
  changeMusic: (id: string, p: { name?: string; list?: string; pos?: number }) => request<{ ok: true }>('POST', `/api/sl/musik/${encodeURIComponent(id)}`, p),
  deleteMusic: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/musik/${encodeURIComponent(id)}`),
  /** Bild für die Kampfszene (E-81). Schlüssel „figur_<id>“ oder „gegner_<vorlage>“. */
  uploadImage: async (key: string, file: File) => {
    const res = await fetch(`/api/bilder/${encodeURIComponent(key)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('image/') ? file.type : 'image/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
  },
  deleteImage: (key: string) => request<{ ok: true }>('DELETE', `/api/bilder/${encodeURIComponent(key)}`),
  sounds: () => request<Array<{ file: string; sound: string; v: number }>>('GET', '/api/klaenge'),
  critAnimations: () => request<CritAnimationsResponse>('GET', '/api/krit-animationen'),
  saveCritAnimations: (animations: CritAnimations) => request<{ ok: true }>('PUT', '/api/sl/krit-animationen', animations),
  uploadCritAnimationImage: async (id: string, file: File) => {
    const res = await fetch(`/api/sl/krit-animationen/bilder/${encodeURIComponent(id)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('image/') ? file.type : 'image/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    return json
  },
  deleteCritAnimationImage: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/krit-animationen/bilder/${encodeURIComponent(id)}`),
  uploadSound: async (sound: string, file: File) => {
    const res = await fetch(`/api/sl/klaenge/${encodeURIComponent(sound)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new ApiError(res.status, json.error ?? `Fehler ${res.status}`)
    return json
  },
  deleteSound: (sound: string) => request<{ ok: true }>('DELETE', `/api/sl/klaenge/${encodeURIComponent(sound)}`),
  newLink: (id: string) => request<{ id: string; name: string; path: string }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/neuer-link`, {}),
}
