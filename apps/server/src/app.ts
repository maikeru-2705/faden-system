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
import {
  ContentError,
  EIGEN_PRAEFIX,
  eigene,
  kernDaten,
  loadContent,
  mitEigenenInhalten,
  type Begegnung,
  type Content,
  type Karte,
  type Szene,
} from '@faden/content'

import { ID_MUSTER, type InhaltArt, type Inhalte, INHALT_ARTEN, leereInhalte } from '@faden/content/dateien'
import { alleEintraege, anzeigeName, austauschLesen, bildSchluessel, datenUrlBytes, exportieren, mitAbhaengigkeiten, type Eintrag } from './austausch.ts'

import {
  anwenden,
  befehlAusfuehren,
  karteImNebel,
  leererStand,
  parseCommand,
  replayTolerant,
  type Akteur,
  type GespeichertesEreignis,
  type Spielstand,
} from '@faden/game'
import { Datenbank } from './db.ts'
import { clientStaysInSync, projectLogFor, projectStateFor } from './projection.ts'
import { MusikDienst } from './musik.ts'
import { BilderDienst, MAX_BILD_BYTES } from './bilder.ts'
import { KlaengeDienst } from './klaenge.ts'
import { KritAnimationenDienst } from './kritAnimationen.ts'
import { Readable } from 'node:stream'
import type { MusikAktion } from '@faden/game'
import { geheimnis, geheimnisHash, kurzeId, passwortHash, passwortPruefen } from './sicherheit.ts'

/** A stored content item that did not load and was left out. */
export interface SkippedContent {
  art: InhaltArt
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
export function inhaltAusDatenbank(db: Datenbank, onSkipped?: (skipped: SkippedContent[]) => void): Content {
  const inhalte = db.inhalteLaden()
  try {
    return loadContent(mitEigenenInhalten(kernDaten(), inhalte))
  } catch (err) {
    if (!(err instanceof ContentError)) throw err
  }
  const accepted = leereInhalte()
  const accepts = (art: InhaltArt, item: unknown) => {
    try {
      loadContent(mitEigenenInhalten(kernDaten(), { ...accepted, [art]: [...accepted[art], item] }))
      return null
    } catch (err) {
      if (!(err instanceof ContentError)) throw err
      return err.problems
    }
  }
  // Items can depend on each other (an encounter on a map): repeat until a pass accepts nothing new
  let rest = INHALT_ARTEN.flatMap((art) => (inhalte[art] as unknown[]).map((item) => ({ art, item })))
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
  onSkipped?.(rest.map(({ art, item }) => ({ art, id: String((item as { id?: unknown }).id), probleme: last.get(item) ?? [] })))
  return loadContent(mitEigenenInhalten(kernDaten(), accepted))
}

export const COOKIE = 'faden_sitzung'
const SITZUNG_TAGE = 30
const SL_NAME = 'Spielleitung'
const PROTOKOLL_LAENGE = 300

export interface Optionen {
  db: Datenbank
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

export interface Ich {
  rolle: 'sl' | 'spieler'
  id: string | null
  name: string
}

/** Liveness per socket for the heartbeat: set on every pong, cleared before every ping. */
const lebendig = new WeakMap<WebSocket, boolean>()

interface Verbindung {
  socket: WebSocket
  ich: Ich
}

export async function baueApp(opt: Optionen): Promise<FastifyInstance> {
  const { db } = opt
  const app = Fastify({ logger: opt.logger ?? false, bodyLimit: 16 * 1024, trustProxy: opt.trustProxy ?? false })
  let content =
    opt.content ??
    inhaltAusDatenbank(db, (skipped) => {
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
  const erlaubt = new Set((opt.urspruenge ?? []).map((u) => new URL(u).host))
  const fremderUrsprung = (req: FastifyRequest) => {
    const origin = req.headers.origin
    if (!origin) return false
    try {
      const host = new URL(origin).host
      return host !== req.headers.host && !erlaubt.has(host)
    } catch {
      return true
    }
  }
  app.addHook('preHandler', async (req, reply) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && fremderUrsprung(req)) {
      return reply.code(403).send({ fehler: 'Fremder Ursprung.' })
    }
  })

  // ── Sitzungen ──────────────────────────────────────────────────────────────
  // Hinter Tailscale Funnel (HTTPS) startet man mit FADEN_SECURE=1; lokal (http://localhost) ohne.
  const istSicher = () => opt.secureCookies === true
  const sitzungStarten = (_req: FastifyRequest, reply: FastifyReply, rolle: 'sl' | 'spieler', spielerId: string | null) => {
    const id = geheimnis()
    db.sitzungAnlegen(geheimnisHash(id), rolle, spielerId, SITZUNG_TAGE)
    reply.setCookie(COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: istSicher(),
      path: '/',
      maxAge: SITZUNG_TAGE * 86_400,
    })
  }
  const ichAus = (req: FastifyRequest): Ich | null => {
    const id = req.cookies[COOKIE]
    if (!id) return null
    const s = db.sitzung(geheimnisHash(id))
    if (!s) return null
    if (s.rolle === 'sl') return { rolle: 'sl', id: null, name: SL_NAME }
    const sp = s.spieler_id ? db.spieler(s.spieler_id) : undefined
    if (!sp || sp.widerrufen) return null
    return { rolle: 'spieler', id: sp.id, name: sp.name }
  }
  const nurSl = async (req: FastifyRequest, reply: FastifyReply) => {
    const ich = ichAus(req)
    if (ich?.rolle !== 'sl') return reply.code(401).send({ fehler: 'Nur für die Spielleitung.' })
  }

  // ── Spielzustand ───────────────────────────────────────────────────────────
  let ereignisse: GespeichertesEreignis[] = []
  let stand: Spielstand = leererStand()
  /** Rebuilds the state from the stored log. A broken entry is logged and skipped, so the game still starts. */
  const replayLog = () => {
    ereignisse = db.alleEreignisse(({ seq, error }) => app.log.error({ seq, err: error }, 'stored event is not valid JSON; skipped'))
    stand = replayTolerant(
      ereignisse.map((e) => e.ereignis),
      (i, error) => app.log.error({ seq: ereignisse[i]?.seq, err: error }, 'stored event could not be applied; skipped'),
    )
  }
  replayLog()
  const verbindungen = new Set<Verbindung>()

