/**
 * Search through the text of notes, not only their names. Texts are read once and kept in memory (per vault
 * index); every word of the query has to occur in the path or the text, case ignored.
 */
import { readText, type VaultDir, type VaultEntry } from './vaultFs.ts'

/** Notes larger than this are searched by name only. */
export const SEARCH_TEXT_LIMIT = 1_000_000
const SNIPPET = 70

const cache = new Map<string, string>()
let cacheFor: readonly VaultEntry[] | null = null

/** Drops what was read when the vault was indexed again (or a single note that was saved). */
export function resetTexts(entries?: readonly VaultEntry[], path?: string) {
  if (path) return void cache.delete(path)
  if (entries !== cacheFor) {
    cache.clear()
    cacheFor = entries ?? null
  }
}

export const cachedTexts = (): ReadonlyMap<string, string> => cache

/** Reads the notes that are not cached yet, a few at a time; `done` is called after each chunk. Stops when `cancelled()`. */
export async function readTexts(root: VaultDir, notes: readonly VaultEntry[], cancelled: () => boolean, done: () => void, chunk = 40) {
  const todo = notes.filter((n) => !cache.has(n.path))
  for (let i = 0; i < todo.length; i += chunk) {
    if (cancelled()) return
    await Promise.all(
      todo.slice(i, i + chunk).map(async (n) => {
        try {
          const text = await readText(root, n.path)
          cache.set(n.path, text.length > SEARCH_TEXT_LIMIT ? '' : text)
        } catch {
          cache.set(n.path, '')
        }
      }),
    )
    done()
  }
}

export interface Hit {
  entry: VaultEntry
  /** A piece of the text around the first match, when the text (not only the path) matched. */
  snippet: string | null
}

export const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean)

function snippetOf(text: string, words: string[]): string | null {
  const lower = text.toLowerCase()
  const at = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0)
  if (at.length === 0) return null
  const from = Math.max(0, Math.min(...at) - SNIPPET / 2)
  const piece = text
    .slice(from, from + SNIPPET * 2)
    .replace(/\s+/g, ' ')
    .trim()
  return `${from > 0 ? '… ' : ''}${piece}${from + SNIPPET * 2 < text.length ? ' …' : ''}`
}

/** Notes whose path and text together contain every word; path matches first. */
export function searchNotes(notes: readonly VaultEntry[], query: string, texts: ReadonlyMap<string, string>): Hit[] {
  const words = wordsOf(query)
  if (words.length === 0) return notes.map((entry) => ({ entry, snippet: null }))
  const byPath: Hit[] = []
  const byText: Hit[] = []
  for (const entry of notes) {
    const path = entry.path.toLowerCase()
    if (words.every((w) => path.includes(w))) {
      byPath.push({ entry, snippet: null })
      continue
    }
    const text = texts.get(entry.path)
    if (!text) continue
    const lower = text.toLowerCase()
    if (words.every((w) => path.includes(w) || lower.includes(w))) byText.push({ entry, snippet: snippetOf(text, words) })
  }
  return [...byPath, ...byText]
}
