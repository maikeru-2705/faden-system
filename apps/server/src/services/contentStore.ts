/** Content in the database: loading it, and checking changes from the workshop before they are stored. */
import { ContentError, OWN_PREFIX, own, coreData, loadContent, withOwnContent, type Content } from '@faden/content'
import { ID_PATTERN, type ContentKind, type ContentFiles, CONTENT_KINDS, emptyContent } from '@faden/content/dateien'
import { type GameState } from '@faden/game'
import type { Change, Result } from '../app.ts'
import { Database } from '../db/index.ts'

/** A stored content item that did not load and was left out. */
export interface SkippedContent {
  kind: ContentKind
  id: string
  problems: string[]
}

/**
 * Content from the database (E-141), validated as when saving.
 *
 * If the stored content as a whole does not load (e.g. an item from an older version clashes with a built-in
 * ID), the game must still start: every item that loads is kept, the others are skipped and reported through
 * `onSkipped`. They stay in the database, so nothing is lost.
 */
export function contentFromDatabase(db: Database, onSkipped?: (skipped: SkippedContent[]) => void): Content {
  const content = db.loadContentRows()
  try {
    return loadContent(withOwnContent(coreData(), content))
  } catch (err) {
    if (!(err instanceof ContentError)) throw err
  }
  const accepted = emptyContent()
  const accepts = (kind: ContentKind, item: unknown) => {
    try {
      loadContent(withOwnContent(coreData(), { ...accepted, [kind]: [...accepted[kind], item] }))
      return null
    } catch (err) {
      if (!(err instanceof ContentError)) throw err
      return err.problems
    }
  }
  // Items can depend on each other (an encounter on a map): repeat until a pass accepts nothing new
  let rest = CONTENT_KINDS.flatMap((kind) => (content[kind] as unknown[]).map((item) => ({ kind: kind, item })))
  let last = new Map<unknown, string[]>()
  for (let progress = true; progress && rest.length;) {
    progress = false
    last = new Map()
    const next: typeof rest = []
    for (const r of rest) {
      const problems = accepts(r.kind, r.item)
      if (problems) {
        next.push(r)
        last.set(r.item, problems)
      } else {
        ;(accepted[r.kind] as unknown[]).push(r.item)
        progress = true
      }
    }
    rest = next
  }
  onSkipped?.(rest.map(({ kind: kind, item }) => ({ kind: kind, id: String((item as { id?: unknown }).id), problems: last.get(item) ?? [] })))
  return loadContent(withOwnContent(coreData(), accepted))
}

export const rawContent = (content: Content): ContentFiles => ({
  maps: [...content.maps.values()],
  encounters: [...content.encounters.values()],
  scenes: [...content.scenes.values()],
  abilities: own(content.abilities),
  combatArts: own(content.combatArts),
  characters: [...content.characters.values()],
  enemies: [...content.enemies.values()],
  categories: [...content.categories.values()],
})

export type CheckResult = Exclude<Result, { ok: true }> | { ok: true; next: Content }

export function checkContentChanges(content: Content, gameState: GameState, changes: Change[], atMost = 100): CheckResult {
  if (changes.length === 0 || changes.length > atMost) return { ok: false, code: 400, error: 'Keine oder zu viele Änderungen.' }
  const raw = rawContent(content)
  const listen: Record<ContentKind, Array<{ id: string }>> = {
    maps: raw.maps as Array<{ id: string }>,
    encounters: raw.encounters as Array<{ id: string }>,
    scenes: raw.scenes as Array<{ id: string }>,
    abilities: raw.abilities as Array<{ id: string }>,
    combatArts: raw.combatArts as Array<{ id: string }>,
    characters: raw.characters as Array<{ id: string }>,
    enemies: raw.enemies as Array<{ id: string }>,
    categories: raw.categories as Array<{ id: string }>,
  }
  for (const { kind: kind, id, data: data } of changes) {
    if (!(CONTENT_KINDS as readonly string[]).includes(kind)) return { ok: false, code: 400, error: 'Unbekannte Inhaltsart.' }
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) return { ok: false, code: 400, error: 'Ungültige ID: nur a–z, 0–9 und _ (höchstens 60 Zeichen).' }
    if ((kind === 'abilities' || kind === 'combatArts') && !id.startsWith(OWN_PREFIX))
      return { ok: false, code: 400, error: `Eigene Fähigkeiten und Künste beginnen mit „${OWN_PREFIX}“; eingebaute lassen sich nicht ändern.` }
    // Heirs and enemies: not while they are in the running encounter (values, HP, weapons apply from the start of the fight)
    if (
      (kind === 'characters' || kind === 'enemies') &&
      gameState.encounter &&
      Object.values(gameState.units).some((e) =>
        kind === 'characters' ? e.source.kind === 'character' && e.source.id === id : e.source.kind === 'enemy' && e.source.template === id,
      )
    ) {
      return { ok: false, code: 409, error: `„${id}“ steht in der laufenden Begegnung. Erst die Begegnung beenden, dann ändern.` }
    }
    // The running fight: its map and the encounter itself stay as they were when it started
    // (otherwise walls, zones and reinforcements would change under the units)
    if (data !== null && gameState.encounter && ((kind === 'maps' && gameState.map === id) || (kind === 'encounters' && gameState.encounter === id))) {
      return {
        ok: false,
        code: 409,
        error:
          kind === 'maps'
            ? 'Auf dieser Karte läuft gerade eine Begegnung. Erst die Begegnung beenden, dann ändern.'
            : 'Diese Begegnung läuft gerade. Erst die Begegnung beenden, dann ändern.',
      }
    }
    if (kind === 'characters' && data !== null && gameState.characters[id]) return { ok: false, code: 409, error: 'Diese ID gehört einer Spielerfigur.' }
    if (kind === 'characters' && data === null && gameState.assignment[id])
      return { ok: false, code: 409, error: 'Diese Figur ist einem Spieler zugeteilt. Erst die Zuteilung aufheben, dann löschen.' }
    if (data === null && (kind === 'maps' ? gameState.map === id : kind === 'encounters' ? gameState.encounter === id : gameState.scene?.id === id)) {
      return {
        ok: false,
        code: 409,
        error:
          kind === 'maps'
            ? 'Auf dieser Karte läuft gerade eine Begegnung.'
            : kind === 'encounters'
              ? 'Diese Begegnung läuft gerade.'
              : 'Diese Szene wird gerade gezeigt.',
      }
    }
    listen[kind] = listen[kind].filter((x) => x.id !== id)
    if (data !== null) {
      if (typeof data !== 'object' || Array.isArray(data)) return { ok: false, code: 400, error: 'Ungültige Daten.' }
      listen[kind].push({ ...(data as object), id })
    }
  }
  let isNew: Content
  try {
    isNew = loadContent(withOwnContent(coreData(), listen))
  } catch (err) {
    if (err instanceof ContentError) return { ok: false, code: 400, error: 'Die Prüfung hat Fehler gefunden.', problems: err.problems }
    throw err
  }
  return { ok: true, next: isNew }
}
