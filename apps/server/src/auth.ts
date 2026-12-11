/** Security headers, the origin check and login sessions (cookie → GM or player). */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Database } from './db/index.ts'
import type { Options } from './app.ts'
import { secretHash, secretValue } from './security.ts'

export const COOKIE = 'faden_session'
/** Cookie name before the English rename; still accepted and moved to COOKIE, so nobody gets logged out. */
export const LEGACY_COOKIE = 'faden_sitzung'
const SESSION_DAYS = 30
export const GM_NAME = 'Spielleitung'

export interface Me {
  role: 'gm' | 'player'
  id: string | null
  name: string
}

export function setUpSecurity(app: FastifyInstance, opt: Options) {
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
  return { foreignOrigin }
}

export function setUpSessions(app: FastifyInstance, db: Database, opt: Options) {
  // ── Sessions ──────────────────────────────────────────────────────────────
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
  return { startSession, setSessionCookie, sessionId, meFrom, gmOnly }
}
