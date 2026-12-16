/** Content in the database: loading it, and checking changes from the workshop before they are stored. */
import {
  ContentError,
  OWN_PREFIX,
  own,
  coreData,
  knownPlugins,
  loadContent,
  parsePlugin,
  withOwnContent,
  type Content,
  type Plugin,
  type TermsChange,
} from '@faden/content'
import { ID_PATTERN, type ContentKind, type ContentFiles, CONTENT_KINDS, emptyContent } from '@faden/content/contentFiles'
import { type GameState } from '@faden/game'
import type { Change, Result } from '../app.ts'
import { CONFIG, Database } from '../db/index.ts'

/** The GM's own plugins of the campaign; stored ones that no longer read as plugins are left out. */
export function campaignPlugins(db: Database): Plugin[] {
  return db.pluginRows().flatMap((row) => {
    const r = parsePlugin(row)
    return r.plugin ? [r.plugin] : []
  })
}

/** Whether the stored content loads with these plugins. */
function loadsWith(packs: readonly string[], content: ContentFiles): boolean {
  try {
    loadContent(withOwnContent(coreData(packs), content))
    return true
  } catch (err) {
    if (!(err instanceof ContentError)) throw err
    return false
  }
}

/**
 * The plugins switched on for the campaign. Campaigns from before rule packs have none stored: their content shows
 * which they need (Faden's content only loads with the Faden plugin); the answer is stored, so this happens once.
 */
export function campaignPacks(db: Database, own: readonly Plugin[] = campaignPlugins(db)): string[] {
  const stored = db.config(CONFIG.plugins)
  if (stored !== undefined) {
    try {
      const ids = JSON.parse(stored) as unknown
      if (Array.isArray(ids))
        return knownPlugins(
          ids.filter((x): x is string => typeof x === 'string'),
          own,
        )
    } catch {
      // unreadable: decide again below
    }
  }
  const content = db.loadContentRows()
  const packs = loadsWith([], content) ? [] : ['faden']
  setCampaignPacks(db, packs)
  return packs
}

/** The GM's own names for the campaign (`terms.ts`); unreadable means none. */
export function campaignTerms(db: Database): TermsChange {
  try {
    const v = JSON.parse(db.config(CONFIG.terms) ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as TermsChange) : {}
  } catch {
    return {}
  }
}

export const setCampaignPacks = (db: Database, packs: readonly string[], own: readonly Plugin[] = campaignPlugins(db)) =>
  db.setConfig(CONFIG.plugins, JSON.stringify(knownPlugins(packs, own)))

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
  const own = campaignPlugins(db)
  const core = { ...coreData(campaignPacks(db, own), own), terms: campaignTerms(db) }
  try {
    return loadContent(withOwnContent(core, content))
  } catch (err) {
    if (!(err instanceof ContentError)) throw err
  }
  const accepted = emptyContent()
  const accepts = (kind: ContentKind, item: unknown) => {
    try {
      loadContent(withOwnContent(core, { ...accepted, [kind]: [...accepted[kind], item] }))
      return null
    } catch (err) {
      if (!(err instanceof ContentError)) throw err
      return err.problems
    }
  }
  // Items can depend on each other (an encounter on a map): repeat until a pass accepts nothing new
  let rest = CONTENT_KINDS.flatMap((kind) => (content[kind] as unknown[]).map((item) => ({ kind, item })))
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
  onSkipped?.(rest.map(({ kind, item }) => ({ kind, id: String((item as { id?: unknown }).id), problems: last.get(item) ?? [] })))
  return loadContent(withOwnContent(core, accepted))
}

export const rawContent = (content: Content): ContentFiles => ({
  classes: [...content.classes.values()].filter((k) => content.ownClasses.has(k.id)),
  maps: [...content.maps.values()],
  encounters: [...content.encounters.values()],
  scenes: [...content.scenes.values()],
  abilities: own(content.abilities, content.fromPlugins),
  combatArts: own(content.combatArts, content.fromPlugins),
  weapons: own(content.weapons),
  items: own(content.items),
  characters: [...content.characters.values()],
  enemies: [...content.enemies.values()],
  categories: [...content.categories.values()],
})

