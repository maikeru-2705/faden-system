/**
 * Test kit for server tests: the platform on in-memory databases with one campaign ("test") whose GM is the
 * account "Spielleitung"; players join through invitation links with their own accounts. Campaign routes live
 * under C (/api/c/test). Plus a real server on a random port with WebSocket clients that can wait for a message type.
 */
import type { FastifyInstance, LightMyRequestResponse as InjectResponse } from 'fastify'
import { WebSocket } from 'ws'
import type { Content } from '@faden/content'
import { CONTENT_KINDS, loadContentFiles } from '@faden/content/contentFiles'
import { createServer, type Options } from './app.ts'
import { Database } from './db/index.ts'
import { PlatformDatabase } from './db/platform.ts'
import { COOKIE } from './auth.ts'
import { passwordHash } from './security.ts'
import { contentFromDatabase } from './services/contentStore.ts'
import type { CampaignRuntime } from './campaign/runtime.ts'
import type { CampaignRegistry } from './services/campaignRegistry.ts'

export type Message = Record<string, unknown>

export const CAMPAIGN = 'test'
/** Prefix of the test campaign's routes. */
export const C = `/api/c/${CAMPAIGN}`
export const GM_NAME = 'Spielleitung'
export const TEST_PASSWORD = 'ein-sicheres-test-passwort'
const GM_ACCOUNT = 'gm-account'

/** Fixture content (packages/content/fixtures) written into the database, as a GM would have built it. */
export function writeFixtureContent(db: Database) {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ kind, id: x.id, data: x }))))
}

export const cookieFrom = (res: { cookies: Array<{ name: string; value: string }> }) => {
  const c = res.cookies.find((x) => x.name === COOKIE)
  if (!c) throw new Error('no session cookie')
  return `${COOKIE}=${c.value}`
}

export interface TestAppOptions extends Partial<Omit<Options, 'platform' | 'campaignsDir'>> {
  db?: Database
  content?: Content
  musicDir?: string
  imageDir?: string
  soundsDir?: string
  critAnimationsDir?: string
  campaignsDir?: string
}

export interface TestApp {
  app: FastifyInstance
  registry: CampaignRegistry
  db: Database
  platform: PlatformDatabase
  campaign: CampaignRuntime
  /** Session cookie of the GM account. */
  gmCookie(): Promise<string>
  /** The login response of the GM account (has the session cookie). */
  gmLogin(): Promise<InjectResponse>
  /** Takes the invitation with this token with a new account named after the seat: the response (with cookie). */
  acceptInvite(token: string | undefined): Promise<InjectResponse>
  /** Takes an invitation (path /join/<token>) with a new account; the account is named after the seat unless `name` is given. */
  join(path: string, name?: string): Promise<{ cookie: string; status: number }>
  /** Invites a seat and joins it: the player's id and cookie. */
  invitePlayer(gmCookie: string, name: string): Promise<{ id: string; cookie: string }>
}

let accountCounter = 0

