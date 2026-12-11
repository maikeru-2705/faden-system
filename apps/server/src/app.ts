/**
 * Der Server: Anmeldung (SL-Passwort, Einladungslinks), Live-Spiel über WebSocket, Auslieferung der Web-App.
 * Spezifikation: docs/specs/05, Plan: docs/plaene/phase-4-meilenstein-1.md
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
import { seededRng } from '@faden/shared'
import { ContentError, OWN_PREFIX, own, coreData, loadContent, withOwnContent, type Encounter, type Content, type GameMap, type Scene } from '@faden/content'

import { ID_PATTERN, type ContentKind, type ContentFiles, CONTENT_KINDS, emptyContent } from '@faden/content/dateien'
import { allEntries, displayName, readExchange, imageKey, dataUrlBytes, exportContent, withDependencies, type Entry } from './austausch.ts'

import { apply, executeCommand, mapInFog, emptyState, parseCommand, replayTolerant, type Actor, type StoredEvent, type GameState } from '@faden/game'
import { Database } from './db.ts'
import { clientStaysInSync, projectLogFor, projectStateFor } from './projection.ts'
import { MusicService } from './musik.ts'
import { ImageService, MAX_IMAGE_BYTES } from './bilder.ts'
import { SoundService } from './klaenge.ts'
import { CritAnimationService } from './kritAnimationen.ts'
import { Readable } from 'node:stream'
import type { MusicAction } from '@faden/game'
import { secretValue, secretHash, shortId, passwordHash, verifyPassword } from './sicherheit.ts'

/** A stored content item that did not load and was left out. */
export interface SkippedContent {
  art: ContentKind
  id: string
  probleme: string[]
}

/**
 * Inhalte aus der Datenbank (E-141), geprüft wie beim Speichern.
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
  let rest = CONTENT_KINDS.flatMap((kind) => (content[kind] as unknown[]).map((item) => ({ art: kind, item })))
  let last = new Map<unknown, string[]>()
  for (let progress = true; progress && rest.length;) {
    progress = false
    last = new Map()
    const next: typeof rest = []
    for (const r of rest) {
      const problems = accepts(r.art, r.item)
      if (problems) {
        next.push(r)
        last.set(r.item, problems)
      } else {
        ;(accepted[r.art] as unknown[]).push(r.item)
        progress = true
      }
    }
    rest = next
  }
  onSkipped?.(rest.map(({ art: kind, item }) => ({ art: kind, id: String((item as { id?: unknown }).id), probleme: last.get(item) ?? [] })))
  return loadContent(withOwnContent(coreData(), accepted))
}

export const COOKIE = 'faden_sitzung'
const SESSION_DAYS = 30
const GM_NAME = 'Spielleitung'
const LOG_LENGTH = 300

export interface Options {
  db: Database
  /**
   * Inhalte zum Start. Fehlt: aus der Datenbank (E-141), so startet der Server. Tests geben hier Testdaten
   * mit; Änderungen aus der Werkstatt landen immer in der Datenbank.
   */
  content?: Content
  /** Ordner für hochgeladene Musik (E-75). Ohne ihn gibt es keine Musik. */
  musikOrdner?: string
  /** Ordner für Bilder der Kampfszene (E-81). */
  bilderOrdner?: string
  /** Eigene Klangdateien (E-92), z. B. daten/klaenge. */
  klaengeOrdner?: string
  /** Gemeinsame kritische Animationen und deren Grafiken. */
  kritAnimationenOrdner?: string
  /** Ordner der gebauten Web-App (apps/web/dist); fehlt er, liefert der Server nur die API. */
  webRoot?: string
  /** Cookies immer mit „Secure“ (hinter HTTPS, z. B. Tailscale Funnel). */
  secureCookies?: boolean
  /** Öffentliche Adresse(n), z. B. https://pc.tailnet.ts.net – zusätzlich zum Host-Header als Ursprung erlaubt. */
  urspruenge?: string[]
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
  rolle: 'sl' | 'spieler'
  id: string | null
  name: string
}

/** Liveness per socket for the heartbeat: set on every pong, cleared before every ping. */
const alive = new WeakMap<WebSocket, boolean>()

interface Connection {
  socket: WebSocket
  ich: Me
}

