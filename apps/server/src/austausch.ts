/**
 * Inhalte austauschen (E-141): Export als eine JSON-Datei (optional mit Bildern), Import mit Vorschau.
 * Abhängigkeiten kommen von selbst mit: eine Begegnung bringt ihre Karte und Gegnervorlagen, Figuren und
 * Vorlagen ihre Kategorie und eigenen Fähigkeiten/Techniken, Beschwörer die gerufene Vorlage.
 */
import { EIGEN_PRAEFIX, type Content } from '@faden/content'
import { ID_MUSTER, INHALT_ARTEN, leereInhalte, type InhaltArt, type Inhalte } from '@faden/content/dateien'

export const AUSTAUSCH_FORMAT = 'faden-inhalte'
export const AUSTAUSCH_VERSION = 1

export interface Austausch {
  format: typeof AUSTAUSCH_FORMAT
  version: number
  erstellt: string
  inhalte: Inhalte
  /** Bildschlüssel → data-URL (base64). */
  bilder?: Record<string, string>
}

export interface Eintrag {
  art: InhaltArt
  id: string
}

const schluessel = (e: Eintrag) => `${e.art}:${e.id}`

/** Alle Texte in einem Wert (tief), um Verweise zu finden. */
function texte(x: unknown, out = new Set<string>()): Set<string> {
  if (typeof x === 'string') out.add(x)
  else if (Array.isArray(x)) for (const y of x) texte(y, out)
  else if (x && typeof x === 'object') for (const y of Object.values(x)) texte(y, out)
  return out
}

/** Auswahl plus alles, was sie braucht. */
export function mitAbhaengigkeiten(c: Content, auswahl: Eintrag[]): Eintrag[] {
  const drin = new Map<string, Eintrag>()
  const offen = [...auswahl]
  const dazu = (art: InhaltArt, id: string) => {
    if ((c[art] as ReadonlyMap<string, unknown>).has(id) && !drin.has(`${art}:${id}`)) offen.push({ art, id })
  }
  const beschwoert = (fid: string) => {
    for (const fx of c.faehigkeiten.get(fid)?.effekte ?? []) if (fx.typ === 'phase' && fx.beschwoeren) dazu('gegner', fx.beschwoeren.vorlage)
  }
  while (offen.length) {
    const e = offen.pop()!
    if (drin.has(schluessel(e))) continue
    const x = (c[e.art] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
    if (!x) continue
    // Eingebaute Fähigkeiten und Techniken gehören zum System, nicht in den Austausch
    if ((e.art === 'faehigkeiten' || e.art === 'kampfkuenste') && !e.id.startsWith(EIGEN_PRAEFIX)) continue
    drin.set(schluessel(e), e)
    const t = texte(x)
    t.delete(e.id)
    if (e.art === 'begegnungen') {
      dazu('karten', String(x.karte))
      for (const s of t) if (c.gegner.has(s)) dazu('gegner', s)
    }
    if (e.art === 'figuren' || e.art === 'gegner') {
      dazu('kategorien', String(x.kategorie))
      for (const s of t) {
        if (!s.startsWith(EIGEN_PRAEFIX)) continue
        dazu('faehigkeiten', s)
        dazu('kampfkuenste', s)
      }
    }
    if (e.art === 'gegner') for (const fid of (x.faehigkeiten as string[] | undefined) ?? []) beschwoert(fid)
    if (e.art === 'faehigkeiten') beschwoert(e.id)
  }
  return [...drin.values()].sort((a, b) => INHALT_ARTEN.indexOf(a.art) - INHALT_ARTEN.indexOf(b.art) || a.id.localeCompare(b.id))
}

/** Alles, was die SL angelegt hat (eingebaute Fähigkeiten/Techniken nicht). */
export function alleEintraege(c: Content): Eintrag[] {
  return INHALT_ARTEN.flatMap((art) =>
    [...(c[art] as ReadonlyMap<string, { id: string }>).keys()]
      .filter((id) => (art !== 'faehigkeiten' && art !== 'kampfkuenste') || id.startsWith(EIGEN_PRAEFIX))
      .map((id) => ({ art, id })),
  )
}

/** Bildschlüssel, die zu einem Eintrag gehören. */
export function bildSchluessel(e: Eintrag): string[] {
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

export function exportieren(c: Content, eintraege: Eintrag[]): Austausch {
  const inhalte = leereInhalte()
  for (const e of eintraege) {
    const x = (c[e.art] as ReadonlyMap<string, unknown>).get(e.id)
    if (x) inhalte[e.art].push(x)
  }
  return { format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, erstellt: new Date().toISOString(), inhalte }
}

/** Prüft die Hülle einer Austauschdatei; gibt die Einträge mit Daten zurück oder einen Fehlertext. */
export function austauschLesen(roh: unknown): { eintraege: Array<Eintrag & { daten: Record<string, unknown> }>; bilder: Record<string, string> } | string {
  const a = roh as Partial<Austausch> | null
  if (!a || typeof a !== 'object' || a.format !== AUSTAUSCH_FORMAT) return 'Das ist keine Inhalte-Datei der Plattform.'
  if (typeof a.version !== 'number' || a.version > AUSTAUSCH_VERSION) return 'Diese Datei stammt aus einer neueren Version der Plattform.'
  if (!a.inhalte || typeof a.inhalte !== 'object') return 'Die Datei enthält keine Inhalte.'
  const eintraege: Array<Eintrag & { daten: Record<string, unknown> }> = []
  for (const art of INHALT_ARTEN) {
    const liste = (a.inhalte as Partial<Inhalte>)[art] ?? []
    if (!Array.isArray(liste)) return `„${art}“ ist keine Liste.`
    for (const daten of liste) {
      const id = (daten as { id?: unknown } | null)?.id
      if (!daten || typeof daten !== 'object' || Array.isArray(daten) || typeof id !== 'string' || !ID_MUSTER.test(id))
        return `Ein Eintrag in „${art}“ hat keine gültige ID.`
      if ((art === 'faehigkeiten' || art === 'kampfkuenste') && !id.startsWith(EIGEN_PRAEFIX))
        return `„${id}“: Eigene Fähigkeiten und Techniken beginnen mit „${EIGEN_PRAEFIX}“.`
      eintraege.push({ art, id, daten: daten as Record<string, unknown> })
    }
  }
  const bilder: Record<string, string> = {}
  for (const [k, v] of Object.entries(a.bilder ?? {})) if (typeof v === 'string') bilder[k] = v
  return { eintraege, bilder }
}

/** data-URL → Bytes (nur Bilder). */
export function datenUrlBytes(url: string): Buffer | null {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(url)
  return m ? Buffer.from(m[2]!, 'base64') : null
}

export const anzeigeName = (x: Record<string, unknown> | undefined, id: string) => String(x?.name ?? x?.titel ?? id)