  /** State and log as this viewer may see them (projection.ts): players get no GM secrets. */
  const standFuer = (ich: Ich) => projectStateFor(ich, stand, content)
  const protokollFuer = (ich: Ich) => projectLogFor(ich, ereignisse, stand, content).slice(-PROTOKOLL_LAENGE)
  const senden = (v: Verbindung, nachricht: unknown) => {
    if (v.socket.readyState === v.socket.OPEN) v.socket.send(JSON.stringify(nachricht))
  }
  const anwesend = () => {
    const online = new Map<string, string>()
    for (const v of verbindungen) online.set(v.ich.id ?? 'sl', v.ich.name)
    return [...online.entries()].map(([id, name]) => ({ id, name }))
  }
  const spielerFuer = (ich: Ich) =>
    db
      .spielerListe()
      .filter((s) => !s.widerrufen || ich.rolle === 'sl')
      .map((s) => ({ id: s.id, name: s.name, widerrufen: !!s.widerrufen }))
  const anwesenheitSenden = () => {
    for (const v of verbindungen) senden(v, { typ: 'anwesenheit', online: anwesend(), spieler: spielerFuer(v.ich) })
  }
  const standSenden = () => {
    for (const v of verbindungen) {
      senden(v, { typ: 'stand', stand: standFuer(v.ich), ereignisse: protokollFuer(v.ich) })
    }
  }

  // ── Musik (E-75 bis E-77) ──────────────────────────────────────────────────
  const musikDaten = () => (musik ? { zustand: musik.zustand, titel: musik.titel(), jetzt: Date.now() } : null)
  const musik = opt.musikOrdner
    ? new MusikDienst(db, opt.musikOrdner, () => {
        for (const v of verbindungen) senden(v, { typ: 'musik', musik: musikDaten() })
      })
    : null
  app.addHook('onClose', async () => musik?.beenden())

  // ── Bilder für die Kampfszene (E-81) ───────────────────────────────────────
  const bilder = opt.bilderOrdner
    ? new BilderDienst(opt.bilderOrdner, () => {
        for (const v of verbindungen) senden(v, { typ: 'bilder', bilder: bilder!.liste() })
      })
    : null

