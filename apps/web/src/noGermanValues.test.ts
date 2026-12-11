import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { VALUE_RENAMES } from '../../../packages/content/src/migrations/renames.ts'
import { VALUE_RENAMES_IN } from '../../../packages/content/src/migrations/index.ts'

/** Values that were only ever stored in the browser (combat scene setting), so they are in no migration table. */
const BROWSER_ONLY = ['an', 'aus', 'bosse']

const SRC = dirname(fileURLToPath(import.meta.url))
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.tsx') ? [join(dir, d.name)] : []))

describe('fixed values in the markup', () => {
  // JSX attributes like <option value="…"> are plain strings: the compiler does not check them against the
  // English enum types, so a German value left over from before the rename would silently break the control.
  it('use no enum value from before the English rename', () => {
    const old = new Set([
      ...Object.keys(VALUE_RENAMES).filter((k) => VALUE_RENAMES[k] !== k),
      ...Object.values(VALUE_RENAMES_IN).flatMap((m) => Object.keys(m)),
      ...BROWSER_ONLY,
    ])
    const found: string[] = []
    for (const f of files(SRC))
      for (const m of readFileSync(f, 'utf8').matchAll(/\bvalue="([^"]+)"/g)) if (old.has(m[1]!)) found.push(`${f.slice(SRC.length)}: value="${m[1]}"`)
    expect(found).toEqual([])
  })
})