export type CheckResult = Exclude<Result, { ok: true }> | { ok: true; next: Content }

/**
 * `addPacks`: plugins to switch on with the changes (an import of content that needs them); `addPlugins`: own
 * plugins the import brings (the campaign's own ones with the same ID stay).
 */
export function checkContentChanges(
  content: Content,
  gameState: GameState,
  changes: Change[],
  atMost = 100,
  addPacks: readonly string[] = [],
  addPlugins: readonly Plugin[] = [],
): CheckResult {
  const plugins = [...content.ownPlugins, ...addPlugins.filter((p) => !content.ownPlugins.some((o) => o.id === p.id))]
  if (changes.length === 0 || changes.length > atMost) return { ok: false, code: 400, error: 'Keine oder zu viele Änderungen.' }
  const raw = rawContent(content)
  let builtIn: Set<string> | null = null
  const builtInClasses = () => (builtIn ??= new Set((coreData([...content.packs, ...addPacks], plugins).classes as Array<{ id: string }>).map((k) => k.id)))
  const listen: Record<ContentKind, Array<{ id: string }>> = {
    classes: raw.classes as Array<{ id: string }>,
    maps: raw.maps as Array<{ id: string }>,
    encounters: raw.encounters as Array<{ id: string }>,
    scenes: raw.scenes as Array<{ id: string }>,
    abilities: raw.abilities as Array<{ id: string }>,
    combatArts: raw.combatArts as Array<{ id: string }>,
    weapons: raw.weapons as Array<{ id: string }>,
    items: raw.items as Array<{ id: string }>,
    characters: raw.characters as Array<{ id: string }>,
    enemies: raw.enemies as Array<{ id: string }>,
    categories: raw.categories as Array<{ id: string }>,
  }
  for (const { kind, id, data } of changes) {
    if (!(CONTENT_KINDS as readonly string[]).includes(kind)) return { ok: false, code: 400, error: 'Unbekannte Inhaltsart.' }
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) return { ok: false, code: 400, error: 'Ungültige ID: nur a–z, 0–9 und _ (höchstens 60 Zeichen).' }
    // Classes: a built-in one changes under its own ID, a new one starts with the prefix
    if (kind === 'classes' && !id.startsWith(OWN_PREFIX) && !builtInClasses().has(id))
      return { ok: false, code: 400, error: `Neue Klassen beginnen mit „${OWN_PREFIX}“.` }
    if (kind === 'classes' && data === null && !builtInClasses().has(id)) {
      const holder = Object.values(gameState.characters).find((f) => f.classId === id)
      if (holder) return { ok: false, code: 409, error: `${holder.creation.name} ist gerade in dieser Klasse.` }
    }
    if ((kind === 'abilities' || kind === 'combatArts') && !id.startsWith(OWN_PREFIX))
      return { ok: false, code: 400, error: `Eigene Fähigkeiten und Künste beginnen mit „${OWN_PREFIX}“; eingebaute lassen sich nicht ändern.` }
    if ((kind === 'weapons' || kind === 'items') && !id.startsWith(OWN_PREFIX))
      return { ok: false, code: 400, error: `Eigene Waffen und Gegenstände beginnen mit „${OWN_PREFIX}“; eingebaute lassen sich nicht ändern.` }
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
    isNew = loadContent(withOwnContent({ ...coreData([...content.packs, ...addPacks], plugins), terms: content.ownTerms }, listen))
  } catch (err) {
    if (err instanceof ContentError) return { ok: false, code: 400, error: 'Die Prüfung hat Fehler gefunden.', problems: err.problems }
    throw err
  }
  return { ok: true, next: isNew }
}
