/**
 * The server: the platform (accounts, campaigns, login) and, under /api/c/<campaign>, each campaign's live game,
 * workshop and media. Serves the web app.
 */
import { existsSync } from 'node:fs'
import Fastify, { type FastifyInstance } from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyRateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import fastifyWebsocket from '@fastify/websocket'
import type { ContentFiles } from '@faden/content/contentFiles'
import type { PlatformDatabase } from './db/platform.ts'
import { setUpSecurity, setUpSessions } from './auth.ts'
import { CAMPAIGN_PREFIX, campaignScope } from './campaign/scope.ts'
import { CampaignRegistry } from './services/campaignRegistry.ts'
import { BackupService } from './services/backups.ts'
import { campaignPaths } from './dataPaths.ts'
import { registerPlatformRoutes } from './routes/platform.ts'
import { registerPlayerRoutes } from './routes/players.ts'
import { registerMediaRoutes } from './routes/media.ts'
import { registerContentRoutes } from './routes/content.ts'
import { registerGameSocket } from './ws/gameSocket.ts'

export type { Change, Result, Connection } from './campaign/runtime.ts'

export interface Options {
  platform: PlatformDatabase
  /** Where new campaigns get their folder (data/campaigns). */
  campaignsDir: string
  /** The data folder. With it, the server backs up all databases into <dataDir>/backups once a day. */
  dataDir?: string
  /** Code for the first setup (printed to the log at start). */
  setupCode?: string
  /** Content of the fantasy starter, already validated. */
  starter?: ContentFiles
  /** Folder of the built web app (apps/web/dist); if it is missing, the server serves only the API. */
  webRoot?: string
  /** Always set cookies with "Secure" (behind HTTPS, e.g. Tailscale Funnel). */
  secureCookies?: boolean
  /** Public address(es), e.g. https://pc.tailnet.ts.net – allowed as an origin in addition to the Host header. */
  origins?: string[]
  logger?: boolean
  /**
   * Which proxies may tell us the client's address (X-Forwarded-For), e.g. 'loopback' behind Tailscale Funnel.
   * Without it, every client behind the proxy looks the same and shares one rate limit.
   */
  trustProxy?: boolean | string
  /** How often the server checks that each WebSocket is still alive (ms). */
  heartbeatMs?: number
}

/** The app plus the campaign registry (tests put campaigns with in-memory databases into it). */
export async function createServer(opt: Options) {
  const app = Fastify({ logger: opt.logger ?? false, bodyLimit: 16 * 1024, trustProxy: opt.trustProxy ?? false })
  await app.register(fastifyCookie)
  await app.register(fastifyRateLimit, { global: false })
  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 } })

  const { foreignOrigin } = setUpSecurity(app, opt)
  const sessions = setUpSessions(app, opt.platform, opt)
  const registry = new CampaignRegistry(opt.platform, opt.campaignsDir, app.log)
  app.addHook('onClose', async () => registry.close())
  const backups = opt.dataDir
    ? new BackupService({ dataDir: opt.dataDir, platform: opt.platform, campaignDb: (row) => campaignPaths(registry.dirOf(row)).dbPath, log: app.log })
    : undefined
  if (backups) {
    backups.start()
    app.addHook('onClose', async () => backups.stop())
  }

  registerPlatformRoutes(app, opt.platform, registry, sessions, { setupCode: opt.setupCode, starter: opt.starter, backups })

  const scope = campaignScope(registry, sessions)
  await app.register(
    async (campaign) => {
      // Every campaign route needs a seat in the campaign; the WebSocket answers with a close code instead
      campaign.addHook('preHandler', async (req, reply) => {
        if ((req as { ws?: boolean }).ws) return
        return scope.member(req, reply)
      })
      registerPlayerRoutes(campaign, scope, opt.platform)
      registerMediaRoutes(campaign, scope)
      registerContentRoutes(campaign, scope)
      registerGameSocket(campaign, scope, registry, { heartbeatMs: opt.heartbeatMs, foreignOrigin })
    },
    { prefix: CAMPAIGN_PREFIX },
  )

  if (opt.webRoot && existsSync(opt.webRoot)) {
    // wildcard: files are looked up per request, so a new build needs no restart
    await app.register(fastifyStatic, { root: opt.webRoot, wildcard: true })
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0]!
      // Never serve missing assets as HTML (otherwise an outdated tab loads an empty page)
      const spaRoute = !path.startsWith('/api') && !path.startsWith('/ws') && !path.startsWith('/assets/') && !/\.[a-z0-9]+$/i.test(path)
      if (req.method === 'GET' && spaRoute) return reply.sendFile('index.html')
      return reply.code(404).send({ error: 'Nicht gefunden.' })
    })
  }
  return { app, registry, sessions }
}

export async function buildApp(opt: Options): Promise<FastifyInstance> {
  return (await createServer(opt)).app
}
