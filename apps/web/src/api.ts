/** Kleine Helfer für die HTTP-API des Servers. */

export interface Ich {
  rolle: 'sl' | 'spieler'
  id: string | null
  name: string
}

export class ApiFehler extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

async function anfrage<T>(methode: 'GET' | 'POST', pfad: string, body?: unknown): Promise<T> {
  const res = await fetch(pfad, {
    method: methode,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  if (!res.ok) throw new ApiFehler(res.status, typeof json.fehler === 'string' ? json.fehler : `Fehler ${res.status}`)
  return json as T
}

export const api = {
  ich: () => anfrage<Ich>('GET', '/api/ich'),
  status: () => anfrage<{ slEingerichtet: boolean }>('GET', '/api/status'),
  slAnmelden: (passwort: string) => anfrage<Ich>('POST', '/api/sl/anmelden', { passwort }),
  abmelden: () => anfrage<{ ok: true }>('POST', '/api/abmelden', {}),
  einladungAnnehmen: (token: string, name?: string) => anfrage<Ich>('POST', '/api/einladung', { token, ...(name ? { name } : {}) }),
  spielerEinladen: (name: string) => anfrage<{ id: string; name: string; pfad: string }>('POST', '/api/sl/spieler', { name }),
  spielerWiderrufen: (id: string) => anfrage<{ ok: true }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/widerrufen`, {}),
  neuerLink: (id: string) => anfrage<{ id: string; name: string; pfad: string }>('POST', `/api/sl/spieler/${encodeURIComponent(id)}/neuer-link`, {}),
}
