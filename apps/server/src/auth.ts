/**
 * Security headers, the origin check, account sessions (cookie → account) and campaign roles
 * (account + campaign → GM or player of that campaign).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { PlatformDatabase } from './db/platform.ts'
import type { Me } from './campaign/runtime.ts'
import { secretHash, secretValue } from './security.ts'

export type { Me } from './campaign/runtime.ts'

export const COOKIE = 'faden_session'
/** Cookie name before the English rename; still accepted and moved to COOKIE. */
export const LEGACY_COOKIE = 'faden_sitzung'
const SESSION_DAYS = 30

export interface SecurityOptions {
  secureCookies?: boolean
  origins?: string[]
}

export interface Account {
  id: string
  name: string
  isAdmin: boolean
}

/** Static page that hosts a plugin's interface (apps/web/public), shown only in a sandboxed frame. */
export const PLUGIN_FRAME = '/plugin-frame.html'
export const PLUGIN_FRAME_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"

export function setUpSecurity(app: FastifyInstance, opt: SecurityOptions) {
  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'no-referrer')
    if (req.url.split('?')[0] === PLUGIN_FRAME) {
      // The frame for plugin interfaces: the platform's own pages may show it; its scripts may run but reach nothing
      reply.header('X-Frame-Options', 'SAMEORIGIN')
      reply.header('Content-Security-Policy', PLUGIN_FRAME_CSP)
      return
    }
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

export function setUpSessions(app: FastifyInstance, platform: PlatformDatabase, opt: SecurityOptions) {
  // Behind Tailscale Funnel (HTTPS) start with FADEN_SECURE=1; locally (http://localhost) without it.
  const setSessionCookie = (reply: FastifyReply, id: string) =>
    reply.setCookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: opt.secureCookies === true, path: '/', maxAge: SESSION_DAYS * 86_400 })
  const sessionId = (req: FastifyRequest): string | undefined => req.cookies[COOKIE] ?? req.cookies[LEGACY_COOKIE]
  app.addHook('onRequest', async (req, reply) => {
    const legacy = req.cookies[LEGACY_COOKIE]
    if (legacy === undefined) return
    if (req.cookies[COOKIE] === undefined) setSessionCookie(reply, legacy)
    reply.clearCookie(LEGACY_COOKIE, { path: '/' })
  })

  const startSession = (reply: FastifyReply, accountId: string) => {
    const id = secretValue()
    platform.createSession(secretHash(id), accountId, SESSION_DAYS)
    setSessionCookie(reply, id)
    return id
  }
  const endSession = (req: FastifyRequest, reply: FastifyReply) => {
    const id = sessionId(req)
    if (id) platform.deleteSession(secretHash(id))
    reply.clearCookie(COOKIE, { path: '/' })
    reply.clearCookie(LEGACY_COOKIE, { path: '/' })
  }
  /** The logged-in account, or null. */
  const accountFrom = (req: FastifyRequest): Account | null => {
    const id = sessionId(req)
    if (!id) return null
    const accountId = platform.sessionAccount(secretHash(id))
    const a = accountId ? platform.account(accountId) : undefined
    return a ? { id: a.id, name: a.name, isAdmin: a.is_admin === 1 } : null
  }
  /** The role of the logged-in account in a campaign, or null if it is not a member (or the seat was revoked). */
  const meIn = (req: FastifyRequest, campaignId: string, playerName: (playerId: string) => { name: string; revoked: boolean } | undefined): Me | null => {
    const account = accountFrom(req)
    if (!account) return null
    const m = platform.membership(campaignId, account.id)
    if (!m) return null
    if (m.role === 'gm') return { role: 'gm', id: null, name: account.name, accountId: account.id }
    const seat = m.player_id ? playerName(m.player_id) : undefined
    if (!seat || seat.revoked) return null
    return { role: 'player', id: m.player_id, name: seat.name, accountId: account.id }
  }
  const loggedIn = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!accountFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
  }
  const adminOnly = async (req: FastifyRequest, reply: FastifyReply) => {
    const a = accountFrom(req)
    if (!a) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    if (!a.isAdmin) return reply.code(403).send({ error: 'Nur für die Verwaltung.' })
  }
  return { sessionId, startSession, endSession, accountFrom, meIn, loggedIn, adminOnly }
}
export type Sessions = ReturnType<typeof setUpSessions>
