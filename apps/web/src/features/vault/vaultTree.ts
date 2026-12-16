/** The folder structure of a vault's notes, for a collapsible tree. */
import type { VaultEntry } from './vaultFs.ts'

export interface TreeFolder {
  name: string
  /** Path of the folder inside the vault ("" for the root). */
  path: string
  folders: TreeFolder[]
  notes: VaultEntry[]
  /** Notes in this folder and below. */
  count: number
}

const byName = (a: string, b: string) => a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' })

export function buildTree(notes: readonly VaultEntry[]): TreeFolder {
  const root: TreeFolder = { name: '', path: '', folders: [], notes: [], count: 0 }
  for (const note of notes) {
    const parts = note.path.split('/')
    parts.pop()
    let at = root
    at.count++
    for (const part of parts) {
      const path = at.path ? `${at.path}/${part}` : part
      let next = at.folders.find((f) => f.name === part)
      if (!next) at.folders.push((next = { name: part, path, folders: [], notes: [], count: 0 }))
      next.count++
      at = next
    }
    at.notes.push(note)
  }
  const sort = (f: TreeFolder) => {
    f.folders.sort((a, b) => byName(a.name, b.name))
    f.notes.sort((a, b) => byName(a.name, b.name))
    f.folders.forEach(sort)
  }
  sort(root)
  return root
}

/** Folders that lead to a note ("A/B/n.md" → "A", "A/B"). */
export function foldersAbove(path: string): string[] {
  const parts = path.split('/')
  parts.pop()
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}
