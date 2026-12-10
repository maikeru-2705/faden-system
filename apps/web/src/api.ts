/** Kleine Helfer für die HTTP-API des Servers. */
import type { KritAnimationen, KritAnimationenAntwort } from '@faden/shared'

export interface Ich {
  rolle: 'sl' | 'spieler'
  id: string | null
  name: string
}

export class ApiFehler extends Error {
  constructor(
    public status: number,
    message: string,
    /** Einzelne Prüffehler (Werkstatt). */
    public probleme: string[] = [],
  ) {
    super(message)
  }
}

async function anfrage<T>(methode: 'GET' | 'POST' | 'PUT' | 'DELETE', pfad: string, body?: unknown): Promise<T> {
  const res = await fetch(pfad, {
    method: methode,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  if (!res.ok) {
    const probleme = Array.isArray(json.probleme) ? (json.probleme as string[]) : []
    throw new ApiFehler(res.status, typeof json.fehler === 'string' ? json.fehler : `Fehler ${res.status}`, probleme)
  }
  return json as T
}

export interface ImportZeile {
  art: string
  id: string
  name: string
  status: 'neu' | 'vorhanden' | 'gleich'
  bilder: number
}
export interface ImportAntwort {
  vorschau?: ImportZeile[]
  auswahl?: string[]
  pruefung?: { ok: boolean; fehler?: string; probleme?: string[] }
  ok?: boolean
  uebernommen?: number
  bildFehler?: string[]
}

export const api = {
  ich: () => anfrage<Ich>('GET', '/api/ich'),
  status: () => anfrage<{ slEingerichtet: boolean }>('GET', '/api/status'),
  slAnmelden: (passwort: string) => anfrage<Ich>('POST', '/api/sl/anmelden', { passwort }),
  abmelden: () => anfrage<{ ok: true }>('POST', '/api/abmelden', {}),
  einladungAnnehmen: (token: string, name?: string) => anfrage<Ich>('POST', '/api/einladung', { token, ...(name ? { name } : {}) }),
  spielerEinladen: (name: string) => anfrage<{ id: string; name: string; pfad: string }>('POST', '/api/sl/spieler', { name }),
  spielerWiderrufen: (id: string) => anfrage<{ ok: true }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/widerrufen`, {}),
  /** Werkstatt: mehrere Karten/Begegnungen auf einmal speichern (`daten: null` = löschen). */
  inhalteSpeichern: (
    aenderungen: Array<{
      art: 'karten' | 'begegnungen' | 'szenen' | 'faehigkeiten' | 'kampfkuenste' | 'figuren' | 'gegner' | 'kategorien'
      id: string
      daten: unknown | null
    }>,
  ) => anfrage<{ ok: true }>('POST', '/api/sl/inhalte', { aenderungen }),
  /** Austausch (E-141): Inhalte als Datei herunterladen (Abhängigkeiten kommen von selbst mit). */
  inhalteExport: async (auswahl: Array<{ art: string; id: string }> | undefined, bilder: boolean): Promise<{ blob: Blob; name: string }> => {
    const res = await fetch('/api/sl/inhalte/export', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ auswahl, bilder }),
    })
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { fehler?: string }
      throw new ApiFehler(res.status, json.fehler ?? `Fehler ${res.status}`)
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'faden-inhalte.json'
    return { blob: await res.blob(), name }
  },
  /** Austausch (E-141): ohne `uebernehmen` nur Vorschau und Prüfung. */
  inhalteImport: (datei: unknown, auswahl?: string[], uebernehmen = false) =>
    anfrage<ImportAntwort>('POST', '/api/sl/inhalte/import', { datei, ...(auswahl ? { auswahl } : {}), uebernehmen }),
  szeneLoeschen: (id: string) => anfrage<{ ok: true }>('DELETE', `/api/sl/szenen/${encodeURIComponent(id)}`),
  karteLoeschen: (id: string) => anfrage<{ ok: true }>('DELETE', `/api/sl/karten/${encodeURIComponent(id)}`),
  begegnungLoeschen: (id: string) => anfrage<{ ok: true }>('DELETE', `/api/sl/begegnungen/${encodeURIComponent(id)}`),
  /** Musik hochladen (Rohdaten, E-75). Der Server prüft das Format selbst. */
  musikHochladen: async (datei: File, name: string, liste: string, dauer: number) => {
    const q = new URLSearchParams({ name, liste, dauer: String(Math.round(dauer * 10) / 10) })
    const res = await fetch(`/api/sl/musik?${q}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': datei.type.startsWith('audio/') ? datei.type : 'audio/x-unbekannt' },
      body: datei,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiFehler(res.status, json.fehler ?? `Fehler ${res.status}`)
    return json
  },
  musikAendern: (id: string, p: { name?: string; liste?: string; pos?: number }) => anfrage<{ ok: true }>('POST', `/api/sl/musik/${encodeURIComponent(id)}`, p),
  musikLoeschen: (id: string) => anfrage<{ ok: true }>('DELETE', `/api/sl/musik/${encodeURIComponent(id)}`),
  /** Bild für die Kampfszene (E-81). Schlüssel „figur_<id>“ oder „gegner_<vorlage>“. */
  bildHochladen: async (schluessel: string, datei: File) => {
    const res = await fetch(`/api/bilder/${encodeURIComponent(schluessel)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': datei.type.startsWith('image/') ? datei.type : 'image/x-unbekannt' },
      body: datei,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiFehler(res.status, json.fehler ?? `Fehler ${res.status}`)
  },
  bildLoeschen: (schluessel: string) => anfrage<{ ok: true }>('DELETE', `/api/bilder/${encodeURIComponent(schluessel)}`),
  klaenge: () => anfrage<Array<{ datei: string; klang: string; v: number }>>('GET', '/api/klaenge'),
  kritAnimationen: () => anfrage<KritAnimationenAntwort>('GET', '/api/krit-animationen'),
  kritAnimationenSpeichern: (animationen: KritAnimationen) => anfrage<{ ok: true }>('PUT', '/api/sl/krit-animationen', animationen),
  kritAnimationsBildHochladen: async (id: string, datei: File) => {
    const res = await fetch(`/api/sl/krit-animationen/bilder/${encodeURIComponent(id)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': datei.type.startsWith('image/') ? datei.type : 'image/x-unbekannt' },
      body: datei,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiFehler(res.status, json.fehler ?? `Fehler ${res.status}`)
    return json
  },
  kritAnimationsBildLoeschen: (id: string) => anfrage<{ ok: true }>('DELETE', `/api/sl/krit-animationen/bilder/${encodeURIComponent(id)}`),
  klangHochladen: async (klang: string, datei: File) => {
    const res = await fetch(`/api/sl/klaenge/${encodeURIComponent(klang)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': datei.type.startsWith('audio/') ? datei.type : 'audio/x-unbekannt' },
      body: datei,
    })
    const json = (await res.json().catch(() => ({}))) as { fehler?: string }
    if (!res.ok) throw new ApiFehler(res.status, json.fehler ?? `Fehler ${res.status}`)
    return json
  },
  klangLoeschen: (klang: string) => anfrage<{ ok: true }>('DELETE', `/api/sl/klaenge/${encodeURIComponent(klang)}`),
  neuerLink: (id: string) => anfrage<{ id: string; name: string; pfad: string }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/neuer-link`, {}),
}