  // ── Inhalte: Karten und Begegnungen (E-66, E-68) ───────────────────────────
  const rohInhalte = (): Inhalte => ({
    karten: [...content.karten.values()],
    begegnungen: [...content.begegnungen.values()],
    szenen: [...content.szenen.values()],
    faehigkeiten: eigene(content.faehigkeiten),
    kampfkuenste: eigene(content.kampfkuenste),
    figuren: [...content.figuren.values()],
    gegner: [...content.gegner.values()],
    kategorien: [...content.kategorien.values()],
  })
  /** Spieler sehen keine SL-Notizen (E-68) und nur die Szene, die ihnen gerade gezeigt wird (E-102). */
  const inhaltFuer = (
    ich: Ich,
  ): {
    karten: Karte[]
    begegnungen: Begegnung[]
    szenen: Szene[]
    faehigkeiten: unknown[]
    kampfkuenste: unknown[]
    figuren: unknown[]
    gegner: unknown[]
    kategorien: unknown[]
  } => {
    const karten = [...content.karten.values()]
    const begegnungen = [...content.begegnungen.values()]
    // Eigene Fähigkeiten und Künste brauchen alle (Bogen, Vorhersage); sie sind keine SL-Geheimnisse
    // Werte der Erben und Gegner aus der Werkstatt ebenso (Statusbild, Vorhersage, Bögen)
    const regeln = {
      faehigkeiten: eigene(content.faehigkeiten),
      kampfkuenste: eigene(content.kampfkuenste),
      figuren: [...content.figuren.values()],
      gegner: [...content.gegner.values()],
      kategorien: [...content.kategorien.values()],
    }
    if (ich.rolle === 'sl') return { karten, begegnungen, szenen: [...content.szenen.values()], ...regeln }
    const gezeigt =
      stand.szene && (stand.szene.an === null || (ich.id !== null && stand.szene.an.includes(ich.id))) ? content.szenen.get(stand.szene.id) : undefined
    // Erkundungskarten im Nebel (E-132): Zonen, auf die Begegnungen verweisen, bleiben
    const gebraucht = new Set(
      begegnungen.flatMap((b) => [
        ...b.startzonen,
        ...b.verstaerkung.flatMap((v) => (v.zone ? [v.zone] : [])),
        ...b.sieg.flatMap((s) => (s.art === 'feld_erreichen' ? [s.zone] : [])),
      ]),
    )
    const aufgedeckt = (id: string) => (stand.erkundung?.karte === id ? stand.erkundung.aufgedeckt : [])
    return {
      ...regeln,
      // Kampfgespräche (E-133) erfahren Spieler erst, wenn sie laufen
      gegner: regeln.gegner.map((g) => ({ ...(g as object), gespraeche: [] })),
      szenen: gezeigt ? [{ ...gezeigt, notiz: undefined }] : [],
      karten: karten
        .map((k) => karteImNebel(k, aufgedeckt(k.id), gebraucht))
        .map((k) => ({
          ...k,
          vorlage: undefined,
          vorlageAusrichtung: undefined,
          objekte: k.objekte.map(({ hinweis: _h, ...o }) => o),
          // Zonen bleiben (Begegnungen verweisen darauf), nur die SL-Hinweise fallen weg
          zonen: k.zonen.map(({ hinweis: _h, ...z }) => z),
        })),
      begegnungen: begegnungen.map((b) => ({
        ...b,
        regeln: [],
        alt5e: undefined,
        gegner: b.gegner.map(({ notiz: _n, gespraeche: _g, ...g }) => g),
        verstaerkung: b.verstaerkung.map(({ bedingung: _b, ...v }) => v),
      })),
    }
  }
  const inhaltSenden = () => {
    for (const v of verbindungen) senden(v, { typ: 'inhalt', inhalt: inhaltFuer(v.ich) })
  }
  /**
   * Prüft alle Inhalte mit den Änderungen (`daten: null` = löschen). Nur wenn alles passt, werden die
   * Dateien geschrieben und alle Verbindungen bekommen den neuen Stand.
   */
  type Aenderung = { art: InhaltArt; id: string; daten: unknown | null }
  type Ergebnis = { ok: true } | { ok: false; code: number; fehler: string; probleme?: string[] }
  const inhaltAendern = (aenderungen: Aenderung[], { hoechstens = 100, nurPruefen = false } = {}): Ergebnis => {
    if (aenderungen.length === 0 || aenderungen.length > hoechstens) return { ok: false, code: 400, fehler: 'Keine oder zu viele Änderungen.' }
    const roh = rohInhalte()
    const listen: Record<InhaltArt, Array<{ id: string }>> = {
      karten: roh.karten as Array<{ id: string }>,
      begegnungen: roh.begegnungen as Array<{ id: string }>,
      szenen: roh.szenen as Array<{ id: string }>,
      faehigkeiten: roh.faehigkeiten as Array<{ id: string }>,
      kampfkuenste: roh.kampfkuenste as Array<{ id: string }>,
      figuren: roh.figuren as Array<{ id: string }>,
      gegner: roh.gegner as Array<{ id: string }>,
      kategorien: roh.kategorien as Array<{ id: string }>,
    }
    for (const { art, id, daten } of aenderungen) {
      if (!(INHALT_ARTEN as readonly string[]).includes(art)) return { ok: false, code: 400, fehler: 'Unbekannte Inhaltsart.' }
      if (typeof id !== 'string' || !ID_MUSTER.test(id)) return { ok: false, code: 400, fehler: 'Ungültige ID: nur a–z, 0–9 und _ (höchstens 60 Zeichen).' }
      if ((art === 'faehigkeiten' || art === 'kampfkuenste') && !id.startsWith(EIGEN_PRAEFIX))
        return { ok: false, code: 400, fehler: `Eigene Fähigkeiten und Künste beginnen mit „${EIGEN_PRAEFIX}“; eingebaute lassen sich nicht ändern.` }
      // Erben und Gegner: nicht, solange sie in der laufenden Begegnung stehen (Werte, HP, Waffen gelten ab Kampfbeginn)
      if (
        (art === 'figuren' || art === 'gegner') &&
        stand.begegnung &&
        Object.values(stand.einheiten).some((e) =>
          art === 'figuren' ? e.quelle.kind === 'figur' && e.quelle.id === id : e.quelle.kind === 'gegner' && e.quelle.vorlage === id,
        )
      ) {
        return { ok: false, code: 409, fehler: `„${id}“ steht in der laufenden Begegnung. Erst die Begegnung beenden, dann ändern.` }
      }
      // The running fight: its map and the encounter itself stay as they were when it started
      // (otherwise walls, zones and reinforcements would change under the units)
      if (daten !== null && stand.begegnung && ((art === 'karten' && stand.karte === id) || (art === 'begegnungen' && stand.begegnung === id))) {
        return {
          ok: false,
          code: 409,
          fehler:
            art === 'karten'
              ? 'Auf dieser Karte läuft gerade eine Begegnung. Erst die Begegnung beenden, dann ändern.'
              : 'Diese Begegnung läuft gerade. Erst die Begegnung beenden, dann ändern.',
        }
      }
      if (art === 'figuren' && daten !== null && stand.figuren[id]) return { ok: false, code: 409, fehler: 'Diese ID gehört einer Spielerfigur.' }
      if (art === 'figuren' && daten === null && stand.zuteilung[id])
        return { ok: false, code: 409, fehler: 'Diese Figur ist einem Spieler zugeteilt. Erst die Zuteilung aufheben, dann löschen.' }
      if (daten === null && (art === 'karten' ? stand.karte === id : art === 'begegnungen' ? stand.begegnung === id : stand.szene?.id === id)) {
        return {
          ok: false,
          code: 409,
          fehler:
            art === 'karten'
              ? 'Auf dieser Karte läuft gerade eine Begegnung.'
              : art === 'begegnungen'
                ? 'Diese Begegnung läuft gerade.'
                : 'Diese Szene wird gerade gezeigt.',
        }
      }
      listen[art] = listen[art].filter((x) => x.id !== id)
      if (daten !== null) {
        if (typeof daten !== 'object' || Array.isArray(daten)) return { ok: false, code: 400, fehler: 'Ungültige Daten.' }
        listen[art].push({ ...(daten as object), id })
      }
    }
    let neu: Content
    try {
      neu = loadContent(mitEigenenInhalten(kernDaten(), listen))
    } catch (err) {
      if (err instanceof ContentError) return { ok: false, code: 400, fehler: 'Die Prüfung hat Fehler gefunden.', probleme: err.problems }
      throw err
    }
    if (nurPruefen) return { ok: true }
    // In die Datenbank (E-141): geprüft und normalisiert, alle Änderungen in einem Zug
    db.inhalteSchreiben(
      aenderungen.map(({ art, id, daten }) => ({ art, id, daten: daten === null ? null : (neu[art] as ReadonlyMap<string, unknown>).get(id) })),
    )
    content = neu
    inhaltSenden()
    return { ok: true }
  }

  // ── API ────────────────────────────────────────────────────────────────────
  app.get('/api/ich', async (req, reply) => {
    const ich = ichAus(req)
    if (!ich) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    return { ...ich, slEingerichtet: db.konfig('sl_passwort') !== undefined }
  })

  app.get('/api/status', async () => ({ slEingerichtet: db.konfig('sl_passwort') !== undefined }))

