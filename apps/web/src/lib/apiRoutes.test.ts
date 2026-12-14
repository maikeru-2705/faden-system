/**
 * Contract between the web client and the server: every API path the client calls must be a route the server
 * registers. (After the English rename the client kept calling /widerrufen and /neuer-link for months.)
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const serverSrc = resolve(here, '../../../server/src')

function serverRoutes(): RegExp[] {
  const files = [...readdirSync(join(serverSrc, 'routes')).map((f) => join(serverSrc, 'routes', f)), join(serverSrc, 'ws', 'gameSocket.ts')]
  const out: RegExp[] = []
  for (const f of files) {
    if (f.endsWith('.test.ts')) continue
    for (const m of readFileSync(f, 'utf8').matchAll(/app\.(?:get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
      out.push(new RegExp('^' + m[1]!.replace(/:[A-Za-z]+/g, '[^/]+') + '$'))
    }
  }
  return out
}

function clientPaths(): string[] {
  const text = readFileSync(join(here, 'api.ts'), 'utf8')
  return [...text.matchAll(/['`](\/api\/[^'`]*)['`]/g)].map((m) => m[1]!.replace(/\$\{[^}]*\}/g, 'x').split('?')[0]!)
}

describe('API contract', () => {
  it('every path the client calls is a server route', () => {
    const routes = serverRoutes()
    expect(routes.length).toBeGreaterThan(10)
    const missing = clientPaths().filter((p) => !routes.some((r) => r.test(p)))
    expect(missing).toEqual([])
  })
})
