/**
 * The vault (step 5 of the platform): a local Obsidian folder the person connects in their own browser. Nothing of
 * it goes to the server; the platform reads and writes the files directly through the File System Access API.
 *
 * This module works on a small interface that the browser's directory handles fulfil, so tests can use a fake.
 */

export interface VaultFile {
  kind: 'file'
  name: string
  getFile(): Promise<Blob & { lastModified?: number }>
  createWritable(): Promise<{ write(data: string | Blob): Promise<void>; close(): Promise<void> }>
}
export interface VaultDir {
  kind: 'directory'
  name: string
  values(): AsyncIterable<VaultDir | VaultFile>
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<VaultDir>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<VaultFile>
}

export type EntryKind = 'note' | 'image' | 'other'
export interface VaultEntry {
  /** Path inside the vault with forward slashes, e.g. "Figuren/Nima.md". */
  path: string
  /** File name without folder. */
  name: string
  kind: EntryKind
}

/** Characters a file name may not contain (Windows' list plus control characters). */
// eslint-disable-next-line no-control-regex
const BAD_NAME = /[<>:"|?*\u0000-\u001f]/
// eslint-disable-next-line no-control-regex
const BAD_NAME_ALL = /[<>:"/\\|?*\u0000-\u001f]/g

/** Folders Obsidian and tools keep for themselves. */
const SKIPPED = new Set(['.obsidian', '.git', '.trash', 'node_modules'])
/** A vault this large is only indexed in part (the list says so). */
export const INDEX_LIMIT = 20_000
const IMAGE = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i

export const kindOf = (name: string): EntryKind => (/\.md$/i.test(name) ? 'note' : IMAGE.test(name) ? 'image' : 'other')
/** "Figuren/Nima.md" → "Nima". */
export const noteTitle = (path: string) => (path.split('/').pop() ?? path).replace(/\.md$/i, '')

/** All files of the vault, sorted by path; `limited` if it stopped at INDEX_LIMIT. */
export async function indexVault(root: VaultDir): Promise<{ entries: VaultEntry[]; limited: boolean }> {
  const entries: VaultEntry[] = []
  const walk = async (dir: VaultDir, prefix: string): Promise<boolean> => {
    for await (const h of dir.values()) {
      if (h.name.startsWith('.') && h.kind === 'directory') continue
      if (SKIPPED.has(h.name)) continue
      const path = prefix ? `${prefix}/${h.name}` : h.name
      if (h.kind === 'directory') {
        if (!(await walk(h, path))) return false
      } else {
        entries.push({ path, name: h.name, kind: kindOf(h.name) })
        if (entries.length >= INDEX_LIMIT) return false
      }
    }
    return true
  }
  const complete = await walk(root, '')
  entries.sort((a, b) => a.path.localeCompare(b.path, 'de'))
  return { entries, limited: !complete }
}

/**
 * Checks a path inside the vault: forward slashes, no "..", no absolute paths, no hidden folders.
 * Returns its parts, or null if it does not stay inside the vault.
 */
export function pathParts(path: string): string[] | null {
  if (/^([/\\]|[a-z]:)/i.test(path)) return null
  const parts = path
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p !== '' && p !== '.')
  if (!parts.length) return null
  for (const p of parts) if (p === '..' || p.startsWith('.') || BAD_NAME.test(p)) return null
  return parts
}

async function fileHandle(root: VaultDir, path: string, create: boolean): Promise<VaultFile> {
  const parts = pathParts(path)
  if (!parts) throw new Error(`Ungültiger Pfad: ${path}`)
  let dir = root
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create })
  return dir.getFileHandle(parts[parts.length - 1]!, { create })
}

export const readBlob = async (root: VaultDir, path: string): Promise<Blob & { lastModified?: number }> => (await fileHandle(root, path, false)).getFile()
export const readText = async (root: VaultDir, path: string): Promise<string> => (await readBlob(root, path)).text()

/** Writes a file, creating its folders. */
export async function writeFile(root: VaultDir, path: string, data: string | Blob): Promise<void> {
  const w = await (await fileHandle(root, path, true)).createWritable()
  try {
    await w.write(data)
  } finally {
    await w.close()
  }
}

/** True if the file exists. */
export async function exists(root: VaultDir, path: string): Promise<boolean> {
  try {
    await fileHandle(root, path, false)
    return true
  } catch {
    return false
  }
}

/** A free path: "Sitzungen/Kampf.md", else "Sitzungen/Kampf 2.md" … */
export async function freePath(root: VaultDir, path: string): Promise<string> {
  if (!(await exists(root, path))) return path
  const m = /^(.*?)(\.[^./]+)?$/.exec(path)!
  for (let n = 2; ; n++) {
    const next = `${m[1]} ${n}${m[2] ?? ''}`
    if (!(await exists(root, next))) return next
  }
}

/** A file name from any text (for notes the platform writes). */
export const safeName = (text: string) => text.replace(BAD_NAME_ALL, ' ').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Notiz'

/**
 * Where an Obsidian link points ("[[Nima]]", "[[Figuren/Nima|Nima]]", "![[karte.png]]"): the exact path, the path
 * with ".md", a path next to the note it comes from, else the shortest path whose file name matches (as Obsidian
 * does). Null if nothing fits.
 */
export function resolveLink(entries: readonly VaultEntry[], target: string, from?: string): VaultEntry | null {
  const clean = target.split('#')[0]!.split('|')[0]!.trim().replace(/\\/g, '/').replace(/^\.\//, '')
  if (!clean) return null
  const withMd = /\.[a-z0-9]+$/i.test(clean) ? [clean] : [`${clean}.md`, clean]
  const byPath = new Map(entries.map((e) => [e.path.toLowerCase(), e]))
  const folder = from?.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : ''
  for (const c of withMd) {
    const hit = byPath.get(c.toLowerCase()) ?? (folder ? byPath.get(`${folder}${c}`.toLowerCase()) : undefined)
    if (hit) return hit
  }
  const names = new Set(withMd.map((c) => (c.split('/').pop() ?? c).toLowerCase()))
  const matches = entries.filter((e) => names.has(e.name.toLowerCase()))
  if (!matches.length) return null
  return matches.reduce((a, b) => (b.path.length < a.path.length ? b : a))
}

/** A note's text and when its file last changed (to notice changes made outside, e.g. in Obsidian). */
export async function readNote(root: VaultDir, path: string): Promise<{ text: string; modified: number }> {
  const blob = await readBlob(root, path)
  return { text: await blob.text(), modified: blob.lastModified ?? 0 }
}
export const modifiedAt = async (root: VaultDir, path: string): Promise<number | null> => {
  try {
    return (await readBlob(root, path)).lastModified ?? 0
  } catch {
    return null
  }
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
}
/** A vault file as a File with its type (for the upload paths that expect one). */
export async function vaultFile(root: VaultDir, path: string): Promise<File> {
  const blob = await readBlob(root, path)
  const name = path.split('/').pop() ?? path
  return new File([blob], name, { type: MIME[name.split('.').pop()!.toLowerCase()] ?? blob.type })
}
/** Whether a file name fits an input's accept list ("image/png,image/jpeg"). */
export const accepts = (accept: string, name: string) => {
  const type = MIME[name.split('.').pop()!.toLowerCase()]
  return !!type && accept.split(',').some((a) => a.trim() === type || (a.trim().endsWith('/*') && type.startsWith(a.trim().slice(0, -1))))
}
