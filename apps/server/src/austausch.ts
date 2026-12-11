/**
 * Inhalte austauschen (E-141): Export als eine JSON-Datei (optional mit Bildern), Import mit Vorschau.
 * Abhängigkeiten kommen von selbst mit: eine Begegnung bringt ihre Karte und Gegnervorlagen, Figuren und
 * Vorlagen ihre Kategorie und eigenen Fähigkeiten/Techniken, Beschwörer die gerufene Vorlage.
 */
import { OWN_PREFIX, type Content } from '@faden/content'
import { ID_PATTERN, CONTENT_KINDS, emptyContent, type ContentKind, type ContentFiles } from '@faden/content/dateien'

export const EXCHANGE_FORMAT = 'faden-inhalte'
export const EXCHANGE_VERSION = 1

export interface Exchange {
  format: typeof EXCHANGE_FORMAT
  version: number
  erstellt: string
  inhalte: ContentFiles
  /** Bildschlüssel → data-URL (base64). */
  bilder?: Record<string, string>
}

export interface Entry {
  art: ContentKind
  id: string
}

const key = (e: Entry) => `${e.art}:${e.id}`

/** Alle Texte in einem Wert (tief), um Verweise zu finden. */
function texts(x: unknown, out = new Set<string>()): Set<string> {
  if (typeof x === 'string') out.add(x)
  else if (Array.isArray(x)) for (const y of x) texts(y, out)
  else if (x && typeof x === 'object') for (const y of Object.values(x)) texts(y, out)
  return out
}

/** Auswahl plus alles, was sie braucht. */
export function withDependencies(c: Content, selection: Entry[]): Entry[] {
  const inside = new Map<string, Entry>()
  const open = [...selection]
  const add = (kind: ContentKind, id: string) => {
    if ((c[kind] as ReadonlyMap<string, unknown>).has(id) && !inside.has(`${kind}:${id}`)) open.push({ art: kind, id })
  }
  const summoned = (fid: string) => {
    for (const fx of c.faehigkeiten.get(fid)?.effekte ?? []) if (fx.typ === 'phase' && fx.beschwoeren) add('gegner', fx.beschwoeren.vorlage)
  }
  while (open.length) {
    const e = open.pop()!
    if (inside.has(key(e))) continue
    const x = (c[e.art] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
    if (!x) continue
    // Eingebaute Fähigkeiten und Techniken gehören zum System, nicht in den Austausch
    if ((e.art === 'faehigkeiten' || e.art === 'kampfkuenste') && !e.id.startsWith(OWN_PREFIX)) continue
    inside.set(key(e), e)
    const t = texts(x)
    t.delete(e.id)
    if (e.art === 'begegnungen') {
      add('karten', String(x.karte))
      for (const s of t) if (c.gegner.has(s)) add('gegner', s)
    }
    if (e.art === 'figuren' || e.art === 'gegner') {
      add('kategorien', String(x.kategorie))
      for (const s of t) {
        if (!s.startsWith(OWN_PREFIX)) continue
        add('faehigkeiten', s)
        add('kampfkuenste', s)
      }
    }
    if (e.art === 'gegner') for (const fid of (x.faehigkeiten as string[] | undefined) ?? []) summoned(fid)
    if (e.art === 'faehigkeiten') summoned(e.id)
  }
  return [...inside.values()].sort((a, b) => CONTENT_KINDS.indexOf(a.art) - CONTENT_KINDS.indexOf(b.art) || a.id.localeCompare(b.id))
}

/** Alles, was die SL angelegt hat (eingebaute Fähigkeiten/Techniken nicht). */
export function allEntries(c: Content): Entry[] {
  return CONTENT_KINDS.flatMap((kind) =>
    [...(c[kind] as ReadonlyMap<string, { id: string }>).keys()]
      .filter((id) => (kind !== 'faehigkeiten' && kind !== 'kampfkuenste') || id.startsWith(OWN_PREFIX))
      .map((id) => ({ art: kind, id })),
  )
}

/** Bildschlüssel, die zu einem Eintrag gehören. */
export function imageKey(e: Entry): string[] {
  switch (e.art) {
    case 'figuren':
      return [`figur_${e.id}`, `krit_figur_${e.id}`]
    case 'gegner':
      return [`gegner_${e.id}`, `krit_gegner_${e.id}`]
    case 'karten':
      return [`karte_${e.id}`]
    case 'szenen':
      return [`szene_${e.id}`]
    default:
      return []
  }
}

export function exportContent(c: Content, entries: Entry[]): Exchange {
  const content = emptyContent()
  for (const e of entries) {
    const x = (c[e.art] as ReadonlyMap<string, unknown>).get(e.id)
    if (x) content[e.art].push(x)
  }
  return { format: EXCHANGE_FORMAT, version: EXCHANGE_VERSION, erstellt: new Date().toISOString(), inhalte: content }
}

/** Prüft die Hülle einer Austauschdatei; gibt die Einträge mit Daten zurück oder einen Fehlertext. */
export function readExchange(raw: unknown): { eintraege: Array<Entry & { daten: Record<string, unknown> }>; bilder: Record<string, string> } | string {
  const a = raw as Partial<Exchange> | null
  if (!a || typeof a !== 'object' || a.format !== EXCHANGE_FORMAT) return 'Das ist keine Inhalte-Datei der Plattform.'
  if (typeof a.version !== 'number' || a.version > EXCHANGE_VERSION) return 'Diese Datei stammt aus einer neueren Version der Plattform.'
  if (!a.inhalte || typeof a.inhalte !== 'object') return 'Die Datei enthält keine Inhalte.'
  const entries: Array<Entry & { daten: Record<string, unknown> }> = []
  for (const kind of CONTENT_KINDS) {
    const list = (a.inhalte as Partial<ContentFiles>)[kind] ?? []
    if (!Array.isArray(list)) return `„${kind}“ ist keine Liste.`
    for (const data of list) {
      const id = (data as { id?: unknown } | null)?.id
      if (!data || typeof data !== 'object' || Array.isArray(data) || typeof id !== 'string' || !ID_PATTERN.test(id))
        return `Ein Eintrag in „${kind}“ hat keine gültige ID.`
      if ((kind === 'faehigkeiten' || kind === 'kampfkuenste') && !id.startsWith(OWN_PREFIX))
        return `„${id}“: Eigene Fähigkeiten und Techniken beginnen mit „${OWN_PREFIX}“.`
      entries.push({ art: kind, id, daten: data as Record<string, unknown> })
    }
  }
  const images: Record<string, string> = {}
  for (const [k, v] of Object.entries(a.bilder ?? {})) if (typeof v === 'string') images[k] = v
  return { eintraege: entries, bilder: images }
}

/** data-URL → Bytes (nur Bilder). */
export function dataUrlBytes(url: string): Buffer | null {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(url)
  return m ? Buffer.from(m[2]!, 'base64') : null
}

export const displayName = (x: Record<string, unknown> | undefined, id: string) => String(x?.name ?? x?.titel ?? id)