/** The platform with the test campaign; nothing listens yet (use app.inject, or app.listen). */
export async function createTestApp(o: TestAppOptions = {}): Promise<TestApp> {
  const db = o.db ?? new Database(':memory:')
  const platform = new PlatformDatabase(':memory:')
  const hash = await passwordHash(TEST_PASSWORD)
  platform.createAccount({ id: GM_ACCOUNT, name: GM_NAME, passwordHash: hash, isAdmin: true })
  platform.createCampaign({ id: CAMPAIGN, name: 'Testkampagne', dir: '/nicht-benutzt' })
  platform.addMember({ campaignId: CAMPAIGN, accountId: GM_ACCOUNT, role: 'gm', playerId: null })
  const { db: _db, content, musicDir, imageDir, soundsDir, critAnimationsDir, campaignsDir, ...rest } = o
  const { app, registry } = await createServer({ platform, campaignsDir: campaignsDir ?? '/nicht-benutzt', ...rest })
  const campaign = registry.attach({ id: CAMPAIGN, db, content: content ?? contentFromDatabase(db), musicDir, imageDir, soundsDir, critAnimationsDir })

  const acceptInvite = async (token: string, name?: string) => {
    const info = await app.inject({ method: 'GET', url: `/api/join/${token}` })
    const seat = info.statusCode === 200 ? (info.json() as { seat: string }).seat : 'Spieler'
    let accountName = name ?? seat
    while (platform.accountByName(accountName)) accountName = `${name ?? seat} ${++accountCounter}`
    return app.inject({ method: 'POST', url: `/api/join/${token}`, payload: { name: accountName, password: TEST_PASSWORD } })
  }
  const gmLogin = () => app.inject({ method: 'POST', url: '/api/login', payload: { name: GM_NAME, password: TEST_PASSWORD } })
  const join = async (path: string, name?: string) => {
    const res = await acceptInvite(path.split('/').pop()!, name)
    return { cookie: res.statusCode === 200 ? cookieFrom(res) : '', status: res.statusCode }
  }
  return {
    app,
    registry,
    db,
    platform,
    campaign,
    async gmCookie() {
      return cookieFrom(await gmLogin())
    },
    gmLogin,
    acceptInvite: (token) => acceptInvite(token ?? ''),
    join,
    async invitePlayer(gmCookie, name) {
      const invite = (await app.inject({ method: 'POST', url: `${C}/gm/players`, payload: { name }, headers: { cookie: gmCookie } })).json() as {
        id: string
        path: string
      }
      return { id: invite.id, cookie: (await join(invite.path, name)).cookie }
    },
  }
}

export interface TestServer {
  app: FastifyInstance
  db: Database
  base: string
  gmLogin(): Promise<string>
  invitePlayer(gmCookie: string, name: string): Promise<{ id: string; cookie: string }>
  connect(cookie: string): Promise<TestClient>
  close(): Promise<void>
}

export interface TestClient {
  ws: WebSocket
  send(message: Message): void
  /** The next message of this type (buffered messages first). */
  next(type: string): Promise<Message>
  /** Sends a command and waits for the answer to it: 'events' (ok) or 'error'. */
  command(command: Message): Promise<Message>
  close(): void
}

/** Starts a server on a fresh in-memory database (or the given one) with the fixture content. */
export async function startTestServer(db = new Database(':memory:'), options: TestAppOptions = {}): Promise<TestServer> {
  if (db.contentCount() === 0) writeFixtureContent(db)
  const t = await createTestApp({ db, ...options })
  const base = await t.app.listen({ port: 0, host: '127.0.0.1' })
  const clients: TestClient[] = []
  return {
    app: t.app,
    db,
    base,
    gmLogin: () => t.gmCookie(),
    invitePlayer: (gm, name) => t.invitePlayer(gm, name),
    async connect(cookie) {
      const client = await connectClient(base, cookie)
      clients.push(client)
      return client
    },
    async close() {
      for (const c of clients) c.close()
      await t.app.close()
    },
  }
}

/** WebSocket URL of the test campaign on a running server. */
export const wsUrl = (base: string) => base.replace('http', 'ws') + `${C}/ws`

let requestCounter = 0

function connectClient(base: string, cookie: string): Promise<TestClient> {
  const ws = new WebSocket(wsUrl(base), { headers: { cookie } })
  const buffer: Message[] = []
  const waiting: Array<{ match: (m: Message) => boolean; resolve: (m: Message) => void }> = []
  ws.on('message', (raw: Buffer) => {
    const m = JSON.parse(raw.toString()) as Message
    const i = waiting.findIndex((w) => w.match(m))
    if (i >= 0) waiting.splice(i, 1)[0]!.resolve(m)
    else buffer.push(m)
  })
  const nextMatching = (match: (m: Message) => boolean) => {
    const i = buffer.findIndex(match)
    if (i >= 0) return Promise.resolve(buffer.splice(i, 1)[0]!)
    return new Promise<Message>((resolve) => waiting.push({ match, resolve }))
  }
  const client: TestClient = {
    ws,
    send: (message) => ws.send(JSON.stringify(message)),
    next: (type) => nextMatching((m) => m.type === type),
    command(command) {
      const request = `t${++requestCounter}`
      client.send({ type: 'command', command, request })
      return nextMatching((m) => m.request === request && (m.type === 'events' || m.type === 'error'))
    },
    close: () => ws.terminate(),
  }
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(client))
    ws.once('error', reject)
  })
}
