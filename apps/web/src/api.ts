/** Kleine Helfer für die HTTP-API des Servers. */
import type { CritAnimations, CritAnimationsResponse } from '@faden/shared'

export interface Me {
  rolle: 'sl' | 'spieler'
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
    const problemList = Array.isArray(json.probleme) ? (json.probleme as string[]) : []
    throw new ApiError(res.status, typeof json.fehler === 'string' ? json.fehler : `Fehler ${res.status}`, problemList)
  }
  return json as T
}

export interface ImportRow {
  art: string
  id: string
  name: string
  status: 'neu' | 'vorhanden' | 'gleich'
  bilder: number
}
export interface ImportResponse {
  vorschau?: ImportRow[]
  auswahl?: string[]
  pruefung?: { ok: boolean; fehler?: string; probleme?: string[] }
  ok?: boolean
  uebernommen?: number
  bildFehler?: string[]
}

export const api = {
  ich: () => request<Me>('GET', '/api/ich'),
  status: () => request<{ slEingerichtet: boolean }>('GET', '/api/status'),
  slAnmelden: (password: string) => request<Me>('POST', '/api/sl/anmelden', { passwort: password }),
  abmelden: () => request<{ ok: true }>('POST', '/api/abmelden', {}),
  einladungAnnehmen: (token: string, name?: string) => request<Me>('POST', '/api/einladung', { token, ...(name ? { name } : {}) }),
  spielerEinladen: (name: string) => request<{ id: string; name: string; pfad: string }>('POST', '/api/sl/spieler', { name }),
  spielerWiderrufen: (id: string) => request<{ ok: true }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/widerrufen`, {}),
  /** Werkstatt: mehrere Karten/Begegnungen auf einmal speichern (`daten: null` = löschen). */
  inhalteSpeichern: (
    changes: Array<{
      art: 'karten' | 'begegnungen' | 'szenen' | 'faehigkeiten' | 'kampfkuenste' | 'figuren' | 'gegner' | 'kategorien'
      id: string
      daten: unknown | null
    }>,
  ) => request<{ ok: true }>('POST', '/api/sl/inhalte', { aenderungen: changes }),
  /** Austausch (E-141): Inhalte als Datei herunterladen (Abhängigkeiten kommen von selbst mit). */
  inhalteExport: async (selection: Array<{ art: string; id: string }> | undefined, images: boolean): Promise<{ blob: Blob; name: string }> => {
    const res = await fetch('/api/sl/inhalte/export', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ auswahl: selection, bilder: images }),
    })
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { fehler?: string }
      throw new ApiError(res.status, json.fehler ?? `Fehler ${res.status}`)
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'faden-inhalte.json'
    return { blob: await res.blob(), name }
  },
  /** Austausch (E-141): ohne `uebernehmen` nur Vorschau und Prüfung. */
  inhalteImport: (file: unknown, selection?: string[], take = false) =>
    request<ImportResponse>('POST', '/api/sl/inhalte/import', { datei: file, ...(selection ? { auswahl: selection } : {}), uebernehmen: take }),
  szeneLoeschen: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/szenen/${encodeURIComponent(id)}`),
  karteLoeschen: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/karten/${encodeURIComponent(id)}`),
  begegnungLoeschen: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/begegnungen/${encodeURIComponent(id)}`),
  /** Musik hochladen (Rohdaten, E-75). Der Server prüft das Format selbst. */
  musikHochladen: async (file: File, name: string, list: string, duration: number) => {
    const q = new URLSearchParams({ name, liste: list, dauer: String(Math.round(duration * 10) / 10) })
    const res = await fetch(`/api/sl/musik?${q}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiError(res.status, json.fehler ?? `Fehler ${res.status}`)
    return json
  },
  musikAendern: (id: string, p: { name?: string; liste?: string; pos?: number }) => request<{ ok: true }>('POST', `/api/sl/musik/${encodeURIComponent(id)}`, p),
  musikLoeschen: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/musik/${encodeURIComponent(id)}`),
  /** Bild für die Kampfszene (E-81). Schlüssel „figur_<id>“ oder „gegner_<vorlage>“. */
  bildHochladen: async (key: string, file: File) => {
    const res = await fetch(`/api/bilder/${encodeURIComponent(key)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('image/') ? file.type : 'image/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiError(res.status, json.fehler ?? `Fehler ${res.status}`)
  },
  bildLoeschen: (key: string) => request<{ ok: true }>('DELETE', `/api/bilder/${encodeURIComponent(key)}`),
  klaenge: () => request<Array<{ datei: string; klang: string; v: number }>>('GET', '/api/klaenge'),
  kritAnimationen: () => request<CritAnimationsResponse>('GET', '/api/krit-animationen'),
  kritAnimationenSpeichern: (animations: CritAnimations) => request<{ ok: true }>('PUT', '/api/sl/krit-animationen', animations),
  kritAnimationsBildHochladen: async (id: string, file: File) => {
    const res = await fetch(`/api/sl/krit-animationen/bilder/${encodeURIComponent(id)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('image/') ? file.type : 'image/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiError(res.status, json.fehler ?? `Fehler ${res.status}`)
    return json
  },
  kritAnimationsBildLoeschen: (id: string) => request<{ ok: true }>('DELETE', `/api/sl/krit-animationen/bilder/${encodeURIComponent(id)}`),
  klangHochladen: async (sound: string, file: File) => {
    const res = await fetch(`/api/sl/klaenge/${encodeURIComponent(sound)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/x-unbekannt' },
      body: file,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiError(res.status, json.fehler ?? `Fehler ${res.status}`)
    return json
  },
  klangLoeschen: (sound: string) => request<{ ok: true }>('DELETE', `/api/sl/klaenge/${encodeURIComponent(sound)}`),
  neuerLink: (id: string) => request<{ id: string; name: string; pfad: string }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/neuer-link`, {}),
}
