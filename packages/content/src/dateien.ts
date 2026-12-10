/**
 * Inhalte (Karten, Begegnungen, Szenen, eigene Fähigkeiten, Figuren, Gegner, Kategorien).
 * Seit E-141 liegen sie in der Datenbank (`daten/faden.db`), nicht mehr im Repo. Hier bleibt, was Node braucht:
 * einen Ordner im alten Format lesen (eine JSON-Datei je ID, für den einmaligen Umzug und die Testdaten)
 * und die Testdaten für Tests. Nur für Node – der Browser bekommt alles vom Server.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kernDaten, loadContent, mitEigenenInhalten, type Content, type RawContent } from './registry.ts'

/**
 * Testdaten (E-141): die Inhalte des One-Shots, mit denen die Tests rechnen. Die Plattform lädt sie nicht;
 * sie startet leer bzw. mit dem, was in der Datenbank steht.
 */
export const TESTDATEN_ORDNER = resolve(dirname(fileURLToPath(import.meta.url)), '../testdaten')

export const INHALT_ARTEN = ['karten', 'begegnungen', 'szenen', 'faehigkeiten', 'kampfkuenste', 'figuren', 'gegner', 'kategorien'] as const
export type InhaltArt = (typeof INHALT_ARTEN)[number]

/** Erlaubte IDs (a–z, 0–9, _), auch Teil von Bildschlüsseln. */
export const ID_MUSTER = /^[a-z0-9_]{1,60}$/

export interface Inhalte {
  karten: unknown[]
  begegnungen: unknown[]
  szenen: unknown[]
  /** Eigene Fähigkeiten und Kampfkünste (E-114), zusätzlich zu den eingebauten. */
  faehigkeiten: unknown[]
  kampfkuenste: unknown[]
  /** Figuren und Gegnervorlagen (E-135). */
  figuren: unknown[]
  gegner: unknown[]
  /** Kategorien der SL (E-136). */
  kategorien: unknown[]
}

export const leereInhalte = (): Inhalte => ({
  karten: [],
  begegnungen: [],
  szenen: [],
  faehigkeiten: [],
  kampfkuenste: [],
  figuren: [],
  gegner: [],
  kategorien: [],
})

/** Liest einen Ordner im alten Format (`<art>/<id>.json`), nach ID sortiert. Die ID in der Datei muss zum Dateinamen passen. */
export function ladeInhalte(ordner = TESTDATEN_ORDNER): Inhalte {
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
  const out = leereInhalte()
  for (const art of INHALT_ARTEN) out[art] = lies(art)
  return out
}

/** Gibt es in diesem Ordner Inhalte im alten Format? */
export function hatInhalte(ordner: string): boolean {
  return INHALT_ARTEN.some((art) => existsSync(join(ordner, art)) && readdirSync(join(ordner, art)).some((f) => f.endsWith('.json')))
}

/**
 * Regeldaten plus Figuren, Gegnervorlagen und Kategorien der Testdaten (E-135), ohne Karten, Begegnungen und Szenen.
 * Für Tests, die eigene Karten mitbringen, aber die Erben und Gegner des One-Shots brauchen.
 */
export function kernMitFiguren(ordner = TESTDATEN_ORDNER): RawContent {
  const { figuren, gegner, kategorien } = ladeInhalte(ordner)
  return { ...kernDaten(), figuren, gegner, kategorien }
}

/** Kerndaten + Inhalte eines Ordners (Standard: Testdaten), geprüft. */
export function loadCoreContent(ordner = TESTDATEN_ORDNER): Content {
  return loadContent(mitEigenenInhalten(kernDaten(), ladeInhalte(ordner)))
}
