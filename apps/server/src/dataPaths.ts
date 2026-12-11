/**
 * Where the server keeps its data: the database and, next to it, music, images, sounds and crit animations.
 *
 * The folders got English names (data/, music/ …). An install from before keeps its German folders
 * (daten/, musik/ …): each one is used as long as the English one does not exist, so nothing has to be moved.
 * Renaming a folder by hand switches to the new name.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export interface DataPaths {
  dbPath: string
  musicDir: string
  imageDir: string
  soundsDir: string
  critAnimationsDir: string
  /** Old content folders to take over into the database once (E-141). */
  legacyContentDirs: string[]
  /** Folders still found under their German name. */
  legacyNames: string[]
}

/** Env vars renamed to English; the old names still work. */
export const env = (vars: NodeJS.ProcessEnv, name: string, legacy?: string): string | undefined => vars[name] ?? (legacy ? vars[legacy] : undefined)

export function resolveDataPaths(root: string, vars: NodeJS.ProcessEnv = process.env, exists: (path: string) => boolean = existsSync): DataPaths {
  const legacyNames: string[] = []
  const pick = (base: string, name: string, legacy: string) => {
    if (exists(resolve(base, name)) || !exists(resolve(base, legacy))) return resolve(base, name)
    legacyNames.push(resolve(base, legacy))
    return resolve(base, legacy)
  }
  const configured = env(vars, 'FADEN_DB', 'FADEN_DATEN')
  const dbPath = configured ? resolve(configured) : resolve(pick(root, 'data', 'daten'), 'faden.db')
  const dir = dirname(dbPath)
  const contentDir = env(vars, 'FADEN_CONTENT_DIR', 'FADEN_INHALTE')
  return {
    dbPath,
    musicDir: pick(dir, 'music', 'musik'),
    imageDir: pick(dir, 'images', 'bilder'),
    soundsDir: pick(dir, 'sounds', 'klaenge'),
    critAnimationsDir: pick(dir, 'crit-animations', 'krit-animationen'),
    legacyContentDirs: [resolve(dir, 'inhalte-alt'), resolve(root, 'inhalte'), ...(contentDir ? [resolve(contentDir)] : [])],
    legacyNames,
  }
}
