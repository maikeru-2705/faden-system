/** Login, logout, invitations and the GM’s player list. */

import { CONFIG } from '../db/index.ts'
import { secretValue, secretHash, shortId, verifyPassword } from '../security.ts'

import { type ServerContext } from '../app.ts'
import { GM_NAME, COOKIE, LEGACY_COOKIE } from '../auth.ts'

export function registerPlayerRoutes(ctx: ServerContext) {
  const { app, db, startSession, sessionId, meFrom, gmOnly, connections, playersFor, sendPresence } = ctx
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
}
