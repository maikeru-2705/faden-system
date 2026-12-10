/**
 * Musik am Tisch (E-75 bis E-77): gemeinsamer Abspielzustand. Kein Spielstand – steht nicht im Protokoll.
 */

export interface MusikTitel {
  id: string
  name: string
  /** Liste, z. B. „Kampf“, „Boss“, „Erkundung“. */
  liste: string
  /** Länge in Sekunden (beim Hochladen im Browser gemessen; 0 = unbekannt). */
  dauer: number
  /** Reihenfolge innerhalb der Liste. */
  pos: number
  mime: string
  groesse: number
}

export type Wiederholen = 'liste' | 'titel' | 'aus'

export interface MusikZustand {
  /** Laufender oder pausierter Titel. */
  titel: string | null
  /** Serverzeit in ms, zu der der Titel bei Position 0 gestartet wäre. null = pausiert/gestoppt. */
  start: number | null
  /** Position in Sekunden, solange pausiert. */
  position: number
  wiederholen: Wiederholen
  zufall: boolean
}

export const stilleMusik = (): MusikZustand => ({ titel: null, start: null, position: 0, wiederholen: 'liste', zufall: false })

/** Position in Sekunden zur Serverzeit `jetzt` (ms). */
export function musikPosition(z: MusikZustand, jetzt: number): number {
  return z.start === null ? z.position : Math.max(0, (jetzt - z.start) / 1000)
}

export type MusikAktion =
  | { art: 'spielen'; titel: string }
  | { art: 'pause' }
  | { art: 'fortsetzen' }
  | { art: 'naechster' }
  | { art: 'stopp' }
  | { art: 'springen'; position: number }
  | { art: 'wiederholen'; modus: Wiederholen }
  | { art: 'zufall'; an: boolean }

/** Was nach dem Ende eines Titels kommt (null = Schluss). `zufall` bekommt eine Zahl 0–1 von außen. */
export function naechsterTitel(
  liste: MusikTitel[],
  aktuell: MusikTitel,
  z: Pick<MusikZustand, 'wiederholen' | 'zufall'>,
  zufallswert: number,
  ende: boolean,
): MusikTitel | null {
  if (ende && z.wiederholen === 'titel') return aktuell
  const gleiche = liste.filter((t) => t.liste === aktuell.liste).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))
  if (z.zufall && gleiche.length > 1) {
    const andere = gleiche.filter((t) => t.id !== aktuell.id)
    return andere[Math.min(andere.length - 1, Math.floor(zufallswert * andere.length))]!
  }
  const i = gleiche.findIndex((t) => t.id === aktuell.id)
  const next = gleiche[i + 1]
  if (next) return next
  return z.wiederholen === 'aus' && ende ? null : (gleiche[0] ?? null)
}
