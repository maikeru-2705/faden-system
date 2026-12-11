import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = dirname(fileURLToPath(import.meta.url))
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]))
const all = files(SRC)

/** Classes that carry no style of their own: hooks for tests, queries or state, styled through a parent if at all. */
const UNSTYLED = new Set<string>([
  // markers for state or structure, styled through their parent or not at all
  'characters-empty',
  'review',
  'ability-column',
  'ability-slots',
  'own',
  'icon',
  'closed',
  'learned',
  'characters-workshop-form',
])

function cssClasses(): Set<string> {
  const out = new Set<string>()
  for (const f of all.filter((f) => f.endsWith('.css'))) {
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/\.(-?[_a-zA-Z][_a-zA-Z0-9-]*)/g)) out.add(m[1]!)
  }
  return out
}

/** Whole class names written literally in className attributes (parts next to `${…}` are left out). */
function usedClasses(): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of all.filter((f) => f.endsWith('.tsx'))) {
    const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const add = (text: string, openLeft: boolean, openRight: boolean, node: ts.Node) => {
      const parts = text.split(/\s+/)
      parts.forEach((p, i) => {
        if (!p || (i === 0 && openLeft) || (i === parts.length - 1 && openRight)) return
        if (!out.has(p)) out.set(p, `${relative(SRC, f)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`)
      })
    }
    const inClass = (n: ts.Node): void => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text, false, false, n)
      else if (ts.isTemplateExpression(n)) {
        add(n.head.text, false, n.templateSpans.length > 0, n)
        n.templateSpans.forEach((s, i) => {
          inClass(s.expression)
          add(s.literal.text, true, i < n.templateSpans.length - 1, n)
        })
        return
      } else if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(n.operatorToken.kind))
        return
      else if (ts.isCallExpression(n)) return
      ts.forEachChild(n, inClass)
    }
    const visit = (n: ts.Node): void => {
      if (ts.isJsxAttribute(n) && n.name.getText(sf) === 'className' && n.initializer) {
        const init = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer
        if (init) inClass(init)
        return
      }
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  return out
}

describe('CSS classes', () => {
  // Class names are plain strings: nothing else notices when markup and stylesheet drift apart (e.g. after a rename).
  it('every class written in the markup is defined in a stylesheet', () => {
    const defined = cssClasses()
    const missing = [...usedClasses()].filter(([c]) => !defined.has(c) && !UNSTYLED.has(c)).map(([c, where]) => `${c} (${where})`)
    expect(missing).toEqual([])
  })
})