  app.post('/api/sl/anmelden', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { passwort } = (req.body ?? {}) as { passwort?: unknown }
    const gespeichert = db.konfig('sl_passwort')
    if (!gespeichert) return reply.code(409).send({ fehler: 'Es ist noch kein SL-Passwort eingerichtet. Siehe README: npm run sl-passwort.' })
    if (typeof passwort !== 'string' || !(await passwortPruefen(passwort, gespeichert))) {
      return reply.code(401).send({ fehler: 'Passwort falsch.' })
    }
    sitzungStarten(req, reply, 'sl', null)
    return { rolle: 'sl', name: SL_NAME }
  })

  app.post('/api/abmelden', async (req, reply) => {
    const id = req.cookies[COOKIE]
    if (id) db.sitzungLoeschen(geheimnisHash(id))
    reply.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  })

  app.post('/api/einladung', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token, name } = (req.body ?? {}) as { token?: unknown; name?: unknown }
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return reply.code(400).send({ fehler: 'Ungültiger Link.' })
    const sp = db.spielerPerToken(geheimnisHash(token))
    if (!sp || sp.widerrufen) return reply.code(404).send({ fehler: 'Dieser Einladungslink gilt nicht (mehr). Bitte die Spielleitung um einen neuen.' })
    if (typeof name === 'string' && name.trim()) db.spielerUmbenennen(sp.id, name.trim().slice(0, 40))
    sitzungStarten(req, reply, 'spieler', sp.id)
    anwesenheitSenden()
    return { rolle: 'spieler', id: sp.id, name: db.spieler(sp.id)!.name }
  })

  app.get('/api/sl/spieler', { preHandler: nurSl }, async () => spielerFuer({ rolle: 'sl', id: null, name: SL_NAME }))

  app.post('/api/sl/spieler', { preHandler: nurSl }, async (req, reply) => {
    const { name } = (req.body ?? {}) as { name?: unknown }
    if (typeof name !== 'string' || !name.trim()) return reply.code(400).send({ fehler: 'Bitte einen Namen angeben.' })
    const token = geheimnis()
    const id = kurzeId()
    db.spielerAnlegen(id, name.trim().slice(0, 40), geheimnisHash(token))
    anwesenheitSenden()
    return { id, name: name.trim().slice(0, 40), pfad: `/einladung/${token}` }
  })

  app.post('/api/sl/spieler/:id/widerrufen', { preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!db.spieler(id)) return reply.code(404).send({ fehler: 'Spieler nicht gefunden.' })
    db.spielerWiderrufen(id)
    for (const v of verbindungen) if (v.ich.id === id) v.socket.close(4001, 'widerrufen')
    anwesenheitSenden()
    return { ok: true }
  })

  app.post('/api/sl/spieler/:id/neuer-link', { preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = db.spieler(id)
    if (!sp) return reply.code(404).send({ fehler: 'Spieler nicht gefunden.' })
    const token = geheimnis()
    db.spielerNeuesToken(id, geheimnisHash(token))
    for (const v of verbindungen) if (v.ich.id === id) v.socket.close(4001, 'neuer Link')
    return { id, name: sp.name, pfad: `/einladung/${token}` }
  })

  // ── Musik: Hochladen, Ändern, Abrufen ──────────────────────────────────────
  // Rohdaten (audio/*) als Strom an den Handler; die Größe begrenzt der Musikdienst selbst.
  app.addContentTypeParser(/^audio\//, (_req, payload, done) => done(null, payload))
  app.put('/api/sl/musik', { preHandler: nurSl, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!musik) return reply.code(503).send({ fehler: 'Musik ist nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('audio/')) return reply.code(415).send({ fehler: 'Bitte als Audiodatei senden.' })
    const q = req.query as { name?: string; liste?: string; dauer?: string }
    const r = await musik.hochladen(req.body as Readable, { name: q.name ?? '', liste: q.liste ?? '', dauer: Number(q.dauer) })
    if (typeof r === 'string') return reply.code(400).send({ fehler: r })
    return r
  })
  app.post('/api/sl/musik/:id', { preHandler: nurSl }, async (req, reply) => {
    if (!musik) return reply.code(503).send({ fehler: 'Musik ist nicht eingerichtet.' })
    const f = musik.aendern((req.params as { id: string }).id, (req.body ?? {}) as Record<string, unknown>)
    return f ? reply.code(404).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/sl/musik/:id', { preHandler: nurSl }, async (req, reply) => {
    if (!musik) return reply.code(503).send({ fehler: 'Musik ist nicht eingerichtet.' })
    return musik.loeschen((req.params as { id: string }).id) ? { ok: true } : reply.code(404).send({ fehler: 'Diesen Titel gibt es nicht.' })
  })
  /** Abruf für alle Angemeldeten, mit Range (Springen im Titel). */
  app.get('/api/musik/:id', async (req, reply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const d = musik?.datei((req.params as { id: string }).id)
    if (!d) return reply.code(404).send({ fehler: 'Titel nicht gefunden.' })
    reply.header('Accept-Ranges', 'bytes').header('Content-Type', d.mime).header('Cache-Control', 'private, max-age=86400')
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : d.groesse - Number(range[2])
      let ende = range[1] && range[2] ? Number(range[2]) : d.groesse - 1
      start = Math.max(0, start)
      ende = Math.min(d.groesse - 1, ende)
      if (start > ende) return reply.code(416).header('Content-Range', `bytes */${d.groesse}`).send()
      reply
        .code(206)
        .header('Content-Range', `bytes ${start}-${ende}/${d.groesse}`)
        .header('Content-Length', ende - start + 1)
      return reply.send(musik!.strom(d.pfad, { start, end: ende }))
    }
    reply.header('Content-Length', d.groesse)
    return reply.send(musik!.strom(d.pfad))
  })

  // ── Bilder: Hochladen, Löschen, Abrufen (E-81) ─────────────────────────────
  app.addContentTypeParser(/^image\//, (_req, payload, done) => done(null, payload))
  /** SL darf jedes Bild setzen, Spieler nur das Porträt ihrer eigenen Figur (E-94). */
  const darfBild = (req: FastifyRequest, schluessel: string) => {
    const ich = ichAus(req)
    if (!ich) return false
    if (ich.rolle === 'sl') return true
    const m = /^(?:krit_)?figur_(.+)$/.exec(schluessel)
    return !!m && stand.figuren[m[1]!]?.besitzer === ich.id
  }
  const nurBildBerechtigte = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    if (!darfBild(req, (req.params as { schluessel: string }).schluessel)) return reply.code(403).send({ fehler: 'Nur das Bild deiner eigenen Figur.' })
  }
  app.put('/api/bilder/:schluessel', { preHandler: nurBildBerechtigte, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!bilder) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ fehler: 'Bitte als Bild senden.' })
    const f = await bilder.speichern((req.params as { schluessel: string }).schluessel, req.body as Readable)
    return f ? reply.code(400).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/bilder/:schluessel', { preHandler: nurBildBerechtigte }, async (req, reply) => {
    if (!bilder) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    return bilder.loeschen((req.params as { schluessel: string }).schluessel) ? { ok: true } : reply.code(404).send({ fehler: 'Kein Bild.' })
  })
  app.put('/api/sl/bilder/:schluessel', { preHandler: nurSl, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!bilder) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ fehler: 'Bitte als Bild senden.' })
    const f = await bilder.speichern((req.params as { schluessel: string }).schluessel, req.body as Readable)
    return f ? reply.code(400).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/sl/bilder/:schluessel', { preHandler: nurSl }, async (req, reply) => {
    if (!bilder) return reply.code(503).send({ fehler: 'Bilder sind nicht eingerichtet.' })
    return bilder.loeschen((req.params as { schluessel: string }).schluessel) ? { ok: true } : reply.code(404).send({ fehler: 'Kein Bild.' })
  })
  app.get('/api/bilder/:schluessel', async (req, reply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const d = bilder?.datei((req.params as { schluessel: string }).schluessel)
    if (!d) return reply.code(404).send({ fehler: 'Kein Bild.' })
    reply.header('Content-Type', d.mime).header('Content-Length', d.groesse).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(bilder!.strom(d.pfad))
  })

  const klaenge = opt.klaengeOrdner
    ? new KlaengeDienst(opt.klaengeOrdner, () => {
        for (const v of verbindungen) senden(v, { typ: 'klaenge' })
      })
    : null
  const kritAnimationen = opt.kritAnimationenOrdner
    ? new KritAnimationenDienst(opt.kritAnimationenOrdner, () => {
        for (const v of verbindungen) senden(v, { typ: 'kritAnimationen', ...kritAnimationen!.antwort() })
      })
    : null
  app.put('/api/sl/krit-animationen', { preHandler: nurSl, bodyLimit: 512 * 1024 }, async (req, reply) => {
    if (!kritAnimationen) return reply.code(503).send({ fehler: 'Kritische Animationen sind nicht eingerichtet.' })
    const fehler = await kritAnimationen.speichern(req.body)
    return fehler ? reply.code(400).send({ fehler }) : { ok: true }
  })
  app.put('/api/sl/krit-animationen/bilder/:id', { preHandler: nurSl, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!kritAnimationen) return reply.code(503).send({ fehler: 'Kritische Animationen sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('image/')) return reply.code(415).send({ fehler: 'Bitte ein Bild senden.' })
    const fehler = await kritAnimationen.bildSpeichern((req.params as { id: string }).id, req.body as Readable)
    return fehler ? reply.code(400).send({ fehler }) : { ok: true }
  })
  app.delete('/api/sl/krit-animationen/bilder/:id', { preHandler: nurSl }, async (req, reply) => {
    if (!kritAnimationen) return reply.code(503).send({ fehler: 'Kritische Animationen sind nicht eingerichtet.' })
    const fehler = kritAnimationen.bildLoeschen((req.params as { id: string }).id)
    return fehler ? reply.code(400).send({ fehler }) : { ok: true }
  })
  app.get('/api/krit-animationen', async (req, reply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    return kritAnimationen?.antwort() ?? { typen: {}, waffen: {}, bilder: [] }
  })
  app.get('/api/krit-animationen/bilder/:id', async (req, reply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const datei = kritAnimationen?.datei((req.params as { id: string }).id)
    if (!datei) return reply.code(404).send({ fehler: 'Bild nicht gefunden.' })
    reply.header('Content-Type', datei.mime).header('Content-Length', datei.groesse).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(kritAnimationen!.strom(datei.pfad))
  })
  app.put('/api/sl/klaenge/:klang', { preHandler: nurSl, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!klaenge) return reply.code(503).send({ fehler: 'Klangeffekte sind nicht eingerichtet.' })
    if (!String(req.headers['content-type'] ?? '').startsWith('audio/')) return reply.code(415).send({ fehler: 'Bitte eine Audiodatei senden.' })
    const f = await klaenge.speichern((req.params as { klang: string }).klang, req.body as Readable)
    return f ? reply.code(400).send({ fehler: f }) : { ok: true }
  })
  app.delete('/api/sl/klaenge/:klang', { preHandler: nurSl }, async (req, reply) => {
    if (!klaenge) return reply.code(503).send({ fehler: 'Klangeffekte sind nicht eingerichtet.' })
    return klaenge.loeschen((req.params as { klang: string }).klang)
      ? { ok: true }
      : reply.code(404).send({ fehler: 'Für diesen Klang ist keine Datei hinterlegt.' })
  })
  app.get('/api/klaenge', async (req, reply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    return klaenge?.liste() ?? []
  })
  app.get('/api/klaenge/:datei', async (req, reply) => {
    if (!ichAus(req)) return reply.code(401).send({ fehler: 'Nicht angemeldet.' })
    const d = klaenge?.datei((req.params as { datei: string }).datei)
    if (!d) return reply.code(404).send({ fehler: 'Kein Klang.' })
    reply.header('Content-Type', d.mime).header('Content-Length', d.groesse).header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.send(klaenge!.strom(d.pfad))
  })

  // ── Sicherung (E-101) ───────────────────────────────────────────────────────
  app.get('/api/sl/sicherung', { preHandler: nurSl }, async (_req, reply) => {
    const ordner = mkdtempSync(join(tmpdir(), 'faden-sicherung-'))
    const datei = join(ordner, 'faden.db')
    db.sichern(datei)
    const name = `faden-sicherung-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.db`
    const strom = createReadStream(datei)
    strom.on('close', () => rmSync(ordner, { recursive: true, force: true }))
    reply
      .header('Content-Type', 'application/vnd.sqlite3')
      .header('Content-Disposition', `attachment; filename="${name}"`)
      .header('Content-Length', statSync(datei).size)
    return reply.send(strom)
  })

  // ── Werkstatt (nur SL) ─────────────────────────────────────────────────────
  const GROSS = { bodyLimit: 512 * 1024 }
  const antwort = (reply: FastifyReply, e: Ergebnis) =>
    e.ok ? { ok: true } : reply.code(e.code).send({ fehler: e.fehler, ...(e.probleme ? { probleme: e.probleme } : {}) })

  /** Mehrere Änderungen auf einmal, z. B. Karte vergrößern und ihre Begegnungen mitverschieben. */
  app.post('/api/sl/inhalte', { ...GROSS, preHandler: nurSl }, async (req, reply) => {
    const { aenderungen } = (req.body ?? {}) as { aenderungen?: unknown }
    if (!Array.isArray(aenderungen)) return reply.code(400).send({ fehler: 'aenderungen fehlt.' })
    return antwort(reply, inhaltAendern(aenderungen as Aenderung[]))
  })
  // ── Austausch (E-141): Export als Datei, Import mit Vorschau ─────────────────
  app.post('/api/sl/inhalte/export', { ...GROSS, preHandler: nurSl }, async (req, reply) => {
    const { auswahl, bilder: mitBildern } = (req.body ?? {}) as { auswahl?: unknown; bilder?: unknown }
    const gewaehlt = Array.isArray(auswahl)
      ? (auswahl as Eintrag[]).filter((e) => e && (INHALT_ARTEN as readonly string[]).includes(e.art) && typeof e.id === 'string')
      : alleEintraege(content)
    if (gewaehlt.length === 0) return reply.code(400).send({ fehler: 'Nichts ausgewählt.' })
    const eintraege = mitAbhaengigkeiten(content, gewaehlt)
    const datei = exportieren(content, eintraege)
    if (mitBildern === true && bilder) {
      datei.bilder = {}
      for (const k of eintraege.flatMap(bildSchluessel)) {
        const d = bilder.datei(k)
        if (d) datei.bilder[k] = `data:${d.mime};base64,${readFileSync(d.pfad).toString('base64')}`
      }
    }
    const name = `faden-inhalte-${new Date().toISOString().slice(0, 10)}.json`
    reply.header('Content-Type', 'application/json; charset=utf-8').header('Content-Disposition', `attachment; filename="${name}"`)
    return reply.send(JSON.stringify(datei))
  })
  /**
   * Import: erst „pruefen“ (Vorschau: neu, vorhanden, unverändert; Prüfung wie beim Speichern), dann „uebernehmen“
   * mit der Auswahl. Vorhandenes wird nur ersetzt, wenn es ausgewählt ist. Bilder kommen mit ihren Einträgen.
   */
  app.post('/api/sl/inhalte/import', { bodyLimit: 200 * 1024 * 1024, preHandler: nurSl }, async (req, reply) => {
    const { datei, uebernehmen, auswahl } = (req.body ?? {}) as { datei?: unknown; uebernehmen?: unknown; auswahl?: unknown }
    const gelesen = austauschLesen(datei)
    if (typeof gelesen === 'string') return reply.code(400).send({ fehler: gelesen })
    const vorschau = gelesen.eintraege.map((e) => {
      const vorhanden = (content[e.art] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
      const status = !vorhanden ? 'neu' : JSON.stringify({ ...vorhanden }) === JSON.stringify({ ...e.daten }) ? 'gleich' : 'vorhanden'
      return { art: e.art, id: e.id, name: anzeigeName(e.daten, e.id), status, bilder: bildSchluessel(e).filter((k) => gelesen.bilder[k]).length }
    })
    // Standard: Neues ja, Vorhandenes nur auf Wunsch, Unverändertes nie
    const gewaehlt = new Set(Array.isArray(auswahl) ? (auswahl as string[]) : vorschau.filter((v) => v.status === 'neu').map((v) => `${v.art}:${v.id}`))
    const aenderungen = gelesen.eintraege
      .filter((e) => gewaehlt.has(`${e.art}:${e.id}`) && vorschau.find((v) => v.art === e.art && v.id === e.id)!.status !== 'gleich')
      .map((e) => ({ art: e.art, id: e.id, daten: e.daten }))
    const pruefung = aenderungen.length ? inhaltAendern(aenderungen, { hoechstens: 5000, nurPruefen: true }) : ({ ok: true } as Ergebnis)
    if (uebernehmen !== true) return { vorschau, auswahl: [...gewaehlt], pruefung }
    if (!aenderungen.length) return reply.code(400).send({ fehler: 'Nichts zu übernehmen.' })
    const r = inhaltAendern(aenderungen, { hoechstens: 5000 })
    if (!r.ok) return antwort(reply, r)
    // Bilder der übernommenen Einträge
    const fehler: string[] = []
    if (bilder)
      for (const e of aenderungen)
        for (const k of bildSchluessel(e)) {
          const url = gelesen.bilder[k]
          if (!url) continue
          const bytes = datenUrlBytes(url)
          if (!bytes || bytes.length > MAX_BILD_BYTES) {
            fehler.push(`${k}: kein gültiges Bild`)
            continue
          }
          const f = await bilder.speichern(k, Readable.from(bytes))
          if (f) fehler.push(`${k}: ${f}`)
        }
    return { ok: true, uebernommen: aenderungen.length, bildFehler: fehler }
  })
  app.put('/api/sl/karten/:id', { ...GROSS, preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return antwort(reply, inhaltAendern([{ art: 'karten', id, daten: req.body ?? {} }]))
  })
  app.delete('/api/sl/karten/:id', { preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.karten.has(id)) return reply.code(404).send({ fehler: 'Karte nicht gefunden.' })
    if (stand.karte === id) return reply.code(409).send({ fehler: 'Auf dieser Karte läuft gerade eine Begegnung.' })
    const nutzer = [...content.begegnungen.values()].filter((b) => b.karte === id).map((b) => b.name)
    if (nutzer.length > 0) return reply.code(409).send({ fehler: `Diese Karte nutzen noch: ${nutzer.join(', ')}.` })
    return antwort(reply, inhaltAendern([{ art: 'karten', id, daten: null }]))
  })
  app.put('/api/sl/szenen/:id', { ...GROSS, preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return antwort(reply, inhaltAendern([{ art: 'szenen', id, daten: req.body ?? {} }]))
  })
  app.delete('/api/sl/szenen/:id', { preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.szenen.has(id)) return reply.code(404).send({ fehler: 'Szene nicht gefunden.' })
    return antwort(reply, inhaltAendern([{ art: 'szenen', id, daten: null }]))
  })
  app.put('/api/sl/begegnungen/:id', { ...GROSS, preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return antwort(reply, inhaltAendern([{ art: 'begegnungen', id, daten: req.body ?? {} }]))
  })
  app.delete('/api/sl/begegnungen/:id', { preHandler: nurSl }, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!content.begegnungen.has(id)) return reply.code(404).send({ fehler: 'Begegnung nicht gefunden.' })
    if (stand.begegnung === id) return reply.code(409).send({ fehler: 'Diese Begegnung läuft gerade.' })
    return antwort(reply, inhaltAendern([{ art: 'begegnungen', id, daten: null }]))
  })

  // ── WebSocket: das Live-Spiel ──────────────────────────────────────────────
  // Heartbeat: a connection that did not answer the last ping is gone (phone asleep, network switched);
  // dropping it keeps the presence list honest and frees the socket.
  const herzschlag = setInterval(() => {
    for (const v of verbindungen) {
      if (!lebendig.get(v.socket)) {
        v.socket.terminate()
        continue
      }
      lebendig.set(v.socket, false)
      v.socket.ping()
    }
  }, opt.heartbeatMs ?? 25_000)
  herzschlag.unref()
  app.addHook('onClose', async () => clearInterval(herzschlag))
  app.get('/ws', { websocket: true }, (socket, req) => {
    const ich = fremderUrsprung(req) ? null : ichAus(req)
    if (!ich) {
      socket.close(4401, 'nicht angemeldet')
      return
    }
    const v: Verbindung = { socket, ich }
    verbindungen.add(v)
    lebendig.set(socket, true)
    socket.on('pong', () => lebendig.set(socket, true))
    senden(v, {
      typ: 'willkommen',
      ich,
      stand: standFuer(ich),
      ereignisse: protokollFuer(ich),
      inhalt: inhaltFuer(ich),
      musik: musikDaten(),
      bilder: bilder?.liste() ?? {},
      kritAnimationen: kritAnimationen?.antwort() ?? { typen: {}, waffen: {}, bilder: [] },
    })
    anwesenheitSenden()

    const beiNachricht = (roh: Buffer) => {
      let nachricht: { typ?: unknown; befehl?: unknown; anfrage?: unknown }
      try {
        nachricht = JSON.parse(roh.toString('utf8'))
      } catch {
        return senden(v, { typ: 'fehler', text: 'Nachricht nicht lesbar.' })
      }
      const anfrage = typeof nachricht.anfrage === 'string' ? nachricht.anfrage : undefined
      // aktuelle Rechte (Link kann inzwischen widerrufen sein)
      const aktuell = ichAus(req)
      if (!aktuell) {
        socket.close(4401, 'nicht angemeldet')
        return
      }
      // Client heartbeat: lets a browser notice a dead connection (it cannot see protocol-level pings)
      if (nachricht.typ === 'ping') {
        // Echo the client's send time and add ours: the client derives round trip and clock offset from it
        const t = (nachricht as { t?: unknown }).t
        return senden(v, { typ: 'pong', ...(typeof t === 'number' ? { t } : {}), jetzt: Date.now() })
      }
      if (nachricht.typ === 'musik') {
        if (aktuell.rolle !== 'sl') return senden(v, { typ: 'fehler', text: 'Die Musik steuert die Spielleitung.', anfrage })
        if (!musik) return senden(v, { typ: 'fehler', text: 'Musik ist nicht eingerichtet.', anfrage })
        const f = musik.aktion((nachricht as { aktion?: MusikAktion }).aktion as MusikAktion)
        return senden(v, f ? { typ: 'fehler', text: f, anfrage } : { typ: 'ok', anfrage })
      }
      if (nachricht.typ === 'rueckgaengig') {
        if (aktuell.rolle !== 'sl') return senden(v, { typ: 'fehler', text: 'Nur die Spielleitung kann zurücknehmen.', anfrage })
        if (db.undoLastCommand() === 0) return senden(v, { typ: 'fehler', text: 'Nichts zum Zurücknehmen.', anfrage })
        replayLog()
        // Undo can hide areas or a scene again: content first, then the state
        inhaltSenden()
        standSenden()
        if (anfrage) senden(v, { typ: 'ok', anfrage })
        return
      }
      if (nachricht.typ !== 'befehl' || typeof nachricht.befehl !== 'object' || nachricht.befehl === null) {
        return senden(v, { typ: 'fehler', text: 'Unbekannte Nachricht.', anfrage })
      }
      const geprueft = parseCommand(nachricht.befehl)
      if (!geprueft.ok) return senden(v, { typ: 'fehler', text: geprueft.fehler, anfrage })
      const befehl = geprueft.befehl
      const akteur: Akteur = aktuell.rolle === 'sl' ? { rolle: 'sl', name: aktuell.name } : { rolle: 'spieler', id: aktuell.id!, name: aktuell.name }
      let ergebnis
      try {
        ergebnis = befehlAusfuehren(content, stand, akteur, befehl, seededRng(randomInt(2 ** 32)))
      } catch (err) {
        app.log.warn(err)
        return senden(v, { typ: 'fehler', text: 'Dieser Befehl ist ungültig.', anfrage })
      }
      if (!ergebnis) return senden(v, { typ: 'fehler', text: 'Unbekannter Befehl.', anfrage })
      if (!ergebnis.ok) return senden(v, { typ: 'fehler', text: ergebnis.fehler, anfrage })
      // Apply in memory first: only a command whose events all apply cleanly is stored, in one transaction
      const begegnungVorher = stand.begegnung
      let naechster = stand
      try {
        for (const ev of ergebnis.ereignisse) naechster = anwenden(naechster, ev)
      } catch (err) {
        app.log.error({ err, befehl }, 'command produced events that cannot be applied; nothing stored')
        return senden(v, { typ: 'fehler', text: 'Dieser Befehl ließ sich nicht anwenden; es wurde nichts gespeichert.', anfrage })
      }
      const neu = db.appendEvents(aktuell.name, ergebnis.ereignisse, randomUUID())
      const standVorher = stand
      stand = naechster
      ereignisse.push(...neu)
      if (ereignisse.length > 5000) ereignisse = ereignisse.slice(-PROTOKOLL_LAENGE)
      // Zielansage geschlossen (E-125): Musik der Begegnung starten
      if (musik && neu.some((e) => e.ereignis.typ === 'ziel/ansage_weg')) {
        const m = stand.begegnung ? content.begegnungen.get(stand.begegnung)?.musik : undefined
        const f = m && (m.titel || m.liste) ? musik.begegnungStarten(m) : null
        if (f) app.log.warn(f)
      }
      // Kampf auf der Erkundungskarte (E-132): die laufende Musik merken
      if (musik && stand.erkundung && neu.some((e) => e.ereignis.typ === 'begegnung/gestartet')) musik.vorKampfMerken()
      // Begegnung beendet (E-125): auch die Musik der Begegnung für alle stoppen.
      // Auf der Erkundungskarte (E-132): Hatte der Kampf eigene Musik, läuft danach wieder die von vorher; sonst läuft sie einfach weiter.
      if (musik && neu.some((e) => e.ereignis.typ === 'begegnung/beendet')) {
        if (!stand.erkundung) musik.aktion({ art: 'stopp' })
        else {
          const m = begegnungVorher ? content.begegnungen.get(begegnungVorher)?.musik : undefined
          if (m && (m.titel || m.liste)) musik.vorKampfFortsetzen()
        }
      }
      // Szene gezeigt/beendet: zuerst den passenden Inhalt schicken (nur Berechtigte bekommen den Text, E-102)
      // Erkundung (E-132): Bereich aufgedeckt, Erkundung begonnen/beendet – die Spieler bekommen die Karte neu
      const nebel = (t: string) =>
        t.startsWith('szene/') ||
        t.startsWith('bereich/') ||
        t === 'erkundung/gestartet' ||
        t === 'erkundung/beendet' ||
        (t === 'begegnung/gestartet' && !!stand.erkundung)
      if (neu.some((e) => nebel(e.ereignis.typ))) inhaltSenden()
      for (const w of verbindungen) {
        const antwort = w === v && anfrage ? { anfrage } : {}
        if (w.ich.rolle === 'sl') {
          senden(w, { typ: 'ereignisse', liste: neu, ...antwort })
          continue
        }
        const liste = projectLogFor(w.ich, neu, stand, content)
        // Applying only what the player may see must land on what they may see; otherwise send the whole state
        if (!clientStaysInSync(projectStateFor(w.ich, standVorher, content), liste, standFuer(w.ich))) {
          senden(w, { typ: 'stand', stand: standFuer(w.ich), ereignisse: protokollFuer(w.ich) })
          if (w === v && anfrage) senden(w, { typ: 'ok', anfrage })
          continue
        }
        // Wer nichts davon sehen darf, bekommt auch keine (leere) Nachricht.
        if (liste.length === 0 && w !== v) continue
        senden(w, { typ: 'ereignisse', liste, ...antwort })
      }
    }
    socket.on('message', (roh: Buffer) => {
      try {
        beiNachricht(roh)
      } catch (err) {
        // Nothing may escape the listener: that would take the whole server down
        app.log.error({ err }, 'websocket message failed')
        senden(v, { typ: 'fehler', text: 'Interner Fehler – bitte noch einmal versuchen.' })
      }
    })
    socket.on('close', () => {
      verbindungen.delete(v)
      anwesenheitSenden()
    })
  })

  // ── Web-App ────────────────────────────────────────────────────────────────
  if (opt.webRoot && existsSync(opt.webRoot)) {
    // wildcard: Dateien werden pro Anfrage gesucht, ein neuer Build braucht also keinen Neustart
    await app.register(fastifyStatic, { root: opt.webRoot, wildcard: true })
    app.setNotFoundHandler((req, reply) => {
      const pfad = req.url.split('?')[0]!
      // Fehlende Assets nie als HTML ausliefern (sonst lädt ein veralteter Tab eine leere Seite)
      const spaRoute = !pfad.startsWith('/api') && !pfad.startsWith('/ws') && !pfad.startsWith('/assets/') && !/\.[a-z0-9]+$/i.test(pfad)
      if (req.method === 'GET' && spaRoute) return reply.sendFile('index.html')
      return reply.code(404).send({ fehler: 'Nicht gefunden.' })
    })
  }

  return app
}

/** SL-Passwort setzen (Kommandozeile oder erster Start). */
export async function slPasswortSetzen(db: Datenbank, passwort: string) {
  if (passwort.length < 10) throw new Error('Das SL-Passwort braucht mindestens 10 Zeichen.')
  db.setzeKonfig('sl_passwort', await passwortHash(passwort))
}
