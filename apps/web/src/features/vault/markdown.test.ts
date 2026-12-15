import { describe, expect, it } from 'vitest'
import { linkTarget, linksIn, noteTokens, splitFrontMatter } from './markdown.ts'

describe('notes as tokens', () => {
  it('knows Obsidian links and embeds next to ordinary Markdown', () => {
    const tokens = noteTokens('# Nima\n\nSiehe [[Figuren/Bram|Bram]] und ![[karte.png]], dazu [Liste](Orte/Liste.md) und [Web](https://example.org).')
    expect(tokens[0]).toMatchObject({ type: 'heading', depth: 1, text: 'Nima' })
    const inline = (tokens.find((t) => t.type === 'paragraph') as { tokens: Array<Record<string, unknown>> }).tokens
    expect(inline.filter((t) => t.type === 'wikilink')).toEqual([
      expect.objectContaining({ target: 'Figuren/Bram', alias: 'Bram', embed: false }),
      expect.objectContaining({ target: 'karte.png', alias: null, embed: true }),
    ])
    expect(linksIn(tokens)).toEqual(['Figuren/Bram', 'karte.png', 'Orte/Liste.md'])
  })

  it('follows only web links and paths inside the vault', () => {
    expect(linkTarget('https://example.org/a')).toEqual({ kind: 'web', url: 'https://example.org/a' })
    expect(linkTarget('Orte/Gro%C3%9Fe%20Halle.md#Tor')).toEqual({ kind: 'vault', path: 'Orte/Große Halle.md' })
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', '//evil.example/x', 'obsidian://open'])
      expect(linkTarget(bad)).toEqual({ kind: 'none' })
  })

  it('keeps front matter apart', () => {
    expect(splitFrontMatter('---\ntags: [figur]\n---\n# Nima')).toEqual({ body: '# Nima', frontMatter: 'tags: [figur]' })
    expect(splitFrontMatter('# Nima')).toEqual({ body: '# Nima', frontMatter: null })
  })
})
