/**
 * Exchanging content (E-141): export as one JSON file (optionally with images), import with preview.
 * Dependencies come along automatically: an encounter brings its map and enemy templates, characters and
 * templates their category and custom abilities/techniques, summoners the summoned template.
 */
import { OWN_PREFIX, coreData, knownPlugins, loadContent, parsePlugin, withOwnContent, type Content, type Plugin } from '@faden/content'
import { ID_PATTERN, CONTENT_KINDS, LEGACY_KIND_DIRS, emptyContent, type ContentKind, type ContentFiles } from '@faden/content/contentFiles'
import { upcastContent } from '@faden/content/migrations'
import { characterImageKey, critImageKey, enemyImageKey } from '@faden/shared'

export const EXCHANGE_FORMAT = 'faden-content'
/** Format name of version 1 files. */
const LEGACY_EXCHANGE_FORMAT = 'faden-inhalte'
/** 2: English kinds and fields (docs/glossar.md). 3: magic kinds white/black. Older files are upcast on import. */
export const EXCHANGE_VERSION = 4

export interface Exchange {
  format: typeof EXCHANGE_FORMAT | typeof LEGACY_EXCHANGE_FORMAT
  version: number
  created: string
  content: ContentFiles
  /** Image key → data URL (base64). */
  images?: Record<string, string>
  /** Plugins the content needs (version 3). */
  packs?: string[]
  /** The campaign's own plugins among them, whole (version 4). */
  plugins?: unknown[]
}

export interface Entry {
  kind: ContentKind
  id: string
}

const key = (e: Entry) => `${e.kind}:${e.id}`

/** All strings in a value (deep), to find references. */
function texts(x: unknown, out = new Set<string>()): Set<string> {
  if (typeof x === 'string') out.add(x)
  else if (Array.isArray(x)) for (const y of x) texts(y, out)
  else if (x && typeof x === 'object') for (const y of Object.values(x)) texts(y, out)
  return out
}

