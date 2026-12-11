/**
 * The server: login (GM password, invitation links), live game over WebSocket, serving the web app.
 * Specification: docs/specs/05, plan: docs/plaene/phase-4-meilenstein-1.md
 */
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomInt, randomUUID } from 'node:crypto'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyRateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import fastifyWebsocket from '@fastify/websocket'
import type { WebSocket } from 'ws'
import { seededRng, type ImportStatus, imageCharacter } from '@faden/shared'
import { ContentError, OWN_PREFIX, own, coreData, loadContent, withOwnContent, type Encounter, type Content, type GameMap, type Scene } from '@faden/content'

import { ID_PATTERN, type ContentKind, type ContentFiles, CONTENT_KINDS, emptyContent } from '@faden/content/dateien'
import { allEntries, displayName, readExchange, imageKey, dataUrlBytes, exportContent, withDependencies, type Entry } from './services/exchange.ts'

import { apply, executeCommand, mapInFog, emptyState, parseCommand, replayTolerant, type Actor, type StoredEvent, type GameState } from '@faden/game'
import { CONFIG, Database } from './db/index.ts'
import { clientStaysInSync, projectLogFor, projectStateFor } from './projection.ts'
import { MusicService } from './services/music.ts'
import { ImageService, MAX_IMAGE_BYTES } from './services/images.ts'
import { SoundService } from './services/sounds.ts'
import { CritAnimationService } from './services/critAnimations.ts'
import { Readable } from 'node:stream'
import type { MusicAction } from '@faden/game'
import { secretValue, secretHash, shortId, passwordHash, verifyPassword } from './security.ts'

/** A stored content item that did not load and was left out. */
export interface SkippedContent {
  kind: ContentKind
  id: string
  problems: string[]
}

/**
 * Content from the database (E-141), validated as when saving.
 *
 * If the stored content as a whole does not load (e.g. an item from an older version clashes with a built-in
 * ID), the game must still start: every item that loads is kept, the others are skipped and reported through
 * `onSkipped`. They stay in the database, so nothing is lost.
 */
export function contentFromDatabase(db: Database, onSkipped?: (skipped: SkippedContent[]) => void): Content {
  const content = db.loadContentRows()
  try {
    return loadContent(withOwnContent(coreData(), content))
  } catch (err) {
    if (!(err instanceof ContentError)) throw err
  }
  const accepted = emptyContent()
  const accepts = (kind: ContentKind, item: unknown) => {
    try {
      loadContent(withOwnContent(coreData(), { ...accepted, [kind]: [...accepted[kind], item] }))
      return null
    } catch (err) {
      if (!(err instanceof ContentError)) throw err
      return err.problems
    }
  }
  // Items can depend on each other (an encounter on a map): repeat until a pass accepts nothing new
  let rest = CONTENT_KINDS.flatMap((kind) => (content[kind] as unknown[]).map((item) => ({ kind: kind, item })))
  let last = new Map<unknown, string[]>()
  for (let progress = true; progress && rest.length;) {
    progress = false
    last = new Map()
    const next: typeof rest = []
    for (const r of rest) {
      const problems = accepts(r.kind, r.item)
      if (problems) {
        next.push(r)
        last.set(r.item, problems)
      } else {
        ;(accepted[r.kind] as unknown[]).push(r.item)
        progress = true
      }
    }
    rest = next
  }
  onSkipped?.(rest.map(({ kind: kind, item }) => ({ kind: kind, id: String((item as { id?: unknown }).id), problems: last.get(item) ?? [] })))
  return loadContent(withOwnContent(coreData(), accepted))
}

export const COOKIE = 'faden_session'
/** Cookie name before the English rename; still accepted and moved to COOKIE, so nobody gets logged out. */
export const LEGACY_COOKIE = 'faden_sitzung'
const SESSION_DAYS = 30
const GM_NAME = 'Spielleitung'
const LOG_LENGTH = 300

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

export interface Me {
  role: 'gm' | 'player'
  id: string | null
  name: string
}

/** Liveness per socket for the heartbeat: set on every pong, cleared before every ping. */
const alive = new WeakMap<WebSocket, boolean>()

interface Connection {
  socket: WebSocket
  me: Me
}