export async function buildApp(opt: Options): Promise<FastifyInstance> {
  const { db } = opt
  const app = Fastify({ logger: opt.logger ?? false, bodyLimit: 16 * 1024, trustProxy: opt.trustProxy ?? false })
  let content =
    opt.content ??
    contentFromDatabase(db, (skipped) => {
      for (const s of skipped) app.log.error({ art: s.art, id: s.id, probleme: s.probleme }, 'stored content does not load; left out until it is fixed')
    })

  await app.register(fastifyCookie)
  await app.register(fastifyRateLimit, { global: false })
  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 } })

  // ── Sicherheits-Header und Origin-Prüfung ──────────────────────────────────
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'no-referrer')
    reply.header('X-Frame-Options', 'DENY')
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
  })
  const allowed = new Set((opt.urspruenge ?? []).map((u) => new URL(u).host))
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
      return reply.code(403).send({ fehler: 'Fremder Ursprung.' })
    }
  })

  // ── Sitzungen ──────────────────────────────────────────────────────────────
  // Hinter Tailscale Funnel (HTTPS) startet man mit FADEN_SECURE=1; lokal (http://localhost) ohne.
  const isSecure = () => opt.secureCookies === true
  const startSession = (_req: FastifyRequest, reply: FastifyReply, role: 'sl' | 'spieler', playerId: string | null) => {
    const id = secretValue()
    db.createSession(secretHash(id), role, playerId, SESSION_DAYS)
    reply.setCookie(COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure(),
      path: '/',
      maxAge: SESSION_DAYS * 86_400,
    })
  }
  const meFrom = (req: FastifyRequest): Me | null => {
    const id = req.cookies[COOKIE]
    if (!id) return null
    const s = db.session(secretHash(id))
    if (!s) return null
    if (s.rolle === 'sl') return { rolle: 'sl', id: null, name: GM_NAME }
    const sp = s.spieler_id ? db.player(s.spieler_id) : undefined
    if (!sp || sp.widerrufen) return null
    return { rolle: 'spieler', id: sp.id, name: sp.name }
  }
  const gmOnly = async (req: FastifyRequest, reply: FastifyReply) => {
    const me = meFrom(req)
    if (me?.rolle !== 'sl') return reply.code(401).send({ fehler: 'Nur für die Spielleitung.' })
  }

  // ── Spielzustand ───────────────────────────────────────────────────────────
  let events: StoredEvent[] = []
  let gameState: GameState = emptyState()
  /** Rebuilds the state from the stored log. A broken entry is logged and skipped, so the game still starts. */
  const replayLog = () => {
    events = db.allEvents(({ seq, error }) => app.log.error({ seq, err: error }, 'stored event is not valid JSON; skipped'))
    gameState = replayTolerant(
      events.map((e) => e.ereignis),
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
    for (const v of connections) online.set(v.ich.id ?? 'sl', v.ich.name)
    return [...online.entries()].map(([id, name]) => ({ id, name }))
  }
  const playersFor = (me: Me) =>
    db
      .listPlayers()
      .filter((s) => !s.widerrufen || me.rolle === 'sl')
      .map((s) => ({ id: s.id, name: s.name, widerrufen: !!s.widerrufen }))
  const sendPresence = () => {
    for (const v of connections) send(v, { typ: 'anwesenheit', online: present(), spieler: playersFor(v.ich) })
  }
  const sendState = () => {
    for (const v of connections) {
      send(v, { typ: 'stand', stand: stateFor(v.ich), ereignisse: logFor(v.ich) })
    }
  }

  // ── Musik (E-75 bis E-77) ──────────────────────────────────────────────────
  const musicData = () => (music ? { zustand: music.status, titel: music.trackTitle(), jetzt: Date.now() } : null)
  const music = opt.musikOrdner
    ? new MusicService(db, opt.musikOrdner, () => {
        for (const v of connections) send(v, { typ: 'musik', musik: musicData() })
      })
    : null
  app.addHook('onClose', async () => music?.end())

  // ── Bilder für die Kampfszene (E-81) ───────────────────────────────────────
  const images = opt.bilderOrdner
    ? new ImageService(opt.bilderOrdner, () => {
        for (const v of connections) send(v, { typ: 'bilder', bilder: images!.list() })
      })
    : null

  // ── Inhalte: Karten und Begegnungen (E-66, E-68) ───────────────────────────
  const rawContent = (): ContentFiles => ({
    karten: [...content.karten.values()],
    begegnungen: [...content.begegnungen.values()],
    szenen: [...content.szenen.values()],
    faehigkeiten: own(content.faehigkeiten),
    kampfkuenste: own(content.kampfkuenste),
    figuren: [...content.figuren.values()],
    gegner: [...content.gegner.values()],
    kategorien: [...content.kategorien.values()],
  })
  /** Spieler sehen keine SL-Notizen (E-68) und nur die Szene, die ihnen gerade gezeigt wird (E-102). */
  const contentFor = (
    me: Me,
  ): {
    karten: GameMap[]
    begegnungen: Encounter[]
    szenen: Scene[]
    faehigkeiten: unknown[]
    kampfkuenste: unknown[]
    figuren: unknown[]
    gegner: unknown[]
    kategorien: unknown[]
  } => {
    const maps = [...content.karten.values()]
    const encounters = [...content.begegnungen.values()]
    // Eigene Fähigkeiten und Künste brauchen alle (Bogen, Vorhersage); sie sind keine SL-Geheimnisse
    // Werte der Erben und Gegner aus der Werkstatt ebenso (Statusbild, Vorhersage, Bögen)
    const rules = {
      faehigkeiten: own(content.faehigkeiten),
      kampfkuenste: own(content.kampfkuenste),
      figuren: [...content.figuren.values()],
      gegner: [...content.gegner.values()],
      kategorien: [...content.kategorien.values()],
    }
    if (me.rolle === 'sl') return { karten: maps, begegnungen: encounters, szenen: [...content.szenen.values()], ...rules }
    const shown =
      gameState.szene && (gameState.szene.an === null || (me.id !== null && gameState.szene.an.includes(me.id)))
        ? content.szenen.get(gameState.szene.id)
        : undefined
    // Erkundungskarten im Nebel (E-132): Zonen, auf die Begegnungen verweisen, bleiben
    const needed = new Set(
      encounters.flatMap((b) => [
        ...b.startzonen,
        ...b.verstaerkung.flatMap((v) => (v.zone ? [v.zone] : [])),
        ...b.sieg.flatMap((s) => (s.art === 'feld_erreichen' ? [s.zone] : [])),
      ]),
    )
    const revealed = (id: string) => (gameState.erkundung?.karte === id ? gameState.erkundung.aufgedeckt : [])
    return {
      ...rules,
      // Kampfgespräche (E-133) erfahren Spieler erst, wenn sie laufen
      gegner: rules.gegner.map((g) => ({ ...(g as object), gespraeche: [] })),
      szenen: shown ? [{ ...shown, notiz: undefined }] : [],
      karten: maps
        .map((k) => mapInFog(k, revealed(k.id), needed))
        .map((k) => ({
          ...k,
          vorlage: undefined,
          vorlageAusrichtung: undefined,
          objekte: k.objekte.map(({ hinweis: _h, ...o }) => o),
          // Zonen bleiben (Begegnungen verweisen darauf), nur die SL-Hinweise fallen weg
          zonen: k.zonen.map(({ hinweis: _h, ...z }) => z),
        })),
      begegnungen: encounters.map((b) => ({
        ...b,
        regeln: [],
        alt5e: undefined,
        gegner: b.gegner.map(({ notiz: _n, gespraeche: _g, ...g }) => g),
        verstaerkung: b.verstaerkung.map(({ bedingung: _b, ...v }) => v),
      })),
    }
  }
  const sendContent = () => {
    for (const v of connections) send(v, { typ: 'inhalt', inhalt: contentFor(v.ich) })
  }
  /**
   * Prüft alle Inhalte mit den Änderungen (`daten: null` = löschen). Nur wenn alles passt, werden die
   * Dateien geschrieben und alle Verbindungen bekommen den neuen Stand.
   */
  type Change = { art: ContentKind; id: string; daten: unknown | null }
  type Result = { ok: true } | { ok: false; code: number; fehler: string; probleme?: string[] }
  const changeContent = (changes: Change[], { hoechstens: atMost = 100, nurPruefen: checkOnly = false } = {}): Result => {
    if (changes.length === 0 || changes.length > atMost) return { ok: false, code: 400, fehler: 'Keine oder zu viele Änderungen.' }
    const raw = rawContent()
    const listen: Record<ContentKind, Array<{ id: string }>> = {
      karten: raw.karten as Array<{ id: string }>,
      begegnungen: raw.begegnungen as Array<{ id: string }>,
      szenen: raw.szenen as Array<{ id: string }>,
      faehigkeiten: raw.faehigkeiten as Array<{ id: string }>,
      kampfkuenste: raw.kampfkuenste as Array<{ id: string }>,
      figuren: raw.figuren as Array<{ id: string }>,
      gegner: raw.gegner as Array<{ id: string }>,
      kategorien: raw.kategorien as Array<{ id: string }>,
    }
    for (const { art: kind, id, daten: data } of changes) {
      if (!(CONTENT_KINDS as readonly string[]).includes(kind)) return { ok: false, code: 400, fehler: 'Unbekannte Inhaltsart.' }
      if (typeof id !== 'string' || !ID_PATTERN.test(id)) return { ok: false, code: 400, fehler: 'Ungültige ID: nur a–z, 0–9 und _ (höchstens 60 Zeichen).' }
      if ((kind === 'faehigkeiten' || kind === 'kampfkuenste') && !id.startsWith(OWN_PREFIX))
        return { ok: false, code: 400, fehler: `Eigene Fähigkeiten und Künste beginnen mit „${OWN_PREFIX}“; eingebaute lassen sich nicht ändern.` }
      // Erben und Gegner: nicht, solange sie in der laufenden Begegnung stehen (Werte, HP, Waffen gelten ab Kampfbeginn)
      if (
        (kind === 'figuren' || kind === 'gegner') &&
        gameState.begegnung &&
        Object.values(gameState.einheiten).some((e) =>
          kind === 'figuren' ? e.quelle.kind === 'figur' && e.quelle.id === id : e.quelle.kind === 'gegner' && e.quelle.vorlage === id,
        )
      ) {
        return { ok: false, code: 409, fehler: `„${id}“ steht in der laufenden Begegnung. Erst die Begegnung beenden, dann ändern.` }
      }
      // The running fight: its map and the encounter itself stay as they were when it started
      // (otherwise walls, zones and reinforcements would change under the units)
      if (data !== null && gameState.begegnung && ((kind === 'karten' && gameState.karte === id) || (kind === 'begegnungen' && gameState.begegnung === id))) {
        return {
          ok: false,
          code: 409,
          fehler:
            kind === 'karten'
              ? 'Auf dieser Karte läuft gerade eine Begegnung. Erst die Begegnung beenden, dann ändern.'
              : 'Diese Begegnung läuft gerade. Erst die Begegnung beenden, dann ändern.',
        }
      }
      if (kind === 'figuren' && data !== null && gameState.figuren[id]) return { ok: false, code: 409, fehler: 'Diese ID gehört einer Spielerfigur.' }
      if (kind === 'figuren' && data === null && gameState.zuteilung[id])
        return { ok: false, code: 409, fehler: 'Diese Figur ist einem Spieler zugeteilt. Erst die Zuteilung aufheben, dann löschen.' }
      if (data === null && (kind === 'karten' ? gameState.karte === id : kind === 'begegnungen' ? gameState.begegnung === id : gameState.szene?.id === id)) {
        return {
          ok: false,
          code: 409,
          fehler:
            kind === 'karten'
              ? 'Auf dieser Karte läuft gerade eine Begegnung.'
              : kind === 'begegnungen'
                ? 'Diese Begegnung läuft gerade.'
                : 'Diese Szene wird gerade gezeigt.',
        }
      }
      listen[kind] = listen[kind].filter((x) => x.id !== id)
      if (data !== null) {
        if (typeof data !== 'object' || Array.isArray(data)) return { ok: false, code: 400, fehler: 'Ungültige Daten.' }
        listen[kind].push({ ...(data as object), id })
      }
    }
    let isNew: Content
    try {
      isNew = loadContent(withOwnContent(coreData(), listen))
    } catch (err) {
      if (err instanceof ContentError) return { ok: false, code: 400, fehler: 'Die Prüfung hat Fehler gefunden.', probleme: err.problems }
      throw err
    }
    if (checkOnly) return { ok: true }
    // In die Datenbank (E-141): geprüft und normalisiert, alle Änderungen in einem Zug
    db.writeContent(
      changes.map(({ art: kind, id, daten: data }) => ({ art: kind, id, daten: data === null ? null : (isNew[kind] as ReadonlyMap<string, unknown>).get(id) })),
    )
    content = isNew
    sendContent()
    return { ok: true }
  }

  // ── API ────────────────────────────────────────────────────────────────────
  app.get('/api/ich', async (req, reply) => {
    const me = meFrom(req)
    if (!me) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    return { ...me, slEingerichtet: db.config('sl_passwort') !== undefined }
  })

  app.get('/api/status', async () => ({ slEingerichtet: db.config('sl_passwort') !== undefined }))

  app.post('/api/sl/anmelden', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { passwort: password } = (req.body ?? {}) as { passwort?: unknown }
    const saved = db.config('sl_passwort')
    if (!saved) return reply.code(409).send({ fehler: 'Es ist noch kein SL-Passwort eingerichtet. Siehe README: npm run sl-passwort.' })
    if (typeof password !== 'string' || !(await verifyPassword(password, saved))) {
      return reply.code(401).send({ fehler: 'Passwort falsch.' })
    }
    startSession(req, reply, 'sl', null)
    return { rolle: 'sl', name: GM_NAME }
  })

  app.post('/api/abmelden', async (req, reply) => {
    const id = req.cookies[COOKIE]
    if (id) db.deleteSession(secretHash(id))
    reply.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  })

  app.post('/api/einladung', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token, name } = (req.body ?? {}) as { token?: unknown; name?: unknown }
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return reply.code(400).send({ fehler: 'Ungültiger Link.' })
    const sp = db.playerByToken(secretHash(token))
    if (!sp || sp.widerrufen) return reply.code(404).send({ fehler: 'Dieser Einladungslink gilt nicht (mehr). Bitte die Spielleitung um einen neuen.' })
    if (typeof name === 'string' && name.trim()) db.renamePlayer(sp.id, name.trim().slice(0, 40))
    startSession(req, reply, 'spieler', sp.id)
    sendPresence()
    return { rolle: 'spieler', id: sp.id, name: db.player(sp.id)!.name }
  })

  app.get('/api/sl/spieler', { preHandler: gmOnly }, async () => playersFor({ rolle: 'sl', id: null, name: GM_NAME }))

  app.post('/api/sl/spieler', { preHandler: gmOnly }, async (req, reply) => {
    const { name } = (req.body ?? {}) as { name?: unknown }
    if (typeof name !== 'string' || !name.trim()) return reply.code(400).send({ fehler: 'Bitte einen Namen angeben.' })
    const token = secretValue()
    const id = shortId()
    db.createPlayer(id, name.trim().slice(0, 40), secretHash(token))
    sendPresence()
    return { id, name: name.trim().slice(0, 40), pfad: `/einladung/${token}` }
  })

  app.post('/api/sl/spieler/:id/widerrufen', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!db.player(id)) return reply.code(404).send({ fehler: 'Spieler nicht gefunden.' })
    db.revokePlayer(id)
    for (const v of connections) if (v.ich.id === id) v.socket.close(4001, 'widerrufen')
    sendPresence()
    return { ok: true }
  })

  app.post('/api/sl/spieler/:id/neuer-link', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = db.player(id)
    if (!sp) return reply.code(404).send({ fehler: 'Spieler nicht gefunden.' })
    const token = secretValue()
    db.newPlayerToken(id, secretHash(token))
    for (const v of connections) if (v.ich.id === id) v.socket.close(4001, 'neuer Link')
    return { id, name: sp.name, pfad: `/einladung/${token}` }
  })

  // ── Musik: Hochladen, Ändern, Abrufen ──────────────────────────────────────
  // Rohdaten (audio/*) als Strom an den Handler; die Größe begrenzt der Musikdienst selbst.
  app.addContentTypeParser(/^audio\//, (_req, payload, done) => done(null, payload))
  app.put('/api/sl/musik', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!music) return reply.code(503).send({ fehler: 'Musik ist nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('audio/')) return reply.code(415).send({ fehler: 'Bitte als Audiodatei senden.' })
    const q = req.query as { name?: string; liste?: string; dauer?: string }
    const r = await music.upload(req.body as Readable, { name: q.name ?? '', liste: q.liste ?? '', dauer: Number(q.dauer) })
    if (typeof r === 'string') return reply.code(400).send({ fehler: r })
    return r
  })
  app.post('/api/sl/musik/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!music) return reply.code(503).send({ fehler: 'Musik ist nicht eingerichtet.' })
    const f = music.change((req.params as { id: string }).id, (req.body ?? {}) as Record<string, unknown>)
    return f ? reply.code(404).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/sl/musik/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!music) return reply.code(503).send({ fehler: 'Musik ist nicht eingerichtet.' })
    return music.remove((req.params as { id: string }).id) ? { ok: true } : reply.code(404).send({ fehler: 'Diesen Titel gibt es nicht.' })
  })
  /** Abruf für alle Angemeldeten, mit Range (Springen im Titel). */
  app.get('/api/musik/:id', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const d = music?.file((req.params as { id: string }).id)
    if (!d) return reply.code(404).send({ fehler: 'Titel nicht gefunden.' })
    reply.header('Accept-Ranges', 'bytes').header('Content-Type', d.mime).header('Cache-Control', 'private, max-age=86400')
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : d.groesse - Number(range[2])
      let end = range[1] && range[2] ? Number(range[2]) : d.groesse - 1
      start = Math.max(0, start)
      end = Math.min(d.groesse - 1, end)
      if (start > end) return reply.code(416).header('Content-Range', `bytes */${d.groesse}`).send()
      reply
        .code(206)
        .header('Content-Range', `bytes ${start}-${end}/${d.groesse}`)
        .header('Content-Length', end - start + 1)
      return reply.send(music!.stream(d.pfad, { start, end: end }))
    }
    reply.header('Content-Length', d.groesse)
    return reply.send(music!.stream(d.pfad))
  })

  // ── Bilder: Hochladen, Löschen, Abrufen (E-81) ─────────────────────────────
  app.addContentTypeParser(/^image\//, (_req, payload, done) => done(null, payload))
  /** SL darf jedes Bild setzen, Spieler nur das Porträt ihrer eigenen Figur (E-94). */
  const mayEditImage = (req: FastifyRequest, key: string) => {
    const me = meFrom(req)
    if (!me) return false
    if (me.rolle === 'sl') return true
    const m = /^(?:krit_)?figur_(.+)$/.exec(key)
    return !!m && gameState.figuren[m[1]!]?.besitzer === me.id
  }
  const onlyImageEditors = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    if (!mayEditImage(req, (req.params as { schluessel: string }).schluessel)) return reply.code(403).send({ fehler: 'Nur das Bild deiner eigenen Figur.' })
  }
  app.put('/api/bilder/:schluessel', { preHandler: onlyImageEditors, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!images) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ fehler: 'Bitte als Bild senden.' })
    const f = await images.save((req.params as { schluessel: string }).schluessel, req.body as Readable)
    return f ? reply.code(400).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/bilder/:schluessel', { preHandler: onlyImageEditors }, async (req, reply) => {
    if (!images) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    return images.remove((req.params as { schluessel: string }).schluessel) ? { ok: true } : reply.code(404).send({ fehler: 'Kein Bild.' })
  })
  app.put('/api/sl/bilder/:schluessel', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!images) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ fehler: 'Bitte als Bild senden.' })
    const f = await images.save((req.params as { schluessel: string }).schluessel, req.body as Readable)
    return f ? reply.code(400).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/sl/bilder/:schluessel', { preHandler: gmOnly }, async (req, reply) => {
    if (!images) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    return images.remove((req.params as { schluessel: string }).schluessel) ? { ok: true } : reply.code(404).send({ fehler: 'Kein Bild.' })
  })
  app.get('/api/bilder/:schluessel', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const d = images?.file((req.params as { schluessel: string }).schluessel)
    if (!d) return reply.code(404).send({ fehler: 'Kein Bild.' })
    reply.header('Content-Type', d.mime).header('Content-Length', d.groesse).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(images!.stream(d.pfad))
  })

  const sounds = opt.klaengeOrdner
    ? new SoundService(opt.klaengeOrdner, () => {
        for (const v of connections) send(v, { typ: 'klaenge' })
      })
    : null
  const critAnimations = opt.kritAnimationenOrdner
    ? new CritAnimationService(opt.kritAnimationenOrdner, () => {
        for (const v of connections) send(v, { typ: 'kritAnimationen', ...critAnimations!.answer() })
      })
    : null
  app.put('/api/sl/krit-animationen', { preHandler: gmOnly, bodyLimit: 512 * 1024 }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ fehler: 'Kritische Animationen sind nicht eingerichtet.' })
    const error = await critAnimations.save(req.body)
    return error ? reply.code(400).send({ fehler: error }) : { ok: true }
  })
  app.put('/api/sl/krit-animationen/bilder/:id', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ fehler: 'Kritische Animationen sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ fehler: 'Bitte ein Bild senden.' })
    const error = await critAnimations.saveImage((req.params as { id: string }).id, req.body as Readable)
    return error ? reply.code(400).send({ fehler: error }) : { ok: true }
  })
  app.delete('/api/sl/krit-animationen/bilder/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ fehler: 'Kritische Animationen sind nicht eingerichtet.' })
    const error = critAnimations.deleteImage((req.params as { id: string }).id)
    return error ? reply.code(400).send({ fehler: error }) : { ok: true }
  })
  app.get('/api/krit-animationen', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    return critAnimations?.answer() ?? { typen: {}, waffen: {}, bilder: [] }
  })
  app.get('/api/krit-animationen/bilder/:id', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const file = critAnimations?.file((req.params as { id: string }).id)
    if (!file) return reply.code(404).send({ fehler: 'Bild nicht gefunden.' })
    reply.header('Content-Type', file.mime).header('Content-Length', file.groesse).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(critAnimations!.stream(file.pfad))
  })
  app.put('/api/sl/klaenge/:klang', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!sounds) return reply.code(503).send({ fehler: 'Klangeffekte sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('audio/')) return reply.code(415).send({ fehler: 'Bitte eine Audiodatei senden.' })
    const f = await sounds.save((req.params as { klang: string }).klang, req.body as Readable)
    return f ? reply.code(400).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/sl/klaenge/:klang', { preHandler: gmOnly }, async (req, reply) => {
    if (!sounds) return reply.code(503).send({ fehler: 'Klangeffekte sind nicht eingerichtet.' })
    return sounds.remove((req.params as { klang: string }).klang)
      ? { ok: true }
      : reply.code(404).send({ fehler: 'Für diesen Klang ist keine Datei hinterlegt.' })
  })
  app.get('/api/klaenge', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    return sounds?.list() ?? []
  })
  app.get('/api/klaenge/:datei', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const d = sounds?.file((req.params as { datei: string }).datei)
    if (!d) return reply.code(404).send({ fehler: 'Kein Klang.' })
    reply.header('Content-Type', d.mime).header('Content-Length', d.groesse).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(sounds!.stream(d.pfad))
  })

  // ── Sicherung (E-101) ───────────────────────────────────────────────────────
  app.get('/api/sl/sicherung', { preHandler: gmOnly }, async (_req, reply) => {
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

  // ── Werkstatt (nur SL) ─────────────────────────────────────────────────────
  const LARGE = { bodyLimit: 512 * 1024 }
  const answer = (reply: FastifyReply, e: Result) =>
    e.ok ? { ok: true } : reply.code(e.code).send({ fehler: e.fehler, ...(e.probleme ? { probleme: e.probleme } : {}) })

  /** Mehrere Änderungen auf einmal, z. B. Karte vergrößern und ihre Begegnungen mitverschieben. */
  app.post('/api/sl/inhalte', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { aenderungen: changes } = (req.body ?? {}) as { aenderungen?: unknown }
    if (!Array.isArray(changes)) return reply.code(400).send({ fehler: 'aenderungen fehlt.' })
    return answer(reply, changeContent(changes as Change[]))
  })
  // ── Austausch (E-141): Export als Datei, Import mit Vorschau ─────────────────
  app.post('/api/sl/inhalte/export', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { auswahl: selection, bilder: withImages } = (req.body ?? {}) as { auswahl?: unknown; bilder?: unknown }
    const selected = Array.isArray(selection)
      ? (selection as Entry[]).filter((e) => e && (CONTENT_KINDS as readonly string[]).includes(e.art) && typeof e.id === 'string')
      : allEntries(content)
    if (selected.length === 0) return reply.code(400).send({ fehler: 'Nichts ausgewählt.' })
    const entries = withDependencies(content, selected)
    const file = exportContent(content, entries)
    if (withImages === true && images) {
      file.bilder = {}
      for (const k of entries.flatMap(imageKey)) {
        const d = images.file(k)
        if (d) file.bilder[k] = `data:${d.mime};base64,${readFileSync(d.pfad).toString('base64')}`
      }
    }
    const name = `faden-inhalte-${new Date().toISOString().slice(0, 10)}.json`
    reply.header('Content-Type', 'application/json; charset=utf-8').header('Content-Disposition', `attachment; filename="${name}"`)
    return reply.send(JSON.stringify(file))
  })
  /**
   * Import: erst „pruefen“ (Vorschau: neu, vorhanden, unverändert; Prüfung wie beim Speichern), dann „uebernehmen“
   * mit der Auswahl. Vorhandenes wird nur ersetzt, wenn es ausgewählt ist. Bilder kommen mit ihren Einträgen.
   */
  app.post('/api/sl/inhalte/import', { bodyLimit: 200 * 1024 * 1024, preHandler: gmOnly }, async (req, reply) => {
    const { datei: file, uebernehmen: take, auswahl: selection } = (req.body ?? {}) as { datei?: unknown; uebernehmen?: unknown; auswahl?: unknown }
    const read = readExchange(file)
    if (typeof read === 'string') return reply.code(400).send({ fehler: read })
    const preview = read.eintraege.map((e) => {
      const existing = (content[e.art] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
      const status = !existing ? 'neu' : JSON.stringify({ ...existing }) === JSON.stringify({ ...e.daten }) ? 'gleich' : 'vorhanden'
      return { art: e.art, id: e.id, name: displayName(e.daten, e.id), status, bilder: imageKey(e).filter((k) => read.bilder[k]).length }
    })
    // Standard: Neues ja, Vorhandenes nur auf Wunsch, Unverändertes nie
    const selected = new Set(Array.isArray(selection) ? (selection as string[]) : preview.filter((v) => v.status === 'neu').map((v) => `${v.art}:${v.id}`))
    const changes = read.eintraege
      .filter((e) => selected.has(`${e.art}:${e.id}`) && preview.find((v) => v.art === e.art && v.id === e.id)!.status !== 'gleich')
      .map((e) => ({ art: e.art, id: e.id, daten: e.daten }))
    const check = changes.length ? changeContent(changes, { hoechstens: 5000, nurPruefen: true }) : ({ ok: true } as Result)
    if (take !== true) return { vorschau: preview, auswahl: [...selected], pruefung: check }
    if (!changes.length) return reply.code(400).send({ fehler: 'Nichts zu übernehmen.' })
    const r = changeContent(changes, { hoechstens: 5000 })
    if (!r.ok) return answer(reply, r)
    // Bilder der übernommenen Einträge
    const error: string[] = []
    if (images)
      for (const e of changes)
        for (const k of imageKey(e)) {
          const url = read.bilder[k]
          if (!url) continue
          const bytes = dataUrlBytes(url)
          if (!bytes || bytes.length > MAX_IMAGE_BYTES) {
            error.push(`${k}: kein gültiges Bild`)
            continue
          }
          const f = await images.save(k, Readable.from(bytes))
          if (f) error.push(`${k}: ${f}`)
        }
    return { ok: true, uebernommen: changes.length, bildFehler: error }
  })
  app.put('/api/sl/karten/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ art: 'karten', id, daten: req.body ?? {} }]))
  })
  app.delete('/api/sl/karten/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.karten.has(id)) return reply.code(404).send({ fehler: 'Karte nicht gefunden.' })
    if (gameState.karte === id) return reply.code(409).send({ fehler: 'Auf dieser Karte läuft gerade eine Begegnung.' })
    const user = [...content.begegnungen.values()].filter((b) => b.karte === id).map((b) => b.name)
    if (user.length > 0) return reply.code(409).send({ fehler: `Diese Karte nutzen noch: ${user.join(', ')}.` })
    return answer(reply, changeContent([{ art: 'karten', id, daten: null }]))
  })
  app.put('/api/sl/szenen/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ art: 'szenen', id, daten: req.body ?? {} }]))
  })
  app.delete('/api/sl/szenen/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.szenen.has(id)) return reply.code(404).send({ fehler: 'Szene nicht gefunden.' })
    return answer(reply, changeContent([{ art: 'szenen', id, daten: null }]))
  })
  app.put('/api/sl/begegnungen/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ art: 'begegnungen', id, daten: req.body ?? {} }]))
  })
  app.delete('/api/sl/begegnungen/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.begegnungen.has(id)) return reply.code(404).send({ fehler: 'Begegnung nicht gefunden.' })
    if (gameState.begegnung === id) return reply.code(409).send({ fehler: 'Diese Begegnung läuft gerade.' })
    return answer(reply, changeContent([{ art: 'begegnungen', id, daten: null }]))
  })

  // ── WebSocket: das Live-Spiel ──────────────────────────────────────────────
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
    const v: Connection = { socket, ich: me }
    connections.add(v)
    alive.set(socket, true)
    socket.on('pong', () => alive.set(socket, true))
    send(v, {
      typ: 'willkommen',
      ich: me,
      stand: stateFor(me),
      ereignisse: logFor(me),
      inhalt: contentFor(me),
      musik: musicData(),
      bilder: images?.list() ?? {},
      kritAnimationen: critAnimations?.answer() ?? { typen: {}, waffen: {}, bilder: [] },
    })
    sendPresence()

    const onMessage = (raw: Buffer) => {
      let msgText: { typ?: unknown; befehl?: unknown; anfrage?: unknown }
      try {
        msgText = JSON.parse(raw.toString('utf8'))
      } catch {
        return send(v, { typ: 'fehler', text: 'Nachricht nicht lesbar.' })
      }
      const request = typeof msgText.anfrage === 'string' ? msgText.anfrage : undefined
      // aktuelle Rechte (Link kann inzwischen widerrufen sein)
      const current = meFrom(req)
      if (!current) {
        socket.close(4401, 'nicht angemeldet')
        return
      }
      // Client heartbeat: lets a browser notice a dead connection (it cannot see protocol-level pings)
      if (msgText.typ === 'ping') {
        // Echo the client's send time and add ours: the client derives round trip and clock offset from it
        const t = (msgText as { t?: unknown }).t
        return send(v, { typ: 'pong', ...(typeof t === 'number' ? { t } : {}), jetzt: Date.now() })
      }
      if (msgText.typ === 'musik') {
        if (current.rolle !== 'sl') return send(v, { typ: 'fehler', text: 'Die Musik steuert die Spielleitung.', anfrage: request })
        if (!music) return send(v, { typ: 'fehler', text: 'Musik ist nicht eingerichtet.', anfrage: request })
        const f = music.action((msgText as { aktion?: MusicAction }).aktion as MusicAction)
        return send(v, f ? { typ: 'fehler', text: f, anfrage: request } : { typ: 'ok', anfrage: request })
      }
      if (msgText.typ === 'rueckgaengig') {
        if (current.rolle !== 'sl') return send(v, { typ: 'fehler', text: 'Nur die Spielleitung kann zurücknehmen.', anfrage: request })
        if (db.undoLastCommand() === 0) return send(v, { typ: 'fehler', text: 'Nichts zum Zurücknehmen.', anfrage: request })
        replayLog()
        // Undo can hide areas or a scene again: content first, then the state
        sendContent()
        sendState()
        if (request) send(v, { typ: 'ok', anfrage: request })
        return
      }
      if (msgText.typ !== 'befehl' || typeof msgText.befehl !== 'object' || msgText.befehl === null) {
        return send(v, { typ: 'fehler', text: 'Unbekannte Nachricht.', anfrage: request })
      }
      const checked = parseCommand(msgText.befehl)
      if (!checked.ok) return send(v, { typ: 'fehler', text: checked.fehler, anfrage: request })
      const command = checked.befehl
      const actor: Actor = current.rolle === 'sl' ? { rolle: 'sl', name: current.name } : { rolle: 'spieler', id: current.id!, name: current.name }
      let result
      try {
        result = executeCommand(content, gameState, actor, command, seededRng(randomInt(2 ** 32)))
      } catch (err) {
        app.log.warn(err)
        return send(v, { typ: 'fehler', text: 'Dieser Befehl ist ungültig.', anfrage: request })
      }
      if (!result) return send(v, { typ: 'fehler', text: 'Unbekannter Befehl.', anfrage: request })
      if (!result.ok) return send(v, { typ: 'fehler', text: result.fehler, anfrage: request })
      // Apply in memory first: only a command whose events all apply cleanly is stored, in one transaction
      const encounterBefore = gameState.begegnung
      let nextOf = gameState
      try {
        for (const ev of result.ereignisse) nextOf = apply(nextOf, ev)
      } catch (err) {
        app.log.error({ err, befehl: command }, 'command produced events that cannot be applied; nothing stored')
        return send(v, { typ: 'fehler', text: 'Dieser Befehl ließ sich nicht anwenden; es wurde nichts gespeichert.', anfrage: request })
      }
      const isNew = db.appendEvents(current.name, result.ereignisse, randomUUID())
      const stateBefore = gameState
      gameState = nextOf
      events.push(...isNew)
      if (events.length > 5000) events = events.slice(-LOG_LENGTH)
      // Zielansage geschlossen (E-125): Musik der Begegnung starten
      if (music && isNew.some((e) => e.ereignis.typ === 'ziel/ansage_weg')) {
        const m = gameState.begegnung ? content.begegnungen.get(gameState.begegnung)?.musik : undefined
        const f = m && (m.titel || m.liste) ? music.startEncounter(m) : null
        if (f) app.log.warn(f)
      }
      // Kampf auf der Erkundungskarte (E-132): die laufende Musik merken
      if (music && gameState.erkundung && isNew.some((e) => e.ereignis.typ === 'begegnung/gestartet')) music.rememberPreCombat()
      // Begegnung beendet (E-125): auch die Musik der Begegnung für alle stoppen.
      // Auf der Erkundungskarte (E-132): Hatte der Kampf eigene Musik, läuft danach wieder die von vorher; sonst läuft sie einfach weiter.
      if (music && isNew.some((e) => e.ereignis.typ === 'begegnung/beendet')) {
        if (!gameState.erkundung) music.action({ art: 'stopp' })
        else {
          const m = encounterBefore ? content.begegnungen.get(encounterBefore)?.musik : undefined
          if (m && (m.titel || m.liste)) music.resumePreCombat()
        }
      }
      // Szene gezeigt/beendet: zuerst den passenden Inhalt schicken (nur Berechtigte bekommen den Text, E-102)
      // Erkundung (E-132): Bereich aufgedeckt, Erkundung begonnen/beendet – die Spieler bekommen die Karte neu
      const fog = (t: string) =>
        t.startsWith('szene/') ||
        t.startsWith('bereich/') ||
        t === 'erkundung/gestartet' ||
        t === 'erkundung/beendet' ||
        (t === 'begegnung/gestartet' && !!gameState.erkundung)
      if (isNew.some((e) => fog(e.ereignis.typ))) sendContent()
      for (const w of connections) {
        const answer = w === v && request ? { anfrage: request } : {}
        if (w.ich.rolle === 'sl') {
          send(w, { typ: 'ereignisse', liste: isNew, ...answer })
          continue
        }
        const list = projectLogFor(w.ich, isNew, gameState, content)
        // Applying only what the player may see must land on what they may see; otherwise send the whole state
        if (!clientStaysInSync(projectStateFor(w.ich, stateBefore, content), list, stateFor(w.ich))) {
          send(w, { typ: 'stand', stand: stateFor(w.ich), ereignisse: logFor(w.ich) })
          if (w === v && request) send(w, { typ: 'ok', anfrage: request })
          continue
        }
        // Wer nichts davon sehen darf, bekommt auch keine (leere) Nachricht.
        if (list.length === 0 && w !== v) continue
        send(w, { typ: 'ereignisse', liste: list, ...answer })
      }
    }
    socket.on('message', (raw: Buffer) => {
      try {
        onMessage(raw)
      } catch (err) {
        // Nothing may escape the listener: that would take the whole server down
        app.log.error({ err }, 'websocket message failed')
        send(v, { typ: 'fehler', text: 'Interner Fehler – bitte noch einmal versuchen.' })
      }
    })
    socket.on('close', () => {
      connections.delete(v)
      sendPresence()
    })
  })

  // ── Web-App ────────────────────────────────────────────────────────────────
  if (opt.webRoot && existsSync(opt.webRoot)) {
    // wildcard: Dateien werden pro Anfrage gesucht, ein neuer Build braucht also keinen Neustart
    await app.register(fastifyStatic, { root: opt.webRoot, wildcard: true })
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0]!
      // Fehlende Assets nie als HTML ausliefern (sonst lädt ein veralteter Tab eine leere Seite)
      const spaRoute = !path.startsWith('/api') && !path.startsWith('/ws') && !path.startsWith('/assets/') && !/\.[a-z0-9]+$/i.test(path)
      if (req.method === 'GET' && spaRoute) return reply.sendFile('index.html')
      return reply.code(404).send({ fehler: 'Nicht gefunden.' })
    })
  }

  return app
}

/** SL-Passwort setzen (Kommandozeile oder erster Start). */
export async function setGmPassword(db: Database, password: string) {
  if (password.length < 10) throw new Error('Das SL-Passwort braucht mindestens 10 Zeichen.')
  db.setConfig('sl_passwort', await passwordHash(password))
}
