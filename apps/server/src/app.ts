/**
 * The server: login (GM password, invitation links), live game over WebSocket, serving the web app.
 * Specification: docs/specs/05, plan: docs/plaene/phase-4-meilenstein-1.md
 */
import { existsSync } from 'node:fs'
import Fastify, { type FastifyInstance } from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyRateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import fastifyWebsocket from '@fastify/websocket'
import type { WebSocket } from 'ws'
import { type Content } from '@faden/content'

import { type ContentKind } from '@faden/content/dateien'

import { emptyState, replayTolerant, type StoredEvent, type GameState } from '@faden/game'
import { CONFIG, Database } from './db/index.ts'
import { projectLogFor, projectStateFor, LOG_LENGTH, projectContentFor } from './projection.ts'
import { MusicService } from './services/music.ts'
import { ImageService } from './services/images.ts'
import { SoundService } from './services/sounds.ts'
import { CritAnimationService } from './services/critAnimations.ts'
import { registerPlayerRoutes } from './routes/players.ts'
import { registerMediaRoutes } from './routes/media.ts'
import { registerContentRoutes } from './routes/content.ts'
import { registerGameSocket } from './ws/gameSocket.ts'
import { passwordHash } from './security.ts'
import { type Me, setUpSecurity, setUpSessions } from './auth.ts'
import { contentFromDatabase, checkContentChanges } from './services/contentStore.ts'