/** Selection plus everything it needs. */
export function withDependencies(c: Content, selection: Entry[]): Entry[] {
  const inside = new Map<string, Entry>()
  const open = [...selection]
  const add = (kind: ContentKind, id: string) => {
    if ((c[kind] as ReadonlyMap<string, unknown>).has(id) && !inside.has(`${kind}:${id}`)) open.push({ kind, id })
  }
  const summoned = (fid: string) => {
    for (const fx of c.abilities.get(fid)?.effects ?? []) if (fx.type === 'phase' && fx.summon) add('enemies', fx.summon.template)
  }
  while (open.length) {
    const e = open.pop()!
    if (inside.has(key(e))) continue
    const x = (c[e.kind] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
    if (!x) continue
    // Built-in abilities, techniques and unchanged classes belong to the system, not to the exchange
    // (entries a plugin brought travel with the plugin)
    if ((e.kind === 'abilities' || e.kind === 'combatArts') && (!e.id.startsWith(OWN_PREFIX) || c.fromPlugins.has(e.id))) continue
    if ((e.kind === 'weapons' || e.kind === 'items') && !e.id.startsWith(OWN_PREFIX)) continue
    if (e.kind === 'classes' && !c.ownClasses.has(e.id)) continue
    inside.set(key(e), e)
    const t = texts(x)
    t.delete(e.id)
    // Own weapons and items named by a map (chests) or an encounter travel with it
    if (e.kind === 'maps' || e.kind === 'encounters')
      for (const s of t) {
        if (!s.startsWith(OWN_PREFIX)) continue
        add('weapons', s)
        add('items', s)
      }
    if (e.kind === 'encounters') {
      add('maps', String(x.map))
      for (const s of t) if (c.enemies.has(s)) add('enemies', s)
    }
    // Own classes travel with their users, and own abilities with the class
    if (e.kind === 'characters' || e.kind === 'enemies') for (const s of t) if (c.ownClasses.has(s)) add('classes', s)
    if (e.kind === 'classes')
      for (const s of t) {
        if (!s.startsWith(OWN_PREFIX)) continue
        add('abilities', s)
        add('combatArts', s)
        add('weapons', s)
        add('items', s)
      }
    if (e.kind === 'characters' || e.kind === 'enemies') {
      add('categories', String(x.category))
      for (const s of t) {
        if (!s.startsWith(OWN_PREFIX)) continue
        add('abilities', s)
        add('combatArts', s)
        add('weapons', s)
        add('items', s)
      }
    }
    if (e.kind === 'enemies') for (const fid of (x.abilities as string[] | undefined) ?? []) summoned(fid)
    if (e.kind === 'abilities') summoned(e.id)
  }
  return [...inside.values()].sort((a, b) => CONTENT_KINDS.indexOf(a.kind) - CONTENT_KINDS.indexOf(b.kind) || a.id.localeCompare(b.id))
}

/** Everything the GM created (not built-in abilities/techniques). */
export function allEntries(c: Content): Entry[] {
  return CONTENT_KINDS.flatMap((kind) =>
    [...(c[kind] as ReadonlyMap<string, { id: string }>).keys()]
      .filter(
        (id) =>
          (kind !== 'abilities' && kind !== 'combatArts' && kind !== 'weapons' && kind !== 'items') || (id.startsWith(OWN_PREFIX) && !c.fromPlugins.has(id)),
      )
      .map((id) => ({ kind, id })),
  )
}

/** Image keys that belong to an entry. */
export function imageKey(e: Entry): string[] {
  switch (e.kind) {
    case 'characters':
      return [characterImageKey(e.id), critImageKey(characterImageKey(e.id))]
    case 'enemies':
      return [enemyImageKey(e.id), critImageKey(enemyImageKey(e.id))]
    case 'maps':
      return [`karte_${e.id}`]
    case 'scenes':
      return [`szene_${e.id}`]
    default:
      return []
  }
}

export function exportContent(c: Content, entries: Entry[]): Exchange {
  const content = emptyContent()
  for (const e of entries) {
    const x = (c[e.kind] as ReadonlyMap<string, unknown>).get(e.id)
    if (x) content[e.kind].push(x)
  }
  const plugins = c.ownPlugins.filter((p) => c.packs.includes(p.id))
  return {
    format: EXCHANGE_FORMAT,
    version: EXCHANGE_VERSION,
    created: new Date().toISOString(),
    content,
    packs: [...c.packs],
    ...(plugins.length ? { plugins } : {}),
  }
}

/** Checks the envelope of an exchange file; returns the entries with data or an error text. */
export function readExchange(
  raw: unknown,
): { entries: Array<Entry & { data: Record<string, unknown> }>; images: Record<string, string>; packs: string[]; plugins: Plugin[] } | string {
  const a = raw as Partial<Exchange> | null
  if (!a || typeof a !== 'object' || (a.format !== EXCHANGE_FORMAT && a.format !== LEGACY_EXCHANGE_FORMAT)) return 'Das ist keine Inhalte-Datei der Plattform.'
  if (typeof a.version !== 'number' || a.version > EXCHANGE_VERSION) return 'Diese Datei stammt aus einer neueren Version der Plattform.'
  if (!a.content || typeof a.content !== 'object') return 'Die Datei enthält keine Inhalte.'
  const content =
    a.version < 2
      ? fromVersion1(a.content as unknown as Record<string, unknown>)
      : a.version < 3
        ? upcastKinds(a.content as Partial<ContentFiles>)
        : (a.content as Partial<ContentFiles>)
  const entries: Array<Entry & { data: Record<string, unknown> }> = []
  for (const kind of CONTENT_KINDS) {
    const list = content[kind] ?? []
    if (!Array.isArray(list)) return `„${kind}“ ist keine Liste.`
    for (const data of list) {
      const id = (data as { id?: unknown } | null)?.id
      if (!data || typeof data !== 'object' || Array.isArray(data) || typeof id !== 'string' || !ID_PATTERN.test(id))
        return `Ein Eintrag in „${kind}“ hat keine gültige ID.`
      if ((kind === 'abilities' || kind === 'combatArts' || kind === 'weapons' || kind === 'items') && !id.startsWith(OWN_PREFIX))
        return `„${id}“: Eigene Fähigkeiten, Techniken, Waffen und Gegenstände beginnen mit „${OWN_PREFIX}“.`
      entries.push({ kind, id, data: data as Record<string, unknown> })
    }
  }
  const plugins: Plugin[] = []
  if (a.plugins !== undefined && !Array.isArray(a.plugins)) return '„plugins“ ist keine Liste.'
  for (const p of a.plugins ?? []) {
    const r = parsePlugin(p)
    if (!r.plugin) return `Ein Plugin in der Datei ist fehlerhaft: ${r.problems.join('; ')}`
    plugins.push(r.plugin)
  }
  const images: Record<string, string> = {}
  for (const [k, v] of Object.entries(a.images ?? {})) if (typeof v === 'string') images[k] = v
  return { entries, images, packs: filePacks(a, content, plugins), plugins }
}

/** Rule packs of a file; files from before packs (version < 3) need the Faden pack if their content does not load without it. */
function filePacks(a: Partial<Exchange>, content: Partial<ContentFiles>, plugins: readonly Plugin[]): string[] {
  if (Array.isArray(a.packs))
    return knownPlugins(
      a.packs.filter((x): x is string => typeof x === 'string'),
      plugins,
    )
  try {
    loadContent(withOwnContent(coreData(), content))
    return []
  } catch {
    return ['faden']
  }
}

/** Version 2 used the old magic kinds (`wish_magic`); the upcast renames them. */
function upcastKinds(content: Partial<ContentFiles>): Partial<ContentFiles> {
  const out: Partial<Record<ContentKind, unknown>> = {}
  for (const kind of CONTENT_KINDS) {
    const list = content[kind]
    if (list !== undefined) out[kind] = Array.isArray(list) ? list.map((x) => upcastContent(x)) : list
  }
  return out as Partial<ContentFiles>
}

/** Version 1 used German kinds (`karten` …) and fields. */
function fromVersion1(content: Record<string, unknown>): Partial<ContentFiles> {
  const out: Partial<Record<ContentKind, unknown>> = {}
  for (const kind of CONTENT_KINDS) {
    const list = content[LEGACY_KIND_DIRS[kind]] ?? content[kind]
    if (list !== undefined) out[kind] = Array.isArray(list) ? list.map((x) => upcastContent(x)) : list
  }
  return out as Partial<ContentFiles>
}

/** Data URL → bytes (images only). */
export function dataUrlBytes(url: string): Buffer | null {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(url)
  return m ? Buffer.from(m[2]!, 'base64') : null
}

export const displayName = (x: Record<string, unknown> | undefined, id: string) => String(x?.name ?? x?.title ?? id)
