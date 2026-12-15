/**
 * Notes as tokens: marked's lexer plus Obsidian's links ("[[Nima]]", "[[Nima|die Sehne]]", "![[karte.png]]").
 * The view builds React elements from the tokens (NoteView.tsx); no HTML from a note ever reaches the page.
 */
import { Marked, type Token, type TokenizerExtension } from 'marked'

export interface WikiToken {
  type: 'wikilink'
  raw: string
  /** "![[…]]": show the file instead of linking it. */
  embed: boolean
  target: string
  /** Shown text ("[[Nima|die Sehne]]" → "die Sehne"). */
  alias: string | null
}

const wikilink: TokenizerExtension = {
  name: 'wikilink',
  level: 'inline',
  start: (src) => {
    const i = src.search(/!?\[\[/)
    return i < 0 ? undefined : i
  },
  tokenizer(src) {
    const m = /^(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/.exec(src)
    if (!m) return undefined
    return { type: 'wikilink', raw: m[0], embed: m[1] === '!', target: m[2]!.trim(), alias: m[3]?.trim() || null } satisfies WikiToken
  },
}

const parser = new Marked({ gfm: true, breaks: true, extensions: [wikilink] })

/** The note without its YAML front matter, and the front matter as text (Obsidian's properties). */
export function splitFrontMatter(text: string): { body: string; frontMatter: string | null } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  return m ? { body: text.slice(m[0].length), frontMatter: m[1]! } : { body: text, frontMatter: null }
}

export const noteTokens = (text: string): Token[] => parser.lexer(splitFrontMatter(text).body)

/** What a Markdown link points to: a website, another note or file in the vault, or nothing usable. */
export function linkTarget(href: string): { kind: 'web'; url: string } | { kind: 'vault'; path: string } | { kind: 'none' } {
  const h = href.trim()
  if (/^(https?:|mailto:)/i.test(h)) return { kind: 'web', url: h }
  // Any other scheme (javascript:, data:, file:, obsidian: …) is not followed
  if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith('//')) return { kind: 'none' }
  try {
    const path = decodeURIComponent(h.split('#')[0]!)
    return path ? { kind: 'vault', path } : { kind: 'none' }
  } catch {
    return { kind: 'none' }
  }
}

/** All links of a note to other notes and files (for "Verweise"). */
export function linksIn(tokens: readonly Token[]): string[] {
  const out: string[] = []
  const walk = (list: readonly Token[]) => {
    for (const t of list) {
      if (t.type === 'wikilink') out.push((t as unknown as WikiToken).target)
      else if (t.type === 'link') {
        const l = linkTarget((t as { href: string }).href)
        if (l.kind === 'vault') out.push(l.path)
      }
      const nested = t as { tokens?: Token[]; items?: Array<{ tokens: Token[] }> }
      if (nested.tokens) walk(nested.tokens)
      if (nested.items) for (const i of nested.items) walk(i.tokens)
    }
  }
  walk(tokens)
  return out
}
