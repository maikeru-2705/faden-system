/**
 * Inhalte als Dateien (E-66): Karten und Begegnungen liegen als JSON in `inhalte/karten/` und
 * `inhalte/begegnungen/`, eine Datei je ID. Nur für Node (Server, Skripte, Tests) – der Browser
 * bekommt die Inhalte vom Server.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kernDaten, loadContent, mitEigenenInhalten, type Content, type RawContent } from './registry.ts'

/** `inhalte/` im Repo. */
export const INHALTE_ORDNER = resolve(dirname(fileURLToPath(import.meta.url)), '../../../inhalte')

export const INHALT_ARTEN = ['karten', 'begegnungen', 'szenen', 'faehigkeiten', 'kampfkuenste', 'figuren', 'gegner', 'kategorien'] as const
export type InhaltArt = (typeof INHALT_ARTEN)[number]

/** Erlaubte IDs – zugleich Dateinamen, daher keine Pfadzeichen. */
export const ID_MUSTER = /^[a-z0-9_]{1,60}$/

export interface Inhalte {
  karten: unknown[]
  begegnungen: unknown[]
  szenen: unknown[]
  /** Eigene Fähigkeiten und Kampfkünste (E-114), zusätzlich zu den eingebauten. */
  faehigkeiten: unknown[]
  kampfkuenste: unknown[]
  /** Erben und Gegner aus der Werkstatt (E-122): überschreiben eingebaute mit derselben ID oder kommen dazu. */
  figuren: unknown[]
  gegner: unknown[]
  /** Kategorien der SL (E-136). */
  kategorien: unknown[]
}

const datei = (ordner: string, art: InhaltArt, id: string) => {
  if (!ID_MUSTER.test(id)) throw new Error(`Ungültige ID „${id}“ (erlaubt: a–z, 0–9, _).`)
  return join(ordner, art, `${id}.json`)
}

/** Liest alle Karten und Begegnungen, nach ID sortiert. Die ID in der Datei muss zum Dateinamen passen. */
export function ladeInhalte(ordner = INHALTE_ORDNER): Inhalte {
  const lies = (art: InhaltArt) => {
    const dir = join(ordner, art)
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => {
        const daten = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id?: unknown }
        const erwartet = f.slice(0, -'.json'.length)
        if (daten.id !== erwartet) throw new Error(`${art}/${f}: id „${String(daten.id)}“ passt nicht zum Dateinamen`)
        return daten
      })
  }
  return { karten: lies('karten'), begegnungen: lies('begegnungen'), szenen: lies('szenen'), faehigkeiten: lies('faehigkeiten'), kampfkuenste: lies('kampfkuenste'), figuren: lies('figuren'), gegner: lies('gegner'), kategorien: lies('kategorien') }
}

/**
 * Regeldaten plus Figuren, Gegnervorlagen und Kategorien aus `inhalte/` (E-135), ohne Karten, Begegnungen und Szenen.
 * Für Tests und Skripte, die eigene Karten mitbringen, aber die Erben und Gegner der Kampagne brauchen.
 */
export function kernMitFiguren(ordner = INHALTE_ORDNER): RawContent {
  const { figuren, gegner, kategorien } = ladeInhalte(ordner)
  return { ...kernDaten(), figuren, gegner, kategorien }
}

/** Kerndaten + Inhalte aus `inhalte/`, geprüft. */
export function loadCoreContent(ordner = INHALTE_ORDNER): Content {
  return loadContent(mitEigenenInhalten(kernDaten(), ladeInhalte(ordner)))
}

/**
 * JSON für Menschen: zwei Leerzeichen Einzug, Koordinaten [x, y] auf einer Zeile,
 * Kartenzeilen je eine Textzeile – so bleiben git-Diffs lesbar.
 */
export function alsJson(daten: unknown): string {
  return JSON.stringify(daten, null, 2).replace(/\[\s+(-?\d+(?:\.\d+)?),\s+(-?\d+(?:\.\d+)?)\s+\]/g, '[$1, $2]') + '\n'
}

/** Schreibt eine Datei atomar (erst Hilfsdatei, dann umbenennen). */
export function inhaltSchreiben(ordner: string, art: InhaltArt, id: string, daten: unknown) {
  const ziel = datei(ordner, art, id)
  mkdirSync(dirname(ziel), { recursive: true })
  const tmp = `${ziel}.tmp`
  writeFileSync(tmp, alsJson(daten), 'utf8')
  renameSync(tmp, ziel)
}

export function inhaltLoeschen(ordner: string, art: InhaltArt, id: string): boolean {
  const ziel = datei(ordner, art, id)
  if (!existsSync(ziel)) return false
  unlinkSync(ziel)
  return true
}
