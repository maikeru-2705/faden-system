/**
 * Test kit for server tests: a real server on a random port with an in-memory database,
 * GM login, player invites and WebSocket clients that can wait for a message type.
 */
import type { FastifyInstance } from 'fastify'
import { WebSocket } from 'ws'
import { CONTENT_KINDS, loadContentFiles } from '@faden/content/dateien'
import { buildApp, setGmPassword, type Options } from './app.ts'
import { CONFIG, Database } from './db/index.ts'
import { COOKIE } from './auth.ts'
import { contentFromDatabase } from './services/contentStore.ts'

export type Message = Record<string, unknown>

const GM_PASSWORD = 'ein-sicheres-sl-passwort'

/** Fixture content (packages/content/fixtures) written into the database, as a GM would have built it. */
export function writeFixtureContent(db: Database) {
  const t = loadContentFiles()
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (t[kind] as Array<{ id: string }>).map((x) => ({ kind: kind, id: x.id, data: x }))))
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
  /** Sends a command and waits for the answer to it: 'ereignisse' (ok) or 'fehler'. */
  command(command: Message): Promise<Message>
  close(): void
}

/** Starts a server on a fresh in-memory database (or the given one) with the fixture content. */
export async function startTestServer(db = new Database(':memory:'), options: Partial<Options> = {}): Promise<TestServer> {
  if (db.contentCount() === 0) writeFixtureContent(db)
  if (!db.config(CONFIG.gmPassword)) await setGmPassword(db, GM_PASSWORD)
  const app = await buildApp({ db, content: contentFromDatabase(db), ...options })
  const base = await app.listen({ port: 0, host: '127.0.0.1' })
  const cookieFrom = (res: { cookies: Array<{ name: string; value: string }> }) => {
    const c = res.cookies.find((x) => x.name === COOKIE)
    if (!c) throw new Error('no session cookie')
    return `${COOKIE}=${c.value}`
  }
  const clients: TestClient[] = []
  return {
    app,
    db,
    base,
    async gmLogin() {
      return cookieFrom(await app.inject({ method: 'POST', url: '/api/gm/login', payload: { password: GM_PASSWORD } }))
    },
    async invitePlayer(gmCookie, name) {
      const invite = (await app.inject({ method: 'POST', url: '/api/gm/players', payload: { name }, headers: { cookie: gmCookie } })).json() as {
        id: string
        path: string
      }
      const res = await app.inject({ method: 'POST', url: '/api/invitation', payload: { token: invite.path.split('/').pop()! } })
      return { id: invite.id, cookie: cookieFrom(res) }
    },
    async connect(cookie) {
      const client = await connectClient(base, cookie)
      clients.push(client)
      return client
    },
    async close() {
      for (const c of clients) c.close()
      await app.close()
    },
  }
}

let requestCounter = 0

function connectClient(base: string, cookie: string): Promise<TestClient> {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } })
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
      client.send({ type: 'command', command: command, request: request })
      return nextMatching((m) => m.request === request && (m.type === 'events' || m.type === 'error'))
    },
    close: () => ws.terminate(),
  }
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(client))
    ws.once('error', reject)
  })
}
