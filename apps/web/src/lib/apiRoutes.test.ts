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

/** Campaign routes are registered without their prefix (/api/c/:campaign, campaign/scope.ts); platform routes in full. */
function serverRoutes(): RegExp[] {
  const prefix = /CAMPAIGN_PREFIX = '([^']+)'/.exec(readFileSync(join(serverSrc, 'campaign', 'scope.ts'), 'utf8'))![1]!
  const files = [...readdirSync(join(serverSrc, 'routes')).map((f) => join(serverSrc, 'routes', f)), join(serverSrc, 'ws', 'gameSocket.ts')]
  const out: RegExp[] = []
  for (const f of files) {
    if (f.endsWith('.test.ts')) continue
    const scoped = !f.endsWith('platform.ts')
    for (const m of readFileSync(f, 'utf8').matchAll(/app\.(?:get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
      const path = (scoped ? prefix : '') + m[1]!
      out.push(new RegExp('^' + path.replace(/:[A-Za-z]+/g, '[^/]+') + '$'))
    }
  }
  return out
}

/** Platform paths written out, and campaign paths through inCampaign('/…') (with a sample campaign). */
function clientPaths(): string[] {
  const text = readFileSync(join(here, 'api.ts'), 'utf8')
  const clean = (p: string) => p.replace(/\$\{[^}]*\}/g, 'x').split('?')[0]!
  const platform = [...text.matchAll(/['`](\/api\/(?!c\/)[^'`]*)['`]/g)].map((m) => clean(m[1]!))
  const campaign = [...text.matchAll(/inCampaign\(['`](\/[^'`]*)['`]\)/g)].map((m) => '/api/c/kampagne' + clean(m[1]!))
  return [...platform, ...campaign]
}

describe('API contract', () => {
  it('every path the client calls is a server route', () => {
    const routes = serverRoutes()
    expect(routes.length).toBeGreaterThan(10)
    expect(clientPaths().filter((p) => p.startsWith('/api/c/')).length).toBeGreaterThan(15)
    const missing = clientPaths().filter((p) => !routes.some((r) => r.test(p)))
    expect(missing).toEqual([])
  })
})