export async function buildApp(opt: Options): Promise<FastifyInstance> {
  const { db } = opt
  const app = Fastify({ logger: opt.logger ?? false, bodyLimit: 16 * 1024, trustProxy: opt.trustProxy ?? false })
  let content =
    opt.content ??
    contentFromDatabase(db, (skipped) => {
      for (const s of skipped) app.log.error({ kind: s.kind, id: s.id, problems: s.problems }, 'stored content does not load; left out until it is fixed')
    })

  await app.register(fastifyCookie)
  await app.register(fastifyRateLimit, { global: false })
  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 } })

  // ── Security headers and origin check ──────────────────────────────────
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'no-referrer')
    reply.header('X-Frame-Options', 'DENY')
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
  })
  const allowed = new Set((opt.origins ?? []).map((u) => new URL(u).host))
  const foreignOrigin = (req: FastifyRequest) => {
    const origin = req.headers.origin
    if (!origin) return false
    try {
      const host = new URL(origin).host
      return host !== req.headers.host && !allowed.has(host)
    } catch {
      return true
    }
  }
  app.addHook('preHandler', async (req, reply) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && foreignOrigin(req)) {
      return reply.code(403).send({ error: 'Fremder Ursprung.' })
    }
  })

  // ── Sitzungen ──────────────────────────────────────────────────────────────
  // Behind Tailscale Funnel (HTTPS) start with FADEN_SECURE=1; locally (http://localhost) without it.
  const isSecure = () => opt.secureCookies === true
  const startSession = (_req: FastifyRequest, reply: FastifyReply, role: 'gm' | 'player', playerId: string | null) => {
    const id = secretValue()
    db.createSession(secretHash(id), role, playerId, SESSION_DAYS)
    setSessionCookie(reply, id)
  }
  const setSessionCookie = (reply: FastifyReply, id: string) =>
    reply.setCookie(COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure(),
      path: '/',
      maxAge: SESSION_DAYS * 86_400,
    })
  const sessionId = (req: FastifyRequest): string | undefined => req.cookies[COOKIE] ?? req.cookies[LEGACY_COOKIE]
  app.addHook('onRequest', async (req, reply) => {
    const legacy = req.cookies[LEGACY_COOKIE]
    if (legacy === undefined) return
    if (req.cookies[COOKIE] === undefined) setSessionCookie(reply, legacy)
    reply.clearCookie(LEGACY_COOKIE, { path: '/' })
  })
  const meFrom = (req: FastifyRequest): Me | null => {
    const id = sessionId(req)
    if (!id) return null
    const s = db.session(secretHash(id))
    if (!s) return null
    if (s.role === 'gm') return { role: 'gm', id: null, name: GM_NAME }
    const sp = s.player_id ? db.player(s.player_id) : undefined
    if (!sp || sp.revoked) return null
    return { role: 'player', id: sp.id, name: sp.name }
  }
  const gmOnly = async (req: FastifyRequest, reply: FastifyReply) => {
    const me = meFrom(req)
    if (me?.role !== 'gm') return reply.code(401).send({ error: 'Nur für die Spielleitung.' })
  }

  // ── Spielzustand ───────────────────────────────────────────────────────────
  let events: StoredEvent[] = []
  let gameState: GameState = emptyState()
  /** Rebuilds the state from the stored log. A broken entry is logged and skipped, so the game still starts. */
  const replayLog = () => {
    events = db.allEvents(({ seq, error }) => app.log.error({ seq, err: error }, 'stored event is not valid JSON; skipped'))
    gameState = replayTolerant(
      events.map((e) => e.event),
      (i, error) => app.log.error({ seq: events[i]?.seq, err: error }, 'stored event could not be applied; skipped'),
    )
  }
  replayLog()
  const connections = new Set<Connection>()

  /** State and log as this viewer may see them (projection.ts): players get no GM secrets. */
  const stateFor = (me: Me) => projectStateFor(me, gameState, content)
  const logFor = (me: Me) => projectLogFor(me, events, gameState, content).slice(-LOG_LENGTH)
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
  const rawContent = (): ContentFiles => ({
    maps: [...content.maps.values()],
    encounters: [...content.encounters.values()],
    scenes: [...content.scenes.values()],
    abilities: own(content.abilities),
    combatArts: own(content.combatArts),
    characters: [...content.characters.values()],
    enemies: [...content.enemies.values()],
    categories: [...content.categories.values()],
  })
  /** Players see no GM notes (E-68) and only the scene currently shown to them (E-102). */
  const contentFor = (
    me: Me,
  ): {
    maps: GameMap[]
    encounters: Encounter[]
    scenes: Scene[]
    abilities: unknown[]
    combatArts: unknown[]
    characters: unknown[]
    enemies: unknown[]
    categories: unknown[]
  } => {
    const maps = [...content.maps.values()]
    const encounters = [...content.encounters.values()]
    // Everyone needs custom abilities and arts (arc, prediction); they are not GM secrets
    // The same goes for heir and enemy values from the workshop (status image, prediction, arcs)
    const rules = {
      abilities: own(content.abilities),
      combatArts: own(content.combatArts),
      characters: [...content.characters.values()],
      enemies: [...content.enemies.values()],
      categories: [...content.categories.values()],
    }
    if (me.role === 'gm') return { maps: maps, encounters: encounters, scenes: [...content.scenes.values()], ...rules }
    const shown =
      gameState.scene && (gameState.scene.on === null || (me.id !== null && gameState.scene.on.includes(me.id)))
        ? content.scenes.get(gameState.scene.id)
        : undefined
    // Exploration maps in fog (E-132): zones that encounters refer to stay
    const needed = new Set(
      encounters.flatMap((b) => [
        ...b.startZones,
        ...b.reinforcement.flatMap((v) => (v.zone ? [v.zone] : [])),
        ...b.victory.flatMap((s) => (s.kind === 'reach_tile' ? [s.zone] : [])),
      ]),
    )
    const revealed = (id: string) => (gameState.exploration?.map === id ? gameState.exploration.revealed : [])
    return {
      ...rules,
      // Players only learn about battle dialogue (E-133) once it is running
      enemies: rules.enemies.map((g) => ({ ...(g as object), dialogues: [] })),
      scenes: shown ? [{ ...shown, note: undefined }] : [],
      maps: maps
        .map((k) => mapInFog(k, revealed(k.id), needed))
        .map((k) => ({
          ...k,
          template: undefined,
          templateAlignment: undefined,
          objects: k.objects.map(({ hint: _h, ...o }) => o),
          // Zones stay (encounters refer to them), only the GM hints are dropped
          zones: k.zones.map(({ hint: _h, ...z }) => z),
        })),
      encounters: encounters.map((b) => ({
        ...b,
        rules: [],
        old5e: undefined,
        enemies: b.enemies.map(({ note: _n, dialogues: _g, ...g }) => g),
        reinforcement: b.reinforcement.map(({ condition: _b, ...v }) => v),
      })),
    }
  }
  const sendContent = () => {
    for (const v of connections) send(v, { type: 'content', content: contentFor(v.me) })
  }
  /**
   * Validates all content with the changes (`daten: null` = delete). Only if everything fits are the
   * files written and all connections given the new state.
   */
  type Change = { kind: ContentKind; id: string; data: unknown | null }
  type Result = { ok: true } | { ok: false; code: number; error: string; problems?: string[] }
  const changeContent = (changes: Change[], { atMost: atMost = 100, checkOnly: checkOnly = false } = {}): Result => {
    if (changes.length === 0 || changes.length > atMost) return { ok: false, code: 400, error: 'Keine oder zu viele Änderungen.' }
    const raw = rawContent()
    const listen: Record<ContentKind, Array<{ id: string }>> = {
      maps: raw.maps as Array<{ id: string }>,
      encounters: raw.encounters as Array<{ id: string }>,
      scenes: raw.scenes as Array<{ id: string }>,
      abilities: raw.abilities as Array<{ id: string }>,
      combatArts: raw.combatArts as Array<{ id: string }>,
      characters: raw.characters as Array<{ id: string }>,
      enemies: raw.enemies as Array<{ id: string }>,
      categories: raw.categories as Array<{ id: string }>,
    }
    for (const { kind: kind, id, data: data } of changes) {
      if (!(CONTENT_KINDS as readonly string[]).includes(kind)) return { ok: false, code: 400, error: 'Unbekannte Inhaltsart.' }
      if (typeof id !== 'string' || !ID_PATTERN.test(id)) return { ok: false, code: 400, error: 'Ungültige ID: nur a–z, 0–9 und _ (höchstens 60 Zeichen).' }
      if ((kind === 'abilities' || kind === 'combatArts') && !id.startsWith(OWN_PREFIX))
        return { ok: false, code: 400, error: `Eigene Fähigkeiten und Künste beginnen mit „${OWN_PREFIX}“; eingebaute lassen sich nicht ändern.` }
      // Heirs and enemies: not while they are in the running encounter (values, HP, weapons apply from the start of the fight)
      if (
        (kind === 'characters' || kind === 'enemies') &&
        gameState.encounter &&
        Object.values(gameState.units).some((e) =>
          kind === 'characters' ? e.source.kind === 'character' && e.source.id === id : e.source.kind === 'enemy' && e.source.template === id,
        )
      ) {
        return { ok: false, code: 409, error: `„${id}“ steht in der laufenden Begegnung. Erst die Begegnung beenden, dann ändern.` }
      }
      // The running fight: its map and the encounter itself stay as they were when it started
      // (otherwise walls, zones and reinforcements would change under the units)
      if (data !== null && gameState.encounter && ((kind === 'maps' && gameState.map === id) || (kind === 'encounters' && gameState.encounter === id))) {
        return {
          ok: false,
          code: 409,
          error:
            kind === 'maps'
              ? 'Auf dieser Karte läuft gerade eine Begegnung. Erst die Begegnung beenden, dann ändern.'
              : 'Diese Begegnung läuft gerade. Erst die Begegnung beenden, dann ändern.',
        }
      }
      if (kind === 'characters' && data !== null && gameState.characters[id]) return { ok: false, code: 409, error: 'Diese ID gehört einer Spielerfigur.' }
      if (kind === 'characters' && data === null && gameState.assignment[id])
        return { ok: false, code: 409, error: 'Diese Figur ist einem Spieler zugeteilt. Erst die Zuteilung aufheben, dann löschen.' }
      if (data === null && (kind === 'maps' ? gameState.map === id : kind === 'encounters' ? gameState.encounter === id : gameState.scene?.id === id)) {
        return {
          ok: false,
          code: 409,
          error:
            kind === 'maps'
              ? 'Auf dieser Karte läuft gerade eine Begegnung.'
              : kind === 'encounters'
                ? 'Diese Begegnung läuft gerade.'
                : 'Diese Szene wird gerade gezeigt.',
        }
      }
      listen[kind] = listen[kind].filter((x) => x.id !== id)
      if (data !== null) {
        if (typeof data !== 'object' || Array.isArray(data)) return { ok: false, code: 400, error: 'Ungültige Daten.' }
        listen[kind].push({ ...(data as object), id })
      }
    }
    let isNew: Content
    try {
      isNew = loadContent(withOwnContent(coreData(), listen))
    } catch (err) {
      if (err instanceof ContentError) return { ok: false, code: 400, error: 'Die Prüfung hat Fehler gefunden.', problems: err.problems }
      throw err
    }
    if (checkOnly) return { ok: true }
    // Into the database (E-141): validated and normalized, all changes in one go
    db.writeContent(
      changes.map(({ kind: kind, id, data: data }) => ({ kind: kind, id, data: data === null ? null : (isNew[kind] as ReadonlyMap<string, unknown>).get(id) })),
    )
    content = isNew
    sendContent()
    return { ok: true }
  }

  // ── API ────────────────────────────────────────────────────────────────────
  app.get('/api/me', async (req, reply) => {
    const me = meFrom(req)
    if (!me) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    return { ...me, gmSetUp: db.config(CONFIG.gmPassword) !== undefined }
  })

  app.get('/api/status', async () => ({ gmSetUp: db.config(CONFIG.gmPassword) !== undefined }))

  app.post('/api/gm/login', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { password: password } = (req.body ?? {}) as { password?: unknown }
    const saved = db.config(CONFIG.gmPassword)
    if (!saved) return reply.code(409).send({ error: 'Es ist noch kein SL-Passwort eingerichtet. Siehe README: npm run sl-passwort.' })
    if (typeof password !== 'string' || !(await verifyPassword(password, saved))) {
      return reply.code(401).send({ error: 'Passwort falsch.' })
    }
    startSession(req, reply, 'gm', null)
    return { role: 'gm', name: GM_NAME }
  })

  app.post('/api/logout', async (req, reply) => {
    const id = sessionId(req)
    if (id) db.deleteSession(secretHash(id))
    reply.clearCookie(COOKIE, { path: '/' })
    reply.clearCookie(LEGACY_COOKIE, { path: '/' })
    return { ok: true }
  })

  app.post('/api/invitation', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token, name } = (req.body ?? {}) as { token?: unknown; name?: unknown }
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return reply.code(400).send({ error: 'Ungültiger Link.' })
    const sp = db.playerByToken(secretHash(token))
    if (!sp || sp.revoked) return reply.code(404).send({ error: 'Dieser Einladungslink gilt nicht (mehr). Bitte die Spielleitung um einen neuen.' })
    if (typeof name === 'string' && name.trim()) db.renamePlayer(sp.id, name.trim().slice(0, 40))
    startSession(req, reply, 'player', sp.id)
    sendPresence()
    return { role: 'player', id: sp.id, name: db.player(sp.id)!.name }
  })

  app.get('/api/gm/players', { preHandler: gmOnly }, async () => playersFor({ role: 'gm', id: null, name: GM_NAME }))

  app.post('/api/gm/players', { preHandler: gmOnly }, async (req, reply) => {
    const { name } = (req.body ?? {}) as { name?: unknown }
    if (typeof name !== 'string' || !name.trim()) return reply.code(400).send({ error: 'Bitte einen Namen angeben.' })
    const token = secretValue()
    const id = shortId()
    db.createPlayer(id, name.trim().slice(0, 40), secretHash(token))
    sendPresence()
    return { id, name: name.trim().slice(0, 40), path: `/invite/${token}` }
  })

  app.post('/api/gm/players/:id/revoke', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!db.player(id)) return reply.code(404).send({ error: 'Spieler nicht gefunden.' })
    db.revokePlayer(id)
    for (const v of connections) if (v.me.id === id) v.socket.close(4001, 'widerrufen')
    sendPresence()
    return { ok: true }
  })

  app.post('/api/gm/players/:id/new-link', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = db.player(id)
    if (!sp) return reply.code(404).send({ error: 'Spieler nicht gefunden.' })
    const token = secretValue()
    db.newPlayerToken(id, secretHash(token))
    for (const v of connections) if (v.me.id === id) v.socket.close(4001, 'neuer Link')
    return { id, name: sp.name, path: `/invite/${token}` }
  })

  // ── Music: upload, change, fetch ──────────────────────────────────────
  // Raw data (audio/*) streamed to the handler; the music service limits the size itself.
  app.addContentTypeParser(/^audio\//, (_req, payload, done) => done(null, payload))
  app.put('/api/gm/music', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!music) return reply.code(503).send({ error: 'Musik ist nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('audio/')) return reply.code(415).send({ error: 'Bitte als Audiodatei senden.' })
    const q = req.query as { name?: string; list?: string; duration?: string }
    const r = await music.upload(req.body as Readable, { name: q.name ?? '', list: q.list ?? '', duration: Number(q.duration) })
    if (typeof r === 'string') return reply.code(400).send({ error: r })
    return r
  })
  app.post('/api/gm/music/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!music) return reply.code(503).send({ error: 'Musik ist nicht eingerichtet.' })
    const f = music.change((req.params as { id: string }).id, (req.body ?? {}) as Record<string, unknown>)
    return f ? reply.code(404).send({ error: f }) : { ok: true }
  })
  app.delete('/api/gm/music/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!music) return reply.code(503).send({ error: 'Musik ist nicht eingerichtet.' })
    return music.remove((req.params as { id: string }).id) ? { ok: true } : reply.code(404).send({ error: 'Diesen Titel gibt es nicht.' })
  })
  /** Fetch for everyone logged in, with Range (seeking within the track). */
  app.get('/api/music/:id', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const d = music?.file((req.params as { id: string }).id)
    if (!d) return reply.code(404).send({ error: 'Titel nicht gefunden.' })
    reply.header('Accept-Ranges', 'bytes').header('Content-Type', d.mime).header('Cache-Control', 'private, max-age=86400')
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : d.size - Number(range[2])
      let end = range[1] && range[2] ? Number(range[2]) : d.size - 1
      start = Math.max(0, start)
      end = Math.min(d.size - 1, end)
      if (start > end) return reply.code(416).header('Content-Range', `bytes */${d.size}`).send()
      reply
        .code(206)
        .header('Content-Range', `bytes ${start}-${end}/${d.size}`)
        .header('Content-Length', end - start + 1)
      return reply.send(music!.stream(d.path, { start, end: end }))
    }
    reply.header('Content-Length', d.size)
    return reply.send(music!.stream(d.path))
  })

  // ── Images: upload, delete, fetch (E-81) ─────────────────────────────
  app.addContentTypeParser(/^image\//, (_req, payload, done) => done(null, payload))
  /** The GM may set any image, players only the portrait of their own character (E-94). */
  const mayEditImage = (req: FastifyRequest, key: string) => {
    const me = meFrom(req)
    if (!me) return false
    if (me.role === 'gm') return true
    const owner = imageCharacter(key)
    return !!owner && gameState.characters[owner]?.owner === me.id
  }
  const onlyImageEditors = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    if (!mayEditImage(req, (req.params as { key: string }).key)) return reply.code(403).send({ error: 'Nur das Bild deiner eigenen Figur.' })
  }
  app.put('/api/images/:key', { preHandler: onlyImageEditors, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!images) return reply.code(503).send({ error: 'Bilder sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ error: 'Bitte als Bild senden.' })
    const f = await images.save((req.params as { key: string }).key, req.body as Readable)
    return f ? reply.code(400).send({ error: f }) : { ok: true }
  })
  app.delete('/api/images/:key', { preHandler: onlyImageEditors }, async (req, reply) => {
    if (!images) return reply.code(503).send({ error: 'Bilder sind nicht eingerichtet.' })
    return images.remove((req.params as { key: string }).key) ? { ok: true } : reply.code(404).send({ error: 'Kein Bild.' })
  })
  app.put('/api/gm/images/:key', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!images) return reply.code(503).send({ error: 'Bilder sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ error: 'Bitte als Bild senden.' })
    const f = await images.save((req.params as { key: string }).key, req.body as Readable)
    return f ? reply.code(400).send({ error: f }) : { ok: true }
  })
  app.delete('/api/gm/images/:key', { preHandler: gmOnly }, async (req, reply) => {
    if (!images) return reply.code(503).send({ error: 'Bilder sind nicht eingerichtet.' })
    return images.remove((req.params as { key: string }).key) ? { ok: true } : reply.code(404).send({ error: 'Kein Bild.' })
  })
  app.get('/api/images/:key', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const d = images?.file((req.params as { key: string }).key)
    if (!d) return reply.code(404).send({ error: 'Kein Bild.' })
    reply.header('Content-Type', d.mime).header('Content-Length', d.size).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(images!.stream(d.path))
  })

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
  app.put('/api/gm/crit-animations', { preHandler: gmOnly, bodyLimit: 512 * 1024 }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ error: 'Kritische Animationen sind nicht eingerichtet.' })
    const error = await critAnimations.save(req.body)
    return error ? reply.code(400).send({ error: error }) : { ok: true }
  })
  app.put('/api/gm/crit-animations/images/:id', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ error: 'Kritische Animationen sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ error: 'Bitte ein Bild senden.' })
    const error = await critAnimations.saveImage((req.params as { id: string }).id, req.body as Readable)
    return error ? reply.code(400).send({ error: error }) : { ok: true }
  })
  app.delete('/api/gm/crit-animations/images/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ error: 'Kritische Animationen sind nicht eingerichtet.' })
    const error = critAnimations.deleteImage((req.params as { id: string }).id)
    return error ? reply.code(400).send({ error: error }) : { ok: true }
  })
  app.get('/api/crit-animations', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    return critAnimations?.answer() ?? { types: {}, weapons: {}, images: [] }
  })
  app.get('/api/crit-animations/images/:id', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const file = critAnimations?.file((req.params as { id: string }).id)
    if (!file) return reply.code(404).send({ error: 'Bild nicht gefunden.' })
    reply.header('Content-Type', file.mime).header('Content-Length', file.size).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(critAnimations!.stream(file.path))
  })
  app.put('/api/gm/sounds/:sound', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!sounds) return reply.code(503).send({ error: 'Klangeffekte sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('audio/')) return reply.code(415).send({ error: 'Bitte eine Audiodatei senden.' })
    const f = await sounds.save((req.params as { sound: string }).sound, req.body as Readable)
    return f ? reply.code(400).send({ error: f }) : { ok: true }
  })
  app.delete('/api/gm/sounds/:sound', { preHandler: gmOnly }, async (req, reply) => {
    if (!sounds) return reply.code(503).send({ error: 'Klangeffekte sind nicht eingerichtet.' })
    return sounds.remove((req.params as { sound: string }).sound)
      ? { ok: true }
      : reply.code(404).send({ error: 'Für diesen Klang ist keine Datei hinterlegt.' })
  })
  app.get('/api/sounds', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    return sounds?.list() ?? []
  })
  app.get('/api/sounds/:file', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const d = sounds?.file((req.params as { file: string }).file)
    if (!d) return reply.code(404).send({ error: 'Kein Klang.' })
    reply.header('Content-Type', d.mime).header('Content-Length', d.size).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(sounds!.stream(d.path))
  })

  // ── Backup (E-101) ───────────────────────────────────────────────────────
  app.get('/api/gm/backup', { preHandler: gmOnly }, async (_req, reply) => {
    const dir = mkdtempSync(join(tmpdir(), 'faden-sicherung-'))
    const file = join(dir, 'faden.db')
    db.backup(file)
    const name = `faden-sicherung-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.db`
    const stream = createReadStream(file)
    stream.on('close', () => rmSync(dir, { recursive: true, force: true }))
    reply
      .header('Content-Type', 'application/vnd.sqlite3')
      .header('Content-Disposition', `attachment; filename="${name}"`)
      .header('Content-Length', statSync(file).size)
    return reply.send(stream)
  })

  // ── Workshop (GM only) ─────────────────────────────────────────────────────
  const LARGE = { bodyLimit: 512 * 1024 }
  const answer = (reply: FastifyReply, e: Result) =>
    e.ok ? { ok: true } : reply.code(e.code).send({ error: e.error, ...(e.problems ? { problems: e.problems } : {}) })

  /** Several changes at once, e.g. enlarge a map and shift its encounters along with it. */
  app.post('/api/gm/content', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { changes: changes } = (req.body ?? {}) as { changes?: unknown }
    if (!Array.isArray(changes)) return reply.code(400).send({ error: 'aenderungen fehlt.' })
    return answer(reply, changeContent(changes as Change[]))
  })
  // ── Exchange (E-141): export as a file, import with preview ─────────────────
  app.post('/api/gm/content/export', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { selection: selection, images: withImages } = (req.body ?? {}) as { selection?: unknown; images?: unknown }
    const selected = Array.isArray(selection)
      ? (selection as Entry[]).filter((e) => e && (CONTENT_KINDS as readonly string[]).includes(e.kind) && typeof e.id === 'string')
      : allEntries(content)
    if (selected.length === 0) return reply.code(400).send({ error: 'Nichts ausgewählt.' })
    const entries = withDependencies(content, selected)
    const file = exportContent(content, entries)
    if (withImages === true && images) {
      file.images = {}
      for (const k of entries.flatMap(imageKey)) {
        const d = images.file(k)
        if (d) file.images[k] = `data:${d.mime};base64,${readFileSync(d.path).toString('base64')}`
      }
    }
    const name = `faden-content-${new Date().toISOString().slice(0, 10)}.json`
    reply.header('Content-Type', 'application/json; charset=utf-8').header('Content-Disposition', `attachment; filename="${name}"`)
    return reply.send(JSON.stringify(file))
  })
  /**
   * Import: first "pruefen" (preview: new, existing, unchanged; validated as when saving), then "uebernehmen"
   * with the selection. Existing items are replaced only if selected. Images come with their entries.
   */
  app.post('/api/gm/content/import', { bodyLimit: 200 * 1024 * 1024, preHandler: gmOnly }, async (req, reply) => {
    const { file: file, take: take, selection: selection } = (req.body ?? {}) as { file?: unknown; take?: unknown; selection?: unknown }
    const read = readExchange(file)
    if (typeof read === 'string') return reply.code(400).send({ error: read })
    const preview = read.entries.map((e) => {
      const existing = (content[e.kind] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
      const status: ImportStatus = !existing ? 'new' : JSON.stringify({ ...existing }) === JSON.stringify({ ...e.data }) ? 'same' : 'existing'
      return { kind: e.kind, id: e.id, name: displayName(e.data, e.id), status, images: imageKey(e).filter((k) => read.images[k]).length }
    })
    // Default: new items yes, existing ones only on request, unchanged ones never
    const selected = new Set(Array.isArray(selection) ? (selection as string[]) : preview.filter((v) => v.status === 'new').map((v) => `${v.kind}:${v.id}`))
    const changes = read.entries
      .filter((e) => selected.has(`${e.kind}:${e.id}`) && preview.find((v) => v.kind === e.kind && v.id === e.id)!.status !== 'same')
      .map((e) => ({ kind: e.kind, id: e.id, data: e.data }))
    const check = changes.length ? changeContent(changes, { atMost: 5000, checkOnly: true }) : ({ ok: true } as Result)
    if (take !== true) return { preview: preview, selection: [...selected], check: check }
    if (!changes.length) return reply.code(400).send({ error: 'Nichts zu übernehmen.' })
    const r = changeContent(changes, { atMost: 5000 })
    if (!r.ok) return answer(reply, r)
    // Images of the imported entries
    const error: string[] = []
    if (images)
      for (const e of changes)
        for (const k of imageKey(e)) {
          const url = read.images[k]
          if (!url) continue
          const bytes = dataUrlBytes(url)
          if (!bytes || bytes.length > MAX_IMAGE_BYTES) {
            error.push(`${k}: kein gültiges Bild`)
            continue
          }
          const f = await images.save(k, Readable.from(bytes))
          if (f) error.push(`${k}: ${f}`)
        }
    return { ok: true, taken: changes.length, imageError: error }
  })
  app.put('/api/gm/maps/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ kind: 'maps', id, data: req.body ?? {} }]))
  })
  app.delete('/api/gm/maps/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.maps.has(id)) return reply.code(404).send({ error: 'Karte nicht gefunden.' })
    if (gameState.map === id) return reply.code(409).send({ error: 'Auf dieser Karte läuft gerade eine Begegnung.' })
    const user = [...content.encounters.values()].filter((b) => b.map === id).map((b) => b.name)
    if (user.length > 0) return reply.code(409).send({ error: `Diese Karte nutzen noch: ${user.join(', ')}.` })
    return answer(reply, changeContent([{ kind: 'maps', id, data: null }]))
  })
  app.put('/api/gm/scenes/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ kind: 'scenes', id, data: req.body ?? {} }]))
  })
  app.delete('/api/gm/scenes/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.scenes.has(id)) return reply.code(404).send({ error: 'Szene nicht gefunden.' })
    return answer(reply, changeContent([{ kind: 'scenes', id, data: null }]))
  })
  app.put('/api/gm/encounters/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ kind: 'encounters', id, data: req.body ?? {} }]))
  })
  app.delete('/api/gm/encounters/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.encounters.has(id)) return reply.code(404).send({ error: 'Begegnung nicht gefunden.' })
    if (gameState.encounter === id) return reply.code(409).send({ error: 'Diese Begegnung läuft gerade.' })
    return answer(reply, changeContent([{ kind: 'encounters', id, data: null }]))
  })

  // ── WebSocket: the live game ──────────────────────────────────────────────
  // Heartbeat: a connection that did not answer the last ping is gone (phone asleep, network switched);
  // dropping it keeps the presence list honest and frees the socket.
  const heartbeat = setInterval(() => {
    for (const v of connections) {
      if (!alive.get(v.socket)) {
        v.socket.terminate()
        continue
      }
      alive.set(v.socket, false)
      v.socket.ping()
    }
  }, opt.heartbeatMs ?? 25_000)
  heartbeat.unref()
  app.addHook('onClose', async () => clearInterval(heartbeat))
  app.get('/ws', { websocket: true }, (socket, req) => {
    const me = foreignOrigin(req) ? null : meFrom(req)
    if (!me) {
      socket.close(4401, 'nicht angemeldet')
      return
    }
    const v: Connection = { socket, me: me }
    connections.add(v)
    alive.set(socket, true)
    socket.on('pong', () => alive.set(socket, true))
    send(v, {
      type: 'welcome',
      me: me,
      state: stateFor(me),
      events: logFor(me),
      content: contentFor(me),
      music: musicData(),
      images: images?.list() ?? {},
      critAnimations: critAnimations?.answer() ?? { types: {}, weapons: {}, images: [] },
    })
    sendPresence()

    const onMessage = (raw: Buffer) => {
      let msgText: { type?: unknown; command?: unknown; request?: unknown }
      try {
        msgText = JSON.parse(raw.toString('utf8'))
      } catch {
        return send(v, { type: 'error', text: 'Nachricht nicht lesbar.' })
      }
      const request = typeof msgText.request === 'string' ? msgText.request : undefined
      // current permissions (the link may have been revoked meanwhile)
      const current = meFrom(req)
      if (!current) {
        socket.close(4401, 'nicht angemeldet')
        return
      }
      // Client heartbeat: lets a browser notice a dead connection (it cannot see protocol-level pings)
      if (msgText.type === 'ping') {
        // Echo the client's send time and add ours: the client derives round trip and clock offset from it
        const t = (msgText as { t?: unknown }).t
        return send(v, { type: 'pong', ...(typeof t === 'number' ? { t } : {}), now: Date.now() })
      }
      if (msgText.type === 'music') {
        if (current.role !== 'gm') return send(v, { type: 'error', text: 'Die Musik steuert die Spielleitung.', request: request })
        if (!music) return send(v, { type: 'error', text: 'Musik ist nicht eingerichtet.', request: request })
        const f = music.action((msgText as { action?: MusicAction }).action as MusicAction)
        return send(v, f ? { type: 'error', text: f, request: request } : { type: 'ok', request: request })
      }
      if (msgText.type === 'undo') {
        if (current.role !== 'gm') return send(v, { type: 'error', text: 'Nur die Spielleitung kann zurücknehmen.', request: request })
        if (db.undoLastCommand() === 0) return send(v, { type: 'error', text: 'Nichts zum Zurücknehmen.', request: request })
        replayLog()
        // Undo can hide areas or a scene again: content first, then the state
        sendContent()
        sendState()
        if (request) send(v, { type: 'ok', request: request })
        return
      }
      if (msgText.type !== 'command' || typeof msgText.command !== 'object' || msgText.command === null) {
        return send(v, { type: 'error', text: 'Unbekannte Nachricht.', request: request })
      }
      const checked = parseCommand(msgText.command)
      if (!checked.ok) return send(v, { type: 'error', text: checked.error, request: request })
      const command = checked.command
      const actor: Actor = current.role === 'gm' ? { role: 'gm', name: current.name } : { role: 'player', id: current.id!, name: current.name }
      let result
      try {
        result = executeCommand(content, gameState, actor, command, seededRng(randomInt(2 ** 32)))
      } catch (err) {
        app.log.warn(err)
        return send(v, { type: 'error', text: 'Dieser Befehl ist ungültig.', request: request })
      }
      if (!result) return send(v, { type: 'error', text: 'Unbekannter Befehl.', request: request })
      if (!result.ok) return send(v, { type: 'error', text: result.error, request: request })
      // Apply in memory first: only a command whose events all apply cleanly is stored, in one transaction
      const encounterBefore = gameState.encounter
      let nextOf = gameState
      try {
        for (const ev of result.events) nextOf = apply(nextOf, ev)
      } catch (err) {
        app.log.error({ err, command: command }, 'command produced events that cannot be applied; nothing stored')
        return send(v, { type: 'error', text: 'Dieser Befehl ließ sich nicht anwenden; es wurde nichts gespeichert.', request: request })
      }
      const isNew = db.appendEvents(current.name, result.events, randomUUID())
      const stateBefore = gameState
      gameState = nextOf
      events.push(...isNew)
      if (events.length > 5000) events = events.slice(-LOG_LENGTH)
      // Target announcement closed (E-125): start the encounter's music
      if (music && isNew.some((e) => e.event.type === 'target/announcement_cleared')) {
        const m = gameState.encounter ? content.encounters.get(gameState.encounter)?.music : undefined
        const f = m && (m.title || m.list) ? music.startEncounter(m) : null
        if (f) app.log.warn(f)
      }
      // Fight on the exploration map (E-132): remember the running music
      if (music && gameState.exploration && isNew.some((e) => e.event.type === 'encounter/started')) music.rememberPreCombat()
      // Encounter ended (E-125): also stop the encounter's music for everyone.
      // On the exploration map (E-132): if the fight had its own music, the previous music resumes afterwards; otherwise it simply keeps playing.
      if (music && isNew.some((e) => e.event.type === 'encounter/ended')) {
        if (!gameState.exploration) music.action({ kind: 'stop' })
        else {
          const m = encounterBefore ? content.encounters.get(encounterBefore)?.music : undefined
          if (m && (m.title || m.list)) music.resumePreCombat()
        }
      }
      // Scene shown/ended: send the matching content first (only those entitled get the text, E-102)
      // Exploration (E-132): area uncovered, exploration started/ended – players get the map again
      const fog = (t: string) =>
        t.startsWith('scene/') ||
        t.startsWith('area/') ||
        t === 'exploration/started' ||
        t === 'exploration/ended' ||
        (t === 'encounter/started' && !!gameState.exploration)
      if (isNew.some((e) => fog(e.event.type))) sendContent()
      for (const w of connections) {
        const answer = w === v && request ? { request: request } : {}
        if (w.me.role === 'gm') {
          send(w, { type: 'events', list: isNew, ...answer })
          continue
        }
        const list = projectLogFor(w.me, isNew, gameState, content)
        // Applying only what the player may see must land on what they may see; otherwise send the whole state
        if (!clientStaysInSync(projectStateFor(w.me, stateBefore, content), list, stateFor(w.me))) {
          send(w, { type: 'state', state: stateFor(w.me), events: logFor(w.me) })
          if (w === v && request) send(w, { type: 'ok', request: request })
          continue
        }
        // Anyone who may not see any of it also gets no (empty) message.
        if (list.length === 0 && w !== v) continue
        send(w, { type: 'events', list: list, ...answer })
      }
    }
    socket.on('message', (raw: Buffer) => {
      try {
        onMessage(raw)
      } catch (err) {
        // Nothing may escape the listener: that would take the whole server down
        app.log.error({ err }, 'websocket message failed')
        send(v, { type: 'error', text: 'Interner Fehler – bitte noch einmal versuchen.' })
      }
    })
    socket.on('close', () => {
      connections.delete(v)
      sendPresence()
    })
  })

  // ── Web-App ────────────────────────────────────────────────────────────────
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
