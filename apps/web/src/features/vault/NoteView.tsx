/**
 * A note, read: React elements built from marked's tokens. Raw HTML in a note is shown as text, links leave the
 * page only for http(s) and mail, and images come from the vault (web images are links, so reading a note never
 * contacts another server).
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Token, Tokens } from 'marked'
import { linkTarget, noteTokens, type WikiToken } from './markdown.ts'
import { readBlob, resolveLink, type VaultEntry } from './vaultFs.ts'
import { vault } from './vaultStore.ts'

interface Ctx {
  entries: readonly VaultEntry[]
  /** Path of the shown note (links resolve next to it). */
  from: string
  /** Opens a note or file of the vault; `create`: the link points nowhere yet. */
  open: (path: string, create?: boolean) => void
}

export function NoteView({ text, path, entries, open }: { text: string; path: string; entries: readonly VaultEntry[]; open: Ctx['open'] }) {
  const tokens = useMemo(() => noteTokens(text), [text])
  const ctx: Ctx = { entries, from: path, open }
  return <div className="note-view">{blocks(tokens, ctx)}</div>
}

function blocks(tokens: readonly Token[], ctx: Ctx): ReactNode {
  return tokens.map((t, i) => <Fragment key={i}>{block(t, ctx)}</Fragment>)
}

function block(t: Token, ctx: Ctx): ReactNode {
  switch (t.type) {
    case 'heading': {
      const H = `h${Math.min(6, (t as Tokens.Heading).depth + 1)}` as 'h2'
      return <H>{inline((t as Tokens.Heading).tokens, ctx)}</H>
    }
    case 'paragraph':
      return <p>{inline((t as Tokens.Paragraph).tokens, ctx)}</p>
    case 'text': {
      const tt = t as Tokens.Text
      return tt.tokens ? inline(tt.tokens, ctx) : tt.text
    }
    case 'blockquote':
      return <blockquote>{blocks((t as Tokens.Blockquote).tokens, ctx)}</blockquote>
    case 'code':
      return (
        <pre>
          <code>{(t as Tokens.Code).text}</code>
        </pre>
      )
    case 'hr':
      return <hr />
    case 'list': {
      const l = t as Tokens.List
      const items = l.items.map((item, i) => (
        <li key={i}>
          {item.task && <input type="checkbox" checked={!!item.checked} readOnly aria-label={item.checked ? 'erledigt' : 'offen'} />}
          {blocks(item.tokens, ctx)}
        </li>
      ))
      return l.ordered ? <ol start={typeof l.start === 'number' ? l.start : undefined}>{items}</ol> : <ul>{items}</ul>
    }
    case 'table': {
      const tb = t as Tokens.Table
      const align = (i: number) => tb.align[i] ?? undefined
      return (
        <div className="note-table">
          <table>
            <thead>
              <tr>
                {tb.header.map((c, i) => (
                  <th key={i} style={{ textAlign: align(i) }}>
                    {inline(c.tokens, ctx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tb.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((c, i) => (
                    <td key={i} style={{ textAlign: align(i) }}>
                      {inline(c.tokens, ctx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'html':
      return <p className="muted">{(t as Tokens.HTML).text}</p>
    case 'space':
    case 'def':
      return null
    default:
      return 'tokens' in t && Array.isArray(t.tokens) ? inline(t.tokens, ctx) : 'text' in t ? String(t.text) : null
  }
}

function inline(tokens: readonly Token[] | undefined, ctx: Ctx): ReactNode {
  return (tokens ?? []).map((t, i) => <Fragment key={i}>{span(t, ctx)}</Fragment>)
}

function span(t: Token, ctx: Ctx): ReactNode {
  switch (t.type) {
    case 'text': {
      const tt = t as Tokens.Text
      return tt.tokens ? inline(tt.tokens, ctx) : tt.text
    }
    case 'escape':
      return (t as Tokens.Escape).text
    case 'strong':
      return <strong>{inline((t as Tokens.Strong).tokens, ctx)}</strong>
    case 'em':
      return <em>{inline((t as Tokens.Em).tokens, ctx)}</em>
    case 'del':
      return <del>{inline((t as Tokens.Del).tokens, ctx)}</del>
    case 'codespan':
      return <code>{(t as Tokens.Codespan).text}</code>
    case 'br':
      return <br />
    case 'link': {
      const l = t as Tokens.Link
      const target = linkTarget(l.href)
      const body = inline(l.tokens, ctx)
      if (target.kind === 'web')
        return (
          <a href={target.url} target="_blank" rel="noopener noreferrer">
            {body}
          </a>
        )
      if (target.kind === 'vault') return <VaultLink target={target.path} ctx={ctx} text={body} />
      return body
    }
    case 'image': {
      const im = t as Tokens.Image
      const target = linkTarget(im.href)
      if (target.kind === 'vault') {
        const hit = resolveLink(ctx.entries, target.path, ctx.from)
        if (hit?.kind === 'image') return <VaultImage path={hit.path} alt={im.text} />
      }
      if (target.kind === 'web')
        return (
          <a href={target.url} target="_blank" rel="noopener noreferrer">
            {im.text || target.url}
          </a>
        )
      return <span className="note-missing">{im.text || im.href}</span>
    }
    case 'wikilink': {
      const w = t as unknown as WikiToken
      if (w.embed) {
        const hit = resolveLink(ctx.entries, w.target, ctx.from)
        if (hit?.kind === 'image') return <VaultImage path={hit.path} alt={w.alias ?? hit.name} />
      }
      return <VaultLink target={w.target} ctx={ctx} text={w.alias ?? w.target.split('#')[0]!.split('/').pop()} />
    }
    case 'html':
      return (t as Tokens.HTML).text
    default:
      return 'tokens' in t && Array.isArray(t.tokens) ? inline(t.tokens, ctx) : 'text' in t ? String(t.text) : null
  }
}

function VaultLink({ target, ctx, text }: { target: string; ctx: Ctx; text: ReactNode }) {
  const hit = resolveLink(ctx.entries, target, ctx.from)
  if (hit)
    return (
      <button type="button" className="note-link" onClick={() => ctx.open(hit.path)}>
        {text}
      </button>
    )
  return (
    <button type="button" className="note-link note-missing" title="Diese Notiz gibt es noch nicht. Klick legt sie an." onClick={() => ctx.open(target, true)}>
      {text}
    </button>
  )
}

/** An image of the vault (read from disk into a blob URL, freed again when it leaves the page). */
export function VaultImage({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const root = vault.root()
    if (!root) return
    let gone = false
    let made: string | null = null
    readBlob(root, path)
      .then((b) => {
        if (gone) return
        made = URL.createObjectURL(b)
        setUrl(made)
      })
      .catch(() => setUrl(null))
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [path])
  return url ? <img className="note-image" src={url} alt={alt} /> : <span className="note-missing">{alt}</span>
}