export interface Options {
  db: Database
  /**
   * Content at startup. If missing: from the database (E-141), which is how the server starts. Tests pass test data
   * here; changes from the workshop always end up in the database.
   */
  content?: Content
  /** Folder for uploaded music (E-75). Without it there is no music. */
  musicDir?: string
  /** Folder for images of the battle scene (E-81). */
  imageDir?: string
  /** Custom sound files (E-92), e.g. daten/klaenge. */
  soundsDir?: string
  /** Shared crit animations and their graphics. */
  critAnimationsDir?: string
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

export interface Connection {
  socket: WebSocket
  me: Me
}

export type Change = { kind: ContentKind; id: string; data: unknown | null }
export type Result = { ok: true } | { ok: false; code: number; error: string; problems?: string[] }

/** Everything the routes and the WebSocket share: the app, the database, content, game state, sessions, connections, services. */
export async function createContext(opt: Options) {
  const { db } = opt
  const app = Fastify({ logger: opt.logger ?? false, bodyLimit: 16 * 1024, trustProxy: opt.trustProxy ?? false })
  /** The loaded content; replaced as a whole when the GM changes something. */
  const store: { content: Content } = {
    content:
      opt.content ??
      contentFromDatabase(db, (skipped) => {
        for (const s of skipped) app.log.error({ kind: s.kind, id: s.id, problems: s.problems }, 'stored content does not load; left out until it is fixed')
      }),
  }

  await app.register(fastifyCookie)
  await app.register(fastifyRateLimit, { global: false })
  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 } })

  const { foreignOrigin } = setUpSecurity(app, opt)
  const { startSession, setSessionCookie, sessionId, meFrom, gmOnly } = setUpSessions(app, db, opt)

  // ── Game state ───────────────────────────────────────────────────────────
  /** The event log (the recent part) and the state built from it. */
  const session: { events: StoredEvent[]; state: GameState } = { events: [], state: emptyState() }
  /** Rebuilds the state from the stored log. A broken entry is logged and skipped, so the game still starts. */
  const replayLog = () => {
    session.events = db.allEvents(({ seq, error }) => app.log.error({ seq, err: error }, 'stored event is not valid JSON; skipped'))
    session.state = replayTolerant(
      session.events.map((e) => e.event),
      (i, error) => app.log.error({ seq: session.events[i]?.seq, err: error }, 'stored event could not be applied; skipped'),
    )
  }
  replayLog()
  const connections = new Set<Connection>()

  /** State and log as this viewer may see them (projection.ts): players get no GM secrets. */
  const stateFor = (me: Me) => projectStateFor(me, session.state, store.content)
  const logFor = (me: Me) => projectLogFor(me, session.events, session.state, store.content).slice(-LOG_LENGTH)
  const send = (v: Connection, msgText: unknown) => {
    if (v.socket.readyState === v.socket.OPEN) v.socket.send(JSON.stringify(msgText))
  }
  const present = () => {
    const online = new Map<string, string>()
    for (const v of connections) online.set(v.me.id ?? 'gm', v.me.name)
    return [...online.entries()].map(([id, name]) => ({ id, name }))
  }
  const playersFor = (me: Me) =>
    db
      .listPlayers()
      .filter((s) => !s.revoked || me.role === 'gm')
      .map((s) => ({ id: s.id, name: s.name, revoked: !!s.revoked }))
  const sendPresence = () => {
    for (const v of connections) send(v, { type: 'presence', online: present(), player: playersFor(v.me) })
  }
  const sendState = () => {
    for (const v of connections) {
      send(v, { type: 'state', state: stateFor(v.me), events: logFor(v.me) })
    }
  }

  // ── Music (E-75 to E-77) ──────────────────────────────────────────────────
  const musicData = () => (music ? { status: music.status, title: music.trackTitle(), now: Date.now() } : null)
  const music = opt.musicDir
    ? new MusicService(db, opt.musicDir, () => {
        for (const v of connections) send(v, { type: 'music', music: musicData() })
      })
    : null
  app.addHook('onClose', async () => music?.end())

  // ── Images for the battle scene (E-81) ───────────────────────────────────────
  const images = opt.imageDir
    ? new ImageService(opt.imageDir, () => {
        for (const v of connections) send(v, { type: 'images', images: images!.list() })
      })
    : null

  // ── Content: maps and encounters (E-66, E-68) ───────────────────────────
  const contentFor = (me: Me) => projectContentFor(me, session.state, store.content)
  const sendContent = () => {
    for (const v of connections) send(v, { type: 'content', content: contentFor(v.me) })
  }
  /**
   * Validates all content with the changes (`daten: null` = delete). Only if everything fits are the
   * files written and all connections given the new state.
   */
  /**
   * Checks all content with the changes (`data: null` = delete). Only if everything fits are they stored
   * and every connection gets the new content.
   */
  const changeContent = (changes: Change[], { atMost = 100, checkOnly = false } = {}): Result => {
    const checked = checkContentChanges(store.content, session.state, changes, atMost)
    if (!checked.ok) return checked
    const isNew = checked.next
    if (checkOnly) return { ok: true }
    // Into the database (E-141): validated and normalized, all changes in one go
    db.writeContent(
      changes.map(({ kind: kind, id, data: data }) => ({ kind: kind, id, data: data === null ? null : (isNew[kind] as ReadonlyMap<string, unknown>).get(id) })),
    )
    store.content = isNew
    sendContent()
    return { ok: true }
  }

  const sounds = opt.soundsDir
    ? new SoundService(opt.soundsDir, () => {
        for (const v of connections) send(v, { type: 'sounds' })
      })
    : null
  const critAnimations = opt.critAnimationsDir
    ? new CritAnimationService(opt.critAnimationsDir, () => {
        for (const v of connections) send(v, { type: 'critAnimations', ...critAnimations!.answer() })
      })
    : null
  return {
    app,
    db,
    opt,
    store,
    session,
    foreignOrigin,
    startSession,
    setSessionCookie,
    sessionId,
    meFrom,
    gmOnly,
    replayLog,
    connections,
    stateFor,
    logFor,
    send,
    present,
    playersFor,
    sendPresence,
    sendState,
    musicData,
    music,
    images,
    contentFor,
    sendContent,
    changeContent,
    sounds,
    critAnimations,
  }
}
export type ServerContext = Awaited<ReturnType<typeof createContext>>

export async function buildApp(opt: Options): Promise<FastifyInstance> {
  const ctx = await createContext(opt)
  const { app } = ctx
  registerPlayerRoutes(ctx)
  registerMediaRoutes(ctx)
  registerContentRoutes(ctx)
  registerGameSocket(ctx)

  // ── Web app ────────────────────────────────────────────────────────────────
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

  return app
}

/** Set the GM password (command line or first start). */
export async function setGmPassword(db: Database, password: string) {
  if (password.length < 10) throw new Error('Das SL-Passwort braucht mindestens 10 Zeichen.')
  db.setConfig(CONFIG.gmPassword, await passwordHash(password))
}
